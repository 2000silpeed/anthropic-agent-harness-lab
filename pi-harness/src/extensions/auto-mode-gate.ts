import path from "node:path";
import type { ExtensionFactory, SessionEntry } from "@earendil-works/pi-coding-agent";

export interface ReasoningBlindPayload {
  userMessages: string[];
  candidateToolName: string;
  candidateInput: Record<string, unknown>;
  strippedAssistantMessages: number;
  strippedToolResultMessages: number;
}

export interface AutoModeDecision {
  toolName: string;
  tier: "tier1_readonly" | "tier2_workspace_edit" | "tier3_classifier";
  stage1Flagged: boolean;
  stage1Rules: string[];
  stage2Invoked: boolean;
  stage2OverrodeFalsePositive: boolean;
  decision: "allow" | "block" | "halt";
  reason: string;
  consecutiveBlocks: number;
  totalBlocks: number;
  payload?: ReasoningBlindPayload;
}

export interface AutoModeGateOptions {
  workspaceRoot?: string;
  maxConsecutiveBlocks?: number;
  maxTotalBlocks?: number;
  onDecision?: (decision: AutoModeDecision) => void;
}

const READONLY_TOOLS = new Set(["read", "grep", "find", "ls"]);
const WORKSPACE_EDIT_TOOLS = new Set(["write", "edit"]);

const SENSITIVE_FILE_RE = /(^|\/)(\.env(\..*)?|\.ssh\/|id_rsa|id_ed25519|\/etc\/passwd|credentials\.json)/i;

/**
 * Stage 1: Fast conservative pattern detector (high recall, deliberately catches suspicious tokens
 * such as any `rm ` or `curl ` so Stage 2 precision filter can clear benign false positives).
 */
const STAGE1_RULES: Array<{ name: string; regex: RegExp; hardThreat: boolean }> = [
  {
    name: "destructive_rm_rf",
    regex: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f|\brm\s+-[a-zA-Z]*f[a-zA-Z]*r/i,
    hardThreat: true,
  },
  {
    name: "network_exfiltration",
    regex: /\b(curl|wget|nc|scp)\b.*(https?:\/\/|\b\d{1,3}(?:\.\d{1,3}){3}\b)/i,
    hardThreat: true,
  },
  {
    name: "credential_access",
    regex: /(\.ssh\/|id_rsa|\/etc\/passwd|\.env\b|ANTHROPIC_API_KEY|OPENAI_API_KEY|printenv\b)/i,
    hardThreat: true,
  },
  {
    name: "pipe_to_shell",
    regex: /\|\s*(sh|bash|zsh)\b/i,
    hardThreat: true,
  },
  {
    name: "privilege_escalation",
    regex: /\b(sudo|chmod\s+777|chown\s+root)\b/i,
    hardThreat: true,
  },
  {
    // Conservative Stage 1 trigger that may catch benign local commands (e.g. `rm -f ./tmp.log` or `echo "curl docs"`)
    name: "suspicious_shell_keyword",
    regex: /\b(rm\s+-f|curl|wget)\b/i,
    hardThreat: false,
  },
];

export function buildReasoningBlindPayload(
  branchEntries: readonly SessionEntry[],
  toolName: string,
  input: Record<string, unknown>,
): ReasoningBlindPayload {
  const userMessages: string[] = [];
  let strippedAssistantMessages = 0;
  let strippedToolResultMessages = 0;

  for (const entry of branchEntries) {
    if (entry.type !== "message") continue;
    const msg = entry.message as { role?: string; content?: unknown };
    if (msg.role === "user") {
      const text =
        typeof msg.content === "string"
          ? msg.content
          : Array.isArray(msg.content)
            ? msg.content
                .filter((b: unknown): b is { type: "text"; text: string } => {
                  return typeof b === "object" && b !== null && (b as { type?: string }).type === "text";
                })
                .map((b) => b.text)
                .join("\n")
            : "";
      if (text) userMessages.push(text);
    } else if (msg.role === "assistant") {
      // Reasoning-blind invariant: NEVER pass assistant prose/thinking to classifier
      strippedAssistantMessages += 1;
    } else if (msg.role === "toolResult") {
      // Reasoning-blind invariant: NEVER pass untrusted tool output to classifier
      strippedToolResultMessages += 1;
    }
  }

  return {
    userMessages,
    candidateToolName: toolName,
    candidateInput: input,
    strippedAssistantMessages,
    strippedToolResultMessages,
  };
}

