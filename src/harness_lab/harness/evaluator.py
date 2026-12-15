"""Adversarial Evaluator setup using Deep Agents' native RubricMiddleware (Anthropic Ch.3 #10).

Provides:
- `build_scripted_grader_model`: deterministic grader emitting structured `GraderResponse` tool calls
  that actually inspect the transcript (rejecting flawed drafts and passing only when required
  evidence appears in the transcript!).
- `build_rubric_middleware`: wires `RubricMiddleware` with either the scripted grader or a live LLM.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from deepagents.middleware.rubric import RubricEvaluation, RubricMiddleware
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, BaseMessage

from harness_lab.models import ScriptedChatModel

_TRANSCRIPT_BLOCK_RE = re.compile(r"<transcript-([0-9a-f]+)>\n(.*?)\n</transcript-\1>", re.DOTALL)


def build_scripted_grader_model(
    *,
    required_markers: dict[str, str],
) -> ScriptedChatModel:
    """Create a deterministic, genuinely adversarial grader model for `RubricMiddleware`.

    Inspects ONLY the nonce-bracketed `<transcript-{nonce}>...</transcript-{nonce}>` payload
    sent by `RubricMiddleware` on every iteration (ignoring `<rubric-{nonce}>` wording):
    - Each `(criterion_name, required_substring)` in `required_markers` is checked against the
      extracted transcript body.
    - If ANY required evidence is missing, returns `GraderResponse(result="needs_revision", ...)`
      with actionable per-criterion `gap` feedback so `RubricMiddleware` injects a revision
      message and loops back to the generator via `jump_to="model"`.
    - Only when ALL criteria are positively confirmed does it return `result="satisfied"`.
    """

    def _grade_responder(messages: list[BaseMessage], bound_tools: list[str], call_index: int) -> AIMessage:
        payload = "\n".join(str(m.content) for m in messages)
        match = _TRANSCRIPT_BLOCK_RE.search(payload)
        transcript_segment = match.group(2) if match else ""

        criteria_verdicts: list[dict[str, Any]] = []
        missing: list[str] = []
        for criterion_name, marker in required_markers.items():
            if marker in transcript_segment:
                criteria_verdicts.append({"name": criterion_name, "passed": True})
            else:
                missing.append(criterion_name)
                criteria_verdicts.append(
                    {
                        "name": criterion_name,
                        "passed": False,
                        "gap": f"Transcript lacks required evidence marker '{marker}'. Add concrete proof and retry.",
                    }
                )

        if missing:
            args = {
                "result": "needs_revision",
                "explanation": f"Rejected draft on pass {call_index}: {len(missing)} criterion/criteria failed.",
                "criteria": criteria_verdicts,
            }
        else:
            args = {
                "result": "satisfied",
                "explanation": f"All {len(criteria_verdicts)} rubric criteria verified in transcript on pass {call_index}.",
                "criteria": criteria_verdicts,
            }

        # LangChain `create_agent(..., response_format=GraderResponse)` binds `GraderResponse` as a tool
        tool_name = "GraderResponse" if "GraderResponse" in bound_tools else (bound_tools[0] if bound_tools else "GraderResponse")
        return AIMessage(
            content="",
            tool_calls=[
                {
                    "id": f"grader-call-{call_index}",
                    "name": tool_name,
                    "args": args,
                }
            ],
        )

    return ScriptedChatModel(
        model_name="adversarial-rubric-grader",
        provider_name="harnesslab",
        responder=_grade_responder,
    )


def build_rubric_middleware(
    *,
    grader_model: str | BaseChatModel,
    max_iterations: int = 3,
    on_evaluation: Callable[[RubricEvaluation], None] | None = None,
) -> RubricMiddleware[Any, Any]:
    """Instantiate Deep Agents' `RubricMiddleware` for Generator-Evaluator separation."""
    return RubricMiddleware(
        model=grader_model,
        max_iterations=max_iterations,
        on_evaluation=on_evaluation,
    )
