# Good vs. Bad MCP Tool Design Comparison

This file compares the deliberately flawed tool in [`src/bad-tool-example.ts`](src/bad-tool-example.ts) against the production notes toolset in [`src/index.ts`](src/index.ts).

| Dimension | Bad Design (`do_stuff`) | Good Design (`list_notes`, `get_note`, `create_note`, `delete_note`) | Why the Good Design Wins |
|---|---|---|---|
| **Tool Name** | `do_stuff` | `list_notes`, `get_note`, `create_note`, `delete_note` | Hosts like `claude.ai` search tool names on demand using words from the user's message. Clear verb + noun names match user intent reliably. |
| **Description** | Missing | Clear, plain-English description explaining *what* the tool does, *when* to call it, and *which* tool to call first (`list_notes` before `get_note`/`delete_note`). | The model never reads your server code—descriptions are the prompt that guides tool selection. |
| **Granularity & Annotations** | Single overloaded tool mixing reads and deletes; no annotations. | Separate tools: `readOnlyHint: true` on `list_notes`/`get_note`, `destructiveHint: true` on `delete_note`. | Hosts can auto-approve safe read calls while prompting the user for confirmation before `delete_note`. |
| **Input Schema** | `action: z.string()`, `payload: z.any()` | Strict Zod schemas with required fields, length bounds, and category enum (`follow-up`, `pricing`, `order`, `support`, `general`). | Invalid calls fail early with clear schema guidance instead of corrupting KV data. |
| **Output Shape** | Plain `"ok"` text only | Both `structuredContent` (matching `outputSchema`) and a concise human-readable text summary. | Models read clean summaries without token bloat, while downstream UI widgets and tests can consume typed JSON directly. |
| **Error Handling** | Throws opaque `Error("ERR_404")` | Returns `{ isError: true }` with actionable guidance (e.g., *"No account note found with ID '...'. Call `list_notes` to find the right ID."*). | The model recovers automatically on the next turn instead of telling the user the server is down. |
