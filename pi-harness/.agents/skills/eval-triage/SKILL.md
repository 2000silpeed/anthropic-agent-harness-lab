---
name: eval-triage
description: Triage non-deterministic agent evaluation failures, pass@k vs pass^k gaps, and infrastructure OOM noise. Load only when diagnosing eval regressions.
---

# Eval Triage Skill

## Step-by-Step Workflow
1. Separate capability regressions from infrastructure kills (`1x` tight vs `3x` headroom ceiling).
2. Inspect raw transcripts instead of trusting self-reported assistant summaries.
3. Verify positive and negative task balance before accepting a prompt or harness change.
4. Consult `references/rubric-guide.md` when calibrating LLM-as-judge criteria.
