"""pass@k and pass^k evaluation metrics (Anthropic Ch.3 #12 Demystifying Evals)."""

from __future__ import annotations

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class TaskTrialSummary:
    task_id: str
    polarity: str  # "positive" | "negative"
    category: str
    n_trials: int
    n_passed: int
    pass_at_1: float
    pass_at_k: float
    pass_pow_k: float
    infra_killed_trials: int = 0


def compute_pass_at_k(n: int, c: int, k: int) -> float:
    """Unbiased estimator of pass@k: probability at least 1 of k trials succeeds.

    Formula: 1 - comb(n - c, k) / comb(n, k)
    """
    if k <= 0 or n < k or c < 0 or c > n:
        msg = f"Invalid pass@k parameters: n={n}, c={c}, k={k}"
        raise ValueError(msg)
    if n - c < k:
        return 1.0
    return 1.0 - (math.comb(n - c, k) / math.comb(n, k))


def compute_pass_pow_k(n: int, c: int, k: int) -> float:
    """Consistency metric pass^k: probability ALL k independent trials succeed.

    Anthropic #12: if single-trial success rate p=0.75, pass^3 = 0.75^3 = 0.4219.
    """
    if k <= 0 or n <= 0 or c < 0 or c > n:
        msg = f"Invalid pass^k parameters: n={n}, c={c}, k={k}"
        raise ValueError(msg)
    p = c / n
    return p**k


def aggregate_suite_metrics(summaries: list[TaskTrialSummary], *, k: int) -> dict[str, float | int]:
    """Aggregate pass@1, pass@k, pass^k overall and split by positive/negative polarity."""
    if not summaries:
        return {"task_count": 0, "k": k, "pass_at_1": 0.0, "pass_at_k": 0.0, "pass_pow_k": 0.0}

    def _avg(items: list[TaskTrialSummary], attr: str) -> float:
        return round(sum(getattr(x, attr) for x in items) / len(items), 4)

    pos = [s for s in summaries if s.polarity == "positive"]
    neg = [s for s in summaries if s.polarity == "negative"]
    return {
        "task_count": len(summaries),
        "positive_tasks": len(pos),
        "negative_tasks": len(neg),
        "k": k,
        "pass_at_1": _avg(summaries, "pass_at_1"),
        "pass_at_k": _avg(summaries, "pass_at_k"),
        "pass_pow_k": _avg(summaries, "pass_pow_k"),
        "positive_pass_at_1": _avg(pos, "pass_at_1") if pos else 0.0,
        "negative_pass_at_1": _avg(neg, "pass_at_1") if neg else 0.0,
        "infra_killed_trials": sum(s.infra_killed_trials for s in summaries),
    }
