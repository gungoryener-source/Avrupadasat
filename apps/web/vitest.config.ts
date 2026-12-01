import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { defineConfig } from "vitest/config";

config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

export default defineConfig({
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    // Fatura kesimi için kurgusal satıcı bilgisi (gerçek şirket değil)
    env: {
      COMPANY_NAME: "Test Fulfillment GmbH",
      COMPANY_STREET: "Teststraße 1",
      COMPANY_ZIP: "10115",
      COMPANY_CITY: "Berlin",
      COMPANY_VAT_ID: "DE000000000",
      COMPANY_IBAN: "DE00 0000 0000 0000 0000 00",
    },
  },
});
