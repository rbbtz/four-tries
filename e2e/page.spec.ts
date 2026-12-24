import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".lane .why").first()).toContainText(/\w/, { timeout: 15_000 });
});

test("opens on a job with mixed results and passes the accessibility check", async ({ page }) => {
  await expect(page.locator(".replay h2")).toHaveText("Refund wrong charges on four accounts");
  await expect(page.locator(".lane.yes")).toHaveCount(1);
  await expect(page.locator(".lane.no")).toHaveCount(3);
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test("each try has its own conversation and verdict", async ({ page }) => {
  await page.locator(".lane.yes").click();
  await expect(page.locator(".talk .end")).toContainText("Right");
  await page.locator(".lane.no").first().click();
  await expect(page.locator(".talk .end")).toContainText("Wrong");
  expect(await page.locator(".talk li").count()).toBeGreaterThan(5);
});
test("picking a model changes the whole page", async ({ page }) => {
  await page.getByRole("button", { name: /^Inkling/ }).click();
  await expect(page.locator(".words p")).toContainText("Inkling handles a call correctly 25% of the time");
  await expect(page.locator(".zone.every p b")).toHaveText("11");
  await expect(page.locator(".replay header p")).toContainText("Inkling");
  await page.reload();
  await expect(page.locator(".words p")).toContainText("Inkling");
});
test("the staircase works with the arrow keys", async ({ page }) => {
  const on = page.getByRole("radio", { checked: true });
  await expect(page.getByRole("radio")).toHaveCount(97);
  await on.focus();
  await page.keyboard.press("ArrowRight");
  await expect(on).toBeFocused();
  await expect(page.locator(".replay h2")).not.toHaveText("Refund wrong charges on four accounts");
});
test("a circle in the job list opens that job", async ({ page }) => {
  await page
    .locator(".hand")
    .getByRole("button", { name: /^Replace a card and dispute two charges/ })
    .click();
  await expect(page.locator(".replay h2")).toHaveText("Replace a card and dispute two charges");
  await expect(page.locator(".replay h2")).toBeInViewport();
});
test("a missing recording is explained", async ({ page }) => {
  await page.route("**/runs/kimi-k3.json", (r) => r.abort());
  await page.getByRole("button", { name: /^Kimi/ }).click();
  await expect(page.getByRole("alert")).toContainText("did not load");
});
