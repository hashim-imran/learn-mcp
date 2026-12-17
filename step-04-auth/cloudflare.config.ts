import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-04",
    entrypoint,
    compatibilityDate: "2026-12-17",
    env: {
      NOTES: bindings.kv({ id: "25123591a7124cc88218e9772d80aeab" }),
      AUTH_DB: bindings.d1({
        id: "8804a068-4155-4263-bbe2-a87756c9dcd1",
        name: "learn-mcp-step-04-auth",
      }),
    },
  },
});
