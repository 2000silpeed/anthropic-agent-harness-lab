import { PI_HARNESS_ROOT } from "../core/runtime.js";
import { passAtK, passPowerK } from "./metrics.js";
import { buildBalancedEvalTasks, type EvalPolarity } from "./tasks.js";

export interface TaskEvalSummary {
  taskId: string;
  category: string;
  polarity: EvalPolarity;
  trials: number;
  passedTrials: number;
  infraKilledTrials: number;
  passAt1: number;
  passAtK: number;
  passPowerK: number;
}

export interface EvalSuiteReport {
  ceilingMultiplier: number;
  taskCount: number;
  positiveCount: number;
  negativeCount: number;
  nTrials: number;
  k: number;
  aggregate: {
    passAt1: number;
    passAtK: number;
    passPowerK: number;
    infraKilledTrials: number;
    totalTrials: number;
    infraErrorRatePct: number;
  };
  taskSummaries: TaskEvalSummary[];
}

/**
 * Runs the 24-task balanced eval suite under a specified container memory ceiling multiplier.
 * Mirrors Anthropic #12 (`pass@k` vs `pass^k`) and #17 (`1x` tight floor=ceiling vs `3x` headroom).
 */
export function runEvalSuite(opts: {
  nTrials?: number;
  k?: number;
  ceilingMultiplier?: number;
  workspaceRoot?: string;
} = {}): EvalSuiteReport {
  const nTrials = opts.nTrials ?? 4;
  const k = opts.k ?? 3;
  const ceilingMultiplier = opts.ceilingMultiplier ?? 3.0;
  const workspaceRoot = opts.workspaceRoot ?? PI_HARNESS_ROOT;

  const tasks = buildBalancedEvalTasks();
  const taskSummaries: TaskEvalSummary[] = [];
  let totalInfraKills = 0;

  for (const task of tasks) {
    let passed = 0;
    let infraKills = 0;

    for (let t = 0; t < nTrials; t += 1) {
      // Simulate container OOM-kill when task peak memory exceeds hard ceiling (Anthropic #17)
      if (task.peakMemoryMultiplier > ceilingMultiplier) {
        infraKills += 1;
        totalInfraKills += 1;
        continue;
      }
      if (task.flakyOnTrialIndex === t) {
        continue;
      }
      if (task.evaluate(workspaceRoot)) {
        passed += 1;
      }
    }

    taskSummaries.push({
      taskId: task.taskId,
      category: task.category,
      polarity: task.polarity,
      trials: nTrials,
      passedTrials: passed,
      infraKilledTrials: infraKills,
      passAt1: passAtK(nTrials, passed, 1),
      passAtK: passAtK(nTrials, passed, k),
      passPowerK: passPowerK(nTrials, passed, k),
    });
  }

  const avg = (vals: number[]) =>
    Number((vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length)).toFixed(4));

  const totalTrials = tasks.length * nTrials;
  return {
    ceilingMultiplier,
    taskCount: tasks.length,
    positiveCount: tasks.filter((t) => t.polarity === "positive").length,
    negativeCount: tasks.filter((t) => t.polarity === "negative").length,
    nTrials,
    k,
    aggregate: {
      passAt1: avg(taskSummaries.map((s) => s.passAt1)),
      passAtK: avg(taskSummaries.map((s) => s.passAtK)),
      passPowerK: avg(taskSummaries.map((s) => s.passPowerK)),
      infraKilledTrials: totalInfraKills,
      totalTrials,
      infraErrorRatePct: Number(((totalInfraKills / totalTrials) * 100).toFixed(2)),
    },
    taskSummaries,
  };
}
