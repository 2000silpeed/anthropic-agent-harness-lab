---
name: eval-triage
description: Triage non-deterministic agent evaluation transcripts, separate capability failures from grader/infra noise, and compute pass@k vs pass^k.
license: MIT
metadata:
  include_tools: "inspect_transcript_digest"
---

# Eval Triage Skill

## Purpose
Use this skill when diagnosing flaky evaluation runs, separating model failures from infrastructure headroom noise (`1x` vs `3x` ceiling), or summarizing `pass@k` vs `pass^k` regressions.

## Step-by-Step Workflow
1. Read this `SKILL.md` to unlock the gated `inspect_transcript_digest` tool.
2. Call `inspect_transcript_digest` on the target trial log before trusting aggregate percentages.
3. Cross-check failure categories against `references/rubric-guide.md` (Level 3 reference).
4. Compute exact unbiased `pass@k` and consistency `pass^k` via `scripts/compute_pass_metrics.py`.

## Anti-Patterns to Flag
- Accepting `<3%p` benchmark gains without checking container memory/CPU ceilings.
- Grading intermediate tool sequence instead of final environment state (`state_check`).
