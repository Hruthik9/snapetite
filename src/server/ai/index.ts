import "server-only";
import { env } from "../env";
import { log } from "../log";
import { GeminiProvider } from "./gemini";
import { OpenAIProvider } from "./openai";
import { AIError, type AIProvider, type StructuredRequest, type StructuredResult } from "./provider";

export * from "./provider";

/**
 * Errors worth retrying on the other provider: quota/billing (429, insufficient_quota),
 * auth (401/403 — e.g. a revoked key), overload/5xx, timeouts, and malformed output.
 * Refusals are NOT retried — a content decision shouldn't be shopped around.
 */
export function isFailoverError(e: unknown): boolean {
  if (!(e instanceof AIError)) return true;
  return e.code === "provider_error" || e.code === "timeout" || e.code === "invalid_output" || e.code === "unavailable";
}

/** Tries `primary`; on a failover-worthy error, retries once on `secondary`. */
export class FailoverProvider implements AIProvider {
  constructor(
    private readonly primary: AIProvider,
    private readonly secondary: AIProvider,
  ) {}
  get name() {
    return this.primary.name;
  }
  get model() {
    return this.primary.model;
  }
  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    try {
      return await this.primary.generateStructured(req);
    } catch (e) {
      if (!isFailoverError(e)) throw e;
      log("warn", "ai_failover", { from: this.primary.name, to: this.secondary.name, err: e instanceof Error ? e.message.slice(0, 200) : String(e) });
      return this.secondary.generateStructured(req);
    }
  }
}

/**
 * Provider selected by AI_PROVIDER. When both keys are configured, the other provider is
 * an automatic fallback (e.g. OpenAI out of credits → Gemini). One key → that provider.
 */
export function getAIProvider(): AIProvider {
  const e = env();
  const make = (name: "openai" | "gemini"): AIProvider | null => {
    if (name === "openai" && e.OPENAI_API_KEY) return new OpenAIProvider(e.OPENAI_API_KEY, e.OPENAI_MODEL);
    if (name === "gemini" && e.GEMINI_API_KEY) return new GeminiProvider(e.GEMINI_API_KEY, e.GEMINI_MODEL);
    return null;
  };
  const primary = make(e.AI_PROVIDER);
  const secondary = make(e.AI_PROVIDER === "openai" ? "gemini" : "openai");
  if (primary && secondary) return new FailoverProvider(primary, secondary);
  const p = primary ?? secondary;
  if (!p) {
    throw new AIError(
      "AI recognition is not configured. Set OPENAI_API_KEY or GEMINI_API_KEY on the server.",
      "unavailable",
    );
  }
  return p;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
}
