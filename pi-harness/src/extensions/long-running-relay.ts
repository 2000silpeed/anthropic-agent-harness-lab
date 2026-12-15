import fs from "node:fs";
import path from "node:path";
import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";

export interface FeatureItem {
  id: string;
  category: string;
  description: string;
  verificationStep: string;
  passes: boolean;
  verifiedBy?: string;
  verifiedNote?: string;
}

export interface FeatureListDocument {
  project: string;
  schemaVersion: number;
  features: FeatureItem[];
}

export interface SessionHandoffState {
  totalFeatures: number;
  completedFeatures: number;
  pendingFeatures: number;
  nextFeature: FeatureItem | null;
  progressLines: string[];
}

export const FEATURE_LIST_FILE = "feature_list.json";
export const PROGRESS_LOG_FILE = "pi-progress.txt";
export const INIT_SCRIPT_FILE = "init.sh";

export function initializeLongRunningWorkspace(
  workspaceRoot: string,
  features: Array<Omit<FeatureItem, "passes">>,
  projectName = "pi-harness-relay",
): SessionHandoffState {
  fs.mkdirSync(workspaceRoot, { recursive: true });
  const doc: FeatureListDocument = {
    project: projectName,
    schemaVersion: 1,
    features: features.map((f) => ({ ...f, passes: false })),
  };
  fs.writeFileSync(
    path.join(workspaceRoot, FEATURE_LIST_FILE),
    JSON.stringify(doc, null, 2) + "\n",
    "utf-8",
  );
  fs.writeFileSync(
    path.join(workspaceRoot, PROGRESS_LOG_FILE),
    `[Initializer] Created ${FEATURE_LIST_FILE} with ${doc.features.length} pending features (all passes=false).\n`,
    "utf-8",
  );
  fs.writeFileSync(
    path.join(workspaceRoot, INIT_SCRIPT_FILE),
    `#!/usr/bin/env bash\nset -euo pipefail\necho "smoke-check: ok"\n`,
    { encoding: "utf-8", mode: 0o755 },
  );
  return loadSessionHandoff(workspaceRoot);
}

export function loadSessionHandoff(workspaceRoot: string): SessionHandoffState {
  const listPath = path.join(workspaceRoot, FEATURE_LIST_FILE);
  const progressPath = path.join(workspaceRoot, PROGRESS_LOG_FILE);

  const doc = JSON.parse(fs.readFileSync(listPath, "utf-8")) as FeatureListDocument;
  const progressLines = fs.existsSync(progressPath)
    ? fs
        .readFileSync(progressPath, "utf-8")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    : [];

  const completed = doc.features.filter((f) => f.passes).length;
  const nextFeature = doc.features.find((f) => !f.passes) ?? null;

  return {
    totalFeatures: doc.features.length,
    completedFeatures: completed,
    pendingFeatures: doc.features.length - completed,
    nextFeature,
    progressLines,
  };
}

export function markFeatureVerified(
  workspaceRoot: string,
  featureId: string,
  opts: {
    verificationNote: string;
    verifiedBy: string;
    sessionLabel: string;
  },
): SessionHandoffState {
  const listPath = path.join(workspaceRoot, FEATURE_LIST_FILE);
  const progressPath = path.join(workspaceRoot, PROGRESS_LOG_FILE);

  const doc = JSON.parse(fs.readFileSync(listPath, "utf-8")) as FeatureListDocument;
  const target = doc.features.find((f) => f.id === featureId);
  if (!target) {
    throw new Error(`Feature "${featureId}" not found in ${FEATURE_LIST_FILE}`);
  }
  target.passes = true;
  target.verifiedBy = opts.verifiedBy;
  target.verifiedNote = opts.verificationNote;

  fs.writeFileSync(listPath, JSON.stringify(doc, null, 2) + "\n", "utf-8");
  fs.appendFileSync(
    progressPath,
    `[${opts.sessionLabel}] Verified ${featureId} (${opts.verifiedBy}): ${opts.verificationNote}\n`,
    "utf-8",
  );
  return loadSessionHandoff(workspaceRoot);
}

/**
 * Pi Extension that enforces Anthropic #9 single-feature relay discipline:
 * - Injects the durable handoff snapshot before the agent starts a turn.
 * - Appends a structured `relay_checkpoint` custom entry to Pi's JSONL SessionManager.
 */
export function createLongRunningRelayExtension(workspaceRoot: string): ExtensionFactory {
  return (pi) => {
    pi.on("before_agent_start", (event) => {
      const listPath = path.join(workspaceRoot, FEATURE_LIST_FILE);
      if (!fs.existsSync(listPath)) return undefined;
      const handoff = loadSessionHandoff(workspaceRoot);
      const nextSummary = handoff.nextFeature
        ? `${handoff.nextFeature.id}: ${handoff.nextFeature.description}`
        : "ALL_FEATURES_COMPLETE";

      pi.appendEntry("relay_checkpoint", {
        completed: handoff.completedFeatures,
        pending: handoff.pendingFeatures,
        nextFeatureId: handoff.nextFeature?.id ?? null,
      });

      return {
        systemPrompt: `${event.systemPrompt}\n\n[Relay State] Completed ${handoff.completedFeatures}/${handoff.totalFeatures}. Work ONLY on next pending feature: ${nextSummary}.`,
      };
    });
  };
}
