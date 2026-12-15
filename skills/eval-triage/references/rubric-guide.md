# Eval Triage Rubric Guide (Level 3 Reference)

Loaded on demand only when triaging failed eval transcripts.

## Failure Taxonomy
1. **Grader Bug**: Valid outcome rejected due to overly rigid path/format check (e.g. CORE-Bench 42% -> 95% after transcript audit).
2. **Infrastructure Noise**: OOM/timeout under tight `1x` ceiling that passes under `3x` headroom.
3. **True Capability Gap**: Deterministic failure in clean, isolated trial with sufficient headroom.
4. **Consistency Gap**: High `pass@k` but low `pass^k` (e.g. `p=0.75` yields `pass^3=0.42`).
