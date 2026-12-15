"""Tests for live model resolution config, skills assets, and Pi CodeMode reference integrity."""

from __future__ import annotations

import json
import subprocess
import sys

import pytest

from harness_lab.config import MEMORY_FILE, PROJECT_ROOT, REFERENCE_DIR, SKILLS_DIR
from harness_lab.models import build_chat_model, resolve_live_model_spec


def test_live_model_resolution_uses_env_and_errors_cleanly_without_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("HARNESS_LAB_MODEL", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)

    assert resolve_live_model_spec() is None
    with pytest.raises(RuntimeError, match="ANTHROPIC_API_KEY"):
        build_chat_model(live=True)

    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key-not-called")
    assert resolve_live_model_spec() == "anthropic:claude-sonnet-4-6"

    monkeypatch.setenv("HARNESS_LAB_MODEL", "openai:gpt-5.4")
    assert resolve_live_model_spec() == "openai:gpt-5.4"


def test_skills_and_memory_files_and_level3_scripts() -> None:
    assert MEMORY_FILE.exists()
    assert (SKILLS_DIR / "repo-audit" / "SKILL.md").exists()
    assert (SKILLS_DIR / "eval-triage" / "SKILL.md").exists()

    # Execute Level 3 deterministic helper scripts directly
    scan_proc = subprocess.run(
        [sys.executable, str(SKILLS_DIR / "repo-audit" / "scripts" / "scan_metrics.py"), str(PROJECT_ROOT / "src")],
        check=True,
        capture_output=True,
        text=True,
    )
    scan_data = json.loads(scan_proc.stdout)
    assert scan_data["python_files"] >= 10
    assert scan_data["total_lines"] > 0

    pass_proc = subprocess.run(
        [sys.executable, str(SKILLS_DIR / "eval-triage" / "scripts" / "compute_pass_metrics.py"), "4", "3", "3"],
        check=True,
        capture_output=True,
        text=True,
    )
    pass_data = json.loads(pass_proc.stdout)
    assert pass_data["pass_at_k"] == 1.0
    assert pass_data["pass_pow_k"] == 0.4219


def test_pi_codemode_reference_artifacts_present_and_valid_json() -> None:
    assert (REFERENCE_DIR / "README.md").exists()
    assert (REFERENCE_DIR / "codemode-workflow.ts").exists()
    assert (REFERENCE_DIR / "auto-mode-extension.ts").exists()
    mcp_cfg = json.loads((REFERENCE_DIR / "pi-mcp-config.json").read_text(encoding="utf-8"))
    assert mcp_cfg["defaults"]["exposure"] == "codemode"
    assert set(mcp_cfg["servers"].keys()) >= {"github", "sentry", "postgres"}
