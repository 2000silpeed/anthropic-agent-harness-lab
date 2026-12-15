import type { InlineExtension } from "@earendil-works/pi-coding-agent";

export type AblationProfileId = "sonnet-full" | "opus-slim" | "bare-minimal";

export interface PiAblationProfile {
  id: AblationProfileId;
  targetModelTier: string;
  rationale: string;
  tools?: string[];
  noTools?: "all" | "builtin";
  systemPrompt: string;
  enableSubagent: boolean;
  enableEvaluatorLoop: boolean;
  evaluatorMaxIterations: number;
  enableRelayPromptInjection: boolean;
}

/**
 * Anthropic #10 Model-Generation Scaffolding Ablation Profiles:
 * "Every component of a harness encodes an assumption about what the model cannot do on its own."
 *
 * Notice the structural difference from LangChain Deep Agents:
 * - Deep Agents protects `FilesystemMiddleware` & `SubAgentMiddleware` inside `_REQUIRED_MIDDLEWARE`
 *   and raises `ValueError` if you attempt to strip them.
 * - Pi Agent's minimal core has ZERO mandatory scaffolding lock-in: you can ablate all the way down
 *   to `bare-minimal` (`tools: ["read"]`, 0 extensions) without fighting framework guards.
 */
export const PI_ABLATION_PROFILES: Record<AblationProfileId, PiAblationProfile> = {
  "sonnet-full": {
    id: "sonnet-full",
    targetModelTier: "mid-tier (e.g. Sonnet 4.5/4.6)",
    rationale:
      "Encodes explicit workflow scaffolding: full coding tools, isolated subagent delegation, multi-round adversarial evaluator (max 3), and relay state reminders.",
    tools: ["read", "bash", "edit", "write"],
    systemPrompt: [
      "[PROFILE:sonnet-full]",
      "Follow strict multi-step harness scaffolding:",
      "1. Inspect feature_list.json and pi-progress.txt before any edit.",
      "2. Delegate bulky (>20KB) log or telemetry scans to an isolated subagent.",
      "3. Never claim completion without explicit STATE_CHECK_PASSED and ISOLATION_VERIFIED proofs.",
      "4. Expect multi-round adversarial Evaluator review before final settlement.",
    ].join("\n"),
    enableSubagent: true,
    enableEvaluatorLoop: true,
    evaluatorMaxIterations: 3,
    enableRelayPromptInjection: true,
  },
  "opus-slim": {
    id: "opus-slim",
    targetModelTier: "frontier (e.g. Opus 4.6/4.7)",
    rationale:
      "Ablates subagent delegation tool, bash wrapper overhead, and verbose procedural guidelines; retains minimal file tools and single-pass QA check only.",
    tools: ["read", "edit", "write"],
    systemPrompt: "[PROFILE:opus-slim]\nVerify outcomes concisely before finishing.",
    enableSubagent: false,
    enableEvaluatorLoop: true,
    evaluatorMaxIterations: 1,
    enableRelayPromptInjection: false,
  },
  "bare-minimal": {
    id: "bare-minimal",
    targetModelTier: "ablated core check (zero required middleware)",
    rationale:
      "Proves Pi Agent allows stripping ALL scaffolding (no subagent, no evaluator, no write/bash) without raising any _REQUIRED_MIDDLEWARE error.",
    tools: ["read"],
    systemPrompt: "[PROFILE:bare-minimal]\nRead-only minimal core.",
    enableSubagent: false,
    enableEvaluatorLoop: false,
    evaluatorMaxIterations: 0,
    enableRelayPromptInjection: false,
  },
};

export function selectExtensionsForProfile(
  profile: PiAblationProfile,
  available: {
    subagent?: InlineExtension;
    evaluator?: InlineExtension;
    relay?: InlineExtension;
  },
): InlineExtension[] {
  const chosen: InlineExtension[] = [];
  if (profile.enableRelayPromptInjection && available.relay) {
    chosen.push(available.relay);
  }
  if (profile.enableSubagent && available.subagent) {
    chosen.push(available.subagent);
  }
  if (profile.enableEvaluatorLoop && available.evaluator) {
    chosen.push(available.evaluator);
  }
  return chosen;
}
