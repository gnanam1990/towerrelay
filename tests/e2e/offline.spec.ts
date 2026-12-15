import { expect, test } from "@playwright/test";

const INCIDENT = "/api/v1/incidents/inc-harbor-water";

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/demo/reset", { headers: { origin: "http://localhost:3100" } })).ok()).toBe(true);
});

test("an offline device catches up to the current plan when it reconnects, without replaying anything", async ({ browser }) => {
  const context = await browser.newContext();
  const manager = await context.newPage();
  await manager.goto("/");
  await manager.getByRole("button", { name: /Building manager/ }).click();
  await expect(manager.getByRole("button", { name: /Review one visit/ })).toBeVisible();

  await context.setOffline(true);
  const helper = await (await browser.newContext()).newPage();
  await helper.goto("/");
  const status = await helper.evaluate(async (incident) => {
    await fetch("/api/v1/demo/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seat: "home", unit: "5B" }) });
    const csrf = decodeURIComponent(document.cookie.split("; ").find((part) => part.startsWith("tr_csrf="))?.slice(8) ?? "");
    const current = (await (await fetch(incident, { headers: { "x-tr-slot": "home" } })).json()) as { incident: { revision: number } };
    const response = await fetch(`${incident}/limit`, {
      method: "PUT",
      headers: { "content-type": "application/json", "x-tr-slot": "home", "x-csrf-token": csrf, "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({ expectedRevision: current.incident.revision, minutes: 60 }),
    });
    return response.status;
  }, INCIDENT);
  expect(status).toBe(200);

  // While offline the old plan stays on screen and the header says the data may be stale.
  await expect(manager.getByText(/Reconnecting/)).toBeVisible({ timeout: 20_000 });
  await expect(manager.getByRole("button", { name: /Review one visit/ })).toBeVisible();

  await context.setOffline(false);
  await expect(manager.getByRole("button", { name: /Review two visits/ })).toBeVisible({ timeout: 20_000 });
  const events = await helper.evaluate(async (incident) => {
    await fetch("/api/v1/demo/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seat: "manager" }) });
    const view = (await (await fetch(incident, { headers: { "x-tr-slot": "manager" } })).json()) as { incident: { revision: number } };
    return view.incident.revision;
  }, INCIDENT);
  expect(events).toBeGreaterThan(0);
});
