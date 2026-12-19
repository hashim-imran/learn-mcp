import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-05",
    entrypoint,
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"],
    env: {
      AUTH_DB: bindings.d1({
        id: "212ab052-426f-46d0-bc7f-11e6a07c41f0",
        name: "learn-mcp-step-05-auth",
      }),
    },
  },
});
