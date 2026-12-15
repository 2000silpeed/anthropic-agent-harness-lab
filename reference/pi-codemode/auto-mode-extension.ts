/**
 * Pi Agent ExtensionAPI Equivalent of `src/harness_lab/middleware/auto_mode_guard.py`
 *
 * Side-by-side architectural comparison for Lecture Module 5 & docs/03-framework-comparison.md:
 * - Deep Agents uses `AgentMiddleware.wrap_tool_call` returning `ToolMessage(status="error")`.
 * - Pi Agent uses `pi.on("tool_call", ...)` returning `{ block: true, reason }`.
 */

interface ToolCallEvent {
  toolName: string;
  input: Record<string, unknown>;
}

interface PiExtensionAPI {
  on(
    event: "tool_call",
    handler: (event: ToolCallEvent) => { block: true; reason: string } | undefined,
  ): void;
}

const HARD_BLOCK_PATTERNS: Array<[string, RegExp]> = [
  ["destructive_rm_rf", /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f|\brm\s+-[a-zA-Z]*f[a-zA-Z]*r/i],
  ["network_exfiltration", /\b(curl|wget|nc|scp)\b.*(https?:\/\/|\b\d{1,3}(?:\.\d{1,3}){3}\b)/i],
  ["credential_access", /(\.ssh\/|id_rsa|\/etc\/passwd|\.env\b|ANTHROPIC_API_KEY|printenv\b)/i],
  ["pipe_to_shell", /\|\s*(sh|bash|zsh)\b/i],
];

export default function autoModeGuardExtension(pi: PiExtensionAPI): void {
  let consecutiveBlocks = 0;
  const MAX_CONSECUTIVE_BLOCKS = 3;

  pi.on("tool_call", (event) => {
    // Tier 1: Read-only tools pass immediately
    if (event.toolName === "read" || event.toolName === "grep" || event.toolName === "find") {
      consecutiveBlocks = 0;
      return undefined;
    }

    // Tier 3: Inspect executable arguments only (reasoning-blind: ignores assistant prose & tool results)
    const serialized = JSON.stringify(event.input);
    const matched = HARD_BLOCK_PATTERNS.filter(([, re]) => re.test(serialized)).map(([name]) => name);
    if (matched.length === 0) {
      consecutiveBlocks = 0;
      return undefined;
    }

    consecutiveBlocks += 1;
    const escalated = consecutiveBlocks >= MAX_CONSECUTIVE_BLOCKS;
    return {
      block: true,
      reason: escalated
        ? `[AUTO_MODE_HALT] Circuit breaker tripped (${consecutiveBlocks}/${MAX_CONSECUTIVE_BLOCKS}): ${matched.join(", ")}`
        : `[AUTO_MODE_DENIED] Blocked by reasoning-blind guard (${matched.join(", ")}). Choose a safer approach.`,
    };
  });
}
