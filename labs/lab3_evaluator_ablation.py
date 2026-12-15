"""Lab 3: Adversarial Evaluator Loop (RubricMiddleware), Brain/Hands Swap & HarnessProfile Ablation.

Covers Anthropic #10 (Harness Design: Generator-Evaluator separation & model-generation ablation)
and #11 (Managed Agents: Brain-Hands-Session separation).
Run: `.venv/bin/python -m labs.lab3_evaluator_ablation`
"""

from __future__ import annotations

import argparse
import json
import tempfile
from pathlib import Path
from typing import Any

from deepagents.middleware.rubric import RubricEvaluation
from langchain_core.messages import AIMessage, BaseMessage

from harness_lab.harness.builder import assemble_harness, build_backend
from harness_lab.harness.evaluator import build_rubric_middleware, build_scripted_grader_model
from harness_lab.harness.profiles import (
    OPUS_SLIM_MODEL_ID,
    PROVIDER_NAME,
    SONNET_FULL_MODEL_ID,
    ensure_lab_harness_profiles_registered,
    verify_required_scaffolding_guard,
)
from harness_lab.middleware.telemetry_probe import TelemetryProbeMiddleware
from harness_lab.models import ScriptedChatModel, build_chat_model


def _build_generator_model() -> ScriptedChatModel:
    """Draft 0 omits concrete verification markers; Draft 1 responds to grader feedback and fixes all gaps."""

    def _responder(messages: list[BaseMessage], bound_tools: list[str], call_index: int) -> AIMessage:
        joined = "\n".join(str(m.content) for m in messages)
        if "Grader feedback:" not in joined:
            return AIMessage(
                content=(
                    "Initial Draft: I implemented the patch and everything looks great! "
                    "(No test output or isolation check included yet.)"
                )
            )
        return AIMessage(
            content=(
                "Revised Submission addressing grader feedback:\n"
                "- Ran end-to-end verification: STATE_CHECK_PASSED (24/24 green).\n"
                "- Confirmed container boundary: ISOLATION_VERIFIED (no host secrets mounted)."
            )
        )

    return ScriptedChatModel(model_name="lab3-generator", responder=_responder)


