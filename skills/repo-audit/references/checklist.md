# Repo Audit Checklist (Level 3 Reference)

Loaded on demand only when classifying audit findings from `repo-audit/SKILL.md`.

## Severity Criteria
- **CRITICAL**: Missing filesystem or network isolation boundary, credential exposure inside execution container, or unguarded destructive shell command.
- **HIGH**: Unbounded tool output (>2,000 tokens without `concise` option), tool definition bloat (>10K tokens loaded upfront), or self-evaluated completion without independent verifier.
- **INFO**: Missing `input_examples` on complex tools or undocumented resource ceiling parameters.
