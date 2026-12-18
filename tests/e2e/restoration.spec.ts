import { expect, test, type Browser, type Page } from "@playwright/test";

const INCIDENT = "/api/v1/incidents/inc-harbor-water";

async function seat(browser: Browser, label: RegExp): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.getByRole("button", { name: label }).click();
  await expect(page.getByText(/Synced/)).toBeVisible();
  return page;
}

/** One household command through the real demo seat, CSRF and idempotency path. */
async function asHome(page: Page, unit: string, path: string, method: "PUT" | "POST", body: Record<string, unknown>): Promise<number> {
  return page.evaluate(
    async ({ incident, unit, path, method, body }) => {
      const opened = await fetch("/api/v1/demo/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ seat: "home", unit }) });
      if (!opened.ok) return -opened.status;
      const csrf = decodeURIComponent(document.cookie.split("; ").find((part) => part.startsWith("tr_csrf="))?.slice(8) ?? "");
      const current = (await (await fetch(incident, { headers: { "x-tr-slot": "home" } })).json()) as { incident: { revision: number } };
      const response = await fetch(`${incident}/${path}`, {
        method,
        headers: { "content-type": "application/json", "x-tr-slot": "home", "x-csrf-token": csrf, "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ ...body, expectedRevision: current.incident.revision }),
      });
      return response.status;
    },
    { incident: INCIDENT, unit, path, method, body },
  );
}

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/demo/reset", { headers: { origin: "http://localhost:3100" } })).ok()).toBe(true);
});

test("the Harbor House story: withdrawal, LATE, ordered work, 10 of 12, close at 12, reopen on correction", async ({ browser }) => {
  const manager = await seat(browser, /Building manager/);
  const crew = await seat(browser, /Water crew/);
  const helper = await (await browser.newContext()).newPage();
  await helper.goto("/");

  expect(await asHome(helper, "5B", "limit", "PUT", { minutes: 60 })).toBe(200);
  await manager.getByRole("button", { name: /Review two visits/ }).click();
  await manager.getByRole("button", { name: "Confirm this revision" }).click();
  await expect(manager.getByText(/Approved two visits/)).toBeVisible();

  expect(await asHome(helper, "7B", "access", "PUT", { grantRef: "g840", status: "withdrawn" })).toBe(200);
  await crew.getByRole("button", { name: "Offer LATE" }).click();
  await expect(crew.getByText(/Option LATE offered/)).toBeVisible();
  expect(await asHome(helper, "7B", "access", "PUT", { grantRef: "g960", status: "granted" })).toBe(200);
  await manager.getByRole("button", { name: /Review .*later/i }).click();
  await manager.getByRole("button", { name: "Confirm this revision" }).click();
  await expect(manager.getByText(/Approved .*later/i)).toBeVisible();

  await crew.getByRole("button", { name: "Start visit 1" }).click();
  await expect(crew.getByRole("button", { name: "Start visit 2" })).toHaveCount(0);
  await crew.getByRole("button", { name: "Service returned" }).click();
  await crew.getByRole("button", { name: "Start visit 2" }).click();
  await crew.getByRole("button", { name: "Service returned" }).click();
  await crew.getByRole("button", { name: "Mark the job complete" }).click();
  await expect(crew.getByRole("heading", { name: "Job complete" })).toBeVisible();
  // The approved plan stays on the crew screen after completion, so the visit times can still be looked up.
  await expect(crew.getByText("✓ Approved")).toBeVisible();

  for (let floor = 1; floor <= 11; floor += 1) {
    if (floor === 9) continue;
    expect(await asHome(helper, `${floor}B`, "recovery", "PUT", { status: "restored" })).toBe(200);
  }
  expect(await asHome(helper, "9B", "recovery", "PUT", { status: "still_out" })).toBe(200);

  await expect(manager.getByTestId("verified-count")).toContainText("10 of 12 verified", { timeout: 15_000 });
  await expect(manager.locator(".queue-out")).toContainText("9B");
  await expect(manager.locator(".queue-unknown")).toContainText("12B");
  await expect(manager.getByRole("button", { name: "Close the case" })).toBeDisabled();

  const twelve = await seat(browser, /Home 12B/);
  await twelve.getByRole("button", { name: "Answer now" }).click();
  await twelve.getByRole("button", { name: "Yes, it is back" }).click();
  await expect(twelve.getByText(/marked as back to normal/)).toBeVisible();
  await expect(manager.getByTestId("verified-count")).toContainText("11 of 12 verified", { timeout: 15_000 });
  await expect(manager.getByRole("button", { name: "Close the case" })).toBeDisabled();

  expect(await asHome(helper, "9B", "recovery", "PUT", { status: "restored" })).toBe(200);
  await expect(manager.getByTestId("verified-count")).toContainText("12 of 12 verified", { timeout: 15_000 });
  await manager.getByRole("button", { name: "Close the case" }).click();
  await expect(manager.getByRole("heading", { name: "Case closed" })).toBeVisible();

  expect(await asHome(helper, "9B", "recovery", "PUT", { status: "still_out" })).toBe(200);
  await expect(manager.getByRole("heading", { name: "Follow-up" })).toBeVisible({ timeout: 15_000 });
  await expect(manager.locator(".queue-out")).toContainText("9B");
});
