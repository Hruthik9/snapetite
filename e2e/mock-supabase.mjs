// Minimal stand-in for Supabase Auth used ONLY by the UI smoke tests (e2e/).
// Data endpoints (/api/*) are intercepted per-test with Playwright fixtures.
import http from "node:http";

const user = { id: "00000000-0000-4000-8000-0000000000aa", aud: "authenticated", role: "authenticated", email: "test@example.com", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: { provider: "email" }, user_metadata: { display_name: "Alex" }, created_at: "2026-01-01T00:00:00Z" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = () => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, role: "authenticated", aud: "authenticated", email: user.email, exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000), session_id: "s1" })}.c2ln`;

http
  .createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(204);
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/auth/v1/token") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const b = raw ? JSON.parse(raw) : {};
        if (b.password && b.password !== "correct-horse") return send(400, { error: "invalid_grant", error_description: "Invalid login credentials", msg: "Invalid login credentials", code: "invalid_credentials" });
        send(200, { access_token: jwt(), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r1", user });
      });
      return;
    }
    if (url.pathname === "/auth/v1/user") {
      return (req.headers.authorization ?? "").startsWith("Bearer ey") ? send(200, user) : send(401, { msg: "no session" });
    }
    if (url.pathname === "/auth/v1/logout") return send(204);
    if (url.pathname.endsWith("/jwks.json")) return send(200, { keys: [] });
    send(404, { msg: "not mocked" });
  })
  .listen(54321, "127.0.0.1", () => console.log("mock supabase auth on :54321"));
