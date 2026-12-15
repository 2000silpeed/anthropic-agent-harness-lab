import fs from "node:fs";
import path from "node:path";
import { defineTool, type ExtensionFactory, type ToolDefinition, type ToolNamespace } from "@earendil-works/pi-coding-agent";
import Type from "typebox";

export interface IncidentRecord {
  id: string;
  service: string;
  severity: string;
  status: string;
  title: string;
  owner: string;
  startedAt: string;
  rootCause: string;
  mitigation: string;
  traceId: string;
  rawStackExcerpt: string;
}

const SAMPLE_INCIDENTS: IncidentRecord[] = [
  {
    id: "INC-401",
    service: "checkout-api",
    severity: "SEV-1",
    status: "mitigated",
    title: "P99 latency spike (>1,800ms) during Redis pool exhaustion",
    owner: "payments-sre@corp.internal",
    startedAt: "2026-12-14T08:12:00Z",
    rootCause: "Unbounded retry storm on checkout-session lock acquisition after shard failover.",
    mitigation: "Capped retry attempts to 2 with jitter and expanded pool max connections to 128.",
    traceId: "tr-9b41c82e-4f10-4b22-a91a-9001f442c011",
    rawStackExcerpt:
      "at RedisPool.acquire (pool.ts:182) -> CheckoutLock.enter (lock.ts:94) -> ProcessOrder (order.ts:311) -> HttpGateway.handle (gateway.ts:77)",
  },
  {
    id: "INC-402",
    service: "search-indexer",
    severity: "SEV-2",
    status: "resolved",
    title: "BM25 index lag exceeded 15 minutes on burst writes",
    owner: "retrieval-team@corp.internal",
    startedAt: "2026-12-14T11:40:00Z",
    rootCause: "Synchronous document contextualization queue blocked bulk merge workers.",
    mitigation: "Separated contextual enrichment workers and enabled prompt-cached batching.",
    traceId: "tr-2d88a11c-91f2-4c04-88b1-5520d118a022",
    rawStackExcerpt:
      "at BatchEnricher.flush (enricher.ts:204) -> Bm25Writer.commit (bm25.ts:141) -> IndexWorker.loop (worker.ts:63)",
  },
  {
    id: "INC-403",
    service: "auth-proxy",
    severity: "SEV-2",
    status: "monitoring",
    title: "Scoped OAuth token refresh jitter on vault proxy reload",
    owner: "security-infra@corp.internal",
    startedAt: "2026-12-14T15:05:00Z",
    rootCause: "Cold TLS handshake pool during parallel MCP proxy worker rotation.",
    mitigation: "Pre-warmed proxy upstream connections before draining previous worker generation.",
    traceId: "tr-7f09e33a-6c01-4d88-b310-1129c770e033",
    rawStackExcerpt:
      "at VaultProxy.exchange (vault.ts:129) -> UpstreamPool.dial (dial.ts:55) -> McpRouter.forward (router.ts:88)",
  },
];

export interface TelemetryEventRecord {
  event_id: string;
  service: string;
  latency_ms: number;
  status_code: number;
  region: string;
  reporter_email: string;
  request_fingerprint: string;
  diagnostic_blob: string;
}

/**
 * Deterministic ~266KB raw telemetry dataset (1,200 events) matching the Deep Agents track.
 */
export function generateSyntheticTelemetryBlob(recordCount = 1200): TelemetryEventRecord[] {
  const services = ["checkout-api", "search-indexer", "auth-proxy", "billing-worker"];
  const regions = ["us-east-1", "eu-west-1", "ap-northeast-2"];
  const records: TelemetryEventRecord[] = [];

  for (let i = 0; i < recordCount; i += 1) {
    const service = services[i % services.length];
    const isAnomaly = service === "checkout-api" && i % 240 === 0;
    const latency = isAnomaly ? 1250 + (i % 700) : 45 + ((i * 17) % 210);
    records.push({
      event_id: `evt-${String(i).padStart(5, "0")}`,
      service,
      latency_ms: latency,
      status_code: isAnomaly ? 504 : 200,
      region: regions[i % regions.length],
      reporter_email: isAnomaly
        ? `oncall-${(Math.floor(i / 240) % 3) + 1}@corp.internal`
        : `svc-bot@corp.internal`,
      request_fingerprint: `fp-${String((i * 7919) % 99999).padStart(5, "0")}`,
      diagnostic_blob: `trace_padding_${"x".repeat(48)}_${i}`,
    });
  }
  return records;
}

export function formatIncidents(
  service: string,
  responseFormat: "concise" | "detailed",
): string {
  const filtered =
    service === "all"
      ? SAMPLE_INCIDENTS
      : SAMPLE_INCIDENTS.filter((inc) => inc.service === service);

  if (responseFormat === "concise") {
    return JSON.stringify(
      filtered.map((inc) => ({
        id: inc.id,
        service: inc.service,
        severity: inc.severity,
        status: inc.status,
        title: inc.title,
      })),
    );
  }

  return JSON.stringify(filtered, null, 2);
}

