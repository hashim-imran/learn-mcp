import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
} from "@better-auth/oauth-provider";
import { z } from "zod";
import { createAuth, getLiveMembership, type Step04Env } from "./auth";
import {
  answerBusinessQuestion,
  BUSINESS_QUESTIONS,
  compareDesigns,
  describeSchema,
  DESIGN_COMPARISONS,
  ensureOrgSalesSeeded,
  withPgClient,
} from "./db";
import { renderConsentPage, renderLoginPage } from "./ui";

function createSalesMcpServer(
  env: Step04Env,
  identity: {
    userId: string;
    orgId: string;
    orgName: string;
    role: string;
  },
): McpServer {
  const { orgId, orgName } = identity;
  const server = new McpServer({
    name: "learn-mcp-step-05",
    version: "1.0.0",
  });

  const requireDatabaseUrl = (): string => {
    if (!env.DATABASE_URL) {
      throw new Error("DATABASE_URL secret is not configured on this Worker.");
    }
    return env.DATABASE_URL;
  };

  server.registerTool(
    "describe_schema",
    {
      description:
        "Inspect the normalized 3NF sales database schema (tables, columns, primary keys, and foreign keys) without returning raw sample rows. Use this when asked how the database is structured.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      const schema = await withPgClient(requireDatabaseUrl(), (client) =>
        describeSchema(client),
      );
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(schema, null, 2),
          },
        ],
      };
    },
  );

  server.registerTool(
    "answer_business_question",
    {
      description:
        "Answer one of ten fixed, parameterized business questions (such as monthly_revenue, top_products, best_customers, revenue_by_category, revenue_by_city, order_count_by_status, average_order_value, repeat_customers, catalog_vs_sold_price_diffs, recent_orders) scoped strictly to the signed-in user's company.",
      inputSchema: {
        question: z
          .enum(BUSINESS_QUESTIONS)
          .describe("Named business question to run against the company's 3NF sales tables"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ question }) => {
      const result = await withPgClient(requireDatabaseUrl(), async (client) => {
        await ensureOrgSalesSeeded(client, orgId);
        return answerBusinessQuestion(client, orgId, question);
      });
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ company: orgName, ...result }, null, 2),
          },
        ],
      };
    },
  );

  server.registerTool(
    "compare_designs",
    {
      description:
        "Compare the messy staging.flat_sales spreadsheet against the normalized 3NF tables for a specific anomaly (customer_city_anomaly, multi_product_cell_1nf, price_change_history, or revenue_comparison) to explain why normalization matters.",
      inputSchema: {
        comparison: z
          .enum(DESIGN_COMPARISONS)
          .describe("Which normalization anomaly or comparison to inspect"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ comparison }) => {
      const result = await withPgClient(requireDatabaseUrl(), async (client) => {
        await ensureOrgSalesSeeded(client, orgId);
        return compareDesigns(client, orgId, comparison);
      });
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ company: orgName, ...result }, null, 2),
          },
        ],
      };
    },
  );

  return server;
}

export default {
  async fetch(
    request: Request,
    env: Step04Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const origin = url.origin;
    const auth = createAuth(env, origin);
    const baseURL = (env.BETTER_AUTH_URL || origin).replace(/\/+$/, "");

    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return oauthProviderAuthServerMetadata(auth)(request);
    }

    if (url.pathname === "/.well-known/openid-configuration") {
      return oauthProviderOpenIdConfigMetadata(auth)(request);
    }

    if (
      url.pathname.startsWith("/.well-known/") ||
      url.pathname.startsWith("/api/auth/")
    ) {
      return auth.handler(request);
    }

    if (url.pathname === "/login") {
      return new Response(renderLoginPage(), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/consent") {
      return new Response(renderConsentPage(), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/mcp") {
      const protectedHandler = requireMcpAuth(
        auth,
        async (authedRequest, claims) => {
          const userId = typeof claims.sub === "string" ? claims.sub : "";
          if (!userId) {
            return new Response(
              JSON.stringify({
                error: "invalid_token",
                error_description: "Token is missing subject claim",
              }),
              {
                status: 401,
                headers: { "content-type": "application/json" },
              },
            );
          }

          const preferredOrgId =
            typeof claims.org_id === "string" ? claims.org_id : undefined;
          const membership = await getLiveMembership(
            env.AUTH_DB,
            userId,
            preferredOrgId,
          );
          if (!membership) {
            return new Response(
              JSON.stringify({
                error: "forbidden",
                error_description: "No active company membership found",
              }),
              {
                status: 403,
                headers: { "content-type": "application/json" },
              },
            );
          }

          let mcpRequest = authedRequest;
          if (!authedRequest.headers.has("host")) {
            const mcpHeaders = new Headers(authedRequest.headers);
            mcpHeaders.set("host", url.host);
            const body =
              authedRequest.method !== "GET" && authedRequest.method !== "HEAD"
                ? await authedRequest.arrayBuffer()
                : undefined;
            mcpRequest = new Request(authedRequest.url, {
              method: authedRequest.method,
              headers: mcpHeaders,
              body,
            });
          }

          const mcpHandler = createMcpHandler(
            () =>
              createSalesMcpServer(env, {
                userId,
                orgId: membership.organizationId,
                orgName: membership.organizationName,
                role: membership.role,
              }),
            {
              route: "/mcp",
              onerror: (err) => console.error("MCP_ERROR:", err),
            },
          );
          return mcpHandler(mcpRequest, undefined, ctx);
        },
        {
          resource: `${baseURL}/mcp`,
        },
      );

      return protectedHandler(request);
    }

    return new Response(
      JSON.stringify({
        name: "learn-mcp-step-05",
        status: "ok",
        mcpEndpoint: `${baseURL}/mcp`,
        protectedResourceMetadata: `${baseURL}/.well-known/oauth-protected-resource`,
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
  },
} satisfies ExportedHandler<Step04Env>;
