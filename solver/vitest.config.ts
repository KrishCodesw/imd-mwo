import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // `npm run build` writes compiled output here. Never run tests from it.
    exclude: ["**/node_modules/**", "**/dist/**"],
  },
});
