import { env as workerEnv } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

export const NOTE_CATEGORIES = [
  "follow-up",
  "pricing",
  "order",
  "support",
  "general",
] as const;

export const NoteCategorySchema = z.enum(NOTE_CATEGORIES);

export const NoteSchema = z.object({
  id: z.string(),
  account: z.string(),
  title: z.string(),
  body: z.string(),
  category: NoteCategorySchema,
  createdAt: z.string(),
});

export type Note = z.infer<typeof NoteSchema>;

const NoteSummarySchema = z.object({
  id: z.string(),
  account: z.string(),
  title: z.string(),
  category: NoteCategorySchema,
  createdAt: z.string(),
});

const NOTE_KEY_PREFIX = "note:";

function noteKey(id: string): string {
  return `${NOTE_KEY_PREFIX}${id}`;
}

function getNotesKv(): KVNamespace {
  return (workerEnv as Env).NOTES;
}

/**
 * Factory function invoked per request by createMcpHandler.
 * Registers four well-designed account notes tools backed by Cloudflare Workers KV
 * so no note data is ever kept in Worker memory across requests or isolates.
 */
function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-02",
    version: "1.0.0",
  });

  // 1. list_notes (read-only, paginated summaries)
  server.registerTool(
    "list_notes",
    {
      title: "List Account Notes",
      description:
        "List sales account notes as short summaries with optional category filtering and cursor pagination. Use this when the user asks to see, browse, find, or check existing account notes, or before calling get_note or delete_note when you need a note ID.",
      inputSchema: {
        category: NoteCategorySchema.optional().describe(
          "Optional category filter: 'follow-up', 'pricing', 'order', 'support', or 'general'.",
        ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(10)
          .describe("Maximum number of note summaries to return per page (1 to 50, default 10)."),
        cursor: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Optional pagination cursor returned by a previous list_notes call."),
      },
      outputSchema: {
        notes: z.array(NoteSummarySchema),
        count: z.number().int(),
        nextCursor: z.string().nullable(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ category, limit, cursor }) => {
      const kv = getNotesKv();
      const listed = await kv.list({
        prefix: NOTE_KEY_PREFIX,
        limit,
        cursor,
      });

      const rawValues = await Promise.all(
        listed.keys.map((key) => kv.get<Note>(key.name, "json")),
      );

      const notes = rawValues
        .filter((item): item is Note => item !== null)
        .filter((note) => (category ? note.category === category : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ id, account, title, category: cat, createdAt }) => ({
          id,
          account,
          title,
          category: cat,
          createdAt,
        }));

      const nextCursor = listed.list_complete ? null : listed.cursor;
      const summaryText =
        notes.length === 0
          ? category
            ? `No account notes found in category "${category}". Use create_note to add one.`
            : "No account notes found yet. Use create_note to save your first sales note."
          : `Found ${notes.length} account note(s):\n` +
            notes
              .map(
                (n) =>
                  `- [${n.id}] ${n.account} (${n.category}): ${n.title} (${n.createdAt})`,
              )
              .join("\n") +
            (nextCursor ? `\nMore notes available (nextCursor: ${nextCursor}).` : "");

      return {
        content: [{ type: "text", text: summaryText }],
        structuredContent: {
          notes,
          count: notes.length,
          nextCursor,
        },
      };
    },
  );

  // 2. get_note (read-only, full note body + recoverable not-found error)
  server.registerTool(
    "get_note",
    {
      title: "Get Account Note",
      description:
        "Fetch the complete details and full body of a single sales account note by its exact note ID. Call list_notes first if you do not already know the note ID.",
      inputSchema: {
        id: z
          .string()
          .trim()
          .min(1, "Note ID is required")
          .max(100)
          .describe("The exact note ID returned by create_note or list_notes."),
      },
      outputSchema: {
        note: NoteSchema,
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const kv = getNotesKv();
      const note = await kv.get<Note>(noteKey(id), "json");

      if (!note) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `No account note found with ID "${id}". Call list_notes to see available note IDs and retry with a valid ID.`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: `Note ${note.id} for ${note.account} [${note.category}] — ${note.title}\n${note.body}\nCreated: ${note.createdAt}`,
          },
        ],
        structuredContent: { note },
      };
    },
  );

  // 3. create_note (non-destructive write)
  server.registerTool(
    "create_note",
    {
      title: "Create Account Note",
      description:
        "Save a new sales account note in shared Cloudflare Workers KV storage. Use this when the user asks to log a customer call, save a follow-up reminder, record a pricing request, or add a note about a customer account.",
      inputSchema: {
        account: z
          .string()
          .trim()
          .min(1, "Account name is required")
          .max(100)
          .describe("Customer or company name (e.g., 'Karachi Foods')."),
        title: z
          .string()
          .trim()
          .min(1, "Title is required")
          .max(120)
          .describe("Short one-line summary of the note (e.g., 'Price list request for Friday')."),
        body: z
          .string()
          .trim()
          .min(1, "Note body is required")
          .max(2000)
          .describe("Full details of the call, request, or follow-up action."),
        category: NoteCategorySchema.default("general").describe(
          "Category for the note: 'follow-up', 'pricing', 'order', 'support', or 'general' (default 'general').",
        ),
      },
      outputSchema: {
        note: NoteSchema,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ account, title, body, category }) => {
      const kv = getNotesKv();
      const note: Note = {
        id: crypto.randomUUID(),
        account,
        title,
        body,
        category,
        createdAt: new Date().toISOString(),
      };

      await kv.put(noteKey(note.id), JSON.stringify(note));

      return {
        content: [
          {
            type: "text",
            text: `Saved account note ${note.id} for ${note.account} [${note.category}]: "${note.title}".`,
          },
        ],
        structuredContent: { note },
      };
    },
  );

  // 4. delete_note (destructive write — triggers host confirmation)
  server.registerTool(
    "delete_note",
    {
      title: "Delete Account Note",
      description:
        "Permanently delete an existing sales account note by its exact note ID. Only call this when the user explicitly asks to delete or remove a specific note. Call list_notes first if you need to confirm the note ID.",
      inputSchema: {
        id: z
          .string()
          .trim()
          .min(1, "Note ID is required")
          .max(100)
          .describe("The exact note ID to permanently delete."),
      },
      outputSchema: {
        deleted: z.boolean(),
        id: z.string(),
        title: z.string(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const kv = getNotesKv();
      const existing = await kv.get<Note>(noteKey(id), "json");

      if (!existing) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Cannot delete note "${id}" because no account note exists with that ID. Call list_notes to verify the ID first.`,
            },
          ],
        };
      }

      await kv.delete(noteKey(id));

      return {
        content: [
          {
            type: "text",
            text: `Deleted account note ${existing.id} ("${existing.title}" for ${existing.account}).`,
          },
        ],
        structuredContent: {
          deleted: true,
          id: existing.id,
          title: existing.title,
        },
      };
    },
  );

  return server;
}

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
