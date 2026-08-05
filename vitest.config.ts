import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [{ find: "@/", replacement: new URL("./", import.meta.url).pathname }],
  },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          include: ["tests/components/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./tests/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          include: ["tests/**/*.test.ts", "!tests/components/**/*.test.tsx"],
          environment: "node",
        },
      },
    ],
  },
});
