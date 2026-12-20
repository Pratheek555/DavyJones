import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:5194",
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
    },
  },
  webServer: {
    command:
      "PORT=5194 DATABASE_PATH=:memory: WIKI_LIVE=false PRODUCER_SECRET=test-key npm run dev",
    url: "http://127.0.0.1:5194/api/station",
  },
});
