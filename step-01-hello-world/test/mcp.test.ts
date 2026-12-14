import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string;
  result?: {
    tools?: Array<{ name: string; description?: string }>;
    content?: Array<{ type: string; text?: string }>;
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
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);

    expect(dataLines.length).toBeGreaterThan(0);
    return JSON.parse(dataLines[dataLines.length - 1]) as JsonRpcResponse;
  }

  return JSON.parse(rawBody) as JsonRpcResponse;
}

describe("learn-mcp-step-01 stateless MCP server", () => {
  it("lists both greet and get_time tools", async () => {
    const body = await callMcp("tools/list", {}, 1);
    const toolNames = (body.result?.tools ?? []).map((t) => t.name).sort();
    expect(toolNames).toEqual(["get_time", "greet"]);
  });

  it("handles 20 concurrent greet calls without leaking state between requests", async () => {
    const names = Array.from({ length: 20 }, (_, i) => `StockroomUser-${String(i + 1).padStart(2, "0")}`);

    const responses = await Promise.all(
      names.map((name, idx) =>
        callMcp("tools/call", { name: "greet", arguments: { name } }, idx + 100),
      ),
    );

    responses.forEach((body, idx) => {
      const expectedName = names[idx];
      expect(body.error).toBeUndefined();
      expect(body.result?.isError).not.toBe(true);
      const text = body.result?.content?.[0]?.text ?? "";
      expect(text).toContain(expectedName);

      // Ensure no other concurrent user's name leaked into this response
      for (const otherName of names) {
        if (otherName !== expectedName) {
          expect(text).not.toContain(otherName);
        }
      }
    });
  });

  it("returns current time for UTC and Asia/Karachi, and flags invalid timezones", async () => {
    const utcBody = await callMcp("tools/call", { name: "get_time", arguments: {} }, 200);
    expect(utcBody.result?.isError).not.toBe(true);
    expect(utcBody.result?.content?.[0]?.text).toContain("Current time in UTC:");

    const pktBody = await callMcp(
      "tools/call",
      { name: "get_time", arguments: { timezone: "Asia/Karachi" } },
      201,
    );
    expect(pktBody.result?.isError).not.toBe(true);
    expect(pktBody.result?.content?.[0]?.text).toContain("Current time in Asia/Karachi:");

    const invalidBody = await callMcp(
      "tools/call",
      { name: "get_time", arguments: { timezone: "Mars/Olympus_Mons" } },
      202,
    );
    expect(invalidBody.result?.isError).toBe(true);
    expect(invalidBody.result?.content?.[0]?.text).toContain("Invalid IANA timezone");
  });

  it("returns 404 for unknown routes", async () => {
    const res = await SELF.fetch("https://example.com/unknown");
    expect(res.status).toBe(404);
  });
});
