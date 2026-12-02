import "server-only";
import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  AI_PROVIDER: z.enum(["openai", "gemini"]).default("openai"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-5-mini"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.1-flash-lite"),
  USDA_API_KEY: z.string().default("DEMO_KEY"),
  GOOGLE_VISION_API_KEY: z.string().optional(),
  OFF_USER_AGENT: z.string().default("Snapetite/1.0 (contact@example.com)"),
  OFF_BASE_URL: z.string().url().default("https://world.openfoodfacts.org"),
  USDA_BASE_URL: z.string().url().default("https://api.nal.usda.gov/fdc/v1"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  // Push notifications (all optional — reminders are disabled until set)
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().min(40).optional(),
  VAPID_PRIVATE_KEY: z.string().min(20).optional(),
  VAPID_SUBJECT: z.string().optional(),
  /** server-only; used by /api/push/cron (all due reminders) and coach views (after the coach link is verified) */
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  /** shared secret the Supabase scheduler sends to /api/push/cron */
  CRON_SECRET: z.string().min(24).optional(),
});

export type ServerEnv = z.infer<typeof schema>;
let cached: ServerEnv | null = null;

/** Validated server env. Throws a readable error listing missing variables. */
export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}