def run_lab3(*, live: bool = False, model_spec: str | None = None) -> dict[str, Any]:
    # 1. Adversarial Evaluator Loop via Deep Agents' native RubricMiddleware
    evaluations: list[RubricEvaluation] = []
    required_markers = {
        "Includes concrete state-check verification proof": "STATE_CHECK_PASSED",
        "Confirms execution boundary isolation": "ISOLATION_VERIFIED",
    }
    grader_model = build_chat_model(
        live=live,
        model_spec=model_spec,
        scripted_fallback=build_scripted_grader_model(required_markers=required_markers),
    )
    rubric_mw = build_rubric_middleware(
        grader_model=grader_model,
        max_iterations=3,
        on_evaluation=evaluations.append,
    )
    gen_probe = TelemetryProbeMiddleware(label="lab3-generator")

    eval_agent = assemble_harness(
        model=build_chat_model(live=live, model_spec=model_spec, scripted_fallback=_build_generator_model()),
        backend=build_backend("state"),
        system_prompt="Produce a verified patch report satisfying all rubric criteria.",
        extra_middleware=[rubric_mw, gen_probe],
        name="lab3-generator-evaluator",
    )

    rubric_text = (
        "1. Includes concrete state-check verification proof (must show STATE_CHECK_PASSED).\n"
        "2. Confirms execution boundary isolation (must show ISOLATION_VERIFIED)."
    )
    rubric_result = eval_agent.invoke(
        {
            "messages": [{"role": "user", "content": "Deliver the final verification report for the patch."}],
            "rubric": rubric_text,
        }
    )

    # 2. Brain/Hands Backend Swap (StateBackend vs FilesystemBackend with identical harness assembly)
    backend_swap_results: dict[str, bool] = {}
    with tempfile.TemporaryDirectory(prefix="harness_lab3_swap_") as tmp_dir:
        for backend_kind in ("state", "filesystem"):
            swap_model = ScriptedChatModel(
                model_name=f"swap-{backend_kind}",
                responses=[
                    AIMessage(
                        content="Writing artifact via abstract BackendProtocol.",
                        tool_calls=[
                            {
                                "id": f"swap-write-{backend_kind}",
                                "name": "write_file",
                                "args": {"file_path": "/handoff.txt", "content": f"ok:{backend_kind}"},
                            }
                        ],
                    ),
                    AIMessage(content=f"Completed write on {backend_kind} backend."),
                ],
            )
            swap_agent = assemble_harness(
                model=swap_model,
                backend=build_backend(backend_kind, root_dir=Path(tmp_dir)),
                name=f"lab3-swap-{backend_kind}",
            )
            out = swap_agent.invoke({"messages": [{"role": "user", "content": "Write /handoff.txt"}]})
            backend_swap_results[backend_kind] = f"Completed write on {backend_kind}" in str(out["messages"][-1].content)
        fs_persisted = (Path(tmp_dir) / "handoff.txt").read_text(encoding="utf-8") == "ok:filesystem"

    # 3. HarnessProfile Ablation (harnesslab:sonnet-full vs harnesslab:opus-slim)
    ensure_lab_harness_profiles_registered()
    scaffolding_guard_error = verify_required_scaffolding_guard()

    ablation_metrics: dict[str, dict[str, Any]] = {}
    with tempfile.TemporaryDirectory(prefix="harness_lab3_ablation_") as ablation_tmp:
        for model_id in (SONNET_FULL_MODEL_ID, OPUS_SLIM_MODEL_ID):
            probe = TelemetryProbeMiddleware(label=f"ablation-{model_id}")
            profile_model = ScriptedChatModel(
                model_name=model_id,
                provider_name=PROVIDER_NAME,
                responses=[AIMessage(content=f"Ablation run complete for {model_id}.")],
            )
            agent = assemble_harness(
                model=profile_model,
                backend=build_backend("local_shell", root_dir=Path(ablation_tmp)),
                system_prompt="Base task prompt.",
                extra_middleware=[probe],
                name=f"ablation-{model_id}",
            )
            agent.invoke({"messages": [{"role": "user", "content": "Confirm active profile configuration."}]})
            # Inspect post-tail wire call so `_ToolExclusionMiddleware` exclusions are visible
            wire = profile_model.call_log[0]
            ablation_metrics[model_id] = {
                "visible_tool_count": len(wire.bound_tool_names),
                "visible_tools": wire.bound_tool_names,
                "has_task_tool": "task" in wire.bound_tool_names,
                "has_execute_tool": "execute" in wire.bound_tool_names,
                "system_prompt_chars": wire.system_chars,
                "profile_marker_present": f"[PROFILE:{model_id}]" in wire.system_prompt_text,
            }

    tools_removed_in_slim = sorted(
        set(ablation_metrics[SONNET_FULL_MODEL_ID]["visible_tools"])
        - set(ablation_metrics[OPUS_SLIM_MODEL_ID]["visible_tools"])
    )

    return {
        "lab": "Lab 3: Adversarial RubricMiddleware Evaluator & HarnessProfile Ablation",
        "mode": "live" if live else "deterministic_scripted",
        "adversarial_evaluator": {
            "evaluation_count": len(evaluations),
            "verdicts_sequence": [e["result"] for e in evaluations],
            "generator_model_calls": len(gen_probe.model_calls),
            "final_status": rubric_result.get("_rubric_status") or (evaluations[-1]["result"] if evaluations else None),
            "criteria_count_first_pass": len(evaluations[0]["criteria"]) if evaluations else 0,
            "first_pass_failed_criteria": (
                [c["name"] for c in evaluations[0]["criteria"] if not c["passed"]] if evaluations else []
            ),
            "final_pass_all_passed": (
                all(c["passed"] for c in evaluations[-1]["criteria"]) if evaluations else False
            ),
            "final_message": str(rubric_result["messages"][-1].content),
        },
        "brain_hands_swap": {
            "state_backend_ok": backend_swap_results["state"],
            "filesystem_backend_ok": backend_swap_results["filesystem"],
            "filesystem_artifact_persisted": fs_persisted,
        },
        "harness_profile_ablation": {
            "sonnet_full": ablation_metrics[SONNET_FULL_MODEL_ID],
            "opus_slim": ablation_metrics[OPUS_SLIM_MODEL_ID],
            "tools_ablated_in_opus_slim": tools_removed_in_slim,
            "system_prompt_chars_delta": (
                ablation_metrics[SONNET_FULL_MODEL_ID]["system_prompt_chars"]
                - ablation_metrics[OPUS_SLIM_MODEL_ID]["system_prompt_chars"]
            ),
            "required_scaffolding_guard_verified": "required scaffolding cannot be excluded" in scaffolding_guard_error,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Lab 3 (RubricMiddleware + HarnessProfile Ablation)")
    parser.add_argument("--live", action="store_true", help="Use live LLM via API key env vars")
    parser.add_argument("--model", type=str, default=None, help="Explicit model spec for live mode")
    args = parser.parse_args()
    print(json.dumps(run_lab3(live=args.live, model_spec=args.model), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
