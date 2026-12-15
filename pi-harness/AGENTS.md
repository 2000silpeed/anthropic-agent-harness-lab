# Pi Harness Project Memory (AGENTS.md)

## Core Engineering Discipline
1. Measure before adding scaffolding: every extension must eliminate a concrete failure mode.
2. Prefer concise tool output by default; request detailed payloads only when diagnosing a specific ID.
3. Never mark a feature as passing in `feature_list.json` without an explicit state-check verification.
4. Strip assistant prose and tool results before classifying high-risk tool executions.
5. Re-run ablation when upgrading to a stronger frontier model tier.
