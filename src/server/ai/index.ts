import "server-only";
import { env } from "../env";
import { GeminiProvider } from "./gemini";
import { OpenAIProvider } from "./openai";
import { AIError, type AIProvider } from "./provider";

export * from "./provider";

/**
 * Provider selected by AI_PROVIDER. If the selected provider has no key but the other
 * does, the other is used (logged by callers via result.provider). No key → AIError.
 */
export function getAIProvider(): AIProvider {
  const e = env();
  const make = (name: "openai" | "gemini"): AIProvider | null => {
    if (name === "openai" && e.OPENAI_API_KEY) return new OpenAIProvider(e.OPENAI_API_KEY, e.OPENAI_MODEL);
    if (name === "gemini" && e.GEMINI_API_KEY) return new GeminiProvider(e.GEMINI_API_KEY, e.GEMINI_MODEL);
    return null;
  };
  const p = make(e.AI_PROVIDER) ?? make(e.AI_PROVIDER === "openai" ? "gemini" : "openai");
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
