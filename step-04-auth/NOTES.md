# Step 04 — OAuth 2.1 Auth, Multi-Tenancy, and Isolation Notes

## 1. Deployed Endpoints
- **MCP Server:** `https://learn-mcp-step-04.hashim-imran.workers.dev/mcp`
- **Protected Resource Metadata:** `https://learn-mcp-step-04.hashim-imran.workers.dev/.well-known/oauth-protected-resource`
- **Authorization Server Metadata:** `https://learn-mcp-step-04.hashim-imran.workers.dev/.well-known/oauth-authorization-server`

## 2. How Auth & Tenant Isolation Work
1. **Unauthenticated `/mcp` requests** are rejected by `requireMcpAuth` with `401` and an RFC 9728 `WWW-Authenticate: Bearer resource_metadata="..."` header so MCP clients discover the authorization server automatically.
2. **OAuth 2.1 + CIMD (`@better-auth/mcp` + `@better-auth/cimd`):**
   - Claude (`https://claude.ai/oauth/mcp-oauth-client-metadata`) and ChatGPT (`https://chatgpt.com/oauth/client.json`) register dynamically via Client ID Metadata Documents (`mcp-2026-07-28` profile).
   - `createCimdFetcher` enforces HTTPS, blocks private/loopback hosts, refuses HTTP redirects (`redirect: "manual"` + 3xx rejection), and preserves `304 Not Modified`.
3. **First Sign-In Personal Company:**
   - `ensurePersonalCompany` creates a personal `organization` and an `admin` row in `member` inside D1 (`AUTH_DB`) on first sign-up/sign-in.
4. **Live Role & Scoped KV Storage:**
   - Every `/mcp` call verifies the JWT access token (`userId` from `claims.sub`, `orgId` from `claims.org_id`) and re-reads the caller's live `role` from D1 `member` via `getLiveMembership`.
   - All KV note keys are scoped to `org:<orgId>:user:<userId>:note:<noteId>` and never accept `userId` or `orgId` from tool arguments.
   - `list_company_members` checks live `role === "admin"` and returns `Forbidden (403)` for non-admins.

## 3. Verification
- `npm run typecheck`: passed (`cf workers types && tsc`)
- `npm test`: **4/4 passed** (`test/auth-mcp.test.ts`: `401` challenge, discovery metadata, cross-user note isolation + `403` non-admin block, CIMD redirect/304)
- `npm run build`: passed (`cf build`)
- **Live Clients:** Verified in both **ChatGPT** (`chatgpt.png`) and **Claude** (`claude.png`).
