# Repo Audit Level 3 Reference Checklist

- Prompt Cache Stability: initial system prompt hash must not mutate mid-conversation when skills are read.
- Poka-yoke Paths: reject relative or traversal paths (`..`) with an actionable example.
- PII Hygiene: email addresses and credentials must be tokenized inside the sandbox before returning stdout.
