import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-02",
    entrypoint,
    compatibilityDate: "2026-12-14",
    env: {
      NOTES: bindings.kv({ id: "4cb85cf2700648dea041e9497439a0a3" }),
    },
  },
});
