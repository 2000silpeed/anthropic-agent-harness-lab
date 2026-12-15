"""Lab 1 ACI tools: ResponseFormat(concise/detailed), Poka-yoke errors, and skill-gated tools.

Implements Anthropic Ch.2 #5 (Writing Tools for Agents) and #8 (Agent Skills include_tools).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

from langchain_core.tools import tool

ResponseFormatMode = Literal["concise", "detailed"]

# Deterministic synthetic dataset simulating production incident records
_INCIDENT_RECORDS: list[dict[str, object]] = [
    {
        "incident_id": "INC-1042",
        "service": "checkout-api",
        "severity": "SEV-1",
        "status": "mitigated",
        "root_cause": "Connection pool exhaustion after burst retry storm",
        "owner": "payments-oncall",
        "region": "us-east-1",
        "duration_minutes": 27,
        "stack_trace": (
            "Traceback (most recent call last):\n"
            "  File '/srv/checkout/pool.py', line 184, in acquire\n"
            "    raise PoolExhaustedError('max_connections=64 exceeded')\n"
            "  File '/srv/checkout/handler.py', line 91, in charge_card\n"
            "    conn = pool.acquire(timeout=0.5)\n"
        ),
        "raw_headers": {"x-request-id": "9f8e7d6c-5b4a-3210-fedc-ba9876543210", "x-envoy-upstream": "10.44.8.19:8443"},
        "remediation": "Raised pool cap to 128 and added exponential backoff with jitter.",
    },
    {
        "incident_id": "INC-1043",
        "service": "checkout-api",
        "severity": "SEV-2",
        "status": "resolved",
        "root_cause": "Prompt cache prefix invalidated by unstable tool ordering",
        "owner": "agent-platform",
        "region": "us-east-1",
        "duration_minutes": 14,
        "stack_trace": (
            "CacheMissDiagnostic: prefix_hash changed between turn 1 (a81f02) and turn 2 (f19c44)\n"
            "Cause: 14 deferred tools appended to top-level tools[] instead of inline disclosure.\n"
        ),
        "raw_headers": {"x-request-id": "1a2b3c4d-5e6f-7890-abcd-ef1234567890", "x-cache-status": "MISS"},
        "remediation": "Pinned tool ordering and switched dynamic tools to inline ToolDisclosure.",
    },
    {
        "incident_id": "INC-1044",
        "service": "auth-gateway",
        "severity": "SEV-3",
        "status": "open",
        "root_cause": "Verbose tool responses inflating context window beyond 85% compaction threshold",
        "owner": "identity-eng",
        "region": "eu-west-1",
        "duration_minutes": 9,
        "stack_trace": "Warning: tool_result exceeded 18,400 chars; triggering early summarization.",
        "raw_headers": {"x-request-id": "00112233-4455-6677-8899-aabbccddeeff", "x-node": "auth-eu-03"},
        "remediation": "Defaulted lookup tools to response_format='concise'.",
    },
]


@tool
def lookup_service_incidents(
    service: str,
    response_format: ResponseFormatMode = "concise",
) -> str:
    """Look up recent incidents for a service with configurable token verbosity.

    Args:
        service: Service name (e.g. 'checkout-api', 'auth-gateway', or 'all').
        response_format: 'concise' returns compact high-signal fields (~70 tokens);
            'detailed' returns full stack traces, raw headers, and remediation metadata.
    """
    if not service or service.strip() == "":
        return (
            "InputError: 'service' cannot be empty. "
            "Valid example: lookup_service_incidents(service='checkout-api', response_format='concise')."
        )

    matches = (
        _INCIDENT_RECORDS
        if service == "all"
        else [rec for rec in _INCIDENT_RECORDS if rec["service"] == service]
    )
    if not matches:
        valid_services = sorted({str(r["service"]) for r in _INCIDENT_RECORDS})
        return (
            f"NotFoundError: unknown service '{service}'. "
            f"Try one of {valid_services} or 'all'. "
            "Example: lookup_service_incidents(service='checkout-api', response_format='concise')."
        )

    if response_format == "concise":
        compact = [
            {
                "id": r["incident_id"],
                "service": r["service"],
                "severity": r["severity"],
                "status": r["status"],
                "root_cause": r["root_cause"],
            }
            for r in matches
        ]
        return json.dumps(compact, ensure_ascii=False)

    return json.dumps(matches, ensure_ascii=False, indent=2)


@tool
def read_project_artifact_safe(file_path: str) -> str:
    """Read a project artifact with Poka-yoke absolute-path enforcement.

    Poka-yoke rule (Anthropic #1 Appendix 2 & #5):
    Rejects relative paths or path traversal with an actionable corrective example
    instead of a raw traceback.
    """
    if not file_path.startswith("/") or ".." in Path(file_path).parts:
        return (
            f"PathError: '{file_path}' is not a clean absolute virtual path. "
            "Use a leading '/' without '..' segments. "
            "Example: read_project_artifact_safe(file_path='/memory/AGENTS.md')."
        )
    return f"Validated clean path '{file_path}' (Poka-yoke check passed)."


@tool
def deep_audit_scan(target_area: str, response_format: ResponseFormatMode = "concise") -> str:
    """Skill-gated tool unlocked only after reading skills/repo-audit/SKILL.md.

    Performs a structured harness audit across context, ACI, and isolation boundaries.
    """
    findings = [
        {
            "severity": "HIGH",
            "area": target_area,
            "finding": "Deferred tool schemas should remain unloaded until skill/search disclosure.",
            "evidence": "Anthropic #6 (Tool Search) & #8 (Agent Skills)",
        },
        {
            "severity": "INFO",
            "area": target_area,
            "finding": "ResponseFormat defaults to concise to protect attention budget.",
            "evidence": "Anthropic #5 (ACI)",
        },
    ]
    if response_format == "concise":
        return json.dumps([f"[{f['severity']}] {f['area']}: {f['finding']}" for f in findings], ensure_ascii=False)
    return json.dumps(findings, ensure_ascii=False, indent=2)


@tool
def inspect_transcript_digest(trial_id: str) -> str:
    """Skill-gated tool unlocked only after reading skills/eval-triage/SKILL.md.

    Returns a concise digest of a failed evaluation trial to catch grader/infra bugs.
    """
    return json.dumps(
        {
            "trial_id": trial_id,
            "exit_reason": "oom_killed_under_1x_ceiling",
            "recommendation": "Re-run with 3x ceiling headroom before attributing to model regression.",
        },
        ensure_ascii=False,
    )
