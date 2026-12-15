import { afterEach, describe, expect, it } from "vitest";
import { parseLiveCliArgs, resolveLiveModelSpec } from "../src/core/runtime.js";

describe("Runtime CLI & Live Model Configuration", () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it("parses --live and --model CLI flags cleanly", () => {
    expect(parseLiveCliArgs([])).toEqual({ live: false, modelSpec: undefined });
    expect(parseLiveCliArgs(["--live", "--model", "anthropic/claude-opus-4-6"])).toEqual({
      live: true,
      modelSpec: "anthropic/claude-opus-4-6",
    });
    expect(parseLiveCliArgs(["--live", "--model=openai/gpt-5.4"])).toEqual({
      live: true,
      modelSpec: "openai/gpt-5.4",
    });
  });

  it("fails loudly when --live is requested without API keys or explicit model", () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.PI_HARNESS_MODEL;
    delete process.env.HARNESS_LAB_MODEL;

    expect(() => resolveLiveModelSpec()).toThrow(/No ANTHROPIC_API_KEY or OPENAI_API_KEY/i);
  });

  it("resolves provider and modelId from env or explicit spec", () => {
    delete process.env.PI_HARNESS_MODEL;
    delete process.env.HARNESS_LAB_MODEL;
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    expect(resolveLiveModelSpec()).toEqual({
      provider: "anthropic",
      modelId: "claude-sonnet-4-6",
    });
    expect(resolveLiveModelSpec("openai:gpt-5.4")).toEqual({
      provider: "openai",
      modelId: "gpt-5.4",
    });
  });
});
