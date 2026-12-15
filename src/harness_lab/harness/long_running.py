"""Long-running multi-session harness state management (Anthropic Ch.3 #9).

Implements the Initializer -> Coding session relay pattern:
- `feature_list.json`: structured JSON checklist (harder for agents to corrupt than Markdown)
- `claude-progress.txt`: append-only concise handoff log
- `init.sh`: deterministic smoke-check script
- Single-feature-per-session invariant to prevent premature one-shotting
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path


@dataclass
class FeatureItem:
    id: str
    category: str
    description: str
    verification_step: str
    passes: bool = False
    verified_by: str | None = None


@dataclass(frozen=True)
class SessionHandoff:
    session_number: int
    total_features: int
    completed_features: int
    pending_features: int
    next_feature: FeatureItem | None
    recent_progress_lines: tuple[str, ...]


FEATURE_LIST_FILENAME = "feature_list.json"
PROGRESS_LOG_FILENAME = "claude-progress.txt"
INIT_SCRIPT_FILENAME = "init.sh"


def initialize_long_running_workspace(
    workspace_dir: Path,
    features: list[FeatureItem],
    *,
    smoke_command: str = "echo 'smoke-check: OK'",
) -> dict[str, Path]:
    """Initializer phase: scaffold external durable state artifacts with all features `passes: false`."""
    workspace_dir.mkdir(parents=True, exist_ok=True)
    feature_path = workspace_dir / FEATURE_LIST_FILENAME
    progress_path = workspace_dir / PROGRESS_LOG_FILENAME
    init_path = workspace_dir / INIT_SCRIPT_FILENAME

    normalized = [
        FeatureItem(
            id=f.id,
            category=f.category,
            description=f.description,
            verification_step=f.verification_step,
            passes=False,
            verified_by=None,
        )
        for f in features
    ]
    feature_path.write_text(
        json.dumps({"features": [asdict(f) for f in normalized]}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    stamp = datetime.now(tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    progress_path.write_text(
        f"[{stamp}] SESSION 0 (Initializer): created {len(normalized)} pending features in {FEATURE_LIST_FILENAME}.\n",
        encoding="utf-8",
    )

    init_path.write_text(
        f"#!/usr/bin/env bash\nset -euo pipefail\n{smoke_command}\n",
        encoding="utf-8",
    )
    init_path.chmod(0o755)
    return {
        "feature_list": feature_path,
        "progress_log": progress_path,
        "init_script": init_path,
    }


def read_feature_list(workspace_dir: Path) -> list[FeatureItem]:
    feature_path = workspace_dir / FEATURE_LIST_FILENAME
    raw = json.loads(feature_path.read_text(encoding="utf-8"))
    return [FeatureItem(**entry) for entry in raw["features"]]


def load_session_handoff(workspace_dir: Path) -> SessionHandoff:
    """Coding session startup routine: read durable artifacts and pick ONLY 1 pending feature."""
    features = read_feature_list(workspace_dir)
    progress_path = workspace_dir / PROGRESS_LOG_FILENAME
    lines = [ln for ln in progress_path.read_text(encoding="utf-8").splitlines() if ln.strip()]

    completed = [f for f in features if f.passes]
    pending = [f for f in features if not f.passes]
    return SessionHandoff(
        session_number=len(lines),
        total_features=len(features),
        completed_features=len(completed),
        pending_features=len(pending),
        next_feature=pending[0] if pending else None,
        recent_progress_lines=tuple(lines[-5:]),
    )


def mark_feature_verified(
    workspace_dir: Path,
    feature_id: str,
    *,
    verification_note: str,
    verified_by: str = "e2e-check",
    session_label: str = "Coding",
) -> SessionHandoff:
    """Mark exactly one verified feature as `passes: true` and append a clean progress entry.

    Raises ValueError if the feature does not exist or is already passing (prevents silent drift).
    """
    features = read_feature_list(workspace_dir)
    found = False
    for item in features:
        if item.id == feature_id:
            if item.passes:
                msg = f"Feature '{feature_id}' is already marked passes=True."
                raise ValueError(msg)
            item.passes = True
            item.verified_by = verified_by
            found = True
            break
    if not found:
        msg = f"Unknown feature id '{feature_id}' in {FEATURE_LIST_FILENAME}."
        raise ValueError(msg)

    feature_path = workspace_dir / FEATURE_LIST_FILENAME
    feature_path.write_text(
        json.dumps({"features": [asdict(f) for f in features]}, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    progress_path = workspace_dir / PROGRESS_LOG_FILENAME
    stamp = datetime.now(tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    existing_lines = [ln for ln in progress_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    session_idx = len(existing_lines)
    with progress_path.open("a", encoding="utf-8") as fh:
        fh.write(
            f"[{stamp}] SESSION {session_idx} ({session_label}): completed {feature_id} "
            f"[{verified_by}] - {verification_note}\n"
        )

    return load_session_handoff(workspace_dir)
