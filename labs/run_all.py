"""Run Lab 1 through Lab 4 end-to-end and emit a consolidated verification report."""

from __future__ import annotations

import argparse
import json
from typing import Any

from labs.lab1_context_aci_skills import run_lab1
from labs.lab2_long_running_subagents import run_lab2
from labs.lab3_evaluator_ablation import run_lab3
from labs.lab4_safety_and_evals import run_lab4


def run_all_labs(*, live: bool = False, model_spec: str | None = None) -> dict[str, Any]:
    return {
        "lab1": run_lab1(live=live, model_spec=model_spec),
        "lab2": run_lab2(live=live, model_spec=model_spec),
        "lab3": run_lab3(live=live, model_spec=model_spec),
        "lab4": run_lab4(live=live, model_spec=model_spec),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Execute Lab 1-4 verification suite")
    parser.add_argument("--live", action="store_true", help="Use live LLM via API key env vars")
    parser.add_argument("--model", type=str, default=None, help="Explicit model spec for live mode")
    args = parser.parse_args()
    print(json.dumps(run_all_labs(live=args.live, model_spec=args.model), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
