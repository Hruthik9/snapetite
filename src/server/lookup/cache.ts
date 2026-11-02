import "server-only";

/** Small per-instance TTL cache for public database responses (never user data). */
export class TTLCache<V> {
  private map = new Map<string, { v: V; exp: number }>();
  constructor(private ttlMs: number, private max = 500) {}
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.map.delete(k);
      return undefined;
    }
    this.map.delete(k);
    this.map.set(k, e);
    return e.v;
  }
  set(k: string, v: V) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value as string);
    this.map.set(k, { v, exp: Date.now() + this.ttlMs });
  }
}

export class UpstreamError extends Error {
  constructor(public readonly source: string, message: string, public readonly status?: number) {
    super(`${source}: ${message}`);
    this.name = "UpstreamError";
  }
}

export async function fetchJson<T>(source: string, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T | null> {
  const { timeoutMs = 8000, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch (e) {
    throw new UpstreamError(source, e instanceof Error && e.name === "TimeoutError" ? "timed out" : "network error");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new UpstreamError(source, `HTTP ${res.status}`, res.status);
  return (await res.json()) as T;
}
