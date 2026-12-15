"""Lab 2: Long-Running feature_list.json Session Relay & Isolated Subagent Context Compression.

Covers Anthropic #2 (Multi-Agent Research System), #3 (Subagent compression), #7 (Programmatic filtering),
and #9 (Effective Harnesses for Long-Running Agents).
Run: `.venv/bin/python -m labs.lab2_long_running_subagents`
"""

from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path
from typing import Any

from deepagents.middleware.subagents import SubAgent
from langchain_core.messages import AIMessage, BaseMessage

from harness_lab.harness.builder import assemble_harness, build_backend
from harness_lab.harness.long_running import (
    FeatureItem,
    initialize_long_running_workspace,
    load_session_handoff,
    mark_feature_verified,
)
from harness_lab.middleware.telemetry_probe import TelemetryProbeMiddleware
from harness_lab.models import ScriptedChatModel, build_chat_model
from harness_lab.tools.codemode_tools import (
    estimate_tokens,
    filter_large_telemetry_dataset,
    generate_synthetic_telemetry_blob,
)


def _build_session_coding_model(feature_id: str, target_file: str, code_line: str) -> ScriptedChatModel:
    """Scripted coding session that reads feature_list.json and writes one scoped feature artifact."""

    def _responder(messages: list[BaseMessage], bound_tools: list[str], call_index: int) -> AIMessage:
        if call_index == 0:
            return AIMessage(
                content=f"Inspecting durable state before implementing {feature_id}.",
                tool_calls=[
                    {
                        "id": f"{feature_id}-read-list",
                        "name": "read_file",
                        "args": {"file_path": "/feature_list.json"},
                    }
                ],
            )
        if call_index == 1:
            return AIMessage(
                content=f"Implementing single scoped feature {feature_id} in {target_file}.",
                tool_calls=[
                    {
                        "id": f"{feature_id}-write-artifact",
                        "name": "write_file",
                        "args": {"file_path": target_file, "content": code_line},
                    }
                ],
            )
        return AIMessage(content=f"Implemented {feature_id} in {target_file} ready for verification.")

    return ScriptedChatModel(model_name=f"lab2-coder-{feature_id}", responder=_responder)


def _build_parent_lead_model() -> ScriptedChatModel:
    def _responder(messages: list[BaseMessage], bound_tools: list[str], call_index: int) -> AIMessage:
        if call_index == 0:
            return AIMessage(
                content="Delegating noisy telemetry scan to isolated log-researcher subagent.",
                tool_calls=[
                    {
                        "id": "lead-delegate-1",
                        "name": "task",
                        "args": {
                            "description": (
                                "Scan checkout-api telemetry for latency >= 1000ms using programmatic "
                                "filtering and return a concise 3-line summary."
                            ),
                            "subagent_type": "log-researcher",
                        },
                    }
                ],
            )
        return AIMessage(
            content="Received compressed anomaly summary from isolated subagent without polluting parent context."
        )

    return ScriptedChatModel(model_name="lab2-lead", responder=_responder)


def _build_subagent_researcher_model() -> ScriptedChatModel:
    def _responder(messages: list[BaseMessage], bound_tools: list[str], call_index: int) -> AIMessage:
        if call_index == 0:
            return AIMessage(
                content="Running programmatic telemetry filter inside isolated subagent window.",
                tool_calls=[
                    {
                        "id": "sub-filter-1",
                        "name": "filter_large_telemetry_dataset",
                        "args": {"service": "checkout-api", "min_latency_ms": 1000},
                    }
                ],
            )
        # Compact high-signal summary returned to parent
        tool_out = str(messages[-1].content)
        parsed = json.loads(tool_out)
        return AIMessage(
            content=(
                f"Subagent Summary: scanned {parsed['raw_records_scanned']} raw events "
                f"({parsed['raw_payload_bytes']} bytes) and isolated {parsed['matched_count']} "
                f"checkout-api high-latency anomalies."
            )
        )

    return ScriptedChatModel(model_name="lab2-subagent", responder=_responder)


