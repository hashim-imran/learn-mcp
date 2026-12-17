import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-03",
    entrypoint,
    compatibilityDate: "2026-12-17",
    env: {
      NOTES: bindings.kv({ id: "fb8b88b4f95845cc98cbf2d4523ba766" }),
    },
  },
});
