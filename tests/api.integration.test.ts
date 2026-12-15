import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as openDemoSeat } from "@/app/api/v1/demo/session/route";
import { PUT as putLimit } from "@/app/api/v1/incidents/[id]/limit/route";
import { POST as approve } from "@/app/api/v1/incidents/[id]/approve/route";
import { GET as getIncident } from "@/app/api/v1/incidents/[id]/route";
import { POST as postView } from "@/app/api/v1/incidents/[id]/view/route";
import { HARBOR } from "@/server/seed";

const ORIGIN = "http://localhost:3000";
const params = { params: Promise.resolve({ id: HARBOR.incidentId }) };

interface Seat {
  readonly cookie: string;
  readonly csrf: string;
  readonly slot: string;
}

async function seat(body: Record<string, string>): Promise<Seat> {
  const response = await openDemoSeat(new Request(`${ORIGIN}/api/v1/demo/session`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(body) }));
  expect(response.status).toBe(200);
  const cookies = response.headers.getSetCookie().map((line) => line.split(";")[0] ?? "");
  expect(response.headers.getSetCookie().find((line) => line.startsWith("tr_s_"))).toMatch(/HttpOnly/);
  const csrf = cookies.find((cookie) => cookie.startsWith("tr_csrf="))?.slice("tr_csrf=".length) ?? "";
  return { cookie: cookies.join("; "), csrf, slot: body.seat ?? "" };
}

function request(who: Seat, path: string, init: { method?: string; body?: unknown; key?: string; origin?: string; csrf?: string } = {}): Request {
  const headers: Record<string, string> = { cookie: who.cookie, "x-tr-slot": who.slot, "content-type": "application/json" };
  if (init.method && init.method !== "GET") {
    headers.origin = init.origin ?? ORIGIN;
    headers["x-csrf-token"] = init.csrf ?? who.csrf;
  }
  if (init.key) headers["idempotency-key"] = init.key;
  return new Request(`${ORIGIN}${path}`, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
}

const base = `/api/v1/incidents/${HARBOR.incidentId}`;

describe("HTTP API", () => {
  let manager: Seat;
  let home: Seat;

  const previousMode = process.env.APP_MODE;

  afterAll(() => {
    process.env.APP_MODE = previousMode;
  });

  beforeAll(async () => {
    process.env.APP_MODE = "demo";
    manager = await seat({ seat: "manager" });
    home = await seat({ seat: "home", unit: "5B" });
  });

  const revision = async (): Promise<number> => {
    const response = await getIncident(request(manager, base), params);
    return ((await response.json()) as { incident: { revision: number } }).incident.revision;
  };

  it("refuses a read without a seat cookie", async () => {
    const response = await getIncident(new Request(`${ORIGIN}${base}`, { headers: { "x-tr-slot": "manager" } }), params);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "unauthenticated", retryable: false } });
  });

  it("refuses a write from another origin or without the CSRF token", async () => {
    const body = { expectedRevision: await revision(), minutes: 60 };
    expect((await putLimit(request(home, `${base}/limit`, { method: "PUT", body, key: "x1", origin: "https://evil.example" }), params)).status).toBe(403);
    expect((await putLimit(request(home, `${base}/limit`, { method: "PUT", body, key: "x2", csrf: "wrong" }), params)).status).toBe(403);
  });

  it("refuses demo seats when the app runs in production mode", async () => {
    process.env.APP_MODE = "production";
    try {
      const response = await openDemoSeat(new Request(`${ORIGIN}/api/v1/demo/session`, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ seat: "manager" }) }));
      expect(response.status).toBe(404);
    } finally {
      process.env.APP_MODE = "demo";
    }
  });

  it("refuses an oversized body without buffering it", async () => {
    const huge = { expectedRevision: 0, minutes: 60, padding: "x".repeat(20_000) };
    const response = await putLimit(request(home, `${base}/limit`, { method: "PUT", body: huge, key: "big" }), params);
    expect(response.status).toBe(400);
  });

  it("refuses a body that names its own command kind", async () => {
    const response = await putLimit(request(home, `${base}/limit`, { method: "PUT", body: { kind: "approve", expectedRevision: 0, minutes: 60 }, key: "k0" }), params);
    expect(response.status).toBe(400);
  });

  it("saves a private limit, replays the receipt for a retry and keeps the figure off the manager view", async () => {
    const body = { expectedRevision: await revision(), minutes: 60 };
    const first = await putLimit(request(home, `${base}/limit`, { method: "PUT", body, key: "limit-1" }), params);
    expect(first.status).toBe(200);
    const receipt = await first.json();
    const retry = await putLimit(request(home, `${base}/limit`, { method: "PUT", body, key: "limit-1" }), params);
    expect(await retry.json()).toEqual(receipt);
    const view = await (await getIncident(request(manager, base), params)).text();
    expect(view).toContain('"recommended":"SPLIT"');
    expect(view).not.toMatch(/limitMinutes/);
  });

  it("returns 409 with the current revision for a stale write", async () => {
    const current = await revision();
    const response = await putLimit(request(home, `${base}/limit`, { method: "PUT", body: { expectedRevision: current - 1, minutes: 50 }, key: "stale-1" }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: { code: "stale_revision", currentRevision: current } });
  });

  it("serves a validated replay decision panel for the current revision", async () => {
    const response = await postView(request(manager, `${base}/view`, { method: "POST", body: { revision: await revision() } }), params);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { view: { program: string; panel: string; mode: string } };
    expect(body.view).toMatchObject({ panel: "comparison", mode: "replay" });
    expect(body.view.program).toContain("PlanComparison");
    const stale = await postView(request(manager, `${base}/view`, { method: "POST", body: { revision: 0 } }), params);
    expect(stale.status).toBe(409);
  });

  it("lets the manager approve and refuses the resident", async () => {
    const body = { expectedRevision: await revision(), optionId: "SPLIT", mapVersion: 1 };
    expect((await approve(request(home, `${base}/approve`, { method: "POST", body, key: "a-home" }), params)).status).toBe(403);
    const response = await approve(request(manager, `${base}/approve`, { method: "POST", body, key: "a-mgr" }), params);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ phase: "Approved" });
  });
});