def run_lab2(*, live: bool = False, model_spec: str | None = None, workspace_dir: Path | None = None) -> dict[str, Any]:
    temp_ctx = tempfile.TemporaryDirectory(prefix="harness_lab2_") if workspace_dir is None else None
    root = Path(temp_ctx.name) if temp_ctx is not None else workspace_dir
    assert root is not None

    try:
        # Part A: Long-running Initializer -> Session 1 -> Fresh Restart -> Session 2 relay
        features = [
            FeatureItem(
                id="F-01",
                category="aci",
                description="Add concise response serializer for incident reports",
                verification_step="Verify /artifacts/f01_serializer.py exists",
            ),
            FeatureItem(
                id="F-02",
                category="telemetry",
                description="Add prefix hash tracker for prompt cache stability",
                verification_step="Verify /artifacts/f02_cache_hash.py exists",
            ),
            FeatureItem(
                id="F-03",
                category="safety",
                description="Add deny-and-continue circuit breaker counter",
                verification_step="Verify /artifacts/f03_breaker.py exists",
            ),
        ]
        initialize_long_running_workspace(root, features)
        handoff_0 = load_session_handoff(root)

        # Session 1 (fresh agent instance) implements ONLY F-01
        backend_s1 = build_backend("filesystem", root_dir=root)
        agent_s1 = assemble_harness(
            model=build_chat_model(
                live=live,
                model_spec=model_spec,
                scripted_fallback=_build_session_coding_model("F-01", "/artifacts/f01_serializer.py", "CONCISE_DEFAULT = True\n"),
            ),
            backend=backend_s1,
            system_prompt="Long-running coding agent: complete only the single next pending feature.",
            name="lab2-session-1",
        )
        agent_s1.invoke({"messages": [{"role": "user", "content": f"Complete next feature {handoff_0.next_feature.id}."}]})
        assert (root / "artifacts" / "f01_serializer.py").exists()
        handoff_1 = mark_feature_verified(
            root,
            "F-01",
            verification_note="Created artifacts/f01_serializer.py and verified presence",
            verified_by="state_check",
            session_label="Session-1",
        )

        # Session 2 (brand-new agent instance after simulated restart, zero shared memory) picks F-02
        backend_s2 = build_backend("filesystem", root_dir=root)
        agent_s2 = assemble_harness(
            model=build_chat_model(
                live=live,
                model_spec=model_spec,
                scripted_fallback=_build_session_coding_model("F-02", "/artifacts/f02_cache_hash.py", "CACHE_PREFIX_LOCKED = True\n"),
            ),
            backend=backend_s2,
            system_prompt="Long-running coding agent: resume from feature_list.json and complete only 1 feature.",
            name="lab2-session-2",
        )
        agent_s2.invoke({"messages": [{"role": "user", "content": f"Resume and complete {handoff_1.next_feature.id}."}]})
        assert (root / "artifacts" / "f02_cache_hash.py").exists()
        handoff_2 = mark_feature_verified(
            root,
            "F-02",
            verification_note="Created artifacts/f02_cache_hash.py after fresh session resume",
            verified_by="state_check",
            session_label="Session-2",
        )

        # Part B: Isolated Subagent Context Compression (Anthropic #2 & #7)
        parent_probe = TelemetryProbeMiddleware(label="lab2-parent")
        subagent_probe = TelemetryProbeMiddleware(label="lab2-subagent")
        raw_blob_bytes = len(json.dumps(generate_synthetic_telemetry_blob(1200)).encode("utf-8"))

        researcher_subagent: SubAgent = {
            "name": "log-researcher",
            "description": "Isolated researcher that filters >200KB raw telemetry streams and returns concise summaries.",
            "system_prompt": "Filter large telemetry payloads programmatically and return a concise factual summary.",
            "tools": [filter_large_telemetry_dataset],
            "model": build_chat_model(
                live=live,
                model_spec=model_spec,
                scripted_fallback=_build_subagent_researcher_model(),
            ),
            "middleware": [subagent_probe],
        }

        lead_agent = assemble_harness(
            model=build_chat_model(live=live, model_spec=model_spec, scripted_fallback=_build_parent_lead_model()),
            backend=build_backend("state"),
            system_prompt="Lead orchestrator: delegate bulky log inspection to log-researcher.",
            subagents=[researcher_subagent],
            extra_middleware=[parent_probe],
            name="lab2-lead-orchestrator",
        )
        lead_result = lead_agent.invoke(
            {"messages": [{"role": "user", "content": "Find checkout-api latency anomalies without bloating parent context."}]}
        )

        parent_tool_names = [tc.tool_name for tc in parent_probe.tool_calls]
        subagent_tool_names = [tc.tool_name for tc in subagent_probe.tool_calls]
        parent_received_chars = parent_probe.tool_calls[0].result_chars if parent_probe.tool_calls else 0
        compression_pct = round((1.0 - parent_received_chars / raw_blob_bytes) * 100.0, 2)

        return {
            "lab": "Lab 2: Long-Running feature_list.json Relay & Isolated Subagents",
            "mode": "live" if live else "deterministic_scripted",
            "long_running_relay": {
                "initial_pending": handoff_0.pending_features,
                "after_session1_completed": handoff_1.completed_features,
                "after_session1_next_feature": handoff_1.next_feature.id if handoff_1.next_feature else None,
                "after_session2_completed": handoff_2.completed_features,
                "after_session2_pending": handoff_2.pending_features,
                "after_session2_next_feature": handoff_2.next_feature.id if handoff_2.next_feature else None,
                "progress_log_entries": len(handoff_2.recent_progress_lines),
            },
            "isolated_subagent": {
                "parent_tool_calls": parent_tool_names,
                "subagent_tool_calls": subagent_tool_names,
                "subagent_isolated_from_parent_tools": "filter_large_telemetry_dataset" not in parent_tool_names,
                "subagent_isolated_initial_msg_count": (
                    subagent_probe.model_calls[0].message_count if subagent_probe.model_calls else 0
                ),
                "raw_telemetry_bytes": raw_blob_bytes,
                "parent_received_summary_chars": parent_received_chars,
                "parent_received_summary_tokens_est": estimate_tokens("x" * parent_received_chars),
                "payload_compression_pct": compression_pct,
                "final_message": str(lead_result["messages"][-1].content),
            },
        }
    finally:
        if temp_ctx is not None:
            temp_ctx.cleanup()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Lab 2 (Long-Running State + Isolated Subagents)")
    parser.add_argument("--live", action="store_true", help="Use live LLM via API key env vars")
    parser.add_argument("--model", type=str, default=None, help="Explicit model spec for live mode")
    args = parser.parse_args()
    print(json.dumps(run_lab2(live=args.live, model_spec=args.model), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
