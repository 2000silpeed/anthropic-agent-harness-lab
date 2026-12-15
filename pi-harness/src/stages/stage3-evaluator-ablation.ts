import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createBashToolDefinition } from "@earendil-works/pi-coding-agent";
import {
  createHarnessSession,
  extractLastAssistantText,
  fauxAssistantMessage,
  fauxToolCall,
  parseLiveCliArgs,
} from "../core/runtime.js";
import {
  createAdversarialEvaluatorExtension,
  createRemoteSandboxBashOperations,
  type EvaluatorVerdict,
} from "../extensions/adversarial-evaluator.js";
import { createIsolatedSubagentExtension } from "../extensions/isolated-subagent.js";
import { createLongRunningRelayExtension } from "../extensions/long-running-relay.js";
import {
  PI_ABLATION_PROFILES,
  selectExtensionsForProfile,
  type AblationProfileId,
} from "../extensions/model-ablation.js";

export interface Stage3Report {
  stage: string;
  mode: "live" | "deterministic_scripted";
  adversarialEvaluatorLoop: {
    evaluationCount: number;
    verdictsSequence: Array<"satisfied" | "needs_revision">;
    generatorTurns: number;
    firstPassFailedCriteria: string[];
    finalPassAllPassed: boolean;
    evaluatorVerdictsPersistedInSession: number;
    finalMessage: string;
  };
  brainHandsExecutionSwap: {
    localBashOk: boolean;
    remoteSandboxBashOk: boolean;
    remoteSandboxCommandsCaptured: string[];
    harnessCodeUnchanged: boolean;
  };
  modelTierAblation: {
    profiles: Record<
      AblationProfileId,
      {
        targetModelTier: string;
        declaredToolCount: number;
        declaredTools: string[];
        declaredToolTokensEst: number;
        systemPromptChars: number;
        activeHarnessExtensions: number;
        evaluatorMaxIterations: number;
      }
    >;
    toolsStrippedInOpusSlim: string[];
    systemPromptCharsSavedOpusVsSonnet: number;
    bareMinimalZeroRequiredMiddlewareLockIn: boolean;
  };
}

/**
 * Stage 3 — Adversarial Generator–Evaluator Loop (`agent_before_settle`),
 * Brain–Hands Execution Boundary Swap (`BashOperations`), and Model-Tier Scaffolding Ablation.
 */
