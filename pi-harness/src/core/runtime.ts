import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
  fauxToolCall,
  type Api,
  type FauxProviderHandle,
  type FauxResponseStep,
  type Model,
} from "@earendil-works/pi-ai";
import {
  createAgentSession,
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  type AgentSession,
  type InlineExtension,
  type ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { WireTelemetryRecorder } from "./telemetry.js";

export const PI_HARNESS_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

export interface LiveCliOptions {
  live: boolean;
  modelSpec?: string;
}

export function parseLiveCliArgs(argv: string[] = process.argv.slice(2)): LiveCliOptions {
  let live = false;
  let modelSpec: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--live") {
      live = true;
    } else if (arg === "--model" && argv[i + 1]) {
      modelSpec = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--model=")) {
      modelSpec = arg.slice("--model=".length);
    }
  }
  return { live, modelSpec };
}

export function resolveLiveModelSpec(explicit?: string): { provider: string; modelId: string } {
  const raw = explicit || process.env.PI_HARNESS_MODEL || process.env.HARNESS_LAB_MODEL;
  if (raw) {
    const slash = raw.indexOf("/");
    const colon = raw.indexOf(":");
    const sep = slash >= 0 ? slash : colon;
    if (sep > 0) {
      return { provider: raw.slice(0, sep), modelId: raw.slice(sep + 1) };
    }
    return { provider: "anthropic", modelId: raw };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return { provider: "anthropic", modelId: "claude-sonnet-4-6" };
  }
  if (process.env.OPENAI_API_KEY) {
    return { provider: "openai", modelId: "gpt-5.4" };
  }
  throw new Error(
    "Live mode (--live) requested, but no ANTHROPIC_API_KEY or OPENAI_API_KEY is configured in environment.",
  );
}

export interface CreateHarnessSessionOptions {
  cwd: string;
  label: string;
  live?: boolean;
  modelSpec?: string;
  fauxModelId?: string;
  fauxResponses?: FauxResponseStep[];
  systemPrompt?: string;
  appendSystemPrompt?: string[];
  tools?: string[];
  excludeTools?: string[];
  noTools?: "all" | "builtin";
  customTools?: ToolDefinition<any, any, any>[];
  extensionFactories?: InlineExtension[];
  additionalSkillPaths?: string[];
  noSkills?: boolean;
  noContextFiles?: boolean;
  sessionManager?: SessionManager;
  disableBuiltinExtensions?: string[];
}

export interface HarnessSessionBundle {
  session: AgentSession;
  telemetry: WireTelemetryRecorder;
  faux?: FauxProviderHandle;
  mode: "live" | "deterministic_scripted";
  modelId: string;
  dispose: () => void;
}

/**
 * Unified factory for Pi Agent sessions across Stage 0 -> Stage 4.
 * - Offline (default): registers Pi's native `fauxProvider` into an isolated `ModelRuntime` (zero network/API keys).
 * - Live (`--live`): resolves real provider credentials from env (`ANTHROPIC_API_KEY` / `OPENAI_API_KEY`).
 * - Always uses an isolated `agentDir` under os.tmpdir() so global `~/.pi` never leaks into measurements.
 */
export async function createHarnessSession(
  opts: CreateHarnessSessionOptions,
): Promise<HarnessSessionBundle> {
  const telemetry = new WireTelemetryRecorder(opts.label);
  const isolatedAgentDir = path.join(os.tmpdir(), "pi-harness-isolated-agent-dir");

  const modelRuntime = await ModelRuntime.create({
    refreshOnCreate: false,
    allowModelNetwork: false,
    modelsPath: null,
  });

  let model: Model<Api>;
  let faux: FauxProviderHandle | undefined;
  let mode: "live" | "deterministic_scripted" = "deterministic_scripted";

  if (opts.live) {
    const resolved = resolveLiveModelSpec(opts.modelSpec);
    if (resolved.provider === "anthropic" && process.env.ANTHROPIC_API_KEY) {
      await modelRuntime.setRuntimeApiKey("anthropic", process.env.ANTHROPIC_API_KEY);
    } else if (resolved.provider === "openai" && process.env.OPENAI_API_KEY) {
      await modelRuntime.setRuntimeApiKey("openai", process.env.OPENAI_API_KEY);
    }
    const found = modelRuntime.getModel(resolved.provider, resolved.modelId);
    if (!found) {
      throw new Error(
        `Model ${resolved.provider}/${resolved.modelId} not found in Pi ModelRuntime catalog.`,
      );
    }
    model = found;
    mode = "live";
  } else {
    const fauxId = opts.fauxModelId ?? `scripted-${opts.label}`;
    faux = fauxProvider({
      provider: `faux-${opts.label}`,
      api: `faux-api-${opts.label}`,
      models: [
        {
          id: fauxId,
          name: `Scripted Pi Model (${fauxId})`,
          reasoning: true,
          contextWindow: 200_000,
          maxTokens: 16_384,
        },
      ],
    });
    if (opts.fauxResponses) {
      faux.setResponses(opts.fauxResponses);
    }
    modelRuntime.registerNativeProvider(faux.provider);
    model = faux.getModel();
  }

  const settingsManager = SettingsManager.inMemory(
    {
      compaction: { enabled: false },
      retry: { enabled: false },
      codemode: { mode: "on" },
    },
    { projectTrusted: true },
  );

  const extensionFactories: InlineExtension[] = [
    { name: `telemetry-${opts.label}`, factory: telemetry.extension() },
    ...(opts.extensionFactories ?? []),
  ];

  const loader = new DefaultResourceLoader({
    cwd: opts.cwd,
    agentDir: isolatedAgentDir,
    settingsManager,
    noExtensions: true,
    noPromptTemplates: true,
    noThemes: true,
    noSkills: opts.noSkills ?? true,
    noContextFiles: opts.noContextFiles ?? true,
    additionalSkillPaths: opts.additionalSkillPaths,
    systemPrompt: opts.systemPrompt,
    appendSystemPrompt: opts.appendSystemPrompt,
    extensionFactories,
    disabledBuiltinExtensions: opts.disableBuiltinExtensions ?? ["mcp", "tool_search"],
  });
  await loader.reload();

  const { session } = await createAgentSession({
    cwd: opts.cwd,
    agentDir: isolatedAgentDir,
    modelRuntime,
    model,
    thinkingLevel: "off",
    tools: opts.tools,
    excludeTools: opts.excludeTools,
    noTools: opts.noTools,
    customTools: opts.customTools,
    resourceLoader: loader,
    sessionManager: opts.sessionManager ?? SessionManager.inMemory(opts.cwd),
    settingsManager,
  });

  return {
    session,
    telemetry,
    faux,
    mode,
    modelId: model.id,
    dispose: () => session.dispose(),
  };
}

export function extractLastAssistantText(session: AgentSession): string {
  const msgs = session.messages;
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const msg = msgs[i];
    if (msg.role === "assistant") {
      if (typeof msg.content === "string") return msg.content;
      if (Array.isArray(msg.content)) {
        return msg.content
          .filter((b): b is { type: "text"; text: string } => b.type === "text")
          .map((b) => b.text)
          .join("\n");
      }
    }
  }
  return "";
}

export { fauxAssistantMessage, fauxText, fauxToolCall };
