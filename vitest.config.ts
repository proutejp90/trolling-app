import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Component tests are .tsx. The app compiles JSX with Next; here esbuild does, with the automatic runtime.
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["packages/**/test/**/*.test.ts", "tests/**/*.test.ts", "tests/**/*.test.tsx"],
    fileParallelism: false,
  },
});
