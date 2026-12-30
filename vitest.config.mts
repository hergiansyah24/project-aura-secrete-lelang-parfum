import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@": import.meta.dirname,
    },
  },
  test: {
    unstubGlobals: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: [
        "schema/auction.ts",
        "lib/otorisasi.ts",
        "app/dasbor/actions.ts",
        "lib/public-key-crypto.ts",
        "lib/key-manager.ts",
      ],
      exclude: [
        "**/*.test.{ts,tsx}",
        "**/*.d.ts",
        "generated/**",
        ".next/**",
        "node_modules/**",
      ],
      thresholds: {
        lines: 70,
        branches: 60,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: [
            "{lib,app,components,schema}/**/*.test.{ts,tsx}",
            "tests/otorisasi/**/*.test.ts",
            "tests/eksternal/**/*.test.ts",
            "tests/api/cuaca.test.ts",
            "tests/crypto/**/*.test.ts",
          ],
          exclude: ["schema/validation.test.ts", "node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "integrasi",
          environment: "node",
          include: ["tests/integrasi/**/*.test.ts"],
          env: loadEnv(mode, process.cwd(), ""),
          setupFiles: ["./tests/setup-integrasi.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
}));