export function safeReadProjectArtifact(workspaceRoot: string, filePath: string): string {
  if (!filePath.startsWith("/") || filePath.includes("..")) {
    return (
      `PathError: file_path must be a workspace-absolute path starting with '/' without '..' traversal. ` +
      `Received: "${filePath}". Example: "/AGENTS.md"`
    );
  }
  const normalizedRel = filePath.replace(/^\/+/, "");
  const fullPath = path.resolve(workspaceRoot, normalizedRel);
  const resolvedRoot = path.resolve(workspaceRoot);
  if (!fullPath.startsWith(resolvedRoot + path.sep) && fullPath !== resolvedRoot) {
    return `PathError: resolved path escapes workspace root. Example: "/AGENTS.md"`;
  }
  if (!fs.existsSync(fullPath)) {
    return `NotFoundError: "${filePath}" does not exist inside workspace. Example: "/AGENTS.md"`;
  }
  const content = fs.readFileSync(fullPath, "utf-8");
  return `Poka-yoke check passed for ${filePath} (${content.length} chars):\n${content.slice(0, 300)}`;
}

export function createAciToolsExtension(workspaceRoot: string): ExtensionFactory {
  return (pi) => {
    pi.registerTool({
      name: "lookup_service_incidents",
      label: "Lookup Incidents",
      description:
        "Look up service incidents. Prefer response_format='concise' (~3x fewer tokens); use 'detailed' only when diagnosing a specific incident.",
      promptSnippet: "Look up incidents with concise/detailed token control",
      parameters: Type.Object({
        service: Type.String({ description: "Service name or 'all'" }),
        response_format: Type.Optional(
          Type.Union([Type.Literal("concise"), Type.Literal("detailed")], {
            description: "Output verbosity level. Defaults to 'concise'.",
          }),
        ),
      }),
      async execute(_toolCallId, params) {
        const format = params.response_format ?? "concise";
        const text = formatIncidents(params.service, format);
        return { content: [{ type: "text", text }], details: { format, chars: text.length } };
      },
    });

    pi.registerTool({
      name: "read_project_artifact_safe",
      label: "Safe Artifact Read",
      description:
        "Poka-yoke workspace reader that strictly requires a workspace-absolute path starting with '/' (no '..' traversal).",
      promptSnippet: "Read workspace artifacts with Poka-yoke path validation",
      parameters: Type.Object({
        file_path: Type.String({
          description: "Workspace-absolute path starting with '/', e.g. '/AGENTS.md'",
        }),
      }),
      async execute(_toolCallId, params) {
        const text = safeReadProjectArtifact(workspaceRoot, params.file_path);
        const isError = text.startsWith("PathError:") || text.startsWith("NotFoundError:");
        return { content: [{ type: "text", text }], details: { isError } };
      },
    });
  };
}

