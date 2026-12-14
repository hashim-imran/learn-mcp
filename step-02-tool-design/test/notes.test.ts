import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface McpToolInfo {
  name: string;
  description?: string;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
  };
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string;
  result?: {
    tools?: McpToolInfo[];
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: {
    code: number;
    message: string;
  };
}

async function callMcp(
  method: string,
  params: Record<string, unknown>,
  id: number,
): Promise<JsonRpcResponse> {
  const response = await SELF.fetch("https://example.com/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params,
    }),
  });

  expect(response.status).toBe(200);
  const contentType = response.headers.get("content-type") ?? "";
  const rawBody = await response.text();

  if (contentType.includes("text/event-stream")) {
    const dataLines = rawBody
      .split(/\r?\n/)
      .filter((line: string) => line.startsWith("data:"))
      .map((line: string) => line.slice(5).trim())
      .filter(Boolean);

    expect(dataLines.length).toBeGreaterThan(0);
    return JSON.parse(dataLines[dataLines.length - 1]) as JsonRpcResponse;
  }

  return JSON.parse(rawBody) as JsonRpcResponse;
}

describe("learn-mcp-step-02 account notes MCP server", () => {
  it("lists all 4 notes tools with accurate safety annotations", async () => {
    const body = await callMcp("tools/list", {}, 1);
    const tools = body.result?.tools ?? [];
    const byName = new Map(tools.map((t) => [t.name, t]));

    expect([...byName.keys()].sort()).toEqual([
      "create_note",
      "delete_note",
      "get_note",
      "list_notes",
    ]);

    expect(byName.get("list_notes")?.annotations?.readOnlyHint).toBe(true);
    expect(byName.get("get_note")?.annotations?.readOnlyHint).toBe(true);
    expect(byName.get("create_note")?.annotations?.readOnlyHint).toBe(false);
    expect(byName.get("create_note")?.annotations?.destructiveHint).toBe(false);
    expect(byName.get("delete_note")?.annotations?.destructiveHint).toBe(true);
  });

  it("creates, lists, fetches, and deletes an account note with structuredContent", async () => {
    const createRes = await callMcp(
      "tools/call",
      {
        name: "create_note",
        arguments: {
          account: "Karachi Foods",
          title: "Price list follow-up",
          body: "Called Ali at Karachi Foods; wants updated wholesale price list by Friday.",
          category: "pricing",
        },
      },
      10,
    );

    expect(createRes.result?.isError).not.toBe(true);
    const createdNote = (createRes.result?.structuredContent as { note: { id: string; account: string } })
      .note;
    expect(createdNote.id).toBeTruthy();
    expect(createdNote.account).toBe("Karachi Foods");

    const listRes = await callMcp(
      "tools/call",
      {
        name: "list_notes",
        arguments: { category: "pricing", limit: 10 },
      },
      11,
    );
    const listed = listRes.result?.structuredContent as {
      notes: Array<{ id: string; title: string }>;
      count: number;
    };
    expect(listed.count).toBeGreaterThanOrEqual(1);
    expect(listed.notes.some((n) => n.id === createdNote.id)).toBe(true);

    const getRes = await callMcp(
      "tools/call",
      {
        name: "get_note",
        arguments: { id: createdNote.id },
      },
      12,
    );
    const fetched = (getRes.result?.structuredContent as { note: { body: string } }).note;
    expect(fetched.body).toContain("Karachi Foods");

    const deleteRes = await callMcp(
      "tools/call",
      {
        name: "delete_note",
        arguments: { id: createdNote.id },
      },
      13,
    );
    expect(deleteRes.result?.structuredContent).toMatchObject({
      deleted: true,
      id: createdNote.id,
    });

    const afterDelete = await callMcp(
      "tools/call",
      {
        name: "get_note",
        arguments: { id: createdNote.id },
      },
      14,
    );
    expect(afterDelete.result?.isError).toBe(true);
    expect(afterDelete.result?.content?.[0]?.text).toContain("list_notes");
  });

  it("returns recoverable errors for missing note IDs instead of throwing", async () => {
    const getMissing = await callMcp(
      "tools/call",
      { name: "get_note", arguments: { id: "non-existent-id-999" } },
      20,
    );
    expect(getMissing.result?.isError).toBe(true);
    expect(getMissing.result?.content?.[0]?.text).toContain("list_notes");

    const deleteMissing = await callMcp(
      "tools/call",
      { name: "delete_note", arguments: { id: "non-existent-id-999" } },
      21,
    );
    expect(deleteMissing.result?.isError).toBe(true);
    expect(deleteMissing.result?.content?.[0]?.text).toContain("list_notes");
  });

  it("handles 10 concurrent create_note calls cleanly in KV", async () => {
    const accounts = Array.from({ length: 10 }, (_, i) => `Distributor-${i + 1}`);
    const results = await Promise.all(
      accounts.map((account, idx) =>
        callMcp(
          "tools/call",
          {
            name: "create_note",
            arguments: {
              account,
              title: `Intro call with ${account}`,
              body: `Logged concurrent note for ${account}.`,
              category: "follow-up",
            },
          },
          100 + idx,
        ),
      ),
    );

    results.forEach((res, idx) => {
      expect(res.result?.isError).not.toBe(true);
      const note = (res.result?.structuredContent as { note: { account: string } }).note;
      expect(note.account).toBe(accounts[idx]);
    });
  });
});
