import { defineConfig } from "vitest/config";

// Each test file starts its own in-memory Postgres (PGlite) with all migrations and the seed.
export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 30_000 },
});
