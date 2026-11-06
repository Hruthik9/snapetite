import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AIError, FailoverProvider, type AIProvider } from "./index";

const req = { system: "s", prompt: "p", schema: z.object({ ok: z.boolean() }), schemaName: "t" };
const fake = (name: "openai" | "gemini", impl: () => Promise<unknown>): AIProvider => ({
  name,
  model: name + "-m",
  generateStructured: vi.fn(impl) as AIProvider["generateStructured"],
});

describe("FailoverProvider", () => {
  it("uses the primary when it succeeds", async () => {
    const a = fake("openai", async () => ({ data: { ok: true }, provider: "openai", model: "x", latencyMs: 1 }));
    const b = fake("gemini", async () => ({ data: { ok: false }, provider: "gemini", model: "y", latencyMs: 1 }));
    const r = await new FailoverProvider(a, b).generateStructured(req);
    expect(r.provider).toBe("openai");
    expect(b.generateStructured).not.toHaveBeenCalled();
  });
  it("falls over on quota / provider errors", async () => {
    const a = fake("openai", async () => {
      throw new AIError("OpenAI request failed: 429 insufficient_quota", "provider_error");
    });
    const b = fake("gemini", async () => ({ data: { ok: true }, provider: "gemini", model: "y", latencyMs: 1 }));
    const r = await new FailoverProvider(a, b).generateStructured(req);
    expect(r.provider).toBe("gemini");
  });
  it("does not shop refusals to another provider", async () => {
    const a = fake("openai", async () => {
      throw new AIError("declined", "refused");
    });
    const b = fake("gemini", async () => ({ data: { ok: true }, provider: "gemini", model: "y", latencyMs: 1 }));
    await expect(new FailoverProvider(a, b).generateStructured(req)).rejects.toThrow("declined");
    expect(b.generateStructured).not.toHaveBeenCalled();
  });
});
