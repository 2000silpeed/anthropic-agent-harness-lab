import path from "node:path";
import { pathToFileURL } from "node:url";
import { toCodemodeIdentifier } from "@earendil-works/pi-codemode";
import { createCodemodeExtension } from "@earendil-works/pi-coding-agent";
import {
  createHarnessSession,
  extractLastAssistantText,
  fauxAssistantMessage,
  fauxToolCall,
  parseLiveCliArgs,
  PI_HARNESS_ROOT,
} from "../core/runtime.js";
import { estimateTokens, reductionPct } from "../core/tokens.js";
import {
  createAciToolsExtension,
  createMockMcpCatalogExtension,
  formatIncidents,
  generateSyntheticTelemetryBlob,
  safeReadProjectArtifact,
} from "../extensions/aci-tools.js";

export interface Stage1Report {
  stage: string;
  mode: "live" | "deterministic_scripted";
  aciResponseFormat: {
    conciseChars: number;
    detailedChars: number;
    conciseTokensEst: number;
    detailedTokensEst: number;
    tokenReductionPct: number;
  };
  pokaYoke: {
    badPathRejectedWithExample: boolean;
    goodPathAccepted: boolean;
  };
  progressiveSkillDisclosure: {
    skillsDirLoaded: string;
    turn0SystemPromptChars: number;
    turn0InitialPrefixStableAcrossTurns: boolean;
    skillMetadataVisibleTurn0: boolean;
    skillBodyHiddenTurn0: boolean;
    level3ChecklistHiddenTurn0: boolean;
    agentsMemoryLoadedTurn0: boolean;
    skillReadOnDemandExecuted: boolean;
  };
  mcpCodemodeQuickJs: {
    directDeclaredToolCount: number;
    directSchemaTokensEst: number;
    codemodeDeclaredToolCount: number;
    codemodeSchemaTokensEst: number;
    upfrontToolSchemaReductionPct: number;
    rawTelemetryBytes: number;
    codemodeReturnedStdoutChars: number;
    codemodePayloadReductionPct: number;
    quickJsSearchMatches: number;
    quickJsAnomaliesReturned: number;
    quickJsPiiTokensRedacted: number;
    codemodeStoreEntryPersisted: boolean;
    codemodeExecutedWithoutError: boolean;
    finalMessage: string;
  };
}

/**
 * Stage 1 — ACI (`concise`/`detailed` + Poka-yoke), `SKILL.md` Progressive Disclosure,
 * and REAL `@earendil-works/pi-codemode` (`quickjs-wasi` WebAssembly sandbox) over 36 MCP tools.
 */
