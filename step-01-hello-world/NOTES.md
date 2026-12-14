# Step 01 Notes — Hello World Remote MCP Server

**Live `/mcp` URL:** `https://learn-mcp-step-01.hashim-imran.workers.dev/mcp`

## Overview
- **Worker name:** `learn-mcp-step-01`
- **Runtime & Stack:** Cloudflare Workers (`cf 1.1.0`, `cloudflare.config.ts`, `@cloudflare/vite-plugin`), TypeScript `7.0.2` (`noEmit`), `agents/mcp/server` (`createMcpHandler`), `@modelcontextprotocol/server@2.4.0` (MCP SDK v2), `zod@4`, and `@cloudflare/vitest-plugin`.
- **Tools:**
  - `greet` — takes a required `name` string and returns a personalized greeting.
  - `get_time` — takes an optional IANA `timezone` (defaults to `UTC`) and returns the current formatted time + ISO timestamp, returning `isError: true` on invalid timezones.

## Stateless Architecture Note
`createMcpHandler` is created once at module scope, while its factory `createServer()` builds a **fresh `McpServer`** and registers tools on **every incoming request**. If `McpServer` were instantiated once at module level, concurrent requests sharing the same Cloudflare Worker isolate could collide and leak one user's request state or response into another user's call.

## How to Run, Test, and Deploy
```powershell
cd "E:\New folder\learn-mcp\step-01-hello-world"
npm install
npm run typecheck   # cf workers types && tsc
npm test            # Vitest + @cloudflare/vitest-plugin (includes 20 concurrent greet calls)
npm run dev         # Local Worker at http://localhost:5173/mcp (test with MCP Inspector)
npx cf deploy       # Deploy live to https://learn-mcp-step-01.hashim-imran.workers.dev/mcp
```

## Verification Evidence
- `npm run typecheck`: PASS (`0` errors, generated `.cloudflare/types/index.d.ts`).
- `npm test`: PASS (`4/4` tests including 20 concurrent `tools/call` requests to `greet` with zero cross-request leakage, `tools/list`, `get_time` UTC/`Asia/Karachi`/invalid timezone, and `404` on unknown routes).
- `npm run build` (`cf build`): PASS (`built in 2.26s`).
- Live endpoint verified on **Claude** (`claude.png`) and **ChatGPT** (`chatgpt.png`) via `@learn-mcp-step-01`.

## Reflection
- **What I learned:** I learned how a stateless Remote MCP server on Cloudflare Workers differs from a local `stdio` MCP server, how `createMcpHandler` creates a fresh `McpServer` per request to prevent cross-user state leakage, and how one `/mcp` URL connects directly to both Claude and ChatGPT.
- **What was hard and how I got past it:** Setting up TypeScript 7 ambient types for `cloudflare:test` and waiting for the newly registered `workers.dev` subdomain DNS to propagate before Claude connected; I fixed the types by adding `@cloudflare/vitest-plugin/types` in `tsconfig.json` and verified the live `/mcp` endpoint directly with a `200 OK` `tools/list` probe before reconnecting Claude and invoking `@learn-mcp-step-01` in ChatGPT.
- **What I will learn next on my own:** Next I will study Step 02 (tool descriptions, input/output schemas, and response shaping) so models reliably pick the right tool and handle edge cases cleanly.
