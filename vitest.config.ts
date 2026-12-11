import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": root } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["lib/**/*.ts", "app/api/**/*.ts", "app/bills/[id]/pdf/route.ts"],
      exclude: ["**/*.d.ts", "**/.next/**"],
      thresholds: {
        lines: 70,
        "lib/**/*.ts": { lines: 90 },
        "app/api/**/*.ts": { lines: 90 },
      },
    },
  },
});
