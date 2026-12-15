import { describe, expect, it } from "vitest";
import { runStage2 } from "../src/stages/stage2-relay-subagents.js";

describe("Stage 2: Long-Running Relay & Isolated Subagents", () => {
  it("relays feature_list.json across fresh JSONL sessions and compresses telemetry inside isolated subagent", async () => {
    const report = await runStage2();

    expect(report.longRunningRelay.initialPending).toBe(3);
    expect(report.longRunningRelay.afterSession1Completed).toBe(1);
    expect(report.longRunningRelay.afterSession1NextFeature).toBe("F-02");
    expect(report.longRunningRelay.afterSession2Completed).toBe(2);
    expect(report.longRunningRelay.afterSession2Pending).toBe(1);
    expect(report.longRunningRelay.afterSession2NextFeature).toBe("F-03");
    expect(report.longRunningRelay.progressLogEntries).toBe(3);
    expect(report.longRunningRelay.jsonlSessionFilesPersisted).toBe(2);
    expect(report.longRunningRelay.relayCheckpointsRecorded).toBe(2);

    expect(report.isolatedSubagent.parentToolsExecuted).toEqual(["delegate_subagent"]);
    expect(report.isolatedSubagent.subagentToolsExecuted).toEqual(["filter_large_telemetry_dataset"]);
    expect(report.isolatedSubagent.subagentIsolatedFromParentTools).toBe(true);
    expect(report.isolatedSubagent.subagentInitialMessageCount).toBe(2);
    expect(report.isolatedSubagent.payloadCompressionPct).toBeGreaterThanOrEqual(99.5);
    expect(report.isolatedSubagent.parentUsageRecordedSubagentCost).toBe(true);
  });
});
