import { expect, test, type Browser, type Page } from "@playwright/test";

async function seat(browser: Browser, label: RegExp): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: label }).click();
  await expect(page.getByText(/Synced/)).toBeVisible();
  return page;
}

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/v1/demo/reset", { headers: { origin: "http://localhost:3100" } });
  expect(reset.ok()).toBe(true);
});

test("manager sees 12 affected and 36 unaffected homes, with a keyboard path and a list equivalent", async ({ browser }) => {
  const manager = await seat(browser, /Building manager/);
  await expect(manager.getByTestId("impact-count")).toContainText("12 affected of 48");
  const cutaway = manager.getByRole("group", { name: /building cutaway/i });
  await expect(cutaway.getByRole("button", { name: /not affected/i })).toHaveCount(36);
  const nine = cutaway.getByRole("button", { name: /^9B:/ });
  await nine.focus();
  await manager.keyboard.press("Enter");
  await expect(nine).toHaveAttribute("aria-pressed", "true");
  await manager.getByRole("button", { name: "Floor list" }).click();
  await expect(manager.getByRole("table")).toBeVisible();
  await expect(manager.getByRole("table").getByRole("button")).toHaveCount(48);
});

test("a private limit changes the manager's recommendation live, and the resident page never shows neighbours", async ({ browser }) => {
  const manager = await seat(browser, /Building manager/);
  await expect(manager.getByRole("button", { name: /Review one visit/ })).toBeVisible();
  const home = await seat(browser, /Home 5B/);
  await home.getByLabel("Longest time without water you can manage (minutes)").fill("60");
  await home.getByRole("button", { name: "Preview" }).click();
  await home.getByRole("button", { name: "Confirm 60 minutes" }).click();
  await expect(home.getByText("Current maximum: 60 min")).toBeVisible();
  await expect(manager.getByRole("button", { name: /Review two visits/ })).toBeVisible({ timeout: 15_000 });
  const html = await home.content();
  expect(html).not.toMatch(/\b(?:[1-9]|1[0-2])[ACD]\b/);
  expect(html).not.toMatch(/7B|9B|12B/);
});

test("manager approves through a confirmation sheet and the home sees its windows", async ({ browser }) => {
  const manager = await seat(browser, /Building manager/);
  await manager.getByRole("button", { name: /Review one visit/ }).click();
  const sheet = manager.getByRole("dialog");
  await expect(sheet.getByText("Homes affected")).toBeVisible();
  await manager.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await manager.getByRole("button", { name: /Review one visit/ }).click();
  await manager.getByRole("button", { name: "Confirm this revision" }).click();
  await expect(manager.getByText(/Approved one visit/)).toBeVisible();
  const home = await seat(browser, /Home 9B/);
  await expect(home.getByText("10:00–11:15")).toBeVisible();
});
