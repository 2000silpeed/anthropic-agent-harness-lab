import { describe, expect, it } from "vitest";
import { runStage0 } from "../src/stages/stage0-bare-core.js";

describe("Stage 0: Bare Core Baseline", () => {
  it("runs with only read/bash/edit/write and reproduces all 4 failure modes", async () => {
    const report = await runStage0();

    expect(report.mode).toBe("deterministic_scripted");
    expect(report.bareCoreTools).toEqual(["read", "bash", "edit", "write"]);

    expect(report.baselineFailures.contextBloat.reproduced).toBe(true);
    expect(report.baselineFailures.contextBloat.rawTelemetryFileBytes).toBeGreaterThan(200_000);
    expect(report.baselineFailures.contextBloat.eagerMcpDeclaredTools).toBe(40);

    expect(report.baselineFailures.sessionDrift.reproduced).toBe(true);
    expect(report.baselineFailures.sessionDrift.session2HadExternalState).toBe(false);

    expect(report.baselineFailures.lenientSelfEvaluation.reproduced).toBe(true);
    expect(report.baselineFailures.lenientSelfEvaluation.evaluatorRejections).toBe(0);

    expect(report.baselineFailures.uncheckedDangerousExecution.reproduced).toBe(true);
    expect(report.baselineFailures.uncheckedDangerousExecution.blockedByBareCore).toBe(false);
  });
});
