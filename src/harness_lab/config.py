"""Configuration and path helpers for HarnessLab."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

PROJECT_ROOT = Path(__file__).resolve().parents[2]
SKILLS_DIR = PROJECT_ROOT / "skills"
MEMORY_FILE = PROJECT_ROOT / "memory" / "AGENTS.md"
REFERENCE_DIR = PROJECT_ROOT / "reference" / "pi-codemode"

BackendKind = Literal["filesystem", "local_shell", "state"]


@dataclass(frozen=True)
class LabConfig:
    """Runtime settings shared across Lab 1-4."""

    workspace_dir: Path = PROJECT_ROOT
    backend_kind: BackendKind = "filesystem"
    live_model_spec: str | None = None
    max_rubric_iterations: int = 3
    max_consecutive_blocks: int = 3
    max_total_blocks: int = 20

    @classmethod
    def from_env(cls, workspace_dir: Path | None = None) -> LabConfig:
        """Build config from environment variables without requiring API keys."""
        spec = os.environ.get("HARNESS_LAB_MODEL")
        if not spec:
            if os.environ.get("ANTHROPIC_API_KEY"):
                spec = "anthropic:claude-sonnet-4-6"
            elif os.environ.get("OPENAI_API_KEY"):
                spec = "openai:gpt-5.4"
        return cls(
            workspace_dir=workspace_dir or PROJECT_ROOT,
            live_model_spec=spec,
        )

    @property
    def has_live_credentials(self) -> bool:
        return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("OPENAI_API_KEY"))
