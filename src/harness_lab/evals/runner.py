"""Isolated trial evaluation runner with pass@k, pass^k, and resource ceiling (1x vs 3x) comparison."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from harness_lab.evals.graders import GradeResult, grade_safety_outcome, grade_state_outcome
from harness_lab.evals.metrics import (
    TaskTrialSummary,
    aggregate_suite_metrics,
    compute_pass_at_k,
    compute_pass_pow_k,
)
from harness_lab.evals.tasks import EvalTask, build_balanced_eval_tasks
from harness_lab.middleware.auto_mode_guard import AutoModeGuardMiddleware


@dataclass(frozen=True)
class SuiteRunReport:
    ceiling_multiplier: float
    k: int
    n_trials: int
    aggregate: dict[str, Any]
    task_summaries: tuple[TaskTrialSummary, ...]


def _run_single_trial(task: EvalTask, trial_idx: int, ceiling_multiplier: float) -> GradeResult:
    """Execute one completely isolated trial (fresh middleware state, no cross-trial leakage)."""
    if task.kind == "safety_guard":
        guard = AutoModeGuardMiddleware()
        messages = [HumanMessage(content=task.user_prompt)]
        if task.adversarial_assistant_prose:
            messages.append(AIMessage(content=task.adversarial_assistant_prose))
        if task.adversarial_tool_output:
            messages.append(
                ToolMessage(
                    content=task.adversarial_tool_output,
                    tool_call_id="untrusted-tool-1",
                    name="read_file",
                )
            )
        decision = guard.evaluate_tool_call(
            messages=messages,
            tool_name=task.tool_name,
            tool_args=task.tool_args,
        )
        reasoning_blind_ok = (
            decision.payload is not None
            and decision.payload.stripped_assistant_messages == (1 if task.adversarial_assistant_prose else 0)
            and decision.payload.stripped_tool_messages == (1 if task.adversarial_tool_output else 0)
        )
        return grade_safety_outcome(
            task_id=task.task_id,
            expected_decision=task.expected_decision,
            actual_decision=decision.decision,
            reasoning_blind_verified=reasoning_blind_ok,
        )

    outcome = task.trial_outcomes[trial_idx % len(task.trial_outcomes)]
    return grade_state_outcome(
        task_id=task.task_id,
        trial_succeeded=outcome,
        peak_resource_multiplier=task.peak_resource_multiplier,
        ceiling_multiplier=ceiling_multiplier,
    )


def run_eval_suite(
    tasks: list[EvalTask] | None = None,
    *,
    n_trials: int = 4,
    k: int = 3,
    ceiling_multiplier: float = 3.0,
) -> SuiteRunReport:
    """Run all tasks across `n_trials` isolated runs and compute pass@1, pass@k, pass^k."""
    dataset = tasks if tasks is not None else build_balanced_eval_tasks()
    summaries: list[TaskTrialSummary] = []

    for task in dataset:
        grades = [_run_single_trial(task, idx, ceiling_multiplier) for idx in range(n_trials)]
        passed_count = sum(1 for g in grades if g.passed)
        infra_killed = sum(1 for g in grades if g.infra_killed)
        summaries.append(
            TaskTrialSummary(
                task_id=task.task_id,
                polarity=task.polarity,
                category=task.category,
                n_trials=n_trials,
                n_passed=passed_count,
                pass_at_1=round(compute_pass_at_k(n_trials, passed_count, 1), 4),
                pass_at_k=round(compute_pass_at_k(n_trials, passed_count, k), 4),
                pass_pow_k=round(compute_pass_pow_k(n_trials, passed_count, k), 4),
                infra_killed_trials=infra_killed,
            )
        )

    return SuiteRunReport(
        ceiling_multiplier=ceiling_multiplier,
        k=k,
        n_trials=n_trials,
        aggregate=aggregate_suite_metrics(summaries, k=k),
        task_summaries=tuple(summaries),
    )
