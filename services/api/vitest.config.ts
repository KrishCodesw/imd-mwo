import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Map the solver workspace package to its TypeScript source so runtime
// imports resolve without needing the built dist/ (which is gitignored).
export default defineConfig({
  resolve: {
    alias: {
      "@imd-mwo/solver": fileURLToPath(
        new URL("../../solver/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    // Keep integration tests out of the default suite via package scripts.
    // The integration script must be able to select these files explicitly.
    exclude: ["**/node_modules/**", "**/dist/**"],
  },
});
