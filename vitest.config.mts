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
    // Every RLS suite signs up real users on the local stack; all of them in parallel can take the setup
    // past 10 s. One suite at a time, with room for the docker exec seeds.
    ...(rls && { fileParallelism: false, hookTimeout: 30_000 }),
  },
});
