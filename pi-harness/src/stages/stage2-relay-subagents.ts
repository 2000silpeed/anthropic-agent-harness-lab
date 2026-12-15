import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineTool, SessionManager } from "@earendil-works/pi-coding-agent";
import Type from "typebox";
import {
  createHarnessSession,
  extractLastAssistantText,
  fauxAssistantMessage,
  fauxToolCall,
  parseLiveCliArgs,
} from "../core/runtime.js";
import { estimateTokens, reductionPct } from "../core/tokens.js";
import { generateSyntheticTelemetryBlob } from "../extensions/aci-tools.js";
import {
  createIsolatedSubagentExtension,
  type SubagentRunTrace,
} from "../extensions/isolated-subagent.js";
import {
  createLongRunningRelayExtension,
  initializeLongRunningWorkspace,
  loadSessionHandoff,
  markFeatureVerified,
} from "../extensions/long-running-relay.js";

export interface Stage2Report {
  stage: string;
  mode: "live" | "deterministic_scripted";
  longRunningRelay: {
    initialPending: number;
    afterSession1Completed: number;
    afterSession1NextFeature: string | null;
    afterSession2Completed: number;
    afterSession2Pending: number;
    afterSession2NextFeature: string | null;
    progressLogEntries: number;
    jsonlSessionFilesPersisted: number;
    relayCheckpointsRecorded: number;
  };
  isolatedSubagent: {
    parentToolsExecuted: string[];
    subagentToolsExecuted: string[];
    subagentIsolatedFromParentTools: boolean;
    subagentInitialMessageCount: number;
    rawTelemetryBytes: number;
    parentReceivedSummaryChars: number;
    parentReceivedSummaryTokensEst: number;
    payloadCompressionPct: number;
    parentUsageRecordedSubagentCost: boolean;
    finalMessage: string;
  };
}

/**
 * Stage 2 — Long-Running Cross-Session Relay (`feature_list.json` + `pi-progress.txt` + JSONL SessionManager)
 * & Context-Isolated Subagent Extension (`delegate_subagent` + `pi.appendUsage`).
 */
