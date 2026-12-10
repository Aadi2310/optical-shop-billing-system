import { randomInt, randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as downloadBillPdf } from "@/app/bills/[id]/pdf/route";
import { POST as createBill } from "@/app/api/v1/bills/route";
import { db } from "@/lib/db";
import { createPrintToken, verifyPrintToken } from "@/lib/print/pdf";
import { authenticatedRequest, createUser, sessionCookie } from "./helpers";

const baseUrl = "http://127.0.0.1:3107";
let nextServer: ChildProcess | null = null;
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (process.platform === "win32" && !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH && existsSync(edgePath)) {
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = edgePath;
}
process.env.INTERNAL_BASE_URL = baseUrl;

beforeAll(async () => {
  const cli = `${process.cwd()}/node_modules/next/dist/bin/next`;
  nextServer = spawn(process.execPath, [cli, "dev", "--hostname", "127.0.0.1", "--port", "3107"], {
    cwd: process.cwd(),
    env: { ...process.env, INTERNAL_BASE_URL: baseUrl, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: "ignore",
    windowsHide: true,
  });
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (nextServer.exitCode !== null) throw new Error(`Next.js print test server exited (${nextServer.exitCode}).`);
    try {
      const response = await fetch(baseUrl);
      if (response.status < 500) return;
    } catch { /* Wait for the development server to bind. */ }
    await delay(400);
  }
  throw new Error("Next.js print test server did not start within 120 seconds.");
}, 130_000);

afterAll(async () => {
  if (nextServer?.pid && nextServer.exitCode === null) {
    nextServer.kill();
    await Promise.race([new Promise<void>((resolve) => nextServer?.once("exit", () => resolve())), delay(5000)]);
  }
  await db.$disconnect();
});

function payload(name: string, maxLength = false) {
  const dateParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  return {
    customer_name: name,
    salutation: "MR",
    mobile: `9${randomInt(100000000, 1000000000)}`,
    order_date: `${date.year}-${date.month}-${date.day}`,
    frame_model: maxLength ? "F".repeat(60) : "RB 3447",
    prescription: { right: { distance: { sph: "-1.25", cyl: "-0.75", axis: 90.5 }, near: { sph: "", cyl: "", axis: "" } }, left: { distance: { sph: "-1.00", cyl: "-0.50", axis: 85.25 }, near: { sph: "", cyl: "", axis: "" } } },
    lens_type_code: "PG",
    lens_description: maxLength ? "L".repeat(120) : "",
    items: { frame: "1500.00", glass: "2200.00", others: "0.00", others_description: maxLength ? "O".repeat(60) : "" },
    advance: { amount: "1000.00", method: "UPI" },
  };
}

async function createTestBill(owner: Awaited<ReturnType<typeof createUser>>, input: ReturnType<typeof payload>) {
  const request = await authenticatedRequest("bills", owner, "POST", input, { "Idempotency-Key": randomUUID() });
  const response = await createBill(request);
  expect(response.status).toBe(201);
  return (await response.json()).data as { id: string; bill_number: string };
}

async function requestPdf(owner: Awaited<ReturnType<typeof createUser>>, id: string) {
  return downloadBillPdf(await authenticatedRequest(`bills/${id}/pdf`, owner), { params: Promise.resolve({ id }) });
}

function pdfPageCount(pdf: Buffer) {
  const pageObjects = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g);
  return pageObjects?.length ?? 0;
}

async function expectNoPrintOverflow(page: import("playwright-core").Page) {
  const overflow = await page.locator(".print-sheet").evaluate((root) => {
    const selectors = [".print-sheet", ".prescription-copy", ".prescription-customer", ".prescription-lenses", ".customer-copy", ".receipt-heading", ".receipt-items", ".receipt-footer"];
    const elements = [root, ...selectors.slice(1).flatMap((selector) => Array.from(root.querySelectorAll<HTMLElement>(selector)))];
    return elements.map((element) => ({ selector: element.className, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }))
      .filter((size) => size.scrollHeight > size.clientHeight + 3 || size.scrollWidth > size.clientWidth + 3);
  });
  expect(overflow).toEqual([]);
}

describe("M7 PDF download and print route", () => {
  it("downloads a one-page maximum-length bill and renders a Devanagari customer name", async () => {
    const owner = await createUser(UserRole.OWNER);
    const original = await db.shopSettings.findUniqueOrThrow({ where: { id: 1 } });
    try {
      await db.shopSettings.update({ where: { id: 1 }, data: { footerNotes: "N".repeat(200), termsText: "T".repeat(600) } });
      const maxBill = await createTestBill(owner, payload("R".repeat(80), true));
      const printToken = await createPrintToken(maxBill.id);
      await expect(verifyPrintToken(printToken, maxBill.id)).resolves.toBe(true);
      await expect(verifyPrintToken(printToken, randomUUID())).resolves.toBe(false);
      const unauthenticated = await downloadBillPdf(new NextRequest(`${baseUrl}/bills/${maxBill.id}/pdf`), { params: Promise.resolve({ id: maxBill.id }) });
      expect(unauthenticated.status).toBe(401);
      const maxPdfResponse = await requestPdf(owner, maxBill.id);
      expect(maxPdfResponse.status).toBe(200);
      expect(maxPdfResponse.headers.get("content-type")).toContain("application/pdf");
      expect(maxPdfResponse.headers.get("content-disposition")).toContain(`${maxBill.bill_number.replace(/[^A-Z0-9-]+/gi, "-")}.pdf`);
      expect(pdfPageCount(Buffer.from(await maxPdfResponse.arrayBuffer()))).toBe(1);

      const devanagariName = "राहुल देशमुख";
      const devanagariBill = await createTestBill(owner, payload(devanagariName));
      const devanagariPdfResponse = await requestPdf(owner, devanagariBill.id);
      expect(devanagariPdfResponse.status).toBe(200);
      expect(pdfPageCount(Buffer.from(await devanagariPdfResponse.arrayBuffer()))).toBe(1);

      const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
      try {
        const context = await browser.newContext({ viewport: { width: 1000, height: 1300 } });
        await context.addCookies([{ name: "optical_session", value: await sessionCookie(owner), url: baseUrl, httpOnly: true, secure: true, sameSite: "Lax" }]);
        const page = await context.newPage();
        for (const [bill, snapshotPath] of [[maxBill, "tests/visual/m7-max-length.png"], [devanagariBill, "tests/visual/m7-devanagari.png"]] as const) {
          const route = await page.goto(`${baseUrl}/print/bills/${bill.id}`, { waitUntil: "domcontentloaded" });
          expect(route?.status()).toBe(200);
          await page.locator("[data-print-ready]").waitFor();
          await page.locator(".print-sheet").screenshot({ path: snapshotPath });
          await expectNoPrintOverflow(page);
          if (bill.id === devanagariBill.id) expect(await page.locator(".receipt-customer").textContent()).toContain(devanagariName);
        }
        await context.close();
      } finally {
        await browser.close();
      }
    } finally {
      await db.shopSettings.update({ where: { id: 1 }, data: { footerNotes: original.footerNotes, termsText: original.termsText } });
    }
  }, 180_000);
});
