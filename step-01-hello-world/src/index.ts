import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

/**
 * Factory function invoked by createMcpHandler on every incoming request.
 * Builds a fresh, isolated McpServer instance so no request state is ever
 * shared across concurrent calls or module scope.
 */
function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "1.0.0",
  });

  server.registerTool(
    "greet",
    {
      title: "Greet User",
      description:
        "Returns a friendly personalized greeting for the provided person's name. Use this when the user asks to greet or say hello to someone.",
      inputSchema: {
        name: z
          .string()
          .trim()
          .min(1, "Name must not be empty")
          .describe("The name of the person to greet"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ name }) => ({
      content: [
        {
          type: "text",
          text: `Hello, ${name}! Welcome to learn-mcp-step-01 on Cloudflare Workers.`,
        },
      ],
    }),
  );

  server.registerTool(
    "get_time",
    {
      title: "Get Current Time",
      description:
        "Returns the current date and time in the requested IANA timezone (defaults to UTC). Use this when the user asks what time or date it is in a city or timezone.",
      inputSchema: {
        timezone: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe(
            "Optional IANA timezone identifier such as 'UTC', 'Asia/Karachi', or 'America/New_York'. Defaults to 'UTC'.",
          ),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ timezone }) => {
      const targetZone = timezone ?? "UTC";
      const now = new Date();

      try {
        const formatted = new Intl.DateTimeFormat("en-US", {
          timeZone: targetZone,
          dateStyle: "full",
          timeStyle: "long",
        }).format(now);

        return {
          content: [
            {
              type: "text",
              text: `Current time in ${targetZone}: ${formatted} (ISO: ${now.toISOString()})`,
            },
          ],
        };
      } catch {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone "${targetZone}". Try a valid identifier like "UTC", "Asia/Karachi", or "America/New_York".`,
            },
          ],
        };
      }
    },
  );

  return server;
}

// Create the stateless Streamable HTTP handler once at module level.
// It holds no per-request state; createServer() is called fresh per request.
const mcpHandler = createMcpHandler(createServer, {
  route: "/mcp",
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") {
      return mcpHandler(request, env, ctx);
    }

    return new Response("Not Found. Connect an MCP client to /mcp.", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
} satisfies ExportedHandler<Env>;
