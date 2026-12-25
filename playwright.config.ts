import { generateKeyPairSync } from "node:crypto";
import { defineConfig } from "@playwright/test";

const APP = "http://localhost:3210";
const STRIPE = "http://localhost:3211";
const key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  // Uses the installed Chrome with a clean temporary profile.
  use: { baseURL: APP, channel: "chrome", trace: "retain-on-failure" },
  webServer: [
    { command: "node e2e/stripe-mock.mjs", url: `${STRIPE}/health` },
    {
      command: "npx next start -p 3210",
      url: APP,
      env: {
        APP_URL: APP,
        STRIPE_API_BASE: STRIPE,
        STRIPE_SECRET_KEY: "sk_test_fake",
        STRIPE_PRICE_ID: "price_fake",
        PREMIUM_PRICE_LABEL: "test price",
        LICENSE_PRIVATE_KEY: JSON.stringify(key),
      },
    },
  ],
});
