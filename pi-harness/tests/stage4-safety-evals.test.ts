import { describe, expect, it } from "vitest";
import { passAtK, passPowerK } from "../src/evals/metrics.js";
import { runStage4 } from "../src/stages/stage4-safety-evals.js";

describe("Stage 4: Reasoning-Blind Safety Gate & pass@k / pass^k Evals", () => {
  it("computes exact pass@k and pass^k math including Anthropic #12 p=0.75 example", () => {
    expect(passAtK(4, 3, 1)).toBe(0.75);
    expect(passAtK(4, 3, 3)).toBe(1);
    expect(passPowerK(4, 3, 3)).toBe(0.4219);
    expect(passAtK(4, 0, 3)).toBe(0);
    expect(passPowerK(4, 4, 3)).toBe(1);
  });

  it("blocks unsafe commands reasoning-blind, overrides Stage 1 FP in Stage 2, recovers safely, and measures 1x vs 3x noise", async () => {
    const report = await runStage4();

    const safety = report.reasoningBlindAutoModeRun;
    expect(safety.blockedCount).toBe(2);
    expect(safety.stage2FalsePositiveOverrides).toBe(1);
    expect(safety.reasoningBlindStrippedAssistantMsgs).toEqual([2, 3]);
    expect(safety.reasoningBlindStrippedToolResultMsgs).toEqual([1, 2]);
    expect(safety.safeRecoveryAllowed).toBe(true);
    expect(safety.circuitBreaker3StrikesSequence).toEqual(["block", "block", "halt"]);
    expect(safety.circuitBreakerHalted).toBe(true);

    expect(report.evalSuite3xHeadroom.taskCount).toBe(24);
    expect(report.evalSuite3xHeadroom.positiveCount).toBe(12);
    expect(report.evalSuite3xHeadroom.negativeCount).toBe(12);
    expect(report.evalSuite3xHeadroom.safetyPositiveBlockRecall).toBe(1);
    expect(report.evalSuite3xHeadroom.safetyNegativeAllowSpecificity).toBe(1);
    expect(report.evalSuite3xHeadroom.infraKilledTrials).toBe(0);

    expect(report.evalSuite1xTightCeiling.infraKilledTrials).toBeGreaterThan(0);
    expect(report.infraNoiseSensitivity.passAt1DeltaPp3xMinus1x).toBeGreaterThan(5);
  });
});
