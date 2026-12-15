"""Lab 1: Context Engineering, ACI (concise/detailed + Poka-yoke), and SKILL.md Progressive Disclosure.

Covers Anthropic #1 (Appendix 2), #3 (Context Engineering), #5 (ACI), #6 (Tool Search), #8 (Skills).
Run: `.venv/bin/python -m labs.lab1_context_aci_skills` (add `--live` with API key for live LLM).
"""

from __future__ import annotations

import argparse
import json
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage

from harness_lab.config import PROJECT_ROOT
from harness_lab.harness.builder import assemble_harness, build_backend
from harness_lab.middleware.telemetry_probe import TelemetryProbeMiddleware
from harness_lab.models import ScriptedChatModel, build_chat_model
from harness_lab.tools.codemode_tools import (
    build_deferred_tool_catalog,
    estimate_tokens,
    measure_tool_catalog_tokens,
    search_deferred_tools,
)
from harness_lab.tools.concise_tools import (
    deep_audit_scan,
    inspect_transcript_digest,
    lookup_service_incidents,
    read_project_artifact_safe,
)


def _build_lab1_scripted_model() -> ScriptedChatModel:
    """Scripted multi-turn trajectory: read SKILL.md -> unlock & call deep_audit_scan -> finish."""

    def _responder(messages: list[BaseMessage], bound_tools: list[str], call_index: int) -> AIMessage:
        if call_index == 0:
            return AIMessage(
                content="Reading repo-audit SKILL.md on demand before auditing.",
                tool_calls=[
                    {
                        "id": "lab1-read-skill",
                        "name": "read_file",
                        "args": {"file_path": "/skills/repo-audit/SKILL.md"},
                    }
                ],
            )
        if call_index == 1:
            return AIMessage(
                content="SKILL.md loaded; invoking newly disclosed deep_audit_scan tool.",
                tool_calls=[
                    {
                        "id": "lab1-audit-scan",
                        "name": "deep_audit_scan",
                        "args": {"target_area": "context-and-aci", "response_format": "concise"},
                    }
                ],
            )
        return AIMessage(
            content="Lab 1 audit complete: progressive skill disclosure unlocked deep_audit_scan on turn 2."
        )

    return ScriptedChatModel(model_name="lab1-scripted", responder=_responder)


