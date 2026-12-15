import {
  getCurrentSystemPrompt,
  getCurrentTools,
  getInitialSystemMessage,
  type Tool,
} from "@earendil-works/pi-ai";
import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";
import { estimateTokens, measureDeclaredTools, sha256Short } from "./tokens.js";

export interface WireTurnSnapshot {
  turnIndex: number;
  messageCount: number;
  systemPromptText: string;
  systemPromptChars: number;
  systemPromptTokensEst: number;
  initialSystemPrefixHash: string;
  declaredTools: string[];
  declaredToolCount: number;
  declaredToolTokensEst: number;
}

export interface ToolExecutionTrace {
  toolCallId: string;
  parentToolCallId?: string;
  toolName: string;
  args: unknown;
  isError: boolean;
  resultChars: number;
}

export class WireTelemetryRecorder {
  readonly label: string;
  readonly turns: WireTurnSnapshot[] = [];
  readonly toolExecutions: ToolExecutionTrace[] = [];

  constructor(label: string) {
    this.label = label;
  }

  extension(): ExtensionFactory {
    return (pi) => {
      pi.on("context_with_system", (event) => {
        const sysPrompt = getCurrentSystemPrompt(event.messages);
        const tools = getCurrentTools(event.messages) as Tool[];
        const initialSys = getInitialSystemMessage(event.messages);
        const initialText =
          initialSys && typeof initialSys.content === "string"
            ? initialSys.content
            : JSON.stringify(initialSys ?? "");
        const toolStats = measureDeclaredTools(tools);

        this.turns.push({
          turnIndex: this.turns.length,
          messageCount: event.messages.length,
          systemPromptText: sysPrompt,
          systemPromptChars: sysPrompt.length,
          systemPromptTokensEst: estimateTokens(sysPrompt),
          initialSystemPrefixHash: sha256Short(initialText),
          declaredTools: toolStats.toolNames,
          declaredToolCount: toolStats.toolCount,
          declaredToolTokensEst: toolStats.estimatedTokens,
        });
        return undefined;
      });

      pi.on("tool_execution_end", (event) => {
        const resultText =
          event.result && typeof event.result === "object"
            ? JSON.stringify(event.result)
            : String(event.result ?? "");
        this.toolExecutions.push({
          toolCallId: event.toolCallId,
          parentToolCallId: event.parentToolCallId,
          toolName: event.toolName,
          args: undefined,
          isError: event.isError,
          resultChars: resultText.length,
        });
      });
    };
  }

  isInitialPrefixStable(): boolean {
    if (this.turns.length <= 1) return true;
    const first = this.turns[0].initialSystemPrefixHash;
    return this.turns.every((t) => t.initialSystemPrefixHash === first);
  }
}
