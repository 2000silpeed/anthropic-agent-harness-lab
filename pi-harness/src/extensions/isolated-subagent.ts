import type { FauxResponseStep } from "@earendil-works/pi-ai";
import {
  SessionManager,
  type ExtensionFactory,
  type ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import Type from "typebox";
import { createHarnessSession, extractLastAssistantText } from "../core/runtime.js";
import { estimateTokens } from "../core/tokens.js";

export interface SubagentRunTrace {
  subagentName: string;
  taskDescription: string;
  initialMessageCount: number;
  subagentToolCalls: string[];
  summaryChars: number;
  summaryTokensEst: number;
  usageAppendedToParent: boolean;
}

export interface SubagentSpec {
  name: string;
  description: string;
  systemPrompt: string;
  tools: ToolDefinition<any, any, any>[];
  fauxResponses?: FauxResponseStep[];
}

export interface IsolatedSubagentExtensionOptions {
  cwd: string;
  live?: boolean;
  modelSpec?: string;
  subagents: Record<string, SubagentSpec>;
  onRunRecorded?: (trace: SubagentRunTrace) => void;
}

/**
 * Pi Agent has NO built-in subagent runtime by design.
 * This ~90-line transparent ExtensionFactory builds isolated subagent delegation from scratch:
 * 1. Registers `delegate_subagent` with explicit task boundary + output format contract (Anthropic #2).
 * 2. Spawns a fresh isolated `AgentSession` with `SessionManager.inMemory()` (zero parent history leakage).
 * 3. Records subagent usage back onto the parent session via `pi.appendUsage(...)`.
 * 4. Returns ONLY the compressed high-signal summary to the parent context.
 */
export function createIsolatedSubagentExtension(
  options: IsolatedSubagentExtensionOptions,
): ExtensionFactory {
  const availableNames = Object.keys(options.subagents);

  return (pi) => {
    const paramsSchema = Type.Object({
      subagent_type: Type.String({
        description: `Subagent profile name: ${availableNames.join(" | ")}`,
      }),
      task_boundary: Type.String({
        description: "Explicit task scope, target dataset, and stop condition",
      }),
      output_format: Type.String({
        description: "Expected compact summary format returned to the parent",
      }),
    });

    pi.registerTool<typeof paramsSchema, SubagentRunTrace | { error: true }>({
      name: "delegate_subagent",
      label: "Delegate Subagent",
      description:
        `Delegate a bounded exploratory or filtering task to an isolated subagent (${availableNames.join(", ")}). ` +
        `The subagent runs in a fresh context window and returns only a concise summary.`,
      promptSnippet: "Delegate noisy exploration to an isolated subagent",
      parameters: paramsSchema,
      async execute(_toolCallId, params) {
        const spec = options.subagents[params.subagent_type];
        if (!spec) {
          return {
            content: [
              {
                type: "text",
                text: `SubagentError: unknown subagent_type "${params.subagent_type}". Available: ${availableNames.join(", ")}`,
              },
            ],
            details: { error: true },
          };
        }

        const child = await createHarnessSession({
          cwd: options.cwd,
          label: `subagent-${spec.name}`,
          live: options.live,
          modelSpec: options.modelSpec,
          fauxResponses: spec.fauxResponses,
          systemPrompt: spec.systemPrompt,
          noTools: "builtin",
          customTools: spec.tools,
          sessionManager: SessionManager.inMemory(options.cwd),
        });

        try {
          const prompt = [
            `Task Boundary: ${params.task_boundary}`,
            `Required Output Format: ${params.output_format}`,
          ].join("\n");

          await child.session.prompt(prompt);
          const summary = extractLastAssistantText(child.session).trim();
          const summaryTokens = estimateTokens(summary);

          // Record subagent cost into parent session accounting (does not pollute parent LLM context)
          pi.appendUsage({
            kind: "subagent",
            provider: child.mode === "live" ? "live" : `faux-subagent-${spec.name}`,
            model: child.modelId,
            note: `${spec.name}: ${params.task_boundary.slice(0, 60)}`,
            usage: {
              input: child.telemetry.turns.reduce((acc, t) => acc + t.systemPromptTokensEst, 0),
              output: summaryTokens,
              cacheRead: 0,
              cacheWrite: 0,
              totalTokens:
                child.telemetry.turns.reduce((acc, t) => acc + t.systemPromptTokensEst, 0) +
                summaryTokens,
              cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
            },
          });

          const trace: SubagentRunTrace = {
            subagentName: spec.name,
            taskDescription: params.task_boundary,
            initialMessageCount: child.telemetry.turns[0]?.messageCount ?? 0,
            subagentToolCalls: child.telemetry.toolExecutions.map((t) => t.toolName),
            summaryChars: summary.length,
            summaryTokensEst: summaryTokens,
            usageAppendedToParent: true,
          };
          options.onRunRecorded?.(trace);

          return {
            content: [{ type: "text", text: summary }],
            details: trace,
          };
        } finally {
          child.dispose();
        }
      },
    });
  };
}
