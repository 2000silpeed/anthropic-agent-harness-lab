import { describe, expect, it } from "vitest";
import { runStage1 } from "../src/stages/stage1-aci-skills-codemode.js";

describe("Stage 1: ACI, SKILL.md Progressive Disclosure & QuickJS Codemode", () => {
  it("measures concise/detailed ACI savings, Poka-yoke, SKILL.md progressive disclosure, and real QuickJS codemode", async () => {
    const report = await runStage1();

    expect(report.aciResponseFormat.tokenReductionPct).toBeGreaterThanOrEqual(70);
    expect(report.pokaYoke.badPathRejectedWithExample).toBe(true);
    expect(report.pokaYoke.goodPathAccepted).toBe(true);

    expect(report.progressiveSkillDisclosure.skillMetadataVisibleTurn0).toBe(true);
    expect(report.progressiveSkillDisclosure.skillBodyHiddenTurn0).toBe(true);
    expect(report.progressiveSkillDisclosure.level3ChecklistHiddenTurn0).toBe(true);
    expect(report.progressiveSkillDisclosure.agentsMemoryLoadedTurn0).toBe(true);
    expect(report.progressiveSkillDisclosure.skillReadOnDemandExecuted).toBe(true);
    expect(report.progressiveSkillDisclosure.turn0InitialPrefixStableAcrossTurns).toBe(true);

    expect(report.mcpCodemodeQuickJs.directDeclaredToolCount).toBe(42);
    expect(report.mcpCodemodeQuickJs.codemodeDeclaredToolCount).toBe(7);
    expect(report.mcpCodemodeQuickJs.upfrontToolSchemaReductionPct).toBeGreaterThanOrEqual(70);
    expect(report.mcpCodemodeQuickJs.codemodeExecutedWithoutError).toBe(true);
    expect(report.mcpCodemodeQuickJs.quickJsSearchMatches).toBeGreaterThanOrEqual(1);
    expect(report.mcpCodemodeQuickJs.quickJsAnomaliesReturned).toBe(5);
    expect(report.mcpCodemodeQuickJs.quickJsPiiTokensRedacted).toBe(3);
    expect(report.mcpCodemodeQuickJs.codemodePayloadReductionPct).toBeGreaterThanOrEqual(99);
    expect(report.mcpCodemodeQuickJs.codemodeStoreEntryPersisted).toBe(true);
  });
});