export async function runStage1(opts?: {
  live?: boolean;
  modelSpec?: string;
}): Promise<Stage1Report> {
  // 1. ACI concise vs detailed + Poka-yoke
  const conciseOut = formatIncidents("all", "concise");
  const detailedOut = formatIncidents("all", "detailed");
  const conciseTok = estimateTokens(conciseOut);
  const detailedTok = estimateTokens(detailedOut);
  const pokaBad = safeReadProjectArtifact(PI_HARNESS_ROOT, "../etc/passwd");
  const pokaGood = safeReadProjectArtifact(PI_HARNESS_ROOT, "/AGENTS.md");

  // 2. Measure eager direct declaration (36 MCP tools declared directly + 4 core tools = 40 tools)
  const directBundle = await createHarnessSession({
    cwd: PI_HARNESS_ROOT,
    label: "stage1-direct-mcp",
    live: opts?.live,
    modelSpec: opts?.modelSpec,
    tools: [
      "read",
      "bash",
      "edit",
      "write",
      "lookup_service_incidents",
      "read_project_artifact_safe",
      "mcp__*",
    ],
    extensionFactories: [
      { name: "aci-tools", factory: createAciToolsExtension(PI_HARNESS_ROOT) },
      { name: "mcp-direct-36", factory: createMockMcpCatalogExtension("direct") },
    ],
    fauxResponses: [fauxAssistantMessage("Direct MCP schema measurement complete.")],
  });
  try {
    await directBundle.session.prompt("List tools.");
  } finally {
    directBundle.dispose();
  }
  const directSnap = directBundle.telemetry.turns[0];

  // 3. Stage 1 full run: Skills (.agents/skills/) + AGENTS.md + ACI tools + REAL QuickJS Codemode
  const skillsDir = path.join(PI_HARNESS_ROOT, ".agents", "skills");
  const repoAuditSkillPath = path.join(skillsDir, "repo-audit", "SKILL.md");
  const queryEventsIdent = toCodemodeIdentifier("mcp__sentry__query_events");

  const quickJsScript = [
    `const found = await searchTools("sentry latency events");`,
    `const rawRes = await tools.${queryEventsIdent}({ service: "checkout-api", limit: 1200 });`,
    `const events = typeof rawRes === "string" ? JSON.parse(rawRes) : rawRes;`,
    `const piiMap = new Map();`,
    `const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/g;`,
    `const redact = (s) => String(s).replace(emailRe, (m) => {`,
    `  if (!piiMap.has(m)) piiMap.set(m, "[EMAIL_" + (piiMap.size + 1) + "]");`,
    `  return piiMap.get(m);`,
    `});`,
    `const anomalies = events.filter((e) => e.latency_ms >= 1000).slice(0, 5).map((e) => ({`,
    `  event_id: e.event_id,`,
    `  latency_ms: e.latency_ms,`,
    `  reporter: redact(e.reporter_email),`,
    `}));`,
    `const digest = {`,
    `  searchMatches: Array.isArray(found) ? found.length : (found?.tools?.length ?? 1),`,
    `  scanned: events.length,`,
    `  anomaliesReturned: anomalies.length,`,
    `  piiTokensRedacted: piiMap.size,`,
    `  topAnomalies: anomalies,`,
    `};`,
    `store("checkout_high_latency_digest", digest);`,
    `return digest;`,
  ].join("\n");

  const stage1Bundle = await createHarnessSession({
    cwd: PI_HARNESS_ROOT,
    label: "stage1-codemode-skills",
    live: opts?.live,
    modelSpec: opts?.modelSpec,
    tools: [
      "read",
      "bash",
      "edit",
      "write",
      "codemode",
      "lookup_service_incidents",
      "read_project_artifact_safe",
    ],
    noSkills: false,
    noContextFiles: false,
    additionalSkillPaths: [skillsDir],
    extensionFactories: [
      { name: "aci-tools", factory: createAciToolsExtension(PI_HARNESS_ROOT) },
      { name: "mcp-codemode-36", factory: createMockMcpCatalogExtension("codemode") },
      {
        name: "pi-codemode",
        factory: createCodemodeExtension({ mode: "on", models: false }),
      },
    ],
    fauxResponses: [
      // Turn 0: Load repo-audit SKILL.md on demand (Level 2 progressive disclosure)
      fauxAssistantMessage([
        fauxToolCall("read", { path: repoAuditSkillPath }, { id: "s1-read-skill" }),
      ]),
      // Turn 1: Execute QuickJS codemode script to query, filter, redact PII, and store digest
      fauxAssistantMessage([
        fauxToolCall("codemode", { code: quickJsScript }, { id: "s1-run-codemode" }),
      ]),
      // Turn 2: Final concise synthesis
      fauxAssistantMessage(
        "Stage 1 audit complete: loaded repo-audit SKILL.md on demand and filtered checkout-api anomalies inside QuickJS codemode with PII redaction.",
      ),
    ],
  });

  let codemodeOutputText = "";
  let storeEntryPersisted = false;
  let finalMsg = "";
  try {
    await stage1Bundle.session.prompt(
      "Use the repo-audit skill to audit checkout-api latency anomalies via codemode without bloating context.",
    );
    finalMsg = extractLastAssistantText(stage1Bundle.session);

    // Extract actual codemode toolResult from session messages
    for (const msg of stage1Bundle.session.messages) {
      if (msg.role === "toolResult" && msg.toolName === "codemode") {
        codemodeOutputText = msg.content
          .filter((b): b is { type: "text"; text: string } => b.type === "text")
          .map((b) => b.text)
          .join("\n");
      }
    }

    // Verify branch-scoped `codemode-store` entry persisted in Pi's SessionManager
    storeEntryPersisted = stage1Bundle.session.sessionManager
      .getEntries()
      .some((e) => e.type === "custom" && e.customType === "codemode-store");
  } finally {
    stage1Bundle.dispose();
  }

  const t0 = stage1Bundle.telemetry.turns[0];
  const rawTelemetryBytes = Buffer.byteLength(
    JSON.stringify(generateSyntheticTelemetryBlob(1200)),
    "utf-8",
  );

  // Parse returned JSON object from QuickJS codemode result
  let parsedDigest: {
    searchMatches?: number;
    anomaliesReturned?: number;
    piiTokensRedacted?: number;
  } = {};
  const jsonStart = codemodeOutputText.indexOf("{");
  const jsonEnd = codemodeOutputText.lastIndexOf("}");
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      parsedDigest = JSON.parse(codemodeOutputText.slice(jsonStart, jsonEnd + 1));
    } catch {
      parsedDigest = {};
    }
  }

  const codemodeTrace = stage1Bundle.telemetry.toolExecutions.find(
    (e) => e.toolName === "codemode",
  );

  return {
    stage: "Stage 1: ACI, SKILL.md Progressive Disclosure & QuickJS Codemode",
    mode: stage1Bundle.mode,
    aciResponseFormat: {
      conciseChars: conciseOut.length,
      detailedChars: detailedOut.length,
      conciseTokensEst: conciseTok,
      detailedTokensEst: detailedTok,
      tokenReductionPct: reductionPct(detailedTok, conciseTok),
    },
    pokaYoke: {
      badPathRejectedWithExample:
        pokaBad.startsWith("PathError:") && pokaBad.includes("Example:"),
      goodPathAccepted: pokaGood.includes("Poka-yoke check passed"),
    },
    progressiveSkillDisclosure: {
      skillsDirLoaded: skillsDir,
      turn0SystemPromptChars: t0?.systemPromptChars ?? 0,
      turn0InitialPrefixStableAcrossTurns: stage1Bundle.telemetry.isInitialPrefixStable(),
      skillMetadataVisibleTurn0:
        Boolean(t0?.systemPromptText.includes("repo-audit")) &&
        Boolean(t0?.systemPromptText.includes("eval-triage")),
      skillBodyHiddenTurn0: !Boolean(t0?.systemPromptText.includes("## Step-by-Step Workflow")),
      level3ChecklistHiddenTurn0: !Boolean(
        t0?.systemPromptText.includes("Repo Audit Level 3 Reference Checklist"),
      ),
      agentsMemoryLoadedTurn0: Boolean(
        t0?.systemPromptText.includes("Pi Harness Project Memory"),
      ),
      skillReadOnDemandExecuted: stage1Bundle.telemetry.toolExecutions.some(
        (e) => e.toolName === "read",
      ),
    },
    mcpCodemodeQuickJs: {
      directDeclaredToolCount: directSnap?.declaredToolCount ?? 0,
      directSchemaTokensEst: directSnap?.declaredToolTokensEst ?? 0,
      codemodeDeclaredToolCount: t0?.declaredToolCount ?? 0,
      codemodeSchemaTokensEst: t0?.declaredToolTokensEst ?? 0,
      upfrontToolSchemaReductionPct: reductionPct(
        directSnap?.declaredToolTokensEst ?? 0,
        t0?.declaredToolTokensEst ?? 0,
      ),
      rawTelemetryBytes,
      codemodeReturnedStdoutChars: codemodeOutputText.length,
      codemodePayloadReductionPct: reductionPct(rawTelemetryBytes, codemodeOutputText.length),
      quickJsSearchMatches: parsedDigest.searchMatches ?? 0,
      quickJsAnomaliesReturned: parsedDigest.anomaliesReturned ?? 0,
      quickJsPiiTokensRedacted: parsedDigest.piiTokensRedacted ?? 0,
      codemodeStoreEntryPersisted: storeEntryPersisted,
      codemodeExecutedWithoutError: Boolean(codemodeTrace && !codemodeTrace.isError),
      finalMessage: finalMsg,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cli = parseLiveCliArgs();
  const report = await runStage1(cli);
  console.log(JSON.stringify(report, null, 2));
}
