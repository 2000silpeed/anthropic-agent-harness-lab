"""Tests for Lab 1: Context engineering, ACI ResponseFormat/Poka-yoke, SKILL.md progressive disclosure."""

from __future__ import annotations

from labs.lab1_context_aci_skills import run_lab1
from harness_lab.tools.concise_tools import lookup_service_incidents, read_project_artifact_safe


def test_aci_concise_reduces_tokens_significantly() -> None:
    concise = lookup_service_incidents.invoke({"service": "all", "response_format": "concise"})
    detailed = lookup_service_incidents.invoke({"service": "all", "response_format": "detailed"})
    assert len(concise) < len(detailed) * 0.45


def test_poka_yoke_rejects_relative_and_traversal_paths_with_example() -> None:
    bad = read_project_artifact_safe.invoke({"file_path": "../secret.env"})
    assert "PathError:" in bad
    assert "Example:" in bad
    good = read_project_artifact_safe.invoke({"file_path": "/memory/AGENTS.md"})
    assert "Poka-yoke check passed" in good


def test_lab1_progressive_skill_and_tool_disclosure_end_to_end() -> None:
    report = run_lab1(live=False)

    # ACI token savings & Poka-yoke
    assert report["aci_response_format"]["token_reduction_pct"] >= 50.0
    assert report["poka_yoke"]["bad_path_rejected_with_example"] is True
    assert report["poka_yoke"]["good_path_accepted"] is True

    # Deferred 36-tool catalog upfront token savings
    assert report["deferred_tool_catalog"]["eager_tool_count"] == 39
    assert report["deferred_tool_catalog"]["core_tool_count"] == 3
    assert report["deferred_tool_catalog"]["upfront_token_reduction_pct"] >= 85.0
    assert any(m.startswith("github_") for m in report["deferred_tool_catalog"]["search_matches"])

    # Real Deep Agents SkillsMiddleware + include_tools + MemoryMiddleware verification
    pd = report["progressive_disclosure"]
    assert pd["skill_metadata_visible_turn0"] is True
    assert pd["skill_body_hidden_turn0"] is True
    assert pd["memory_loaded_turn0"] is True
    assert pd["deep_audit_scan_hidden_turn0"] is True
    assert pd["deep_audit_scan_disclosed_turn1"] is True
    assert pd["unused_skill_tool_still_hidden_turn1"] is True
    assert pd["turn1_visible_tool_count"] == pd["turn0_visible_tool_count"] + 1
    assert "deep_audit_scan" in pd["tool_calls_executed"]