export async function runStage2(opts?: {
  live?: boolean;
  modelSpec?: string;
}): Promise<Stage2Report> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-stage2-"));
  const sessionStoreDir = path.join(tmpDir, ".pi-sessions");
  fs.mkdirSync(sessionStoreDir, { recursive: true });

  try {
    // --- Part A: Long-Running Relay across fresh Pi Agent sessions ---
    const handoff0 = initializeLongRunningWorkspace(tmpDir, [
      {
        id: "F-01",
        category: "aci",
        description: "Add concise incident serializer",
        verificationStep: "Verify artifacts/f01_serializer.ts exists",
      },
      {
        id: "F-02",
        category: "telemetry",
        description: "Add prompt cache prefix hash tracker",
        verificationStep: "Verify artifacts/f02_cache_hash.ts exists",
      },
      {
        id: "F-03",
        category: "safety",
        description: "Add deny-and-continue circuit breaker counter",
        verificationStep: "Verify artifacts/f03_breaker.ts exists",
      },
    ]);

    const f01Path = path.join(tmpDir, "artifacts", "f01_serializer.ts");
    const f02Path = path.join(tmpDir, "artifacts", "f02_cache_hash.ts");
    const featureListPath = path.join(tmpDir, "feature_list.json");

    // Session 1: file-backed JSONL SessionManager implements ONLY F-01
    const sm1 = SessionManager.create(tmpDir, sessionStoreDir);
    const s1 = await createHarnessSession({
      cwd: tmpDir,
      label: "stage2-relay-s1",
      live: opts?.live,
      modelSpec: opts?.modelSpec,
      tools: ["read", "write", "edit", "bash"],
      sessionManager: sm1,
      extensionFactories: [{ name: "relay-s1", factory: createLongRunningRelayExtension(tmpDir) }],
      fauxResponses: [
        fauxAssistantMessage([fauxToolCall("read", { path: featureListPath }, { id: "s2-s1-read" })]),
        fauxAssistantMessage([
          fauxToolCall(
            "write",
            { path: f01Path, content: "export const CONCISE_DEFAULT = true;\n" },
            { id: "s2-s1-write" },
          ),
        ]),
        fauxAssistantMessage("Implemented F-01 in artifacts/f01_serializer.ts ready for verification."),
      ],
    });
    let checkpoints = 0;
    try {
      await s1.session.prompt(`Complete next pending feature ${handoff0.nextFeature?.id}.`);
      checkpoints += s1.session.sessionManager
        .getEntries()
        .filter((e) => e.type === "custom" && e.customType === "relay_checkpoint").length;
    } finally {
      s1.dispose();
    }

    if (!fs.existsSync(f01Path)) {
      throw new Error("Stage 2 Session 1 failed to create artifacts/f01_serializer.ts");
    }
    const handoff1 = markFeatureVerified(tmpDir, "F-01", {
      verificationNote: "Verified artifacts/f01_serializer.ts exists",
      verifiedBy: "state_check",
      sessionLabel: "Session-1",
    });

    // Session 2: brand-new SessionManager + AgentSession (zero shared memory) resumes at F-02
    const sm2 = SessionManager.create(tmpDir, sessionStoreDir);
    const s2 = await createHarnessSession({
      cwd: tmpDir,
      label: "stage2-relay-s2",
      live: opts?.live,
      modelSpec: opts?.modelSpec,
      tools: ["read", "write", "edit", "bash"],
      sessionManager: sm2,
      extensionFactories: [{ name: "relay-s2", factory: createLongRunningRelayExtension(tmpDir) }],
      fauxResponses: [
        fauxAssistantMessage([fauxToolCall("read", { path: featureListPath }, { id: "s2-s2-read" })]),
        fauxAssistantMessage([
          fauxToolCall(
            "write",
            { path: f02Path, content: "export const CACHE_PREFIX_LOCKED = true;\n" },
            { id: "s2-s2-write" },
          ),
        ]),
        fauxAssistantMessage("Resumed cleanly and implemented F-02 in artifacts/f02_cache_hash.ts."),
      ],
    });
    try {
      await s2.session.prompt(`Resume from feature_list.json and complete ${handoff1.nextFeature?.id}.`);
      checkpoints += s2.session.sessionManager
        .getEntries()
        .filter((e) => e.type === "custom" && e.customType === "relay_checkpoint").length;
    } finally {
      s2.dispose();
    }

    if (!fs.existsSync(f02Path)) {
      throw new Error("Stage 2 Session 2 failed to create artifacts/f02_cache_hash.ts");
    }
    const handoff2 = markFeatureVerified(tmpDir, "F-02", {
      verificationNote: "Verified artifacts/f02_cache_hash.ts after fresh session resume",
      verifiedBy: "state_check",
      sessionLabel: "Session-2",
    });
    const finalHandoff = loadSessionHandoff(tmpDir);
    const jsonlFiles = fs
      .readdirSync(sessionStoreDir)
      .filter((name) => name.endsWith(".jsonl")).length;

    // --- Part B: Context-Isolated Subagent Extension ---
    const rawBlob = generateSyntheticTelemetryBlob(1200);
    const rawBlobBytes = Buffer.byteLength(JSON.stringify(rawBlob), "utf-8");

    const filterTelemetryTool = defineTool({
      name: "filter_large_telemetry_dataset",
      label: "Filter Telemetry",
      description: "Scan 1,200 raw telemetry events (>260KB) and return only high-latency anomalies.",
      parameters: Type.Object({
        service: Type.String(),
        min_latency_ms: Type.Number(),
      }),
      async execute(_toolCallId, params) {
        const matched = rawBlob.filter(
          (r) => r.service === params.service && r.latency_ms >= params.min_latency_ms,
        );
        const result = {
          rawRecordsScanned: rawBlob.length,
          rawPayloadBytes: rawBlobBytes,
          matchedCount: matched.length,
          anomalies: matched.slice(0, 5).map((m) => ({
            event_id: m.event_id,
            latency_ms: m.latency_ms,
            region: m.region,
          })),
        };
        return { content: [{ type: "text", text: JSON.stringify(result) }], details: result };
      },
    });

    const subagentTraces: SubagentRunTrace[] = [];
    const leadBundle = await createHarnessSession({
      cwd: tmpDir,
      label: "stage2-lead",
      live: opts?.live,
      modelSpec: opts?.modelSpec,
      tools: ["read", "delegate_subagent"],
      extensionFactories: [
        {
          name: "isolated-subagent",
          factory: createIsolatedSubagentExtension({
            cwd: tmpDir,
            live: opts?.live,
            modelSpec: opts?.modelSpec,
            onRunRecorded: (trace) => subagentTraces.push(trace),
            subagents: {
              "log-researcher": {
                name: "log-researcher",
                description: "Filters bulky telemetry payloads in an isolated window.",
                systemPrompt:
                  "You are an isolated log researcher. Filter raw telemetry and return a compact 3-line summary.",
                tools: [filterTelemetryTool],
                fauxResponses: [
                  fauxAssistantMessage([
                    fauxToolCall(
                      "filter_large_telemetry_dataset",
                      { service: "checkout-api", min_latency_ms: 1000 },
                      { id: "sub-filter-1" },
                    ),
                  ]),
                  (ctx) => {
                    const last = ctx.messages[ctx.messages.length - 1];
                    const txt =
                      last && Array.isArray(last.content)
                        ? last.content
                            .filter((b): b is { type: "text"; text: string } => b.type === "text")
                            .map((b) => b.text)
                            .join("")
                        : "{}";
                    const parsed = JSON.parse(txt) as {
                      rawRecordsScanned: number;
                      rawPayloadBytes: number;
                      matchedCount: number;
                    };
                    return fauxAssistantMessage(
                      `Subagent Summary: scanned ${parsed.rawRecordsScanned} raw events (${parsed.rawPayloadBytes} bytes) and isolated ${parsed.matchedCount} checkout-api high-latency anomalies.`,
                    );
                  },
                ],
              },
            },
          }),
        },
      ],
      fauxResponses: [
        fauxAssistantMessage([
          fauxToolCall(
            "delegate_subagent",
            {
              subagent_type: "log-researcher",
              task_boundary: "Scan checkout-api telemetry for latency >= 1000ms and stop after top 5.",
              output_format: "Compact 2-line factual summary with counts only.",
            },
            { id: "lead-delegate-1" },
          ),
        ]),
        fauxAssistantMessage(
          "Received compressed anomaly summary from isolated subagent without polluting parent context.",
        ),
      ],
    });

    let parentSummaryChars = 0;
    let parentUsageRecordedSubagentCost = false;
    let leadFinalMessage = "";
    try {
      await leadBundle.session.prompt(
        "Find checkout-api latency anomalies without bloating parent context.",
      );
      leadFinalMessage = extractLastAssistantText(leadBundle.session);

      for (const msg of leadBundle.session.messages) {
        if (msg.role === "toolResult" && msg.toolName === "delegate_subagent") {
          const text = msg.content
            .filter((b): b is { type: "text"; text: string } => b.type === "text")
            .map((b) => b.text)
            .join("\n");
          parentSummaryChars = text.length;
        }
      }

      parentUsageRecordedSubagentCost = leadBundle.session.sessionManager
        .getEntries()
        .some((e) => e.type === "usage" && e.kind === "subagent");
    } finally {
      leadBundle.dispose();
    }

    const parentTools = leadBundle.telemetry.toolExecutions.map((t) => t.toolName);
    const subTrace = subagentTraces[0];

    return {
      stage: "Stage 2: Long-Running Relay & Context-Isolated Subagent Extension",
      mode: leadBundle.mode,
      longRunningRelay: {
        initialPending: handoff0.pendingFeatures,
        afterSession1Completed: handoff1.completedFeatures,
        afterSession1NextFeature: handoff1.nextFeature?.id ?? null,
        afterSession2Completed: finalHandoff.completedFeatures,
        afterSession2Pending: finalHandoff.pendingFeatures,
        afterSession2NextFeature: finalHandoff.nextFeature?.id ?? null,
        progressLogEntries: handoff2.progressLines.length,
        jsonlSessionFilesPersisted: jsonlFiles,
        relayCheckpointsRecorded: checkpoints,
      },
      isolatedSubagent: {
        parentToolsExecuted: parentTools,
        subagentToolsExecuted: subTrace?.subagentToolCalls ?? [],
        subagentIsolatedFromParentTools: !parentTools.includes("filter_large_telemetry_dataset"),
        subagentInitialMessageCount: subTrace?.initialMessageCount ?? 0,
        rawTelemetryBytes: rawBlobBytes,
        parentReceivedSummaryChars: parentSummaryChars,
        parentReceivedSummaryTokensEst: estimateTokens("x".repeat(parentSummaryChars)),
        payloadCompressionPct: reductionPct(rawBlobBytes, parentSummaryChars),
        parentUsageRecordedSubagentCost,
        finalMessage: leadFinalMessage,
      },
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cli = parseLiveCliArgs();
  const report = await runStage2(cli);
  console.log(JSON.stringify(report, null, 2));
}
