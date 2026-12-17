import { beforeAll, describe, expect, it } from "vitest";
import { env, SELF } from "cloudflare:test";
import initSql from "../migrations/0001_init.sql?raw";
import { createCimdFetcher } from "../src/cimd-fetch";
import type { Step04Env } from "../src/auth";

const testEnv = env as unknown as Step04Env;
const BASE = "http://localhost:8787";

async function applyMigrations(db: D1Database) {
  const statements = initSql
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sql of statements) {
    await db.prepare(sql).run();
  }
}

async function sha256Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function seedTestOAuthClient(db: D1Database) {
  const clientId = "test-mcp-client";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO oauthClient (
        id, clientId, skipConsent, redirectUris, tokenEndpointAuthMethod,
        grantTypes, responseTypes, requirePKCE, scopes, createdAt, updatedAt
      ) VALUES (?, ?, 1, ?, 'none', ?, ?, 1, ?, ?, ?)`,
    )
    .bind(
      "client-row-1",
      clientId,
      JSON.stringify(["http://localhost:9999/cb"]),
      JSON.stringify(["authorization_code", "refresh_token"]),
      JSON.stringify(["code"]),
      JSON.stringify(["openid", "profile", "email", "offline_access"]),
      now,
      now,
    )
    .run();

  await db
    .prepare(
      `INSERT OR IGNORE INTO oauthResource (
        id, identifier, name, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?)`,
    )
    .bind("res-row-1", `${BASE}/mcp`, "Test MCP Resource", now, now)
    .run();

  await db
    .prepare(
      `INSERT OR IGNORE INTO oauthClientResource (
        id, clientId, resourceId, createdAt
      ) VALUES (?, ?, ?, ?)`,
    )
    .bind("cr-row-1", clientId, `${BASE}/mcp`, now)
    .run();

  return clientId;
}

async function signUpAndGetToken(
  email: string,
  name: string,
  clientId: string,
): Promise<{ userId: string; accessToken: string }> {
  const password = "StrongPassword123!";
  const signUpRes = await SELF.fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, name }),
  });
  expect(signUpRes.status).toBe(200);
  const signUpBody = (await signUpRes.json()) as {
    user: { id: string; email: string };
  };
  const setCookie = signUpRes.headers.get("set-cookie") ?? "";
  const cookieHeader = setCookie
    .split(/,(?=[^;]+=[^;]+)/)
    .map((c) => c.split(";")[0].trim())
    .join("; ");

  const verifier = "verifier_" + crypto.randomUUID().replace(/-/g, "") + "_1234567890";
  const challenge = await sha256Base64Url(verifier);
  const state = crypto.randomUUID();

  const authUrl = new URL(`${BASE}/api/auth/oauth2/authorize`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", "http://localhost:9999/cb");
  authUrl.searchParams.set("scope", "openid profile email");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("resource", `${BASE}/mcp`);

  const authRes = await SELF.fetch(authUrl.toString(), {
    method: "GET",
    headers: { cookie: cookieHeader },
    redirect: "manual",
  });
  expect(authRes.status).toBe(302);
  const location = authRes.headers.get("location") ?? "";
  const redirectUrl = new URL(location);
  const code = redirectUrl.searchParams.get("code");
  expect(code).toBeTruthy();

  const tokenRes = await SELF.fetch(`${BASE}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code!,
      redirect_uri: "http://localhost:9999/cb",
      client_id: clientId,
      code_verifier: verifier,
      resource: `${BASE}/mcp`,
    }).toString(),
  });
  expect(tokenRes.status).toBe(200);
  const tokenBody = (await tokenRes.json()) as { access_token: string };
  expect(tokenBody.access_token).toBeTruthy();

  return {
    userId: signUpBody.user.id,
    accessToken: tokenBody.access_token,
  };
}

async function callMcpTool(
  accessToken: string,
  name: string,
  args: Record<string, unknown>,
) {
  const res = await SELF.fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: crypto.randomUUID(),
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  if (res.status !== 200) {
    throw new Error(`MCP ${name} failed with ${res.status}: ${await res.text()}`);
  }
  const text = await res.text();
  if (text.startsWith("event:")) {
    const dataLine = text
      .split("\n")
      .find((line) => line.startsWith("data: "));
    return JSON.parse((dataLine ?? "").slice(6));
  }
  return JSON.parse(text);
}

