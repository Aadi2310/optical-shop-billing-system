import { SignJWT, jwtVerify } from "jose";
import { chromium, type Browser, type Page } from "playwright-core";

const PRINT_AUDIENCE = "print";
const PDF_TIMEOUT_MS = 15_000;
const MAX_CONCURRENT_RENDERS = 2;

function signingKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) throw new Error("JWT_SECRET must contain at least 32 bytes.");
  return new TextEncoder().encode(secret);
}

export async function createPrintToken(billId: string) {
  return new SignJWT({ bill_id: billId })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(PRINT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(signingKey());
}

export async function verifyPrintToken(token: string, billId: string) {
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"], audience: PRINT_AUDIENCE });
    return payload.bill_id === billId;
  } catch {
    return false;
  }
}

export class PdfTimeoutError extends Error {
  constructor() { super("PDF rendering exceeded 15 seconds."); this.name = "PdfTimeoutError"; }
}

let browser: Browser | null = null;
let browserStarting: Promise<Browser> | null = null;
async function getBrowser() {
  if (browser?.isConnected()) return browser;
  if (!browserStarting) {
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    const options = executablePath
      ? { headless: true as const, executablePath }
      : process.platform === "win32"
        ? { headless: true as const, channel: "msedge" as const }
        : { headless: true as const };
    browserStarting = chromium.launch(options).then((instance) => {
      browser = instance;
      instance.on("disconnected", () => { if (browser === instance) browser = null; });
      return instance;
    }).finally(() => { browserStarting = null; });
  }
  return browserStarting;
}

type PdfJob = {
  cancelled: boolean;
  page: Page | null;
  timer: ReturnType<typeof setTimeout>;
  start: () => void;
  resolve: (pdf: Buffer) => void;
  reject: (error: Error) => void;
};
let activeRenders = 0;
const renderQueue: PdfJob[] = [];

function dispatchQueuedRenders() {
  while (activeRenders < MAX_CONCURRENT_RENDERS && renderQueue.length) {
    const next = renderQueue.shift()!;
    if (next.cancelled) continue;
    activeRenders++;
    next.start();
  }
}

function scheduleRender(render: (setPage: (page: Page) => void) => Promise<Buffer>) {
  return new Promise<Buffer>((resolve, reject) => {
    const job = {} as PdfJob;
    job.cancelled = false;
    job.page = null;
    job.resolve = resolve;
    job.reject = reject;
    job.timer = setTimeout(() => {
      job.cancelled = true;
      const queuedAt = renderQueue.indexOf(job);
      if (queuedAt >= 0) renderQueue.splice(queuedAt, 1);
      void job.page?.close().catch(() => undefined);
      reject(new PdfTimeoutError());
    }, PDF_TIMEOUT_MS);
    job.start = () => {
      if (job.cancelled) return;
      void render((page) => { job.page = page; })
        .then((pdf) => { if (!job.cancelled) job.resolve(pdf); })
        .catch((error: unknown) => { if (!job.cancelled) job.reject(error instanceof Error ? error : new Error("PDF rendering failed.")); })
        .finally(() => {
          clearTimeout(job.timer);
          job.page = null;
          activeRenders--;
          dispatchQueuedRenders();
        });
    };
    if (activeRenders < MAX_CONCURRENT_RENDERS) {
      activeRenders++;
      job.start();
    } else renderQueue.push(job);
  });
}

async function renderWithRestart(url: string, setPage: (page: Page) => void) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const currentBrowser = await getBrowser();
    let page: Page | null = null;
    try {
      page = await currentBrowser.newPage();
      setPage(page);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.locator("[data-print-ready]").waitFor({ state: "attached", timeout: PDF_TIMEOUT_MS });
      const pdf = await page.pdf({
        format: "A4",
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: "0", right: "0", bottom: "0", left: "0" },
      });
      return Buffer.from(pdf);
    } catch (error) {
      if (attempt === 1 || currentBrowser.isConnected()) throw error;
    } finally {
      await page?.close().catch(() => undefined);
    }
  }
  throw new Error("Chromium could not render the bill PDF.");
}

export async function renderBillPdf(billId: string, token: string) {
  const baseUrl = (process.env.INTERNAL_BASE_URL || process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  const printUrl = `${baseUrl}/print/bills/${encodeURIComponent(billId)}?pt=${encodeURIComponent(token)}`;
  await getBrowser();
  // Warm the dynamic print route first; Next.js dev compilation can outlast the render budget.
  const routeResponse = await fetch(printUrl, { cache: "no-store" });
  if (!routeResponse.ok) throw new Error("The bill print page could not be prepared.");
  await routeResponse.arrayBuffer();
  return scheduleRender((setPage) => renderWithRestart(printUrl, setPage));
}
