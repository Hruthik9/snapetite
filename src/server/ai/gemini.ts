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
    try {
      const res = await this.client.models.generateContent({
        model: this.model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: toStrictJsonSchema(req.schema),
          temperature: 0.1,
          abortSignal: AbortSignal.timeout(timeout),
        },
      });
      if (res.promptFeedback?.blockReason) throw new AIError("The AI model declined to analyze this image", "refused");
      text = res.text;
    } catch (e) {
      if (e instanceof AIError) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      if (/abort|timeout/i.test(msg)) throw new AIError("AI request timed out", "timeout");
      throw new AIError(`Gemini request failed: ${msg}`, "provider_error");
    }
    const data = parseStructured(text, req.schema);
    return { data, provider: this.name, model: this.model, latencyMs: Date.now() - started };
  }
}
