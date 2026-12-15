import { pathToFileURL } from "node:url";
import { parseLiveCliArgs } from "./core/runtime.js";
import { runStage0 } from "./stages/stage0-bare-core.js";
import { runStage1 } from "./stages/stage1-aci-skills-codemode.js";
import { runStage2 } from "./stages/stage2-relay-subagents.js";
import { runStage3 } from "./stages/stage3-evaluator-ablation.js";
import { runStage4 } from "./stages/stage4-safety-evals.js";

export async function runAllStages(opts?: { live?: boolean; modelSpec?: string }) {
  const stage0 = await runStage0(opts);
  const stage1 = await runStage1(opts);
  const stage2 = await runStage2(opts);
  const stage3 = await runStage3(opts);
  const stage4 = await runStage4(opts);
  return { stage0, stage1, stage2, stage3, stage4 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cli = parseLiveCliArgs();
  const summary = await runAllStages(cli);
  console.log(JSON.stringify(summary, null, 2));
}
