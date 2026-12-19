import { beforeAll, describe, expect, it } from "vitest";
import { env, SELF } from "cloudflare:test";
import initAuthSql from "../migrations/0001_init.sql?raw";
import m001 from "../db/migrations/001_staging_flat_sales.sql?raw";
import m002 from "../db/migrations/002_1nf_sales.sql?raw";
import m003 from "../db/migrations/003_2nf_sales.sql?raw";
import m004 from "../db/migrations/004_3nf_sales.sql?raw";
import { BUSINESS_QUESTIONS, DESIGN_COMPARISONS } from "../src/db";
import type { Step04Env } from "../src/auth";

const testEnv = env as unknown as Step04Env;
const BASE = "http://localhost:8787";

async function applyAuthMigrations(db: D1Database) {
  const statements = initAuthSql
    .split(";")
    .map((s: string) => s.trim())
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
  const clientId = "test-step05-client";
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO oauthClient (
        id, clientId, skipConsent, redirectUris, tokenEndpointAuthMethod,
        grantTypes, responseTypes, requirePKCE, scopes, createdAt, updatedAt
      ) VALUES (?, ?, 1, ?, 'none', ?, ?, 1, ?, ?, ?)`,
    )
    .bind(
      "client-step05-1",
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
    .bind("res-step05-1", `${BASE}/mcp`, "Step 05 Sales MCP", now, now)
    .run();

  await db
    .prepare(
      `INSERT OR IGNORE INTO oauthClientResource (
        id, clientId, resourceId, createdAt
      ) VALUES (?, ?, ?, ?)`,
    )
    .bind("cr-step05-1", clientId, `${BASE}/mcp`, now)
    .run();

  return clientId;
}

async function signUpAndGetToken(email: string, name: string, clientId: string) {
  const signUpRes = await SELF.fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "StrongPassword123!", name }),
  });
  expect(signUpRes.status).toBe(200);
  const setCookie = signUpRes.headers.get("set-cookie") ?? "";
  const cookieHeader = setCookie
    .split(/,(?=[^;]+=[^;]+)/)
    .map((c) => c.split(";")[0].trim())
    .join("; ");

  const verifier = "verifier_" + crypto.randomUUID().replace(/-/g, "") + "_1234567890";
  const challenge = await sha256Base64Url(verifier);
  const authUrl = new URL(`${BASE}/api/auth/oauth2/authorize`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", "http://localhost:9999/cb");
  authUrl.searchParams.set("scope", "openid profile email");
  authUrl.searchParams.set("state", crypto.randomUUID());
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("resource", `${BASE}/mcp`);

  const authRes = await SELF.fetch(authUrl.toString(), {
    method: "GET",
    headers: { cookie: cookieHeader },
    redirect: "manual",
  });
  expect(authRes.status).toBe(302);
  const code = new URL(authRes.headers.get("location") ?? "").searchParams.get("code");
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
  return tokenBody.access_token;
}

describe("Step 05 Relational Databases MCP", () => {
  let clientId = "";

  beforeAll(async () => {
    await applyAuthMigrations(testEnv.AUTH_DB);
    clientId = await seedTestOAuthClient(testEnv.AUTH_DB);
  });

  it("returns 401 with WWW-Authenticate on unauthenticated /mcp", async () => {
    const res = await SELF.fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("exposes the 3 read-only sales tools over authenticated /mcp", async () => {
    const token = await signUpAndGetToken("sales@example.com", "Sales User", clientId);
    const res = await SELF.fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    });
    expect(res.status).toBe(200);
    const raw = await res.text();
    const jsonStr = raw.startsWith("event:")
      ? (raw.split("\n").find((l) => l.startsWith("data: ")) ?? "").slice(6)
      : raw;
    const parsed = JSON.parse(jsonStr) as {
      result: { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> };
    };
    const names = parsed.result.tools.map((t) => t.name);
    expect(names).toEqual(["describe_schema", "answer_business_question", "compare_designs"]);
    for (const tool of parsed.result.tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
    }
  });

  it("defines all 10 named business questions, 4 comparisons, and 4 numbered migrations", () => {
    expect(BUSINESS_QUESTIONS).toHaveLength(10);
    expect(DESIGN_COMPARISONS).toHaveLength(4);
    expect(m001).toContain("CREATE TABLE IF NOT EXISTS staging.flat_sales");
    expect(m002).toContain("CREATE TABLE IF NOT EXISTS sales_1nf");
    expect(m003).toContain("CREATE TABLE IF NOT EXISTS orders_2nf");
    expect(m004).toContain("PRIMARY KEY (org_id, order_id, line_no)");
    expect(m004).toContain("unit_price_cents INT NOT NULL");
  });
});
