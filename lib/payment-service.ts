import { PaymentMethod, Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { BillServiceError, billDto } from "@/lib/bill-service";

const billInclude = { customer: true, items: { orderBy: { sortOrder: "asc" as const } }, prescription: true, payments: { orderBy: { paidAt: "asc" as const } } } satisfies Prisma.BillInclude;

async function lockBill(tx: Prisma.TransactionClient, billId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT id FROM bills WHERE id = ${billId}::uuid FOR UPDATE`);
  if (!rows.length) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
  const bill = await tx.bill.findUnique({ where: { id: billId }, include: billInclude });
  if (!bill) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
  return bill;
}

function paidAmount(bill: Awaited<ReturnType<typeof lockBill>>) {
  return bill.payments.filter((payment) => payment.voidedAt === null).reduce((total, payment) => total.plus(payment.amount), new Decimal(0));
}

export async function addBalancePayment(billId: string, userId: string, input: { amount: string; method: PaymentMethod }) {
  return db.$transaction(async (tx) => {
    const bill = await lockBill(tx, billId);
    if (bill.status !== "ACTIVE") throw new BillServiceError("BILL_CANCELLED", "Payments cannot be added to a cancelled bill.", 409);
    const before = billDto(bill);
    const amount = new Decimal(input.amount);
    const balance = bill.totalAmount.minus(paidAmount(bill));
    if (amount.gt(balance)) throw new BillServiceError("PAYMENT_EXCEEDS_BALANCE", "Payment is more than the balance due.", 422, { balance: balance.toFixed(2) });

    await tx.payment.create({ data: { billId, amount: new Prisma.Decimal(amount.toFixed(2)), kind: "BALANCE", method: input.method, recordedById: userId } });
    const updated = await tx.bill.findUnique({ where: { id: billId }, include: billInclude });
    if (!updated) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
    const after = billDto(updated);
    await tx.auditLog.create({ data: { entityType: "BILL", entityId: billId, action: "PAYMENT_ADD", userId, beforeJson: before as Prisma.InputJsonValue, afterJson: after as Prisma.InputJsonValue } });
    return after;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 });
}

export async function voidPayment(billId: string, paymentId: string, userId: string, reason: string) {
  return db.$transaction(async (tx) => {
    const bill = await lockBill(tx, billId);
    const payment = await tx.payment.findFirst({ where: { id: paymentId, billId } });
    if (!payment) throw new BillServiceError("NOT_FOUND", "Payment not found.", 404);
    if (payment.voidedAt) throw new BillServiceError("PAYMENT_ALREADY_VOIDED", "This payment has already been voided.", 409);
    const before = { bill: billDto(bill), payment: paymentDto(payment) };
    await tx.payment.update({ where: { id: paymentId }, data: { voidedAt: new Date(), voidedById: userId, voidReason: reason } });
    const updated = await tx.bill.findUnique({ where: { id: billId }, include: billInclude });
    if (!updated) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
    const paymentAfter = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!paymentAfter) throw new BillServiceError("NOT_FOUND", "Payment not found.", 404);
    const after = { bill: billDto(updated), payment: paymentDto(paymentAfter) };
    await tx.auditLog.create({ data: { entityType: "BILL", entityId: billId, action: "PAYMENT_VOID", userId, reason, beforeJson: before as Prisma.InputJsonValue, afterJson: after as Prisma.InputJsonValue } });
    return after.bill;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 });
}

function paymentDto(payment: { id: string; amount: Prisma.Decimal; kind: string; method: string; paidAt: Date; voidedAt: Date | null; voidedById: string | null; voidReason: string | null }) {
  return { id: payment.id, amount: payment.amount.toFixed(2), kind: payment.kind, method: payment.method, paid_at: payment.paidAt.toISOString(), voided_at: payment.voidedAt?.toISOString() ?? null, voided_by: payment.voidedById, void_reason: payment.voidReason };
}
