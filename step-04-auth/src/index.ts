import { createMcpHandler } from "agents/mcp/server";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import {
  oauthProviderAuthServerMetadata,
  oauthProviderOpenIdConfigMetadata,
} from "@better-auth/oauth-provider";
import { z } from "zod";
import { createAuth, getLiveMembership, type Step04Env } from "./auth";
import { renderConsentPage, renderLoginPage } from "./ui";

const ALLOWED_TAGS = ["pricing", "order", "follow-up", "support", "general"] as const;

interface StoredNote {
  id: string;
  orgId: string;
  userId: string;
  account: string;
  title: string;
  body: string;
  tag: string;
  createdAt: string;
  updatedAt: string;
}

function buildNoteKey(orgId: string, userId: string, id: string): string {
  return `org:${orgId}:user:${userId}:note:${id}`;
}

function buildNotePrefix(orgId: string, userId: string): string {
  return `org:${orgId}:user:${userId}:note:`;
}

function createScopedMcpServer(
  env: Step04Env,
  identity: {
    userId: string;
    orgId: string;
    orgName: string;
    role: string;
  },
): McpServer {
  const { userId, orgId, orgName, role } = identity;
  const server = new McpServer({
    name: "learn-mcp-step-04",
    version: "1.0.0",
  });

  server.registerTool(
    "save_note",
    {
      description:
        "Save or update an account note in your personal company workspace.",
      inputSchema: {
        id: z
          .string()
          .min(1)
          .max(64)
          .regex(/^[a-zA-Z0-9_-]+$/)
          .describe("Short note ID (letters, numbers, hyphens, underscores)"),
        account: z.string().min(1).max(120).describe("Customer or account name"),
        title: z.string().min(1).max(200).describe("Short note title"),
        body: z.string().min(1).max(4000).describe("Full note content"),
        tag: z.enum(ALLOWED_TAGS).default("general").describe("Note category"),
      },
    },
    async ({ id, account, title, body, tag }) => {
      const key = buildNoteKey(orgId, userId, id);
      const existing = await env.NOTES.get<StoredNote>(key, "json");
      const now = new Date().toISOString();
      const note: StoredNote = {
        id,
        orgId,
        userId,
        account,
        title,
        body,
        tag,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      await env.NOTES.put(key, JSON.stringify(note));
      return {
        content: [
          {
            type: "text",
            text: `Saved note "${id}" for ${account} in ${orgName} (${note.updatedAt}).`,
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_note",
    {
      description: "Fetch one of your saved account notes by ID.",
      inputSchema: {
        id: z.string().min(1).max(64),
      },
    },
    async ({ id }) => {
      const note = await env.NOTES.get<StoredNote>(
        buildNoteKey(orgId, userId, id),
        "json",
      );
      if (!note) {
        return {
          isError: true,
          content: [{ type: "text", text: `Note "${id}" was not found.` }],
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(note, null, 2) }],
      };
    },
  );

  server.registerTool(
    "list_notes",
    {
      description: "List all account notes in your personal workspace.",
      inputSchema: {
        tag: z.enum(ALLOWED_TAGS).optional().describe("Optional tag filter"),
      },
    },
    async ({ tag }) => {
      const prefix = buildNotePrefix(orgId, userId);
      const listed = await env.NOTES.list({ prefix });
      const notes = (
        await Promise.all(
          listed.keys.map((entry) => env.NOTES.get<StoredNote>(entry.name, "json")),
        )
      ).filter((n): n is StoredNote => Boolean(n && (!tag || n.tag === tag)));

      return {
        content: [
          {
            type: "text",
            text:
              notes.length === 0
                ? "No notes saved yet."
                : JSON.stringify(notes, null, 2),
          },
        ],
      };
    },
  );

  server.registerTool(
    "delete_note",
    {
      description: "Delete one of your saved account notes by ID.",
      inputSchema: {
        id: z.string().min(1).max(64),
      },
    },
    async ({ id }) => {
      const key = buildNoteKey(orgId, userId, id);
      const existing = await env.NOTES.get(key);
      if (!existing) {
        return {
          isError: true,
          content: [{ type: "text", text: `Note "${id}" was not found.` }],
        };
      }
      await env.NOTES.delete(key);
      return {
        content: [{ type: "text", text: `Deleted note "${id}".` }],
      };
    },
  );

  server.registerTool(
    "list_company_members",
    {
      description:
        "Admin-only tool: list all members in the caller's company workspace.",
      inputSchema: {},
    },
    async () => {
      if (role !== "admin") {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text: `Forbidden (403): admin role is required to list company members. Your role is "${role}".`,
            },
          ],
        };
      }

      const { results } = await env.AUTH_DB.prepare(
        `SELECT m.userId AS userId,
                u.name AS name,
                u.email AS email,
                m.role AS role,
                m.createdAt AS createdAt
         FROM member m
         JOIN user u ON u.id = m.userId
         WHERE m.organizationId = ?
         ORDER BY m.createdAt ASC`,
      )
        .bind(orgId)
        .all();

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                organizationId: orgId,
                organizationName: orgName,
                members: results,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerResource(
    "account-note",
    new ResourceTemplate("note://{id}", {
      list: async () => {
        const listed = await env.NOTES.list({
          prefix: buildNotePrefix(orgId, userId),
        });
        const prefixLen = buildNotePrefix(orgId, userId).length;
        return {
          resources: listed.keys.map((entry) => {
            const id = entry.name.slice(prefixLen);
            return {
              uri: `note://${id}`,
              name: id,
              mimeType: "application/json",
            };
          }),
        };
      },
    }),
    {
      description: "Read a scoped account note by ID.",
      mimeType: "application/json",
    },
    async (uri, { id }) => {
      const noteId = Array.isArray(id) ? id[0] : id;
      const note = await env.NOTES.get<StoredNote>(
        buildNoteKey(orgId, userId, noteId),
        "json",
      );
      if (!note) {
        throw new Error(`Note "${noteId}" not found`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(note, null, 2),
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "summarize_notes",
    {
      description:
        "Summarize all saved account notes in your workspace for a quick sales briefing.",
      argsSchema: {
        account: z
          .string()
          .optional()
          .describe("Optional customer/account name filter"),
      },
    },
    async ({ account }) => {
      const listed = await env.NOTES.list({
        prefix: buildNotePrefix(orgId, userId),
      });
      const notes = (
        await Promise.all(
          listed.keys.map((entry) => env.NOTES.get<StoredNote>(entry.name, "json")),
        )
      ).filter(
        (n): n is StoredNote =>
          Boolean(
            n &&
              (!account ||
                n.account.toLowerCase().includes(account.toLowerCase())),
          ),
      );

      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text:
                notes.length === 0
                  ? "There are no saved notes matching that filter."
                  : `Summarize these account notes for ${orgName}:\n\n${JSON.stringify(notes, null, 2)}`,
            },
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
              createScopedMcpServer(env, {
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
        name: "learn-mcp-step-04",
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
