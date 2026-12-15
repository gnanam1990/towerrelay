import { expect, test } from "@playwright/test";

test("health endpoint reports demo mode without leaking server settings", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  const body = await response.json();
  expect(body).toMatchObject({ ok: true, mode: "demo" });
  expect(JSON.stringify(body)).not.toMatch(/THESYS|KEY|SECRET/i);
});

test("the interactive renderer fixture emits exactly one host action", async ({ page }) => {
  await page.goto("/lab");
  await expect(page.getByRole("heading", { name: "Renderer fixture" })).toBeVisible();
  await expect(page.getByText("Actions received: 0")).toBeVisible();
  await page.getByRole("button", { name: /Review two visits/i }).click();
  await expect(page.getByText("Actions received: 1")).toBeVisible();
  await expect(page.getByText('Last action: Review {"optionId":"SPLIT"}')).toBeVisible();
});
