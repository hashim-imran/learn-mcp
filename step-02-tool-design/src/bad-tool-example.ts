import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * DELIBERATELY BAD TOOL DESIGN (NOT registered on the live server).
 *
 * Kept strictly for side-by-side comparison in TOOL_COMPARISON.md to demonstrate
 * what breaks when a tool has:
 * 1. A vague, overloaded name ("do_stuff") with no user-intent keywords.
 * 2. No description telling the model when to use or avoid it.
 * 3. A loose schema (unconstrained strings, optional `payload: z.any()`).
 * 4. Mixed read + destructive write actions in one tool (impossible to set
 *    accurate readOnlyHint / destructiveHint annotations).
 * 5. Opaque thrown errors ("ERR_404") instead of recoverable guidance.
 * 6. No structuredContent or outputSchema.
 */
export function registerBadToolExample(server: McpServer): void {
  server.registerTool(
    "do_stuff",
    {
      inputSchema: {
        action: z.string(),
        id: z.string().optional(),
        payload: z.any().optional(),
      },
    },
    async ({ action, id }) => {
      if (action === "get" && !id) {
        throw new Error("ERR_400");
      }
      if (action === "delete") {
        throw new Error("ERR_404");
      }
      return {
        content: [{ type: "text", text: "ok" }],
      };
    },
  );
}
