import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.pw.ts",
  forbidOnly: Boolean(process.env.CI),
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
  },
  webServer: [
    ...(process.env.CI
      ? [
          {
            command:
              "java -jar ../backend/target/shopverse-backend.jar --spring.profiles.active=dev,catalog-seed --server.address=127.0.0.1 --SHOPVERSE_OTP_DEMO=true",
            url: "http://localhost:8080/api/health",
            timeout: 60_000,
          },
        ]
      : []),
    {
      command: "npm run dev -- --host localhost --port 5173 --strictPort",
      env: { VITE_API_BASE_URL: "http://localhost:8080" },
      url: "http://localhost:5173",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
