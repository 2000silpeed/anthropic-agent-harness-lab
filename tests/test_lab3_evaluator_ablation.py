"""Tests for Lab 3: Adversarial RubricMiddleware loop, Brain/Hands swap & HarnessProfile ablation."""

from __future__ import annotations

from labs.lab3_evaluator_ablation import run_lab3


def test_lab3_rubric_rejection_retry_and_profile_ablation() -> None:
    report = run_lab3(live=False)

    # Adversarial Evaluator genuinely rejects draft 0, triggers retry, passes draft 1
    ev = report["adversarial_evaluator"]
    assert ev["evaluation_count"] == 2
    assert ev["verdicts_sequence"] == ["needs_revision", "satisfied"]
    assert ev["generator_model_calls"] == 2
    assert ev["final_status"] == "satisfied"
    assert ev["criteria_count_first_pass"] == 2
    assert len(ev["first_pass_failed_criteria"]) == 2
    assert ev["final_pass_all_passed"] is True
    assert "STATE_CHECK_PASSED" in ev["final_message"]
    assert "ISOLATION_VERIFIED" in ev["final_message"]

    # Brain/Hands BackendProtocol swap without changing harness code
    swap = report["brain_hands_swap"]
    assert swap["state_backend_ok"] is True
    assert swap["filesystem_backend_ok"] is True
    assert swap["filesystem_artifact_persisted"] is True

    # Real Deep Agents HarnessProfile ablation (sonnet-full vs opus-slim)
    abl = report["harness_profile_ablation"]
    assert abl["sonnet_full"]["profile_marker_present"] is True
    assert abl["opus_slim"]["profile_marker_present"] is True
    assert abl["sonnet_full"]["has_task_tool"] is True
    assert abl["sonnet_full"]["has_execute_tool"] is True
    assert abl["opus_slim"]["has_task_tool"] is False
    assert abl["opus_slim"]["has_execute_tool"] is False
    assert abl["opus_slim"]["visible_tool_count"] < abl["sonnet_full"]["visible_tool_count"]
    assert "task" in abl["tools_ablated_in_opus_slim"]
    assert "execute" in abl["tools_ablated_in_opus_slim"]
    assert abl["system_prompt_chars_delta"] > 0
    assert abl["required_scaffolding_guard_verified"] is True
