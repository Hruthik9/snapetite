import "server-only";

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** Structured JSON logging (Vercel ingests stdout). Never log secrets, image bytes or tokens. */
export function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  const min = (process.env.LOG_LEVEL as Level) || "info";
  if (ORDER[level] < ORDER[min]) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields }, (_k, v) =>
    v instanceof Error ? { name: v.name, message: v.message, stack: v.stack } : v,
  );
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/**
 * Error monitoring hook. Logs structurally; if SENTRY_DSN is configured, forward via
 * the Sentry envelope endpoint without adding an SDK dependency.
 */
export async function reportError(err: unknown, context: Record<string, unknown> = {}) {
  log("error", "unhandled_error", { err, ...context });
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace("/", "");
    const key = u.username;
    const e = err instanceof Error ? err : new Error(String(err));
    const event = {
      event_id: crypto.randomUUID().replace(/-/g, ""),
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      exception: { values: [{ type: e.name, value: e.message, stacktrace: undefined }] },
      extra: context,
    };
    const envelope = `${JSON.stringify({ event_id: event.event_id, dsn })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}`;
    await fetch(`${u.protocol}//${u.host}/api/${projectId}/envelope/?sentry_key=${key}&sentry_version=7`, {
      method: "POST",
      body: envelope,
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* monitoring must never break requests */
  }
}