describe("Step 04 Auth & Tenant Isolation", () => {
  let clientId = "";

  beforeAll(async () => {
    await applyMigrations(testEnv.AUTH_DB);
    clientId = await seedTestOAuthClient(testEnv.AUTH_DB);
  });

  it("returns 401 with WWW-Authenticate on unauthenticated /mcp", async () => {
    const res = await SELF.fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      }),
    });

    expect(res.status).toBe(401);
    const wwwAuth = res.headers.get("www-authenticate") ?? "";
    expect(wwwAuth).toContain("Bearer");
    expect(wwwAuth).toContain("resource_metadata=");
  });

  it("serves OAuth protected-resource and authorization-server metadata", async () => {
    const prmRes = await SELF.fetch(
      `${BASE}/.well-known/oauth-protected-resource`,
    );
    expect(prmRes.status).toBe(200);
    const prm = (await prmRes.json()) as {
      resource: string;
      authorization_servers: string[];
    };
    expect(prm.resource).toBe(`${BASE}/mcp`);
    expect(prm.authorization_servers.length).toBeGreaterThan(0);

    const asRes = await SELF.fetch(
      `${BASE}/.well-known/oauth-authorization-server`,
    );
    expect(asRes.status).toBe(200);
    const asMeta = (await asRes.json()) as {
      authorization_endpoint: string;
      token_endpoint: string;
    };
    expect(asMeta.authorization_endpoint).toContain("/oauth2/authorize");
    expect(asMeta.token_endpoint).toContain("/oauth2/token");
  });

  it("isolates notes per user/company and enforces admin-only list_company_members", async () => {
    const alice = await signUpAndGetToken(
      "alice@example.com",
      "Alice Admin",
      clientId,
    );
    const bob = await signUpAndGetToken(
      "bob@example.com",
      "Bob Member",
      clientId,
    );

    const saveRes = await callMcpTool(alice.accessToken, "save_note", {
      id: "alice-secret-1",
      account: "Lahore Mills",
      title: "VIP Pricing",
      body: "Confidential wholesale rate",
      tag: "pricing",
    });
    expect(saveRes.result.isError).not.toBe(true);

    // Bob cannot see Alice's note in list_notes or get_note
    const bobList = await callMcpTool(bob.accessToken, "list_notes", {});
    expect(bobList.result.content[0].text).toBe("No notes saved yet.");

    const bobGet = await callMcpTool(bob.accessToken, "get_note", {
      id: "alice-secret-1",
    });
    expect(bobGet.result.isError).toBe(true);

    // Alice (admin) can call list_company_members
    const aliceMembers = await callMcpTool(
      alice.accessToken,
      "list_company_members",
      {},
    );
    expect(aliceMembers.result.isError).not.toBe(true);
    expect(aliceMembers.result.content[0].text).toContain("alice@example.com");

    // Downgrade Bob's live role in D1 to "member" and verify live enforcement
    await testEnv.AUTH_DB.prepare(
      `UPDATE member SET role = 'member' WHERE userId = ?`,
    )
      .bind(bob.userId)
      .run();

    const bobMembers = await callMcpTool(
      bob.accessToken,
      "list_company_members",
      {},
    );
    expect(bobMembers.result.isError).toBe(true);
    expect(bobMembers.result.content[0].text).toContain("Forbidden (403)");
  });

  it("refuses HTTP redirects and preserves 304 in CIMD fetcher", async () => {
    const redirectFetcher = createCimdFetcher(async () => {
      return new Response(null, {
        status: 302,
        headers: { location: "https://evil.example.com/client.json" },
      });
    });

    await expect(
      redirectFetcher("https://chatgpt.com/oauth/client.json"),
    ).rejects.toThrow(/refused redirect/i);

    const notModifiedFetcher = createCimdFetcher(async () => {
      return new Response(null, {
        status: 304,
        headers: { etag: '"abc123"' },
      });
    });

    const res304 = await notModifiedFetcher(
      "https://chatgpt.com/oauth/client.json",
    );
    expect(res304.status).toBe(304);
  });
});
