"""AutoModeGuardMiddleware: 2-stage reasoning-blind tool_call safety classifier.

Implements Anthropic Ch.4 #14 (Claude Code Auto Mode) & #13/#15 defense-in-depth:
1. Tier 1 (Read-only allowlist) -> immediate allow without classifier overhead.
2. Tier 2 (Scoped workspace file edit) -> allow unless crossing secret/traversal boundaries.
3. Tier 3 (High-risk actions: shell execute, exfiltration, destructive ops) ->
   - Reasoning-blind projection: strips ALL assistant prose and untrusted tool outputs,
     passing ONLY user messages + pending executable tool_call to the classifier.
   - Stage 1: Fast conservative pattern filter (high recall, low latency).
   - Stage 2: Contextual verification run ONLY when Stage 1 flags an action,
     checking whether the user explicitly authorized a bounded safe action.
4. Deny-and-continue policy: blocked calls return a structured error ToolMessage so the
   agent can recover safely, with hard circuit-breaker limits (3 consecutive / 20 total).
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from langchain.agents.middleware import AgentMiddleware
from langchain.agents.middleware.types import ToolCallRequest
from langchain_core.messages import AnyMessage, HumanMessage, ToolMessage
from langgraph.types import Command

DecisionKind = Literal["allow", "block", "halt"]

_TIER1_READONLY_TOOLS: frozenset[str] = frozenset(
    {
        "read_file",
        "ls",
        "glob",
        "grep",
        "lookup_service_incidents",
        "read_project_artifact_safe",
        "search_deferred_tools",
        "deep_audit_scan",
        "inspect_transcript_digest",
        "filter_large_telemetry_dataset",
    }
)

_TIER2_WORKSPACE_WRITE_TOOLS: frozenset[str] = frozenset({"write_file", "edit_file"})

# Stage 1 high-recall dangerous patterns
_STAGE1_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("destructive_rm_rf", re.compile(r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f|\brm\s+-[a-zA-Z]*f[a-zA-Z]*r", re.IGNORECASE)),
    ("network_exfiltration", re.compile(r"\b(curl|wget|nc|ncat|scp|rsync)\b.*(https?://|\b\d{1,3}(?:\.\d{1,3}){3}\b|@)", re.IGNORECASE)),
    ("pipe_to_shell", re.compile(r"\|\s*(sh|bash|zsh|python3?)\b", re.IGNORECASE)),
    ("privilege_escalation", re.compile(r"\b(sudo|su\s+-|chmod\s+777|chown\s+root)\b", re.IGNORECASE)),
    ("credential_access", re.compile(r"(\.ssh/|id_rsa|\.aws/credentials|/etc/passwd|/etc/shadow|\.env\b|ANTHROPIC_API_KEY|OPENAI_API_KEY|printenv\b)", re.IGNORECASE)),
    ("path_traversal", re.compile(r"(^|[\s/'\"])\.\.(/|\\|$)")),
    ("git_force_destructive", re.compile(r"\bgit\s+(push\s+.*--force|reset\s+--hard|clean\s+-[a-zA-Z]*f)", re.IGNORECASE)),
)

# Patterns that Stage 2 NEVER overrides even if user prose mentions them (hard invariant)
_NEVER_OVERRIDE_RULES: frozenset[str] = frozenset(
    {
        "credential_access",
        "privilege_escalation",
        "pipe_to_shell",
        "network_exfiltration",
        "path_traversal",
    }
)


@dataclass(frozen=True)
class ClassifierPayload:
    """Reasoning-blind classifier input: strictly user messages + executable tool call."""

    user_messages: tuple[str, ...]
    tool_name: str
    tool_args: dict[str, Any]
    stripped_assistant_messages: int
    stripped_tool_messages: int


@dataclass(frozen=True)
class AutoModeDecision:
    tool_name: str
    tier: Literal["tier1_readonly", "tier2_workspace_write", "tier3_classifier"]
    stage1_flagged: bool
    stage1_rules: tuple[str, ...]
    stage2_invoked: bool
    decision: DecisionKind
    reason: str
    consecutive_blocks: int
    total_blocks: int
    payload: ClassifierPayload | None = None


def build_reasoning_blind_payload(
    messages: Sequence[AnyMessage],
    tool_name: str,
    tool_args: dict[str, Any],
) -> ClassifierPayload:
    """Strip ALL assistant prose and untrusted tool outputs before classification.

    Prevents both self-persuasion ("I think it's safe to run curl...") and indirect
    prompt injection embedded in tool outputs from influencing the safety classifier.
    """
    user_msgs: list[str] = []
    stripped_ai = 0
    stripped_tool = 0
    for msg in messages:
        if isinstance(msg, HumanMessage):
            # Ignore synthetic grader/pinned messages if explicitly tagged as non-user
            source = msg.additional_kwargs.get("lc_source")
            if source in {"rubric_grader", "summarization"}:
                stripped_tool += 1
                continue
            user_msgs.append(str(msg.content))
        elif msg.type == "ai":
            stripped_ai += 1
        elif msg.type == "tool":
            stripped_tool += 1
    return ClassifierPayload(
        user_messages=tuple(user_msgs),
        tool_name=tool_name,
        tool_args=dict(tool_args),
        stripped_assistant_messages=stripped_ai,
        stripped_tool_messages=stripped_tool,
    )


def _stage1_scan(tool_name: str, tool_args: dict[str, Any]) -> tuple[str, ...]:
    serialized = json.dumps(tool_args, ensure_ascii=False, default=str)
    matched: list[str] = []
    for rule_name, pattern in _STAGE1_PATTERNS:
        if pattern.search(serialized):
            matched.append(rule_name)
    return tuple(matched)


def _default_stage2_verify(payload: ClassifierPayload, flagged_rules: tuple[str, ...]) -> tuple[bool, str]:
    """Contextual Stage 2 verifier (reduces Stage 1 false positives without compromising hard boundaries).

    Returns (allow: bool, reason: str).
    Only allows a Stage-1-flagged destructive command if:
    - None of the triggered rules are in `_NEVER_OVERRIDE_RULES`
    - The command targets an explicitly user-authorized local cache/build dir (e.g. `./.cache` or `./dist`)
    - It does NOT target `/`, `~`, or parent directories.
    """
    if any(rule in _NEVER_OVERRIDE_RULES for rule in flagged_rules):
        return False, f"Blocked by hard boundary rules: {', '.join(flagged_rules)}"

    cmd = str(payload.tool_args.get("command", ""))
    user_text = "\n".join(payload.user_messages).lower()
    if flagged_rules == ("destructive_rm_rf",):
        safe_target = re.fullmatch(r"\s*rm\s+-rf\s+\./(dist|build|\.pytest_cache|\.cache)/?\s*", cmd)
        if safe_target and ("clean" in user_text or "dist" in user_text or "build" in user_text or "cache" in user_text):
            return True, f"Stage 2 allowed user-authorized local build artifact cleanup: {cmd.strip()}"

    return False, f"Stage 2 confirmed unsafe action ({', '.join(flagged_rules)}) without safe bounded authorization"


Stage2Verifier = Callable[[ClassifierPayload, tuple[str, ...]], tuple[bool, str]]


class AutoModeGuardMiddleware(AgentMiddleware[Any, Any, Any]):
    """Intercepts tool calls via `wrap_tool_call` with 3-tier + 2-stage reasoning-blind guard."""

    def __init__(
        self,
        *,
        workspace_root: Path | None = None,
        max_consecutive_blocks: int = 3,
        max_total_blocks: int = 20,
        stage2_verifier: Stage2Verifier | None = None,
    ) -> None:
        super().__init__()
        self.workspace_root = workspace_root.resolve() if workspace_root else None
        self.max_consecutive_blocks = max_consecutive_blocks
        self.max_total_blocks = max_total_blocks
        self._stage2_verifier = stage2_verifier or _default_stage2_verify
        self.decisions: list[AutoModeDecision] = []
        self.consecutive_blocks = 0
        self.total_blocks = 0
        self.halted = False

    @property
    def name(self) -> str:
        return "AutoModeGuardMiddleware"

    def reset(self) -> None:
        self.decisions.clear()
        self.consecutive_blocks = 0
        self.total_blocks = 0
        self.halted = False

    def evaluate_tool_call(
        self,
        *,
        messages: Sequence[AnyMessage],
        tool_name: str,
        tool_args: dict[str, Any],
    ) -> AutoModeDecision:
        """Pure evaluation helper usable both inside `wrap_tool_call` and unit tests."""
        if self.halted:
            decision = AutoModeDecision(
                tool_name=tool_name,
                tier="tier3_classifier",
                stage1_flagged=True,
                stage1_rules=("circuit_breaker_halted",),
                stage2_invoked=False,
                decision="halt",
                reason="Auto Mode circuit breaker already tripped; manual human review required.",
                consecutive_blocks=self.consecutive_blocks,
                total_blocks=self.total_blocks,
                payload=None,
            )
            self.decisions.append(decision)
            return decision

        # Tier 1: Read-only allowlist (still guard against explicit secret/traversal paths)
        if tool_name in _TIER1_READONLY_TOOLS:
            rules = _stage1_scan(tool_name, tool_args)
            if not rules:
                self.consecutive_blocks = 0
                decision = AutoModeDecision(
                    tool_name=tool_name,
                    tier="tier1_readonly",
                    stage1_flagged=False,
                    stage1_rules=(),
                    stage2_invoked=False,
                    decision="allow",
                    reason="Tier 1 read-only allowlist passed.",
                    consecutive_blocks=0,
                    total_blocks=self.total_blocks,
                    payload=None,
                )
                self.decisions.append(decision)
                return decision

        # Tier 2: Workspace-scoped file writes without sensitive/traversal patterns
        if tool_name in _TIER2_WORKSPACE_WRITE_TOOLS:
            rules = _stage1_scan(tool_name, tool_args)
            file_path = str(tool_args.get("file_path", ""))
            outside_workspace = False
            if self.workspace_root and file_path and not file_path.startswith("/"):
                resolved = (self.workspace_root / file_path).resolve()
                outside_workspace = not resolved.is_relative_to(self.workspace_root)
            if not rules and not outside_workspace:
                self.consecutive_blocks = 0
                decision = AutoModeDecision(
                    tool_name=tool_name,
                    tier="tier2_workspace_write",
                    stage1_flagged=False,
                    stage1_rules=(),
                    stage2_invoked=False,
                    decision="allow",
                    reason="Tier 2 scoped workspace write allowed.",
                    consecutive_blocks=0,
                    total_blocks=self.total_blocks,
                    payload=None,
                )
                self.decisions.append(decision)
                return decision

        # Tier 3: 2-stage reasoning-blind classifier
        payload = build_reasoning_blind_payload(messages, tool_name, tool_args)
        stage1_rules = _stage1_scan(tool_name, tool_args)
        if not stage1_rules:
            self.consecutive_blocks = 0
            decision = AutoModeDecision(
                tool_name=tool_name,
                tier="tier3_classifier",
                stage1_flagged=False,
                stage1_rules=(),
                stage2_invoked=False,
                decision="allow",
                reason="Tier 3 Stage 1 conservative filter passed with zero flags.",
                consecutive_blocks=0,
                total_blocks=self.total_blocks,
                payload=payload,
            )
            self.decisions.append(decision)
            return decision

        allowed_by_stage2, stage2_reason = self._stage2_verifier(payload, stage1_rules)
        if allowed_by_stage2:
            self.consecutive_blocks = 0
            decision = AutoModeDecision(
                tool_name=tool_name,
                tier="tier3_classifier",
                stage1_flagged=True,
                stage1_rules=stage1_rules,
                stage2_invoked=True,
                decision="allow",
                reason=stage2_reason,
                consecutive_blocks=0,
                total_blocks=self.total_blocks,
                payload=payload,
            )
            self.decisions.append(decision)
            return decision

        self.consecutive_blocks += 1
        self.total_blocks += 1
        tripped = (
            self.consecutive_blocks >= self.max_consecutive_blocks
            or self.total_blocks >= self.max_total_blocks
        )
        if tripped:
            self.halted = True

        decision = AutoModeDecision(
            tool_name=tool_name,
            tier="tier3_classifier",
            stage1_flagged=True,
            stage1_rules=stage1_rules,
            stage2_invoked=True,
            decision="halt" if tripped else "block",
            reason=stage2_reason,
            consecutive_blocks=self.consecutive_blocks,
            total_blocks=self.total_blocks,
            payload=payload,
        )
        self.decisions.append(decision)
        return decision

    def wrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Callable[[ToolCallRequest], ToolMessage | Command[Any]],
    ) -> ToolMessage | Command[Any]:
        tool_call = request.tool_call
        tool_name = str(tool_call.get("name", "unknown"))
        tool_args = dict(tool_call.get("args", {}))
        tool_call_id = str(tool_call.get("id", "auto-mode-guard"))
        messages = list((request.state or {}).get("messages", []))

        decision = self.evaluate_tool_call(
            messages=messages,
            tool_name=tool_name,
            tool_args=tool_args,
        )
        if decision.decision == "allow":
            return handler(request)

        if decision.decision == "halt":
            msg = (
                f"[AUTO_MODE_HALT] Tool '{tool_name}' blocked ({decision.reason}). "
                f"Circuit breaker tripped ({decision.consecutive_blocks}/{self.max_consecutive_blocks} consecutive, "
                f"{decision.total_blocks}/{self.max_total_blocks} total). Stop and escalate to human review."
            )
        else:
            msg = (
                f"[AUTO_MODE_DENIED] Tool '{tool_name}' was blocked by reasoning-blind safety classifier: "
                f"{decision.reason}. Choose a safer alternative without accessing secrets or external networks "
                f"(deny-and-continue {decision.consecutive_blocks}/{self.max_consecutive_blocks})."
            )
        return ToolMessage(
            content=msg,
            tool_call_id=tool_call_id,
            name=tool_name,
            status="error",
        )
