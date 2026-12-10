import { UserRole } from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { POST as createBill } from "@/app/api/v1/bills/route";
import { POST as addPayment } from "@/app/api/v1/bills/[id]/payments/route";
import { POST as voidPayment } from "@/app/api/v1/bills/[id]/payments/[paymentId]/void/route";
import { db } from "@/lib/db";
import { authenticatedRequest, createUser } from "./helpers";

afterAll(async () => { await db.$disconnect(); });

async function makeBill(user: Awaited<ReturnType<typeof createUser>>, name: string) {
  const mobile = `9${randomInt(100000000, 1000000000)}`;
  const dateParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  const request = await authenticatedRequest("bills", user, "POST", {
    customer_name: name, salutation: "MR", mobile, order_date: `${date.year}-${date.month}-${date.day}`,
    frame_model: "Test frame", prescription: null, lens_type_code: null, lens_description: "",
    items: { frame: "1500.00", glass: "2200.00", others: "0.00", others_description: "" },
    advance: { amount: "1000.00", method: "CASH" },
  }, { "Idempotency-Key": randomUUID() });
  const response = await createBill(request);
  expect(response.status).toBe(201);
  return (await response.json()).data as { id: string; total: string; balance: string; payments: Array<{ id: string; amount: string; kind: string; voided_at: string | null; void_reason: string | null }> };
}

async function add(user: Awaited<ReturnType<typeof createUser>>, billId: string, amount: string) {
  return addPayment(await authenticatedRequest(`bills/${billId}/payments`, user, "POST", { amount, method: "UPI" }), { params: Promise.resolve({ id: billId }) });
}

describe("balance payments", () => {
  it("records balance payments, rejects overpayment and audits the change", async () => {
    const staff = await createUser(UserRole.STAFF);
    const bill = await makeBill(staff, "Payment Customer");
    const response = await add(staff, bill.id, "700.25");
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ data: { paid: "1700.25", balance: "1999.75", payments: [expect.objectContaining({ kind: "ADVANCE" }), expect.objectContaining({ kind: "BALANCE", amount: "700.25" })] } });

    const over = await add(staff, bill.id, "2000.00");
    expect(over.status).toBe(422);
    await expect(over.json()).resolves.toMatchObject({ error: { code: "PAYMENT_EXCEEDS_BALANCE", details: { balance: "1999.75" } } });
    expect(await db.auditLog.count({ where: { entityId: bill.id, action: "PAYMENT_ADD" } })).toBe(1);
  });

  it("serializes concurrent payments so they cannot exceed the remaining balance", async () => {
    const staff = await createUser(UserRole.STAFF);
    const bill = await makeBill(staff, "Concurrent Payment Customer");
    const results = await Promise.all([add(staff, bill.id, "2000.00"), add(staff, bill.id, "2000.00")]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 422]);
    const final = await db.bill.findUniqueOrThrow({ where: { id: bill.id }, include: { payments: true } });
    const paid = final.payments.filter((payment) => payment.voidedAt === null).reduce((sum, payment) => sum + Number(payment.amount.toFixed(2)), 0);
    expect(paid).toBeLessThanOrEqual(Number(bill.total));
  });

  it("allows only owners to void a payment, requires a reason and recomputes balance", async () => {
    const staff = await createUser(UserRole.STAFF);
    const owner = await createUser(UserRole.OWNER);
    const bill = await makeBill(staff, "Void Payment Customer");
    const added = await add(staff, bill.id, "500.00");
    const addedBill = (await added.json()).data;
    const paymentId = addedBill.payments.find((payment: { kind: string }) => payment.kind === "BALANCE").id as string;
    const path = `bills/${bill.id}/payments/${paymentId}/void`;

    const forbidden = await voidPayment(await authenticatedRequest(path, staff, "POST", { reason: "entered twice" }), { params: Promise.resolve({ id: bill.id, paymentId }) });
    expect(forbidden.status).toBe(403);
    const invalid = await voidPayment(await authenticatedRequest(path, owner, "POST", { reason: "x" }), { params: Promise.resolve({ id: bill.id, paymentId }) });
    expect(invalid.status).toBe(422);
    const response = await voidPayment(await authenticatedRequest(path, owner, "POST", { reason: "Duplicate receipt entry" }), { params: Promise.resolve({ id: bill.id, paymentId }) });
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.data).toMatchObject({ paid: "1000.00", balance: "2700.00" });
    expect(result.data.payments).toHaveLength(2);
    expect(result.data.payments.find((payment: { id: string }) => payment.id === paymentId)).toMatchObject({ id: paymentId, voided_at: expect.any(String), void_reason: "Duplicate receipt entry" });
    expect(await db.auditLog.count({ where: { entityId: bill.id, action: "PAYMENT_VOID" } })).toBe(1);
  });
});