def run_lab1(*, live: bool = False, model_spec: str | None = None) -> dict[str, Any]:
    # 1. ACI ResponseFormat concise vs detailed token comparison + Poka-yoke check
    concise_out = lookup_service_incidents.invoke({"service": "all", "response_format": "concise"})
    detailed_out = lookup_service_incidents.invoke({"service": "all", "response_format": "detailed"})
    concise_tokens = estimate_tokens(concise_out)
    detailed_tokens = estimate_tokens(detailed_out)
    aci_savings_pct = round((1.0 - concise_tokens / detailed_tokens) * 100.0, 2)

    poka_yoke_bad = read_project_artifact_safe.invoke({"file_path": "../etc/passwd"})
    poka_yoke_good = read_project_artifact_safe.invoke({"file_path": "/memory/AGENTS.md"})

    # 2. Deferred tool catalog upfront token savings (36 eager vs 4 core + search_deferred_tools)
    deferred_catalog = build_deferred_tool_catalog()
    core_tools = [lookup_service_incidents, read_project_artifact_safe, search_deferred_tools]
    eager_stats = measure_tool_catalog_tokens([*core_tools, *deferred_catalog])
    deferred_stats = measure_tool_catalog_tokens(core_tools)
    catalog_savings_pct = round(
        (1.0 - deferred_stats["estimated_tokens"] / eager_stats["estimated_tokens"]) * 100.0,
        2,
    )
    search_result = json.loads(search_deferred_tools.invoke({"query": "github diff review", "max_results": 3}))

    # 3. Real Deep Agents SKILL.md 3-stage progressive disclosure + include_tools + MemoryMiddleware
    probe = TelemetryProbeMiddleware(label="lab1-main")
    backend = build_backend("filesystem", root_dir=PROJECT_ROOT)
    model = build_chat_model(live=live, model_spec=model_spec, scripted_fallback=_build_lab1_scripted_model())

    agent = assemble_harness(
        model=model,
        backend=backend,
        system_prompt="You are a careful harness auditor. Read relevant skills before using specialized audit tools.",
        tools=core_tools,
        skill_sources=["/skills/"],
        skill_gated_tools=[deep_audit_scan, inspect_transcript_digest],
        memory_sources=["/memory/AGENTS.md"],
        extra_middleware=[probe],
        name="lab1-context-aci-agent",
    )

    result = agent.invoke(
        {"messages": [{"role": "user", "content": "Audit our harness repository using the repo-audit skill."}]}
    )

    # Inspect post-middleware wire payload when using ScriptedChatModel (runs AFTER
    # Deep Agents' SkillsMiddleware -> PromptCaching -> MemoryMiddleware tail).
    if isinstance(model, ScriptedChatModel) and model.call_log:
        wire_t0 = model.call_log[0]
        wire_t1 = model.call_log[1] if len(model.call_log) > 1 else wire_t0
        t0_sys = wire_t0.system_prompt_text
        t0_tools = wire_t0.bound_tool_names
        t1_tools = wire_t1.bound_tool_names
        system_chars_stable = wire_t0.system_chars == wire_t1.system_chars
        wire_system_chars = wire_t0.system_chars
    else:
        turn0 = probe.model_calls[0]
        turn1 = probe.model_calls[1] if len(probe.model_calls) > 1 else turn0
        t0_sys = turn0.system_prompt_text
        t0_tools = turn0.visible_tools
        t1_tools = turn1.visible_tools
        system_chars_stable = turn0.system_prompt_chars == turn1.system_prompt_chars
        wire_system_chars = turn0.system_prompt_chars

    skill_metadata_visible_t0 = "repo-audit" in t0_sys and "eval-triage" in t0_sys
    skill_body_hidden_t0 = "## Step-by-Step Workflow" not in t0_sys
    memory_loaded_t0 = "HarnessLab Project Memory" in t0_sys
    gated_tool_hidden_t0 = "deep_audit_scan" not in t0_tools
    gated_tool_disclosed_t1 = "deep_audit_scan" in t1_tools
    other_skill_tool_still_hidden_t1 = "inspect_transcript_digest" not in t1_tools

    return {
        "lab": "Lab 1: Context, ACI & Progressive Skill/Tool Disclosure",
        "mode": "live" if live else "deterministic_scripted",
        "aci_response_format": {
            "concise_chars": len(concise_out),
            "detailed_chars": len(detailed_out),
            "concise_tokens_est": concise_tokens,
            "detailed_tokens_est": detailed_tokens,
            "token_reduction_pct": aci_savings_pct,
        },
        "poka_yoke": {
            "bad_path_rejected_with_example": ("PathError:" in poka_yoke_bad and "Example:" in poka_yoke_bad),
            "good_path_accepted": "Poka-yoke check passed" in poka_yoke_good,
        },
        "deferred_tool_catalog": {
            "eager_tool_count": eager_stats["tool_count"],
            "eager_tokens_est": eager_stats["estimated_tokens"],
            "core_tool_count": deferred_stats["tool_count"],
            "core_tokens_est": deferred_stats["estimated_tokens"],
            "upfront_token_reduction_pct": catalog_savings_pct,
            "search_matches": [m["name"] for m in search_result["matches"]],
        },
        "progressive_disclosure": {
            "model_calls": len(probe.model_calls),
            "wire_system_prompt_chars": wire_system_chars,
            "wire_system_prompt_stable_across_disclosure": system_chars_stable,
            "turn0_visible_tool_count": len(t0_tools),
            "turn1_visible_tool_count": len(t1_tools),
            "turn0_tools": t0_tools,
            "turn1_tools": t1_tools,
            "skill_metadata_visible_turn0": skill_metadata_visible_t0,
            "skill_body_hidden_turn0": skill_body_hidden_t0,
            "memory_loaded_turn0": memory_loaded_t0,
            "deep_audit_scan_hidden_turn0": gated_tool_hidden_t0,
            "deep_audit_scan_disclosed_turn1": gated_tool_disclosed_t1,
            "unused_skill_tool_still_hidden_turn1": other_skill_tool_still_hidden_t1,
            "tool_calls_executed": [tc.tool_name for tc in probe.tool_calls],
        },
        "final_message": str(result["messages"][-1].content),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Lab 1 (ACI + Progressive Skill Disclosure)")
    parser.add_argument("--live", action="store_true", help="Use live LLM via API key env vars")
    parser.add_argument("--model", type=str, default=None, help="Explicit model spec for live mode")
    args = parser.parse_args()
    report = run_lab1(live=args.live, model_spec=args.model)
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
