import { UserRole } from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { GET as getBillAudit } from "@/app/api/v1/bills/[id]/audit/route";
import { POST as cancelBill } from "@/app/api/v1/bills/[id]/cancel/route";
import { GET as getGlobalAudit } from "@/app/api/v1/audit/route";
import { GET as getBill, PATCH as patchBill } from "@/app/api/v1/bills/[id]/route";
import { GET as listBills, POST as createBill } from "@/app/api/v1/bills/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser } from "./helpers";

afterAll(async () => { await db.$disconnect(); });

function today() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${date.year}-${date.month}-${date.day}`;
}

function payload(name: string, mobile = `9${randomInt(100000000, 1000000000)}`) {
  return { customer_name: name, salutation: "MR", mobile, order_date: today(), frame_model: "RB 3447", prescription: null, lens_type_code: null, lens_description: "", items: { frame: "1500.00", glass: "2200.00", others: "0.00", others_description: "" }, advance: { amount: "1000.00", method: "CASH" } };
}

async function issueBill(user: Awaited<ReturnType<typeof createUser>>, name: string) {
  const input = payload(name);
  const response = await createBill(await authenticatedRequest("bills", user, "POST", input, { "Idempotency-Key": randomUUID() }));
  expect(response.status).toBe(201);
  return (await response.json()).data as { id: string; revision: number; total: string; paid: string; customer: { mobile: string } };
}

function editPayload(bill: { revision: number }, reason = "Correct the customer and frame details.") {
  const { advance: _advance, ...fields } = payload("Updated Customer", "9876543210");
  void _advance;
  return { ...fields, revision: bill.revision, reason, prescription: { right: { distance: { sph: "-1.25", cyl: "-0.75", axis: 90.5 }, near: { sph: "", cyl: "", axis: "" } }, left: { distance: { sph: "-1.00", cyl: "-0.50", axis: 85.25 }, near: { sph: "", cyl: "", axis: "" } } } };
}

async function edit(user: Awaited<ReturnType<typeof createUser>>, billId: string, body: unknown) {
  return patchBill(await authenticatedRequest(`bills/${billId}`, user, "PATCH", body), { params: Promise.resolve({ id: billId }) });
}

async function cancel(user: Awaited<ReturnType<typeof createUser>>, billId: string, body: unknown) {
  return cancelBill(await authenticatedRequest(`bills/${billId}/cancel`, user, "POST", body), { params: Promise.resolve({ id: billId }) });
}

describe("bill edits, cancellation and audit", () => {
  it("edits owner fields with revision control and records only changed field paths", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const bill = await issueBill(owner, "Before Edit");
    const forbidden = await edit(staff, bill.id, editPayload(bill));
    expect(forbidden.status).toBe(403);

    const response = await edit(owner, bill.id, editPayload(bill));
    expect(response.status).toBe(200);
    const updated = (await response.json()).data;
    expect(updated).toMatchObject({ revision: 2, customer: { name: "Updated Customer", mobile: "9876543210" }, prescription: { right: { distance: { axis: 90.5 } }, left: { distance: { axis: 85.25 } } } });

    const stale = await edit(owner, bill.id, editPayload(bill, "A second edit from the stale copy."));
    expect(stale.status).toBe(409);
    await expect(stale.json()).resolves.toMatchObject({ error: { code: "REVISION_CONFLICT", details: { current_revision: 2 } } });
    const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: bill.id, action: "UPDATE" }, orderBy: { createdAt: "desc" } });
    expect(audit.reason).toBe("Correct the customer and frame details.");
    expect(audit.beforeJson).toHaveProperty("customer_name", "Before Edit");
    expect(audit.afterJson).toHaveProperty("customer_name", "Updated Customer");
    expect(audit.afterJson).not.toHaveProperty("bill_number");
  });

  it("rejects an edit that lowers total below payments already recorded", async () => {
    const owner = await createUser(UserRole.OWNER);
    const bill = await issueBill(owner, "Paid Edit Customer");
    const body = { ...editPayload(bill), items: { frame: "100.00", glass: "100.00", others: "0.00", others_description: "" } };
    const response = await edit(owner, bill.id, body);
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "EDIT_TOTAL_BELOW_PAID", details: { paid: "1000.00" } } });
    const after = await db.bill.findUniqueOrThrow({ where: { id: bill.id } });
    expect(after.revision).toBe(1);
  });

  it("cancels once with a required reason, keeps payment history and writes audit", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const customerName = `Cancel Customer ${Array.from({ length: 8 }, () => String.fromCharCode(65 + randomInt(0, 26))).join("")}`;
    const bill = await issueBill(owner, customerName);
    expect((await cancel(staff, bill.id, { reason: "duplicate" })).status).toBe(403);
    expect((await cancel(owner, bill.id, { reason: "x" })).status).toBe(422);
    const response = await cancel(owner, bill.id, { reason: "Customer requested cancellation" });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ data: { status: "CANCELLED", revision: 2, paid: "1000.00", cancel_reason: "Customer requested cancellation", payments: [expect.objectContaining({ kind: "ADVANCE" })] } });
    expect((await cancel(owner, bill.id, { reason: "try again" })).status).toBe(409);
    expect((await edit(owner, bill.id, editPayload(bill))).status).toBe(409);
    expect(await db.auditLog.count({ where: { entityId: bill.id, action: "CANCEL" } })).toBe(1);
    const searchable = await listBills(await authenticatedRequest(`bills?q=${encodeURIComponent(customerName)}&status=CANCELLED`, owner));
    await expect(searchable.json()).resolves.toMatchObject({ data: [expect.objectContaining({ id: bill.id, status: "CANCELLED" })] });
  });

  it("limits bill and global audit views to owners and pages audit entries", async () => {
    const owner = await createUser(UserRole.OWNER);
    const staff = await createUser(UserRole.STAFF);
    const bill = await issueBill(owner, "Audit Customer");
    await cancel(owner, bill.id, { reason: "Customer requested cancellation" });
    const params = { params: Promise.resolve({ id: bill.id }) };
    expect((await getBillAudit(await authenticatedRequest(`bills/${bill.id}/audit`, staff), params)).status).toBe(403);
    expect((await getGlobalAudit(await authenticatedRequest("audit", staff))).status).toBe(403);
    const billAudit = await getBillAudit(await authenticatedRequest(`bills/${bill.id}/audit?page=1&page_size=1`, owner), params);
    await expect(billAudit.json()).resolves.toMatchObject({ data: [expect.objectContaining({ action: "CANCEL" })], meta: { page: 1, page_size: 1, total_count: 2 } });
    const globalAudit = await getGlobalAudit(await authenticatedRequest(`audit?entity_type=BILL&from=${today()}&to=${today()}&page=1&page_size=5`, owner));
    expect(globalAudit.status).toBe(200);
    await expect(globalAudit.json()).resolves.toMatchObject({ data: expect.arrayContaining([expect.objectContaining({ entity_type: "BILL", entity_id: bill.id })]) });
    expect((await getBill(await authenticatedRequest(`bills/${bill.id}`, owner), params)).status).toBe(200);
  });
});
