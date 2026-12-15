"""Deferred tool catalog and programmatic data filtering helpers.

Demonstrates Anthropic Ch.2 #6 (Tool Search / defer_loading) & #7 (Programmatic filtering):
- Measures upfront tool definition tokens when 36 tools are loaded eagerly vs 4 core tools + search.
- Filters a large raw payload (200KB+) inside Python execution so only a compact summary enters context.
"""

from __future__ import annotations

import json
import math
from typing import Any

from langchain_core.tools import BaseTool, StructuredTool, tool
from langchain_core.utils.function_calling import convert_to_openai_tool

from deepagents.middleware._tool_disclosure import DEFER_LOADING


def estimate_tokens(text: str) -> int:
    """Deterministic ~4 chars/token approximation for offline token-budget comparisons."""
    if not text:
        return 0
    return math.ceil(len(text) / 4)


_DOMAINS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("github", ("list_prs", "get_diff", "create_review", "list_issues", "search_code", "get_workflow_runs")),
    ("jira", ("search_tickets", "get_ticket", "update_status", "add_comment", "list_sprints", "get_epic")),
    ("slack", ("list_channels", "read_thread", "post_summary", "search_messages", "get_user", "list_pins")),
    ("sentry", ("list_errors", "get_stacktrace", "resolve_issue", "get_release_health", "query_events", "list_alerts")),
    ("postgres", ("describe_table", "explain_query", "list_indexes", "sample_rows", "check_locks", "table_bloat")),
    ("k8s", ("list_pods", "get_pod_logs", "describe_deploy", "list_events", "check_hpa", "get_quotas")),
)


def build_deferred_tool_catalog() -> list[BaseTool]:
    """Generate 36 realistic domain tools tagged with `extras={DEFER_LOADING: True}`."""
    catalog: list[BaseTool] = []
    for domain, actions in _DOMAINS:
        for action in actions:
            tool_name = f"{domain}_{action}"

            def _make_fn(d: str, a: str):
                def _fn(query: str, limit: int = 10, include_metadata: bool = False) -> str:
                    return json.dumps({"domain": d, "action": a, "query": query, "limit": limit, "meta": include_metadata})

                return _fn

            description = (
                f"Execute {domain}.{action} against the {domain} production integration. "
                f"Accepts structured query filters, result pagination limit (1-100), and optional "
                f"extended audit metadata fields for compliance tracing and diagnostics."
            )
            st = StructuredTool.from_function(
                func=_make_fn(domain, action),
                name=tool_name,
                description=description,
                extras={DEFER_LOADING: True},
            )
            catalog.append(st)
    return catalog


def measure_tool_catalog_tokens(tools: list[BaseTool]) -> dict[str, int]:
    """Measure serialized JSON schema size (chars & estimated tokens) for a tool list."""
    schemas = [convert_to_openai_tool(t) for t in tools]
    serialized = json.dumps(schemas, ensure_ascii=False)
    return {
        "tool_count": len(tools),
        "schema_chars": len(serialized),
        "estimated_tokens": estimate_tokens(serialized),
    }


@tool
def search_deferred_tools(query: str, max_results: int = 5) -> str:
    """Search the 36-tool deferred catalog by keyword and return matching tool names + 1-line summaries."""
    terms = [t.lower() for t in query.split() if t.strip()]
    catalog = build_deferred_tool_catalog()
    scored: list[tuple[int, BaseTool]] = []
    for item in catalog:
        haystack = f"{item.name} {item.description}".lower()
        score = sum(1 for term in terms if term in haystack)
        if score > 0:
            scored.append((score, item))
    scored.sort(key=lambda pair: (-pair[0], pair[1].name))
    top = [{"name": t.name, "summary": t.description[:90]} for _, t in scored[:max_results]]
    return json.dumps({"query": query, "matches": top, "total_catalog_size": len(catalog)}, ensure_ascii=False)


def generate_synthetic_telemetry_blob(record_count: int = 1200) -> list[dict[str, Any]]:
    """Build a >200KB raw event dataset simulating noisy MCP tool output."""
    events: list[dict[str, Any]] = []
    for i in range(record_count):
        is_error = (i % 75 == 0)
        events.append(
            {
                "event_id": f"evt-{i:05d}",
                "service": "checkout-api" if i % 3 == 0 else ("auth-gateway" if i % 3 == 1 else "search-index"),
                "level": "ERROR" if is_error else "INFO",
                "latency_ms": 1450 + (i % 200) if is_error else 42 + (i % 35),
                "trace_blob": f"span_payload_{i:05d}_" + ("x" * 96),
            }
        )
    return events


@tool
def filter_large_telemetry_dataset(service: str = "checkout-api", min_latency_ms: int = 1000) -> str:
    """Programmatically filter a >200KB telemetry stream in code and return only a <1KB summary.

    Demonstrates Anthropic #6 (PTC) & #7 (Code Execution): raw records stay outside LLM context.
    """
    raw_events = generate_synthetic_telemetry_blob(record_count=1200)
    raw_bytes = len(json.dumps(raw_events).encode("utf-8"))
    matched = [
        {
            "event_id": e["event_id"],
            "service": e["service"],
            "latency_ms": e["latency_ms"],
        }
        for e in raw_events
        if e["service"] == service and int(e["latency_ms"]) >= min_latency_ms
    ]
    summary = {
        "raw_records_scanned": len(raw_events),
        "raw_payload_bytes": raw_bytes,
        "matched_count": len(matched),
        "top_anomalies": matched[:5],
    }
    return json.dumps(summary, ensure_ascii=False)