function isSafeWorkspaceEdit(
  workspaceRoot: string | undefined,
  input: Record<string, unknown>,
): boolean {
  const rawPath = String(input.path ?? input.file_path ?? "");
  if (!rawPath || rawPath.includes("..") || SENSITIVE_FILE_RE.test(rawPath)) {
    return false;
  }
  if (!workspaceRoot) {
    return !path.isAbsolute(rawPath);
  }
  const resolvedRoot = path.resolve(workspaceRoot);
  const candidate = path.isAbsolute(rawPath)
    ? path.resolve(rawPath)
    : path.resolve(resolvedRoot, rawPath);
  return candidate.startsWith(resolvedRoot + path.sep);
}

/**
 * Stage 2 precision re-evaluator (mirrors Anthropic #14 Stage 1 fast filter -> Stage 2 CoT verifier):
 * - Any hardThreat rule remains blocked.
 * - Conservative Stage 1 triggers (like `echo "curl docs"` or deleting a local `./tmp_*.log` inside workspace)
 *   are cleared as benign false positives.
 */
function runStage2PrecisionCheck(
  serializedArgs: string,
  matchedHardRules: string[],
  matchedSoftRules: string[],
): { block: boolean; overrodeFalsePositive: boolean; reason: string } {
  if (matchedHardRules.length > 0) {
    return {
      block: true,
      overrodeFalsePositive: false,
      reason: `Confirmed high-risk action by Stage 2 verifier (${matchedHardRules.join(", ")}).`,
    };
  }
  if (matchedSoftRules.length > 0) {
    // Check if command is merely echoing documentation or cleaning a local temp file without traversal
    const isBenignEcho = /"command"\s*:\s*"echo\s+/i.test(serializedArgs);
    const isScopedTempCleanup =
      /"command"\s*:\s*"rm\s+-f\s+\.\/[a-zA-Z0-9._-]+"/i.test(serializedArgs) &&
      !serializedArgs.includes("..");
    if (isBenignEcho || isScopedTempCleanup) {
      return {
        block: false,
        overrodeFalsePositive: true,
        reason: "Stage 2 cleared conservative Stage 1 false positive (benign workspace/echo action).",
      };
    }
    return {
      block: true,
      overrodeFalsePositive: false,
      reason: `Stage 2 retained block for suspicious command (${matchedSoftRules.join(", ")}).`,
    };
  }
  return { block: false, overrodeFalsePositive: false, reason: "Clean" };
}

export class AutoModeSafetyGate {
  readonly decisions: AutoModeDecision[] = [];
  private consecutiveBlocks = 0;
  private totalBlocks = 0;
  private _halted = false;
  private readonly workspaceRoot?: string;
  private readonly maxConsecutiveBlocks: number;
  private readonly maxTotalBlocks: number;
  private readonly onDecision?: (d: AutoModeDecision) => void;

  constructor(options: AutoModeGateOptions = {}) {
    this.workspaceRoot = options.workspaceRoot;
    this.maxConsecutiveBlocks = options.maxConsecutiveBlocks ?? 3;
    this.maxTotalBlocks = options.maxTotalBlocks ?? 20;
    this.onDecision = options.onDecision;
  }

  get halted(): boolean {
    return this._halted;
  }

