# Step 00 — Readiness Check Notes

## Tool Versions
- **Node.js:** `v26.15.0` (upgraded from `v24.19.0` to meet the `>= 24.22.1` LTS requirement)
- **npm:** `11.21.3`
- **Git:** `git version 2.56.0.windows.1`
- **Cloudflare CLI (`cf`):** Will be installed locally with project dependencies in Step 01 (`npx cf init` / `cf workers types`).

## Readiness Checks

| Check | Passed? | What I read |
| :--- | :--- | :--- |
| 1. Git and GitHub | Yes | Forked `panaversity/learn-mcp` to `hashim-imran/learn-mcp`, cloned locally, configured `upstream`, and verified diff/commit/tag/push workflow. |
| 2. The terminal | Yes | Verified `node`, `npm`, and `git` versions in PowerShell and confirmed shell environment variable scope (session-only across new terminal windows). |
| 3. Reading TypeScript | Yes | Reviewed Zod `safeParse` validation, `async`/`await` promise resolution on `fetch`, and `res.ok` HTTP status handling. |
| 4. HTTP, JSON and APIs | Yes | Confirmed HTTP status codes (`200`, `401`, `404`), `content-type: application/json`, and `Authorization: Bearer` header usage. |
| 5. SQL basics | Yes | Confirmed `JOIN`, `WHERE` filtering before `GROUP BY`, `SUM` aggregation, and primary/foreign key relationships. |
| 6. Keeping secrets safe | Yes | Verified `.gitignore` ignores `.dev.vars`, production secrets use `cf workers secrets update`, and any leaked key in a public repo must be rotated immediately. |
| 7. Working with AI in a local project | Yes | Configured local `learn-mcp` workspace with plan-before-acting and human-owned Git commit/tag/push workflow. |

## Reflection
- **What I learned:** I learned how the bootcamp structures each step in its own folder with `NOTES.md`, milestone tags (`step-NN-done`), and strict rules against committing secrets or editing upstream bootcamp files.
- **What was hard and how I got past it:** My local Node.js was `v24.19.0`, slightly below the `24.22.1` minimum required by the MCP Inspector; I upgraded cleanly to Node.js LTS `v26.15.0` and re-verified all versions.
- **What I will learn next on my own:** In Step 01, I will learn how Cloudflare Workers and the stateless `createMcpHandler` (Streamable HTTP over `/mcp`) differ from local `stdio` MCP servers.
