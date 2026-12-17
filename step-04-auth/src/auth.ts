import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { Kysely } from "kysely";
import { D1Dialect } from "kysely-d1";
import { fetchClientMetadataResource } from "./cimd-fetch";

export interface Step04Env {
  AUTH_DB: D1Database;
  NOTES: KVNamespace;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
}

export interface OrgMembership {
  organizationId: string;
  organizationName: string;
  role: string;
}

/**
 * Ensures every user has at least one personal company (organization) with
 * an initial membership row. Idempotent across repeated sign-ins.
 */
export async function ensurePersonalCompany(
  db: D1Database,
  user: { id: string; name?: string | null; email?: string | null },
): Promise<OrgMembership | null> {
  if (!db) return null;

  const existing = await db
    .prepare(
      `SELECT m.organizationId AS organizationId,
              o.name AS organizationName,
              m.role AS role
       FROM member m
       JOIN organization o ON o.id = m.organizationId
       WHERE m.userId = ?
       ORDER BY m.createdAt ASC
       LIMIT 1`,
    )
    .bind(user.id)
    .first<OrgMembership>();

  if (existing) {
    return existing;
  }

  const orgId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const label =
    (user.name && user.name.trim()) ||
    (user.email && user.email.split("@")[0]) ||
    "Personal";
  const orgName = `${label}'s Company`;
  const slug = `company-${user.id.slice(0, 8)}-${crypto.randomUUID().slice(0, 6)}`.toLowerCase();
  const now = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)`,
      )
      .bind(orgId, orgName, slug, now),
    db
      .prepare(
        `INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(memberId, orgId, user.id, "admin", now),
  ]);

  return {
    organizationId: orgId,
    organizationName: orgName,
    role: "admin",
  };
}

/**
 * Reads the live organization membership and role from D1 on every request
 * so revocations or role downgrades take effect immediately.
 */
export async function getLiveMembership(
  db: D1Database,
  userId: string,
  preferredOrgId?: string | null,
): Promise<OrgMembership | null> {
  if (preferredOrgId) {
    const match = await db
      .prepare(
        `SELECT m.organizationId AS organizationId,
                o.name AS organizationName,
                m.role AS role
         FROM member m
         JOIN organization o ON o.id = m.organizationId
         WHERE m.userId = ? AND m.organizationId = ?
         LIMIT 1`,
      )
      .bind(userId, preferredOrgId)
      .first<OrgMembership>();
    if (match) return match;
  }

  return db
    .prepare(
      `SELECT m.organizationId AS organizationId,
              o.name AS organizationName,
              m.role AS role
       FROM member m
       JOIN organization o ON o.id = m.organizationId
       WHERE m.userId = ?
       ORDER BY m.createdAt ASC
       LIMIT 1`,
    )
    .bind(userId)
    .first<OrgMembership>();
}

export function createAuth(env: Step04Env, origin: string) {
  const baseURL = (env.BETTER_AUTH_URL || origin).replace(/\/+$/, "");
  const mcpResourceUrl = `${baseURL}/mcp`;

  return betterAuth({
    baseURL,
    secret:
      env.BETTER_AUTH_SECRET ||
      "dev-only-insecure-secret-change-with-cf-workers-secrets-update",
    database: {
      db: new Kysely({
        dialect: new D1Dialect({
          database: env.AUTH_DB,
        }),
      }),
      type: "sqlite",
    },
    emailAndPassword: {
      enabled: true,
    },
    trustedOrigins: [baseURL, "https://chatgpt.com", "https://claude.ai"],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensurePersonalCompany(env.AUTH_DB, {
              id: user.id,
              name: user.name,
              email: user.email,
            });
          },
        },
      },
    },
    plugins: [
      jwt(),
      organization(),
      mcp({
        loginPage: "/login",
        consentPage: "/consent",
        resource: mcpResourceUrl,
        scopes: ["openid", "profile", "email", "offline_access"],
        customAccessTokenClaims: async ({ user }) => {
          if (!user) return {};
          const membership = await ensurePersonalCompany(env.AUTH_DB, {
            id: user.id,
            name: typeof user.name === "string" ? user.name : null,
            email: typeof user.email === "string" ? user.email : null,
          });
          if (!membership) return {};
          return {
            org_id: membership.organizationId,
            org_name: membership.organizationName,
          };
        },
      }),
      cimd({
        fetchClientMetadataResource,
        metadataProfile: "mcp-2026-07-28",
      }),
    ],
  });
}

const cliStubDb = {
  prepare: () => {
    const stmt = {
      bind: () => stmt,
      first: async () => null,
      run: async () => ({ results: [], success: true, meta: {} }),
      all: async () => ({ results: [], success: true, meta: {} }),
      raw: async () => [],
    };
    return stmt;
  },
  batch: async () => [],
  exec: async () => ({ count: 0, duration: 0 }),
  dump: async () => new ArrayBuffer(0),
} as unknown as D1Database;

// Default export for `npx auth generate` schema inspection.
export const auth = createAuth(
  {
    AUTH_DB: cliStubDb,
    NOTES: undefined as unknown as KVNamespace,
    BETTER_AUTH_SECRET: "cli-schema-generation-placeholder-secret-32chars",
    BETTER_AUTH_URL: "https://learn-mcp-step-04.hashim-imran.workers.dev",
  },
  "https://learn-mcp-step-04.hashim-imran.workers.dev",
);
