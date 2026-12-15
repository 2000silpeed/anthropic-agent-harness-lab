"""HarnessProfile registration and ablation helpers (Anthropic Ch.3 #10).

Demonstrates Deep Agents' native `HarnessProfile` system:
- `harnesslab:sonnet-full`: heavier scaffolding profile (detailed planning suffix, full tools, GP subagent on).
- `harnesslab:opus-slim`: ablated profile for stronger models (excludes `SummarizationMiddleware`,
  excludes `execute` when shell is unnecessary, disables default GP subagent, minimal suffix).
- Also verifies Deep Agents' `_REQUIRED_MIDDLEWARE` guard (excluding `FilesystemMiddleware` or
  `SubAgentMiddleware` raises `ValueError`).
"""

from __future__ import annotations

from deepagents import GeneralPurposeSubagentProfile, HarnessProfile, register_harness_profile

PROVIDER_NAME = "harnesslab"
SONNET_FULL_MODEL_ID = "sonnet-full"
OPUS_SLIM_MODEL_ID = "opus-slim"

_REGISTERED = False


def ensure_lab_harness_profiles_registered() -> tuple[HarnessProfile, HarnessProfile]:
    """Register the two lab ablation profiles in Deep Agents' global profile registry."""
    global _REGISTERED  # noqa: PLW0603

    sonnet_profile = HarnessProfile(
        system_prompt_suffix=(
            "[PROFILE:sonnet-full] Follow explicit multi-step planning, verify every intermediate "
            "artifact before advancing, and use subagents for long exploratory branches."
        ),
        excluded_tools=frozenset(),
        excluded_middleware=frozenset(),
        general_purpose_subagent=GeneralPurposeSubagentProfile(enabled=True),
    )

    opus_slim_profile = HarnessProfile(
        system_prompt_suffix="[PROFILE:opus-slim] Act concisely; skip redundant sprint scaffolding.",
        excluded_tools=frozenset({"execute", "write_todos"}),
        excluded_middleware=frozenset({"SummarizationMiddleware"}),
        general_purpose_subagent=GeneralPurposeSubagentProfile(enabled=False),
    )

    if not _REGISTERED:
        register_harness_profile(f"{PROVIDER_NAME}:{SONNET_FULL_MODEL_ID}", sonnet_profile)
        register_harness_profile(f"{PROVIDER_NAME}:{OPUS_SLIM_MODEL_ID}", opus_slim_profile)
        _REGISTERED = True

    return sonnet_profile, opus_slim_profile


def verify_required_scaffolding_guard() -> str:
    """Confirm Deep Agents rejects excluding required scaffolding (`FilesystemMiddleware`).

    Matches the 1st-party source constraint noted in docs/03-framework-comparison.md Section 4.1.
    Returns the exact ValueError message raised by `HarnessProfile`.
    """
    try:
        HarnessProfile(excluded_middleware=frozenset({"FilesystemMiddleware"}))
    except ValueError as exc:
        return str(exc)
    msg = "Expected ValueError when excluding required FilesystemMiddleware"
    raise AssertionError(msg)
