import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "jsdom",
    execArgv: ["--no-experimental-webstorage"],
    globals: false,
    setupFiles: ["./tests/setup.ts"],
    include: [
      "app/**/*.test.ts",
      "app/**/*.test.tsx",
      "scripts/**/*.test.mjs",
    ],
  },
});
