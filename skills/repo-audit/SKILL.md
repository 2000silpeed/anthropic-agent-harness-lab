---
name: repo-audit
description: Structured repository audit workflow that inspects architecture, ACI tool quality, and safety boundaries before proposing edits.
license: MIT
metadata:
  include_tools: "deep_audit_scan"
---

# Repo Audit Skill

## Purpose
Use this skill whenever asked to audit an agent harness repository for context efficiency, ACI ergonomics, or security isolation gaps.

## Step-by-Step Workflow
1. Confirm scope and inspect `memory/AGENTS.md` to verify standing project invariants.
2. Once this `SKILL.md` is read, the gated tool `deep_audit_scan` becomes available via `SkillsMiddleware`.
3. Run `deep_audit_scan` in `concise` mode first; escalate to `detailed` only for flagged modules.
4. Consult `references/checklist.md` (Level 3 reference) for severity classification criteria.
5. For deterministic metrics without LLM token overhead, run `scripts/scan_metrics.py`.

## Output Contract
- Report findings grouped by `CRITICAL`, `HIGH`, and `INFO`.
- Cite concrete file paths and quantitative metrics rather than generic advice.
