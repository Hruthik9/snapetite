import "server-only";
import { z } from "zod";

export interface AIImage {
  mime: string;
  base64: string;
}

export interface StructuredRequest<T> {
  system: string;
  prompt: string;
  images?: AIImage[];
  schema: z.ZodType<T>;
  schemaName: string;
  /** soft deadline; providers abort after this */
  timeoutMs?: number;
}

export interface StructuredResult<T> {
  data: T;
  provider: string;
  model: string;
  latencyMs: number;
}

export interface AIProvider {
  readonly name: "openai" | "gemini";
  readonly model: string;
  generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

export class AIError extends Error {
  constructor(
    message: string,
    public readonly code: "unavailable" | "invalid_output" | "timeout" | "provider_error" | "refused",
  ) {
    super(message);
    this.name = "AIError";
  }
}

/**
 * Convert a Zod schema into strict-mode compatible JSON Schema:
 * every object closed (additionalProperties:false) with all keys required, no $schema.
 */
export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { target: "draft-7", io: "output" }) as Record<string, unknown>;
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== "object") return node;
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "$schema" || k === "default") continue;
      o[k] = walk(v);
    }
    if (o.type === "object" && o.properties && typeof o.properties === "object") {
      o.additionalProperties = false;
      o.required = Object.keys(o.properties as object);
    }
    return o;
  };
  return walk(raw) as Record<string, unknown>;
}

/** Parse model text as JSON and validate; throws AIError on any mismatch (never silently accepted). */
export function parseStructured<T>(text: string | undefined | null, schema: z.ZodType<T>): T {
  if (!text) throw new AIError("Empty model response", "invalid_output");
  let json: unknown;
  try {
    json = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new AIError("Model returned malformed JSON", "invalid_output");
  }
  const r = schema.safeParse(json);
  if (!r.success) {
    throw new AIError(`Model output failed validation: ${r.error.issues.slice(0, 3).map((i) => i.path.join(".") + " " + i.message).join("; ")}`, "invalid_output");
  }
  return r.data;
}
