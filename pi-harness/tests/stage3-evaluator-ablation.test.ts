import { describe, expect, it } from "vitest";
import { runStage3 } from "../src/stages/stage3-evaluator-ablation.js";

describe("Stage 3: Adversarial Evaluator Loop, Brain-Hands Swap & Model Ablation", () => {
  it("rejects unverified draft via agent_before_settle, swaps execution hands, and strips scaffolding per tier", async () => {
    const report = await runStage3();

    expect(report.adversarialEvaluatorLoop.evaluationCount).toBe(2);
    expect(report.adversarialEvaluatorLoop.verdictsSequence).toEqual(["needs_revision", "satisfied"]);
    expect(report.adversarialEvaluatorLoop.generatorTurns).toBe(2);
    expect(report.adversarialEvaluatorLoop.firstPassFailedCriteria).toHaveLength(2);
    expect(report.adversarialEvaluatorLoop.finalPassAllPassed).toBe(true);
    expect(report.adversarialEvaluatorLoop.evaluatorVerdictsPersistedInSession).toBe(2);

    expect(report.brainHandsExecutionSwap.localBashOk).toBe(true);
    expect(report.brainHandsExecutionSwap.remoteSandboxBashOk).toBe(true);
    expect(report.brainHandsExecutionSwap.remoteSandboxCommandsCaptured).toEqual([
      "echo hands-remote-ok",
    ]);

    expect(report.modelTierAblation.profiles["sonnet-full"].declaredToolCount).toBe(5);
    expect(report.modelTierAblation.profiles["opus-slim"].declaredToolCount).toBe(3);
    expect(report.modelTierAblation.profiles["bare-minimal"].declaredToolCount).toBe(1);
    expect(report.modelTierAblation.toolsStrippedInOpusSlim).toEqual(["bash", "delegate_subagent"]);
    expect(report.modelTierAblation.systemPromptCharsSavedOpusVsSonnet).toBeGreaterThan(200);
    expect(report.modelTierAblation.bareMinimalZeroRequiredMiddlewareLockIn).toBe(true);
  });
});
