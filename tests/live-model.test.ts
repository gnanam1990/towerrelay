import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createLiveModel, MAX_PROGRAM_CHARS } from "@/server/generate";

type Handler = (request: IncomingMessage, body: string, response: ServerResponse) => void;

let server: Server | null = null;

/** A real local HTTP endpoint standing in for the OpenAI-compatible provider. */
async function provider(handler: Handler): Promise<string> {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => handler(request, body, response));
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/`;
}

function reply(response: ServerResponse, status: number, payload: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(typeof payload === "string" ? payload : JSON.stringify(payload));
}

const completion = (content: unknown) => ({ choices: [{ message: { role: "assistant", content } }] });

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = null;
});

describe("live model over HTTP", () => {
  it("posts one bounded chat completion and returns the program", async () => {
    let seen: { url?: string; auth?: string; body?: Record<string, unknown> } = {};
    const baseUrl = await provider((request, body, response) => {
      seen = { url: request.url, auth: request.headers.authorization, body: JSON.parse(body) as Record<string, unknown> };
      reply(response, 200, completion('root = Panel("x", [c])'));
    });
    const live = createLiveModel({ baseUrl, model: "google/gemini-3.6-flash-free", apiKey: "test-key", timeoutMs: 2_000 });
    expect(await live("system text", '{"revision":9}')).toBe('root = Panel("x", [c])');
    expect(seen.url).toBe("/v1/chat/completions");
    expect(seen.auth).toBe("Bearer test-key");
    expect(seen.body).toMatchObject({
      model: "google/gemini-3.6-flash-free",
      stream: false,
      messages: [
        { role: "system", content: "system text" },
        { role: "user", content: '{"revision":9}' },
      ],
    });
  });

  it("unwraps a fenced program with prose around it", async () => {
    const baseUrl = await provider((_request, _body, response) => reply(response, 200, completion('Sure:\n```openui-lang\nroot = Panel("x", [c])\n```')));
    const live = createLiveModel({ baseUrl, model: "m", apiKey: "k", timeoutMs: 2_000 });
    expect(await live("s", "u")).toBe('root = Panel("x", [c])');
  });

  it("fails on a provider error status", async () => {
    const baseUrl = await provider((_request, _body, response) => reply(response, 429, { error: { message: "rate limited" } }));
    const live = createLiveModel({ baseUrl, model: "m", apiKey: "k", timeoutMs: 2_000 });
    await expect(live("s", "u")).rejects.toThrow(/status 429/);
  });

  it("fails when the provider returns no program", async () => {
    const baseUrl = await provider((_request, _body, response) => reply(response, 200, completion(null)));
    const live = createLiveModel({ baseUrl, model: "m", apiKey: "k", timeoutMs: 2_000 });
    await expect(live("s", "u")).rejects.toThrow(/no program/);
  });

  it("fails on an oversized response", async () => {
    const baseUrl = await provider((_request, _body, response) => reply(response, 200, completion("x".repeat(MAX_PROGRAM_CHARS * 8 + 1))));
    const live = createLiveModel({ baseUrl, model: "m", apiKey: "k", timeoutMs: 2_000 });
    await expect(live("s", "u")).rejects.toThrow(/too large/);
  });

  it("gives up after its timeout", async () => {
    const baseUrl = await provider(() => undefined);
    const live = createLiveModel({ baseUrl, model: "m", apiKey: "k", timeoutMs: 150 });
    await expect(live("s", "u")).rejects.toThrow();
  });
});
