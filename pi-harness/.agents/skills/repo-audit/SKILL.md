---
name: repo-audit
description: Structured harness audit workflow for inspecting context budgets, tool schemas, and safety boundaries. Load only when auditing an agent harness.
---

# Repo Audit Skill

## Step-by-Step Workflow
1. Inspect the active tool list and verify upfront schema token consumption stays under budget.
2. Check whether verbose tools support `response_format: "concise" | "detailed"`.
3. Verify large raw datasets (>20KB) are filtered inside `codemode` or an isolated subagent before reaching the main context.
4. For deep compliance rules, read `references/checklist.md` only when an anomaly is detected.
