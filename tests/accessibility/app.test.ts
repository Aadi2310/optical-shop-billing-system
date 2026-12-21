import { randomInt } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright-core";
import AxeBuilder from "@axe-core/playwright";

const baseUrl = process.env.A11Y_BASE_URL;
const email = process.env.A11Y_EMAIL;
const password = process.env.A11Y_PASSWORD;
let browser: Browser | undefined;

afterAll(async () => { await browser?.close(); });

describe.skipIf(!baseUrl || !email || !password)("application accessibility", () => {
  it("has no axe violations on the login, dashboard and primary workflows", async () => {
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const pages = ["/login", "/", "/bills", "/customers", "/settings/shop", "/settings/users", "/audit"];
    await page.goto(new URL("/login", baseUrl).toString());
    await checkAccessibility(page, "login");
    await page.getByLabel("Email").fill(email!);
    await page.getByLabel("Password").fill(password!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(new URL("/", baseUrl).toString());
    for (const path of pages.slice(1)) {
      await page.goto(new URL(path, baseUrl).toString());
      await page.locator("main").waitFor();
      await checkAccessibility(page, path);
    }

    await page.goto(new URL("/bills/new", baseUrl).toString());
    await page.locator("#customer-name").waitFor();
    await page.waitForFunction(() => (document.activeElement as HTMLElement | null)?.id === "customer-name");
    await page.keyboard.type("Keyboard Accessibility");
    await tabTo(page, "mobile");
    await page.keyboard.type(`9${randomInt(100000000, 1000000000)}`);
    await tabTo(page, "order-date");
    await tabTo(page, "frame-model");
    await page.keyboard.type("Keyboard Frame");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe("lens_type_code");
    await page.keyboard.press("Space");
    await tabTo(page, "lens-description");
    await tabTo(page, "frame-amount");
    await page.keyboard.type("500");
    await tabTo(page, "glass-amount");
    await page.keyboard.type("1000");
    await tabTo(page, "others-amount");
    await tabTo(page, "others-description");
    await tabTo(page, "advance-amount");
    await tabTo(page, "payment-method");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim())).toContain("Save bill");
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => /^\/bills\/[0-9a-f-]+$/.test(url.pathname), { timeout: 20_000 });
    const billId = page.url().split("/").at(-1)!;
    await checkAccessibility(page, "new bill and bill detail");
    const detailResponse = await page.request.get(new URL(`/api/v1/bills/${billId}`, baseUrl).toString());
    const bill = (await detailResponse.json()).data;
    await page.goto(new URL("/customers", baseUrl).toString());
    await page.locator("main").waitFor();
    await page.getByLabel("Month").selectOption(String(new Date().getMonth() + 1));
    await page.getByLabel("Year").selectOption(String(new Date().getFullYear()));
    await page.getByLabel("Search customers").fill(bill.customer.name);
    await page.getByRole("link", { name: bill.customer.name }).waitFor();
    await checkAccessibility(page, "customers with month/year filters");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download CSV" }).click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/^customers-\d{4}-\d{2}\.csv$/);
    page.once("dialog", (dialog) => void dialog.dismiss());
    await page.getByRole("button", { name: `Permanently delete bill and prescription history for ${bill.customer.name}` }).click();
    const historyResponse = await page.request.get(new URL(`/api/v1/customers/${bill.customer.id}/bills`, baseUrl).toString());
    expect((await historyResponse.json()).data).toContainEqual(expect.objectContaining({ id: billId }));
    const dynamicPages = [`/bills/${billId}/edit`, `/bills/${billId}/audit`, `/customers/${bill.customer.id}`, `/print/bills/${billId}`];
    for (const path of dynamicPages) {
      await page.goto(new URL(path, baseUrl).toString());
      await page.locator("main").waitFor();
      await checkAccessibility(page, path);
    }
  }, 60_000);
});

async function tabTo(page: import("playwright-core").Page, id: string) {
  for (let step = 0; step < 40; step++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => (document.activeElement as HTMLElement | null)?.id) === id) return;
  }
  throw new Error(`Keyboard focus did not reach #${id}.`);
}

async function checkAccessibility(page: import("playwright-core").Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((violation) => ({ page: label, id: violation.id, description: violation.description, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);
}
