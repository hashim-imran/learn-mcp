import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string;
  result?: {
    tools?: Array<{ name: string }>;
    resources?: Array<{ uri: string; name: string; mimeType?: string }>;
    resourceTemplates?: Array<{ uriTemplate: string; name: string }>;
    contents?: Array<{ uri: string; text?: string; mimeType?: string }>;
    prompts?: Array<{ name: string; description?: string }>;
    messages?: Array<{ role: string; content: { type: string; text: string } }>;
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

describe("learn-mcp-step-03 tools, resources, and prompts", () => {
  it("lists all 4 tools, the note://{id} resource template, and the summarize_notes prompt", async () => {
    const toolsRes = await callMcp("tools/list", {}, 1);
    expect((toolsRes.result?.tools ?? []).map((t) => t.name).sort()).toEqual([
      "create_note",
      "delete_note",
      "get_note",
      "list_notes",
    ]);

    const tplRes = await callMcp("resources/templates/list", {}, 2);
    const templates = tplRes.result?.resourceTemplates ?? [];
    expect(templates.some((t) => t.uriTemplate === "note://{id}")).toBe(true);

    const promptsRes = await callMcp("prompts/list", {}, 3);
    const prompts = promptsRes.result?.prompts ?? [];
    expect(prompts.some((p) => p.name === "summarize_notes")).toBe(true);
  });

  it("creates a note, lists it in resources/list, and reads its content via resources/read", async () => {
    const createRes = await callMcp(
      "tools/call",
      {
        name: "create_note",
        arguments: {
          account: "Lahore Traders",
          title: "Weekly restock check",
          body: "Needs 200 cartons of cooking oil by Wednesday.",
          category: "order",
        },
      },
      10,
    );

    const createdNote = (createRes.result?.structuredContent as { note: { id: string } }).note;
    const expectedUri = `note://${createdNote.id}`;

    const resList = await callMcp("resources/list", {}, 11);
    const listedUris = (resList.result?.resources ?? []).map((r) => r.uri);
    expect(listedUris).toContain(expectedUri);

    const resRead = await callMcp("resources/read", { uri: expectedUri }, 12);
    expect(resRead.error).toBeUndefined();
    const content = resRead.result?.contents?.[0];
    expect(content?.uri).toBe(expectedUri);
    expect(content?.text).toContain("Lahore Traders");
    expect(content?.text).toContain("200 cartons of cooking oil");
  });

  it("renders summarize_notes prompt with and without a tag argument", async () => {
    const allNotesPrompt = await callMcp(
      "prompts/get",
      { name: "summarize_notes", arguments: {} },
      20,
    );
    expect(allNotesPrompt.error).toBeUndefined();
    expect(allNotesPrompt.result?.messages?.[0]?.content.text).toContain("all recent account notes");

    const taggedPrompt = await callMcp(
      "prompts/get",
      { name: "summarize_notes", arguments: { tag: "pricing" } },
      21,
    );
    expect(taggedPrompt.error).toBeUndefined();
    expect(taggedPrompt.result?.messages?.[0]?.content.text).toContain('"pricing"');
  });
});
