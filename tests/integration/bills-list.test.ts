import { randomInt, randomUUID } from "node:crypto";
import { UserRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { GET as listBills, POST as createBill } from "@/app/api/v1/bills/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser } from "./helpers";

afterAll(async () => { await db.$disconnect(); });

function businessDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${date.year}-${date.month}-${date.day}`;
}

async function issueBill(user: Awaited<ReturnType<typeof createUser>>, name: string, advance: string) {
  const request = await authenticatedRequest("bills", user, "POST", {
    customer_name: name, salutation: "MR", mobile: `9${randomInt(100000000, 1000000000)}`, order_date: businessDate(),
    frame_model: "RB 3447", prescription: null, lens_type_code: "PG", lens_description: "",
    items: { frame: "400.00", glass: "600.00", others: "0.00", others_description: "" },
    advance: { amount: advance, method: "CASH" },
  }, { "Idempotency-Key": randomUUID() });
  const response = await createBill(request);
  expect(response.status).toBe(201);
  return (await response.json()).data as { id: string; bill_number: string; customer: { mobile: string } };
}

describe("bills list API", () => {
  it("searches bills, filters payment and inclusive dates, and paginates for owner and staff", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const fixture = Array.from({ length: 8 }, () => String.fromCharCode(65 + randomInt(26))).join("");
    const paidName = `${fixture} Searchable Optics`;
    const dueName = `${fixture} Second Searchable Order`;
    const paid = await issueBill(owner, paidName, "1000.00");
    const dueBill = await issueBill(staff, dueName, "0.00");
    const date = businessDate();

    const byName = await listBills(await authenticatedRequest(`bills?q=${encodeURIComponent(paidName)}`, owner));
    await expect(byName.json()).resolves.toMatchObject({ data: [expect.objectContaining({ bill_number: paid.bill_number, customer_name: paidName })], meta: { total_count: 1 } });
    const byNumber = await listBills(await authenticatedRequest(`bills?q=${encodeURIComponent(paid.bill_number)}`, staff));
    await expect(byNumber.json()).resolves.toMatchObject({ data: [expect.objectContaining({ id: paid.id })] });
    const byPartialMobile = await listBills(await authenticatedRequest(`bills?q=${paid.customer.mobile.slice(-6)}`, owner));
    await expect(byPartialMobile.json()).resolves.toMatchObject({ data: expect.arrayContaining([expect.objectContaining({ id: paid.id })]) });
    const byMixedCaseName = await listBills(await authenticatedRequest(`bills?q=${encodeURIComponent(paidName.toLowerCase())}`, owner));
    await expect(byMixedCaseName.json()).resolves.toMatchObject({ data: [expect.objectContaining({ id: paid.id })] });
    const fullyPaid = await listBills(await authenticatedRequest(`bills?q=${fixture}&payment=PAID&from=${date}&to=${date}`, owner));
    await expect(fullyPaid.json()).resolves.toMatchObject({ data: [expect.objectContaining({ id: paid.id, balance: "0.00" })], meta: { total_count: 1 } });
    const due = await listBills(await authenticatedRequest(`bills?q=${fixture}&payment=DUE&status=ACTIVE`, owner));
    await expect(due.json()).resolves.toMatchObject({ data: [expect.objectContaining({ customer_name: dueName, balance: "1000.00" })], meta: { total_count: 1 } });
    const page = await listBills(await authenticatedRequest(`bills?q=${fixture}&page=1&page_size=1&sort=created_desc`, owner));
    await expect(page.json()).resolves.toMatchObject({ meta: { page: 1, page_size: 1, total_count: 2 }, data: [expect.objectContaining({ id: dueBill.id })] });
    const escapedWildcard = await listBills(await authenticatedRequest("bills?q=%25", owner));
    await expect(escapedWildcard.json()).resolves.toMatchObject({ data: [], meta: { total_count: 0 } });
  });

  it("requires authentication and rejects invalid filter ranges", async () => {
    expect((await listBills(new NextRequest("http://localhost/api/v1/bills"))).status).toBe(401);
    const owner = await createUser(UserRole.OWNER);
    const response = await listBills(await authenticatedRequest("bills?from=2026-12-10&to=2026-12-01", owner));
    expect(response.status).toBe(422);
  });
});
