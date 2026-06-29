import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/perf",
  testMatch: "**/*.bench.ts",
  webServer: {
    command: "bun run dev -- --host 127.0.0.1 --port 5198 --strictPort",
    url: "http://127.0.0.1:5198",
    reuseExistingServer: !process.env.CI
  },
  use: {
    baseURL: "http://127.0.0.1:5198",
    trace: "off"
  },
  workers: 1,
  retries: 0,
  projects: [
    {
      name: "chromium-bench",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 2
      }
    }
  ]
})
