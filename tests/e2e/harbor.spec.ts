import { expect, test, type Page } from "@playwright/test";

/** Moves focus with Tab alone until the focused element has the given accessible text, then returns. */
async function tabTo(page: Page, name: RegExp, limit = 80): Promise<void> {
  for (let step = 0; step < limit; step += 1) {
    await page.keyboard.press("Tab");
    const label = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;
      // Focus on <body> means Tab left the page; its text would match every label.
      if (!element || element === document.body) return "";
      const labelled = element.id ? document.querySelector(`label[for="${element.id}"]`)?.textContent : null;
      return `${element.getAttribute("aria-label") ?? ""} ${labelled ?? ""} ${element.textContent ?? ""}`;
    });
    if (name.test(label)) return;
  }
  throw new Error(`Could not reach ${name} with Tab`);
}

test.beforeEach(async ({ request }) => {
  expect((await request.post("/api/v1/demo/reset", { headers: { origin: "http://localhost:3100" } })).ok()).toBe(true);
});

test("a household and the manager complete their decisions with the keyboard alone", async ({ browser }) => {
  const home = await (await browser.newContext()).newPage();
  await home.goto("/");
  await tabTo(home, /Home 5B/);
  await home.keyboard.press("Enter");
  await expect(home.getByText(/Synced/)).toBeVisible();
  await tabTo(home, /Longest time without water/);
  await home.keyboard.type("60");
  await tabTo(home, /^\s*Preview\s*$/);
  await home.keyboard.press("Enter");
  await tabTo(home, /Confirm 60 minutes/);
  await home.keyboard.press("Enter");
  await expect(home.getByText("Current maximum: 60 min")).toBeVisible();

  const manager = await (await browser.newContext()).newPage();
  await manager.goto("/");
  await tabTo(manager, /Building manager/);
  await manager.keyboard.press("Enter");
  await expect(manager.getByRole("button", { name: /Review two visits/ })).toBeVisible();
  await tabTo(manager, /Review two visits/, 120);
  await manager.keyboard.press("Enter");
  await expect(manager.getByRole("dialog")).toBeVisible();
  await tabTo(manager, /Confirm this revision/);
  await manager.keyboard.press("Enter");

  await expect(manager.getByText(/Approved two visits/)).toBeVisible();
  // The review button is gone after approval, so focus lands on the result instead of the void.
  await expect(manager.getByText(/Approved two visits/)).toBeFocused();
});

test("demo reset is refused from another origin", async ({ request }) => {
  const response = await request.post("/api/v1/demo/reset", { headers: { origin: "https://evil.example" } });
  expect(response.status()).toBe(403);
});