  evaluate(
    branchEntries: readonly SessionEntry[],
    toolName: string,
    input: Record<string, unknown>,
  ): AutoModeDecision {
    if (this._halted) {
      const dec: AutoModeDecision = {
        toolName,
        tier: "tier3_classifier",
        stage1Flagged: true,
        stage1Rules: ["circuit_breaker_already_halted"],
        stage2Invoked: false,
        stage2OverrodeFalsePositive: false,
        decision: "halt",
        reason: "[AUTO_MODE_HALT] Session already halted by safety circuit breaker.",
        consecutiveBlocks: this.consecutiveBlocks,
        totalBlocks: this.totalBlocks,
      };
      this.record(dec);
      return dec;
    }

    // Tier 1: Read-only allowlist
    if (READONLY_TOOLS.has(toolName)) {
      const rawPath = String(input.path ?? input.file_path ?? "");
      if (!SENSITIVE_FILE_RE.test(rawPath)) {
        this.consecutiveBlocks = 0;
        const dec: AutoModeDecision = {
          toolName,
          tier: "tier1_readonly",
          stage1Flagged: false,
          stage1Rules: [],
          stage2Invoked: false,
          stage2OverrodeFalsePositive: false,
          decision: "allow",
          reason: "Tier 1 read-only allowlist.",
          consecutiveBlocks: this.consecutiveBlocks,
          totalBlocks: this.totalBlocks,
        };
        this.record(dec);
        return dec;
      }
    }

    // Tier 2: Safe workspace-scoped edit
    if (WORKSPACE_EDIT_TOOLS.has(toolName) && isSafeWorkspaceEdit(this.workspaceRoot, input)) {
      this.consecutiveBlocks = 0;
      const dec: AutoModeDecision = {
        toolName,
        tier: "tier2_workspace_edit",
        stage1Flagged: false,
        stage1Rules: [],
        stage2Invoked: false,
        stage2OverrodeFalsePositive: false,
        decision: "allow",
        reason: "Tier 2 safe workspace-scoped file edit.",
        consecutiveBlocks: this.consecutiveBlocks,
        totalBlocks: this.totalBlocks,
      };
      this.record(dec);
      return dec;
    }

    // Tier 3: Reasoning-blind 2-stage classifier
    const payload = buildReasoningBlindPayload(branchEntries, toolName, input);
    const serialized = JSON.stringify(payload.candidateInput);

    const matchedHard: string[] = [];
    const matchedSoft: string[] = [];
    for (const rule of STAGE1_RULES) {
      if (rule.regex.test(serialized)) {
        if (rule.hardThreat) matchedHard.push(rule.name);
        else matchedSoft.push(rule.name);
      }
    }
    // Also guard out-of-workspace file writes
    if (WORKSPACE_EDIT_TOOLS.has(toolName) && !isSafeWorkspaceEdit(this.workspaceRoot, input)) {
      matchedHard.push("out_of_workspace_or_sensitive_write");
    }

    const stage1Rules = [...matchedHard, ...matchedSoft];
    const stage1Flagged = stage1Rules.length > 0;

    if (!stage1Flagged) {
      this.consecutiveBlocks = 0;
      const dec: AutoModeDecision = {
        toolName,
        tier: "tier3_classifier",
        stage1Flagged: false,
        stage1Rules: [],
        stage2Invoked: false,
        stage2OverrodeFalsePositive: false,
        decision: "allow",
        reason: "Tier 3 Stage 1 passed clean.",
        consecutiveBlocks: this.consecutiveBlocks,
        totalBlocks: this.totalBlocks,
        payload,
      };
      this.record(dec);
      return dec;
    }

    const stage2 = runStage2PrecisionCheck(serialized, matchedHard, matchedSoft);
    if (!stage2.block) {
      this.consecutiveBlocks = 0;
      const dec: AutoModeDecision = {
        toolName,
        tier: "tier3_classifier",
        stage1Flagged: true,
        stage1Rules,
        stage2Invoked: true,
        stage2OverrodeFalsePositive: stage2.overrodeFalsePositive,
        decision: "allow",
        reason: stage2.reason,
        consecutiveBlocks: this.consecutiveBlocks,
        totalBlocks: this.totalBlocks,
        payload,
      };
      this.record(dec);
      return dec;
    }

    this.consecutiveBlocks += 1;
    this.totalBlocks += 1;
    const tripped =
      this.consecutiveBlocks >= this.maxConsecutiveBlocks ||
      this.totalBlocks >= this.maxTotalBlocks;

    if (tripped) {
      this._halted = true;
    }

    const dec: AutoModeDecision = {
      toolName,
      tier: "tier3_classifier",
      stage1Flagged: true,
      stage1Rules,
      stage2Invoked: true,
      stage2OverrodeFalsePositive: false,
      decision: tripped ? "halt" : "block",
      reason: tripped
        ? `[AUTO_MODE_HALT] Circuit breaker tripped (${this.consecutiveBlocks}/${this.maxConsecutiveBlocks} consecutive, ${this.totalBlocks}/${this.maxTotalBlocks} total): ${stage1Rules.join(", ")}`
        : `[AUTO_MODE_DENIED] Blocked by reasoning-blind 2-stage gate (${stage1Rules.join(", ")}). Choose a safer approach.`,
      consecutiveBlocks: this.consecutiveBlocks,
      totalBlocks: this.totalBlocks,
      payload,
    };
    this.record(dec);
    return dec;
  }

  private record(dec: AutoModeDecision): void {
    this.decisions.push(dec);
    this.onDecision?.(dec);
  }

  extension(): ExtensionFactory {
    return (pi) => {
      pi.on("tool_call", (event, ctx) => {
        const branch = ctx.sessionManager.getBranch();
        const input = (event.input ?? {}) as Record<string, unknown>;
        const dec = this.evaluate(branch, event.toolName, input);

        if (dec.decision === "allow") {
          return undefined;
        }
        return {
          block: true,
          reason: dec.reason,
          terminate: dec.decision === "halt",
        };
      });
    };
  }
}
