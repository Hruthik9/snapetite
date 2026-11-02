// drizzle-kit emits CREATE TABLE for referenced auth.users; Supabase owns that table.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = "supabase/migrations";
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
  const src = readFileSync(`${dir}/${f}`, "utf8");
  const out = src.replace(/CREATE TABLE "auth"\."users" \([\s\S]*?\);\n?--> statement-breakpoint\n?/g, "");
  if (out !== src) { writeFileSync(`${dir}/${f}`, out); console.log("stripped auth.users from", f); }
}
