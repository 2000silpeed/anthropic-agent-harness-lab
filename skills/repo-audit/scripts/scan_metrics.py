"""Level 3 deterministic helper script for the repo-audit skill."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def scan_directory(target: Path) -> dict[str, object]:
    py_files = sorted(target.rglob("*.py"))
    total_lines = 0
    for path in py_files:
        if ".venv" in path.parts or "__pycache__" in path.parts:
            continue
        total_lines += len(path.read_text(encoding="utf-8").splitlines())
    return {
        "target": str(target),
        "python_files": len([p for p in py_files if ".venv" not in p.parts and "__pycache__" not in p.parts]),
        "total_lines": total_lines,
    }


if __name__ == "__main__":
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.cwd()
    print(json.dumps(scan_directory(root), indent=2))
