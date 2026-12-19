import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [cloudflare()],
  resolve: {
    alias: {
      // Prevent duplicate Zod bundles (e.g. ZodLazy is not a constructor)
      "zod/v4": "zod",
    },
  },
});
