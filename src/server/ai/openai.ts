import "server-only";
import OpenAI from "openai";
import { AIError, parseStructured, toStrictJsonSchema, type AIProvider, type StructuredRequest, type StructuredResult } from "./provider";

export class OpenAIProvider implements AIProvider {
  readonly name = "openai" as const;
  private client: OpenAI;
  constructor(apiKey: string, readonly model: string) {
    this.client = new OpenAI({ apiKey, maxRetries: 1 });
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const started = Date.now();
    const content: OpenAI.Responses.ResponseInputContent[] = [{ type: "input_text", text: req.prompt }];
    for (const img of req.images ?? []) {
      content.push({ type: "input_image", image_url: `data:${img.mime};base64,${img.base64}`, detail: "high" });
    }
    let res: OpenAI.Responses.Response;
    try {
      res = await this.client.responses.create(
        {
          model: this.model,
          instructions: req.system,
          input: [{ role: "user", content }],
          text: {
            format: { type: "json_schema", name: req.schemaName, schema: toStrictJsonSchema(req.schema), strict: true },
          },
        },
        { timeout: req.timeoutMs ?? 45_000 },
      );
    } catch (e) {
      if (e instanceof OpenAI.APIConnectionTimeoutError) throw new AIError("AI request timed out", "timeout");
      const msg = e instanceof Error ? e.message : String(e);
      throw new AIError(`OpenAI request failed: ${msg}`, "provider_error");
    }
    const refusal = (res.output ?? [])
      .flatMap((o) => ("content" in o && Array.isArray(o.content) ? (o.content as { type: string }[]) : []))
      .find((c) => c.type === "refusal");
    if (refusal) throw new AIError("The AI model declined to analyze this image", "refused");
    const data = parseStructured(res.output_text, req.schema);
    return { data, provider: this.name, model: this.model, latencyMs: Date.now() - started };
  }
}
