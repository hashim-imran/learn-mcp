# Step 03 Notes — Resources and Prompts

**Live `/mcp` URL:** `https://learn-mcp-step-03.hashim-imran.workers.dev/mcp`

## Overview
- **Worker name:** `learn-mcp-step-03`
- **KV Namespace:** `NOTES` (`learn-mcp-step-03-notes`, ID `fb8b88b4f95845cc98cbf2d4523ba766`)
- **Three MCP Primitives Exposed:**
  1. **Tools (Model-controlled):** `list_notes`, `get_note`, `create_note`, `delete_note` — the model decides when to call these during a conversation.
  2. **Resources (Application / User-controlled):** `account_note` via `ResourceTemplate("note://{id}")` — exposes each saved note as a read-only `text/plain` resource (`resources/list`, `resources/read`, and `resources/templates/list`), with `listChanged` notifications emitted on `create_note` and `delete_note`.
  3. **Prompt (User-controlled):** `summarize_notes` (optional `tag` argument) — returns a structured user message template instructing the model to gather and summarize notes by customer account.

## Tool, Resource, or Prompt? (Server Review)
| Feature | Primitive | Who Controls It | Why |
|---|---|---|---|
| `create_note`, `delete_note` | **Tool** | Model | Mutates KV state with Zod validation and safety annotations (`destructiveHint` on `delete_note`). |
| `list_notes`, `get_note` | **Tool** | Model | Lets the model search, filter by category, and read notes mid-conversation (and keeps clients without Resource UIs working). |
| `note://{id}` (`account_note`) | **Resource** | App / User | Read-only fixed-address data a user or host attaches intentionally as conversation context. |
| `summarize_notes` | **Prompt** | User | Repeatable workflow template a user picks explicitly from a menu with an optional `tag` argument. |

## Why Skills over MCP (Step 10) Replace Prompts
- MCP prompts still exist in the spec, but few hosts surface them consistently and the user must pick them manually.
- **Skills over MCP (`skill://` resources)** are loaded **on demand by the model** when a task actually needs the procedure, work more consistently across clients, and travel directly with the server.

## List-Changed Notification Note
`notifyResourceListChanged()` only reaches clients that currently hold an open `subscriptions/listen` stream on the same Cloudflare Worker isolate. In a stateless Worker, clients without an active stream simply pick up the latest resource list on their next `resources/list` call.

## How to Run, Test, and Deploy
```powershell
cd "E:\New folder\learn-mcp\step-03-resources-and-prompts"
npm install
npm run typecheck   # cf workers types && tsc
npm test            # Vitest + @cloudflare/vitest-plugin (tools, resources/list, resources/read, prompts/get)
npx cf deploy       # Deploy live to https://learn-mcp-step-03.hashim-imran.workers.dev/mcp
```

## Verification Evidence
- `npm run typecheck`: PASS (`0` errors, TypeScript `7.0.2`).
- `npm test`: PASS (`3/3` tests in `1017ms` — `tools/list`, `resources/templates/list`, `prompts/list`, `create_note -> resources/list -> resources/read`, and `prompts/get` with/without `tag`).
- `npm run build` (`cf build`): PASS (`built in 2.14s`).
- Live deployment verified across **ChatGPT** (`chatgpt.png`: created and summarized Karachi Foods note via `@learn-mcp-step-03`) and **Claude** (`claude.png`: read and summarized the exact same KV-stored note).

## Reflection
- **What I learned:** I learned the difference between MCP's three primitives—Tools (model-controlled), Resources (application/user-controlled via `note://{id}`), and Prompts (user-controlled templates)—and why keeping read tools alongside resources ensures portability across Claude and ChatGPT.
- **What was hard and how I got past it:** Checking the exact `@modelcontextprotocol/server` v2 `ResourceTemplate` and `registerPrompt` signatures and testing across both ChatGPT and Claude; reading the installed `.d.mts` definitions and verifying cross-client KV persistence between ChatGPT and Claude confirmed everything worked cleanly.
- **What I will learn next on my own:** Next I will study Step 04 (OAuth authorization with Better Auth and Cloudflare D1) so each user signs into their own company (tenant) and roles.
