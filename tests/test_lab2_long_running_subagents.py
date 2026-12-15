"""Tests for Lab 2: Long-running feature_list.json session relay & isolated subagents."""

from __future__ import annotations

from pathlib import Path

import pytest

from harness_lab.harness.long_running import (
    FeatureItem,
    initialize_long_running_workspace,
    load_session_handoff,
    mark_feature_verified,
)
from labs.lab2_long_running_subagents import run_lab2


def test_long_running_prevents_double_marking_and_unknown_ids(tmp_path: Path) -> None:
    initialize_long_running_workspace(
        tmp_path,
        [
            FeatureItem(
                id="F-01",
                category="core",
                description="First feature",
                verification_step="Check file",
            )
        ],
    )
    handoff = mark_feature_verified(tmp_path, "F-01", verification_note="ok")
    assert handoff.completed_features == 1
    assert handoff.pending_features == 0
    assert handoff.next_feature is None

    with pytest.raises(ValueError, match="already marked passes=True"):
        mark_feature_verified(tmp_path, "F-01", verification_note="duplicate")

    with pytest.raises(ValueError, match="Unknown feature id"):
        mark_feature_verified(tmp_path, "F-999", verification_note="missing")


def test_lab2_session_relay_and_isolated_subagent_compression(tmp_path: Path) -> None:
    report = run_lab2(live=False, workspace_dir=tmp_path)

    relay = report["long_running_relay"]
    assert relay["initial_pending"] == 3
    assert relay["after_session1_completed"] == 1
    assert relay["after_session1_next_feature"] == "F-02"
    assert relay["after_session2_completed"] == 2
    assert relay["after_session2_pending"] == 1
    assert relay["after_session2_next_feature"] == "F-03"
    assert relay["progress_log_entries"] == 3  # Session 0 + Session 1 + Session 2

    # Durable artifacts created across separate sessions exist on disk
    assert (tmp_path / "feature_list.json").exists()
    assert (tmp_path / "claude-progress.txt").exists()
    assert (tmp_path / "init.sh").exists()
    assert (tmp_path / "artifacts" / "f01_serializer.py").exists()
    assert (tmp_path / "artifacts" / "f02_cache_hash.py").exists()

    # Subagent isolation & >99% raw telemetry compression
    sub = report["isolated_subagent"]
    assert sub["parent_tool_calls"] == ["task"]
    assert sub["subagent_tool_calls"] == ["filter_large_telemetry_dataset"]
    assert sub["subagent_isolated_from_parent_tools"] is True
    assert sub["raw_telemetry_bytes"] >= 200_000
    assert sub["payload_compression_pct"] >= 99.0
