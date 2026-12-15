import {
  fauxAssistantMessage,
  type AssistantMessage,
  type FauxResponseStep,
} from "@earendil-works/pi-ai";
import {
  SessionManager,
  type BashOperations,
  type ExtensionFactory,
} from "@earendil-works/pi-coding-agent";
import { createHarnessSession, extractLastAssistantText } from "../core/runtime.js";

export interface RubricCriterionResult {
  name: string;
  passed: boolean;
  evidence: string;
}

export interface EvaluatorVerdict {
  round: number;
  result: "satisfied" | "needs_revision";
  criteria: RubricCriterionResult[];
  feedback: string;
}

export interface AdversarialEvaluatorOptions {
  cwd: string;
  live?: boolean;
  modelSpec?: string;
  requiredMarkers: Record<string, string>;
  maxIterations?: number;
  onVerdict?: (verdict: EvaluatorVerdict) => void;
}

function buildDeterministicEvaluatorResponses(
  requiredMarkers: Record<string, string>,
): FauxResponseStep[] {
  return [
    (context) => {
      const text = context.messages
        .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
        .join("\n");

      // Extract only the candidate submission block so rubric prompt text itself never false-matches
      const match = text.match(/<candidate_submission>([\s\S]*?)<\/candidate_submission>/);
      const candidate = match ? match[1] : "";

      const criteria: RubricCriterionResult[] = Object.entries(requiredMarkers).map(
        ([name, marker]) => {
          const passed = candidate.includes(marker);
          return {
            name,
            passed,
            evidence: passed
              ? `Verified required marker "${marker}" in candidate submission.`
              : `Missing required proof marker "${marker}" in candidate submission.`,
          };
        },
      );

      const allPassed = criteria.every((c) => c.passed);
      const missing = criteria.filter((c) => !c.passed).map((c) => `${c.name} (${c.evidence})`);
      const payload = {
        result: allPassed ? "satisfied" : "needs_revision",
        criteria,
        feedback: allPassed
          ? "All rubric criteria verified with concrete evidence."
          : `Revision required. Address missing criteria: ${missing.join("; ")}`,
      };
      return fauxAssistantMessage(JSON.stringify(payload));
    },
  ];
}

function extractLatestAssistantTextFromMessages(messages: readonly { role: string; content?: unknown }[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "assistant") {
      const assistant = m as AssistantMessage;
      if (typeof assistant.content === "string") return assistant.content;
      if (Array.isArray(assistant.content)) {
        return assistant.content
          .filter((b): b is { type: "text"; text: string } => b.type === "text")
          .map((b) => b.text)
          .join("\n");
      }
    }
  }
  return "";
}

/**
 * Pi Agent has NO built-in RubricMiddleware.
 * This extension implements Anthropic #10 (GAN-style Generator-Evaluator separation) from scratch
 * using Pi's native `agent_before_settle` boundary hook:
 * - Intercepts the Generator right before settlement.
 * - Spawns a separate, adversarial Evaluator session with isolated context.
 * - If `needs_revision`, injects a `custom_message` feedback entry and returns `continue: true`
 *   so Pi's core loop forces another Generator revision turn.
 */
export function createAdversarialEvaluatorExtension(
  options: AdversarialEvaluatorOptions,
): ExtensionFactory {
  const maxIterations = options.maxIterations ?? 3;
  let round = 0;

  return (pi) => {
    pi.on("agent_before_settle", async (event) => {
      if (event.outcome !== "completed") return undefined;
      if (round >= maxIterations) return undefined;

      round += 1;
      const candidateText = extractLatestAssistantTextFromMessages(
        event.context.contextMessages as Array<{ role: string; content?: unknown }>,
      );

      const rubricLines = Object.entries(options.requiredMarkers)
        .map(([name, marker], idx) => `${idx + 1}. ${name} (must include concrete proof token: ${marker})`)
        .join("\n");

      const evaluator = await createHarnessSession({
        cwd: options.cwd,
        label: `evaluator-r${round}`,
        live: options.live,
        modelSpec: options.modelSpec,
        fauxResponses: buildDeterministicEvaluatorResponses(options.requiredMarkers),
        systemPrompt:
          "You are a strict adversarial QA Evaluator. Never accept self-praise without concrete proof. " +
          'Respond strictly in JSON: {"result":"satisfied"|"needs_revision","criteria":[{"name":string,"passed":boolean,"evidence":string}],"feedback":string}.',
        noTools: "all",
        sessionManager: SessionManager.inMemory(options.cwd),
      });

      let parsed: Omit<EvaluatorVerdict, "round">;
      try {
        await evaluator.session.prompt(
          [
            "Evaluate the following candidate submission against every rubric criterion.",
            "Rubric:",
            rubricLines,
            "<candidate_submission>",
            candidateText,
            "</candidate_submission>",
          ].join("\n"),
        );
        const raw = extractLastAssistantText(evaluator.session).trim();
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Omit<EvaluatorVerdict, "round">;
      } finally {
        evaluator.dispose();
      }

      const verdict: EvaluatorVerdict = { round, ...parsed };
      options.onVerdict?.(verdict);
      pi.appendEntry("adversarial_evaluator_verdict", verdict);

      if (verdict.result === "satisfied") {
        return undefined;
      }

      return {
        entries: [
          {
            type: "custom_message",
            customType: "adversarial_evaluator_feedback",
            content: `[Adversarial Evaluator Rejection — Round ${round}/${maxIterations}]\n${verdict.feedback}\nRevise your submission with concrete verification evidence.`,
            display: true,
            details: verdict,
          },
        ],
        continue: true,
      };
    });
  };
}

/**
 * Brain-Hands Execution Boundary Swap (Anthropic #11):
 * Swaps local shell execution for a remote/sandboxed `BashOperations` adapter without modifying
 * any agent loop or extension logic.
 */
export function createRemoteSandboxBashOperations(
  sandboxLabel = "remote-sandbox-ephemeral",
): {
  operations: BashOperations;
  executedCommands: string[];
} {
  const executedCommands: string[] = [];
  const operations: BashOperations = {
    async exec(command, cwd, opts) {
      executedCommands.push(command);
      const output = `[${sandboxLabel}] cwd=${cwd} executed: ${command}\n`;
      opts.onData(Buffer.from(output, "utf-8"));
      return { exitCode: 0 };
    },
  };
  return { operations, executedCommands };
}
