import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
    }),
  ],
  ssr: {
    optimizeDeps: {
      include: ["pg"],
    },
  },
  resolve: {
    alias: {
      "zod/v4": "zod",
    },
  },
});
