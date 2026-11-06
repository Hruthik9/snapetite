import "server-only";
import { GoogleGenAI } from "@google/genai";
import { AIError, parseStructured, toStrictJsonSchema, type AIProvider, type StructuredRequest, type StructuredResult } from "./provider";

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
    let text: string | undefined;
    // Some Gemini models reject parts of a strict JSON Schema (anyOf/null unions). On a schema
    // 400 we retry once with the schema in the prompt instead; Zod still validates the output.
    let useSchema = true;
    const schemaText = JSON.stringify(toStrictJsonSchema(req.schema));
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await this.client.models.generateContent({
          model: this.model,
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
        break;
      } catch (e) {
        if (e instanceof AIError) throw e;
        const msg = e instanceof Error ? e.message : String(e);
        if (/abort|timeout/i.test(msg)) throw new AIError("AI request timed out", "timeout");
        if (useSchema && /400|INVALID_ARGUMENT/i.test(msg) && /schema|anyOf|type/i.test(msg)) {
          useSchema = false;
          continue;
        }
        if (/503|UNAVAILABLE|high demand/i.test(msg) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        throw new AIError(`Gemini request failed: ${msg}`, "provider_error");
      }
    }
    const data = parseStructured(text, req.schema);
    return { data, provider: this.name, model: this.model, latencyMs: Date.now() - started };
  }
}
