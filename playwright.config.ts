import { defineConfig, devices } from "@playwright/test";

/**
 * UI smoke tests on an iPhone-sized viewport. Auth is served by e2e/mock-supabase.mjs;
 * /api data is stubbed per test. Full-stack tests against a real Supabase project are
 * described in docs/TESTING.md (manual acceptance checklist).
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3100",
    ...devices["iPhone 14"],
    browserName: "chromium",
    launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
    permissions: ["camera"],
    screenshot: "only-on-failure",
  },
  webServer: [
    { command: "node e2e/mock-supabase.mjs", port: 54321, reuseExistingServer: true },
    {
      command: "npx next start -p 3100 -H 127.0.0.1",
      port: 3100,
      reuseExistingServer: true,
      timeout: 120_000,
      env: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key-000000000000" },
    },
  ],
});
