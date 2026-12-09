import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// `npm test` runs the unit tests only. The RLS suite needs the local stack and runs with `npm run test:rls`;
// Playwright owns e2e/.
const rls = process.env.KOOKI_RLS === "1";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    include: rls ? ["tests/rls/**/*.rls.test.ts"] : ["**/*.test.ts"],
    exclude: [...configDefaults.exclude, "e2e/**", ...(rls ? [] : ["tests/rls/**"])],
  },
});