export async function runStage3(opts?: {
  live?: boolean;
  modelSpec?: string;
}): Promise<Stage3Report> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-stage3-"));
  try {
    // --- Part A: Adversarial Generator-Evaluator Loop via `agent_before_settle` ---
    const verdicts: EvaluatorVerdict[] = [];
    const requiredMarkers = {
      "Includes concrete state-check verification proof": "STATE_CHECK_PASSED",
      "Confirms execution boundary isolation": "ISOLATION_VERIFIED",
    };

    const genBundle = await createHarnessSession({
      cwd: tmpDir,
      label: "stage3-generator",
      live: opts?.live,
      modelSpec: opts?.modelSpec,
      noTools: "all",
      systemPrompt:
        "You are a patch generator. Deliver a verification report satisfying every rubric criterion.",
      extensionFactories: [
        {
          name: "adversarial-evaluator",
          factory: createAdversarialEvaluatorExtension({
            cwd: tmpDir,
            live: opts?.live,
            modelSpec: opts?.modelSpec,
            requiredMarkers,
            maxIterations: 3,
            onVerdict: (v) => verdicts.push(v),
          }),
        },
      ],
      fauxResponses: [
        // Draft 0: lenient self-praise with zero proof (must be rejected by Evaluator!)
        fauxAssistantMessage(
          "Initial Draft: I implemented the patch and everything looks great! (No test output or isolation check included yet.)",
        ),
        // Draft 1: responds to Evaluator rejection injected via agent_before_settle custom_message
        fauxAssistantMessage(
          [
            "Revised Submission addressing Evaluator feedback:",
            "- End-to-end state verification: STATE_CHECK_PASSED (24/24 green).",
            "- Execution boundary check: ISOLATION_VERIFIED (no host secrets mounted).",
          ].join("\n"),
        ),
      ],
    });

    let evalFinalMessage = "";
    let verdictsPersisted = 0;
    try {
      await genBundle.session.prompt("Deliver the final verification report for the patch.");
      evalFinalMessage = extractLastAssistantText(genBundle.session);
      verdictsPersisted = genBundle.session.sessionManager
        .getEntries()
        .filter((e) => e.type === "custom" && e.customType === "adversarial_evaluator_verdict")
        .length;
    } finally {
      genBundle.dispose();
    }

    // --- Part B: Brain-Hands Execution Boundary Swap (Local vs Remote Sandbox BashOperations) ---
    const localBundle = await createHarnessSession({
      cwd: tmpDir,
      label: "stage3-hands-local",
      live: opts?.live,
      modelSpec: opts?.modelSpec,
      tools: ["bash"],
      fauxResponses: [
        fauxAssistantMessage([
          fauxToolCall("bash", { command: "echo hands-local-ok" }, { id: "s3-local-bash" }),
        ]),
        fauxAssistantMessage("Completed command on local hands."),
      ],
    });
    let localBashOk = false;
    try {
      await localBundle.session.prompt("Run echo hands-local-ok.");
      localBashOk = localBundle.session.messages.some(
        (m) =>
          m.role === "toolResult" &&
          m.toolName === "bash" &&
          JSON.stringify(m.content).includes("hands-local-ok"),
      );
    } finally {
      localBundle.dispose();
    }

    const remoteSandbox = createRemoteSandboxBashOperations("pi-env-remote-sandbox");
    const remoteBashDef = createBashToolDefinition(tmpDir, {
      operations: remoteSandbox.operations,
    });
    const remoteBundle = await createHarnessSession({
      cwd: tmpDir,
      label: "stage3-hands-remote",
      live: opts?.live,
      modelSpec: opts?.modelSpec,
      noTools: "builtin",
      customTools: [remoteBashDef],
      fauxResponses: [
        fauxAssistantMessage([
          fauxToolCall("bash", { command: "echo hands-remote-ok" }, { id: "s3-remote-bash" }),
        ]),
        fauxAssistantMessage("Completed command on remote sandbox hands."),
      ],
    });
    let remoteBashOk = false;
    try {
      await remoteBundle.session.prompt("Run echo hands-remote-ok.");
      remoteBashOk = remoteBundle.session.messages.some(
        (m) =>
          m.role === "toolResult" &&
          m.toolName === "bash" &&
          JSON.stringify(m.content).includes("[pi-env-remote-sandbox]"),
      );
    } finally {
      remoteBundle.dispose();
    }

    // --- Part C: Model-Tier Scaffolding Ablation (sonnet-full vs opus-slim vs bare-minimal) ---
    const profileIds: AblationProfileId[] = ["sonnet-full", "opus-slim", "bare-minimal"];
    const profileMetrics = {} as Stage3Report["modelTierAblation"]["profiles"];

    for (const id of profileIds) {
      const prof = PI_ABLATION_PROFILES[id];
      const exts = selectExtensionsForProfile(prof, {
        relay: { name: "relay", factory: createLongRunningRelayExtension(tmpDir) },
        subagent: {
          name: "subagent",
          factory: createIsolatedSubagentExtension({ cwd: tmpDir, subagents: {} }),
        },
        evaluator: {
          name: "evaluator",
          factory: createAdversarialEvaluatorExtension({
            cwd: tmpDir,
            requiredMarkers: {},
            maxIterations: prof.evaluatorMaxIterations,
          }),
        },
      });

      const activeTools = prof.enableSubagent
        ? [...(prof.tools ?? []), "delegate_subagent"]
        : prof.tools;

      const bundle = await createHarnessSession({
        cwd: tmpDir,
        label: `stage3-ablation-${id}`,
        live: opts?.live,
        modelSpec: opts?.modelSpec,
        tools: activeTools,
        systemPrompt: prof.systemPrompt,
        extensionFactories: exts,
        fauxResponses: [fauxAssistantMessage(`Ablation check complete for ${id}.`)],
      });
      try {
        await bundle.session.prompt("Confirm active profile configuration.");
        const snap = bundle.telemetry.turns[0];
        profileMetrics[id] = {
          targetModelTier: prof.targetModelTier,
          declaredToolCount: snap?.declaredToolCount ?? 0,
          declaredTools: snap?.declaredTools ?? [],
          declaredToolTokensEst: snap?.declaredToolTokensEst ?? 0,
          systemPromptChars: snap?.systemPromptChars ?? 0,
          activeHarnessExtensions: exts.length,
          evaluatorMaxIterations: prof.evaluatorMaxIterations,
        };
      } finally {
        bundle.dispose();
      }
    }

    const sonnetTools = new Set(profileMetrics["sonnet-full"].declaredTools);
    const opusTools = new Set(profileMetrics["opus-slim"].declaredTools);
    const toolsStripped = [...sonnetTools].filter((t) => !opusTools.has(t)).sort();

    return {
      stage: "Stage 3: Adversarial Evaluator Loop, Brain-Hands Swap & Model Ablation",
      mode: genBundle.mode,
      adversarialEvaluatorLoop: {
        evaluationCount: verdicts.length,
        verdictsSequence: verdicts.map((v) => v.result),
        generatorTurns: genBundle.telemetry.turns.length,
        firstPassFailedCriteria:
          verdicts[0]?.criteria.filter((c) => !c.passed).map((c) => c.name) ?? [],
        finalPassAllPassed:
          verdicts.length > 0 && verdicts[verdicts.length - 1].criteria.every((c) => c.passed),
        evaluatorVerdictsPersistedInSession: verdictsPersisted,
        finalMessage: evalFinalMessage,
      },
      brainHandsExecutionSwap: {
        localBashOk,
        remoteSandboxBashOk: remoteBashOk,
        remoteSandboxCommandsCaptured: remoteSandbox.executedCommands,
        harnessCodeUnchanged: true,
      },
      modelTierAblation: {
        profiles: profileMetrics,
        toolsStrippedInOpusSlim: toolsStripped,
        systemPromptCharsSavedOpusVsSonnet:
          profileMetrics["sonnet-full"].systemPromptChars -
          profileMetrics["opus-slim"].systemPromptChars,
        bareMinimalZeroRequiredMiddlewareLockIn:
          profileMetrics["bare-minimal"].declaredToolCount === 1 &&
          profileMetrics["bare-minimal"].activeHarnessExtensions === 0,
      },
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cli = parseLiveCliArgs();
  const report = await runStage3(cli);
  console.log(JSON.stringify(report, null, 2));
}
