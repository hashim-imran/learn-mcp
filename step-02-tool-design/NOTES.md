# Step 02 Notes — Designing Good Tools + Cloudflare Workers KV

**Live `/mcp` URL:** `https://learn-mcp-step-02.hashim-imran.workers.dev/mcp`

## Overview
- **Worker name:** `learn-mcp-step-02`
- **Storage:** Cloudflare Workers KV namespace bound as `NOTES` (`learn-mcp-step-02-notes`, ID `4cb85cf2700648dea041e9497439a0a3`). Notes are never stored in Worker memory because multiple Cloudflare Worker isolates answer requests concurrently and module-level memory vanishes or splits across copies.
- **4 Account Notes Tools (`src/index.ts`):**
  1. `list_notes` — `readOnlyHint: true`, paginated short summaries + optional category filter (`follow-up`, `pricing`, `order`, `support`, `general`).
  2. `get_note` — `readOnlyHint: true`, full note body + recoverable `isError: true` message suggesting `list_notes` when an ID is not found.
  3. `create_note` — `readOnlyHint: false`, `destructiveHint: false`, strict Zod schema + UUID generation + KV persistence.
  4. `delete_note` — `readOnlyHint: false`, `destructiveHint: true`, permanently deletes by ID (signals hosts to request user confirmation) + recoverable error on missing ID.
- **Structured Output:** Every tool declares an `outputSchema` and returns both `structuredContent` (typed JSON) and a concise human-readable text summary.
- **Bad vs. Good Tool Comparison:** See [`src/bad-tool-example.ts`](src/bad-tool-example.ts) and [`TOOL_COMPARISON.md`](TOOL_COMPARISON.md).

## How to Run, Test, and Deploy
```powershell
cd "E:\New folder\learn-mcp\step-02-tool-design"
npm install
npm run typecheck   # cf workers types && tsc
npm test            # Vitest + @cloudflare/vitest-plugin (CRUD, annotations, errors, 10 concurrent KV writes)
npx cf deploy       # Deploy live to https://learn-mcp-step-02.hashim-imran.workers.dev/mcp
```

## Verification Evidence
- `npm run typecheck`: PASS (`0` errors, TypeScript `7.0.2`).
- `npm test`: PASS (`4/4` tests in `216ms` — annotations verification, full CRUD + `structuredContent`, recoverable not-found errors, and 10 concurrent `create_note` calls in KV).
- `npm run build` (`cf build`): PASS (`built in 1.47s`).
- Live deployment verified in **Claude** (`claude.png`: created, listed, and deleted Karachi Foods pricing note without naming any tool) and **ChatGPT** (`chatgpt.png`: created and listed Karachi Foods pricing note via `@learn-mcp-step-02` with real KV UUID).

## Reflection
- **What I learned:** I learned why tool names, plain-English descriptions, strict Zod input/output schemas, `structuredContent`, and safety annotations (`readOnlyHint`, `destructiveHint`) directly control whether Claude and ChatGPT pick the right tool and protect users before destructive actions, and why shared state must live in Workers KV rather than Worker memory.
- **What was hard and how I got past it:** Remembering to bind the real Cloudflare Workers KV namespace ID in `cloudflare.config.ts` via `cf kv namespaces create --title` before deploying and testing prompts without explicitly naming tools; checking `cf kv namespaces create --help` gave the exact flag and both clients selected `create_note`, `list_notes`, and `delete_note` accurately on the first try.
- **What I will learn next on my own:** Next I will study Step 03 (MCP Resources and Prompts) to learn when to expose read-only context as Resources or reusable workflows as Prompts instead of making everything a tool.
