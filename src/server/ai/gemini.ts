import "server-only";
import { GoogleGenAI } from "@google/genai";
import { log } from "../log";
import { AIError, parseStructured, toStrictJsonSchema, type AIProvider, type StructuredRequest, type StructuredResult } from "./provider";

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

function extractCleanError(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    const m = raw.match(/"message"\s*:\s*"([^"]+)"/);
    if (m?.[1]) return m[1];
  }
  return raw;
}

export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  private client: GoogleGenAI;
  constructor(apiKey: string, readonly model: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const started = Date.now();
    const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [{ text: req.prompt }];
    for (const img of req.images ?? []) parts.push({ inlineData: { mimeType: img.mime, data: img.base64 } });
    const timeout = req.timeoutMs ?? 45_000;

    // Deduplicate candidate models starting with the configured model
    const candidateModels = Array.from(new Set([this.model, ...FALLBACK_MODELS]));
    let usedModel = this.model;
    let text: string | undefined;
    let lastErrorMsg = "";

    modelLoop: for (const currentModel of candidateModels) {
      usedModel = currentModel;
      let useSchema = true;
      const schemaText = JSON.stringify(toStrictJsonSchema(req.schema));

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await this.client.models.generateContent({
            model: currentModel,
            contents: [
              {
                role: "user",
                parts: useSchema ? parts : [...parts, { text: `Respond with JSON matching exactly this JSON Schema (use null for unknown values):\n${schemaText}` }],
              },
            ],
            config: {
              systemInstruction: req.system,
              responseMimeType: "application/json",
              ...(useSchema ? { responseJsonSchema: toStrictJsonSchema(req.schema) } : {}),
              temperature: 0.1,
              abortSignal: AbortSignal.timeout(timeout),
            },
          });
          if (res.promptFeedback?.blockReason) throw new AIError("The AI model declined to analyze this image", "refused");
          text = res.text;
          break modelLoop;
        } catch (e) {
          if (e instanceof AIError) throw e;
          const msg = e instanceof Error ? e.message : String(e);
          lastErrorMsg = msg;
          if (/abort|timeout/i.test(msg)) throw new AIError("AI request timed out", "timeout");
          if (useSchema && /400|INVALID_ARGUMENT/i.test(msg) && /schema|anyOf|type/i.test(msg)) {
            useSchema = false;
            continue;
          }
          if (/503|UNAVAILABLE|high demand|404|NOT_FOUND|RESOURCE_EXHAUSTED|429/i.test(msg)) {
            log("warn", "gemini_model_fallback", { model: currentModel, err: msg.slice(0, 200) });
            break; // Try next model in candidateModels
          }
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1000));
            continue;
          }
          break;
        }
      }
    }

    if (!text) {
      throw new AIError(`Gemini request failed: ${extractCleanError(lastErrorMsg)}`, "provider_error");
    }

    const data = parseStructured(text, req.schema);
    return { data, provider: this.name, model: usedModel, latencyMs: Date.now() - started };
  }
}