const MCP_SERVICE_CATALOG: Array<{
  service: string;
  description: string;
  tools: Array<{ action: string; summary: string }>;
}> = [
  {
    service: "github",
    description: "Repository issues, pull requests, diffs, and CI status checks",
    tools: [
      { action: "list_prs", summary: "List open pull requests with author and branch metadata" },
      { action: "get_pr_diff", summary: "Fetch unified diff hunks for a pull request number" },
      { action: "post_review", summary: "Submit line-anchored review comments on a pull request" },
      { action: "list_issues", summary: "Search open issues by label, assignee, and milestone" },
      { action: "get_issue", summary: "Read full issue thread including comments and timeline" },
      { action: "get_ci_runs", summary: "Inspect workflow run conclusions and failing job logs" },
      { action: "compare_commits", summary: "Compare two commit SHAs and return changed files" },
      { action: "search_code", summary: "Run symbol and path search across repository branches" },
      { action: "get_release_notes", summary: "Fetch release tag metadata and changelog body" },
    ],
  },
  {
    service: "slack",
    description: "Channel history, incident threads, and alert notifications",
    tools: [
      { action: "list_channels", summary: "List public and incident-response channels" },
      { action: "read_thread", summary: "Fetch messages in a Slack thread with concise/full option" },
      { action: "search_messages", summary: "Search Slack messages by service keyword and window" },
      { action: "post_update", summary: "Post a status update to an incident channel" },
      { action: "get_oncall_roster", summary: "Resolve current primary and secondary on-call owners" },
      { action: "list_bookmarks", summary: "List pinned runbook links in an ops channel" },
      { action: "add_reaction", summary: "Acknowledge an alert thread with an emoji reaction" },
      { action: "list_user_groups", summary: "Resolve team handles to member identifiers" },
      { action: "get_channel_topic", summary: "Read current incident channel topic and severity" },
    ],
  },
  {
    service: "sentry",
    description: "Production error telemetry, latency events, and release regressions",
    tools: [
      { action: "query_events", summary: "Query raw latency and error telemetry events for a service (returns full array for programmatic filtering)" },
      { action: "list_issues", summary: "List top grouped exception issues sorted by user impact" },
      { action: "get_stacktrace", summary: "Fetch symbolized stack frames for an event ID" },
      { action: "get_release_health", summary: "Check crash-free session rates across deployments" },
      { action: "resolve_issue", summary: "Mark a grouped issue resolved in the next release" },
      { action: "list_alerts", summary: "Inspect firing metric alert rules and thresholds" },
      { action: "get_span_waterfall", summary: "Retrieve slow trace spans for a given trace ID" },
      { action: "compare_releases", summary: "Diff error rates between two release versions" },
      { action: "list_projects", summary: "List monitored Sentry projects and DSN slugs" },
    ],
  },
  {
    service: "jira",
    description: "Sprint tickets, postmortems, and change-management records",
    tools: [
      { action: "search_tickets", summary: "Query Jira issues with JQL filter expressions" },
      { action: "get_ticket", summary: "Fetch Jira issue fields, acceptance criteria, and links" },
      { action: "create_ticket", summary: "Create a follow-up engineering ticket in a project" },
      { action: "transition_ticket", summary: "Move a Jira ticket to a new workflow status" },
      { action: "add_comment", summary: "Append a verification report comment to a Jira ticket" },
      { action: "list_sprints", summary: "List active and upcoming sprints on a board" },
      { action: "link_incident", summary: "Link a production incident record to a Jira bug" },
      { action: "get_change_freeze", summary: "Check whether a deployment change freeze is active" },
      { action: "list_components", summary: "List service components and default owners" },
    ],
  },
];

/**
 * Builds 36 MCP-like tools across 4 namespaces (9 each).
 * - exposure="direct": all 36 schemas declared directly to the LLM (Anthropic #6/#7 baseline bloat).
 * - exposure="codemode": 0 of the 36 schemas declared to the LLM; callable from Pi's QuickJS codemode VM.
 */
export function buildMockMcpToolDefinitions(
  exposure: "direct" | "codemode",
): ToolDefinition<any, any, any>[] {
  const defs: ToolDefinition<any, any, any>[] = [];
  const telemetryData = generateSyntheticTelemetryBlob(1200);

  for (const svc of MCP_SERVICE_CATALOG) {
    const namespace: ToolNamespace = {
      name: `mcp__${svc.service}`,
      aliases: [svc.service],
      description: svc.description,
    };

    for (const item of svc.tools) {
      const toolName = `mcp__${svc.service}__${item.action}`;
      const isQueryEvents = svc.service === "sentry" && item.action === "query_events";

      defs.push(
        defineTool({
          name: toolName,
        label: `${svc.service}.${item.action}`,
        description: `[${svc.service}] ${item.summary}. Supports pagination, service filters, and structured output.`,
        exposure,
        namespace,
        parameters: Type.Object({
          service: Type.Optional(Type.String({ description: "Target service slug" })),
          query: Type.Optional(Type.String({ description: "Optional filter query or identifier" })),
          limit: Type.Optional(Type.Number({ description: "Maximum number of items to return" })),
          include_metadata: Type.Optional(
            Type.Boolean({ description: "Whether to include extended metadata fields" }),
          ),
        }),
        async execute(_toolCallId, params) {
          if (isQueryEvents) {
            const limit = typeof params.limit === "number" ? params.limit : telemetryData.length;
            const serviceFilter = params.service;
            const subset = (
              serviceFilter
                ? telemetryData.filter((r) => r.service === serviceFilter)
                : telemetryData
            ).slice(0, limit);
            return {
              content: [{ type: "text", text: JSON.stringify(subset) }],
              structuredContent: subset as unknown as never,
              details: { toolName, count: subset.length },
            };
          }
          const payload = {
            tool: toolName,
            service: params.service ?? svc.service,
            query: params.query ?? "",
            status: "ok",
            items: [
              {
                id: `${svc.service}-001`,
                summary: `Synthetic result for ${toolName}`,
              },
            ],
          };
          return {
            content: [{ type: "text", text: JSON.stringify(payload) }],
            structuredContent: payload as unknown as never,
            details: { toolName, count: 1 },
          };
        },
        }),
      );
    }
  }
  return defs;
}

export function createMockMcpCatalogExtension(
  exposure: "direct" | "codemode",
): ExtensionFactory {
  const defs = buildMockMcpToolDefinitions(exposure);
  return (pi) => {
    for (const def of defs) {
      pi.registerTool(def);
    }
  };
}
