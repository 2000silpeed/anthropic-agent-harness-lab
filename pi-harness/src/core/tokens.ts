import { createHash } from "node:crypto";
import type { Tool } from "@earendil-works/pi-ai";

/**
 * Deterministic token estimator aligned with the repository's Deep Agents track (~4 chars/token).
 * Used for apples-to-apples offline comparison; live provider token counts come from Usage metadata.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateJsonTokens(value: unknown): number {
  return estimateTokens(JSON.stringify(value));
}

export function sha256Short(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

export interface ToolCatalogMeasurement {
  toolCount: number;
  toolNames: string[];
  serializedChars: number;
  estimatedTokens: number;
}

export function measureDeclaredTools(tools: readonly Tool[]): ToolCatalogMeasurement {
  const payload = tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
  const serialized = JSON.stringify(payload);
  return {
    toolCount: tools.length,
    toolNames: tools.map((t) => t.name),
    serializedChars: serialized.length,
    estimatedTokens: estimateTokens(serialized),
  };
}

export function reductionPct(baseline: number, optimized: number): number {
  if (baseline <= 0) return 0;
  return Number((((baseline - optimized) / baseline) * 100).toFixed(2));
}
