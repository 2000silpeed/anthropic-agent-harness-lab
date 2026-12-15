"""Level 3 deterministic helper script for pass@k and pass^k computation."""

from __future__ import annotations

import json
import math
import sys


def compute_metrics(n: int, c: int, k: int) -> dict[str, float]:
    if n < k or k <= 0 or c < 0 or c > n:
        raise ValueError(f"Invalid parameters: n={n}, c={c}, k={k}")
    pass_at_k = 1.0 if n - c < k else 1.0 - (math.comb(n - c, k) / math.comb(n, k))
    pass_pow_k = (c / n) ** k
    return {"pass_at_k": round(pass_at_k, 4), "pass_pow_k": round(pass_pow_k, 4)}


if __name__ == "__main__":
    n_val, c_val, k_val = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    print(json.dumps(compute_metrics(n_val, c_val, k_val)))
