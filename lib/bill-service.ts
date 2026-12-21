import { createHash } from "node:crypto";
import { BillItemCode, Prisma, type PaymentMethod } from "@prisma/client";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { billSequenceKey, formatBillNumber, indianFinancialYear } from "@/lib/bill-number";
import type { CreateBillInput, PrescriptionInput } from "@/lib/schemas/bill";

export class BillServiceError extends Error {
  constructor(readonly code: string, message: string, readonly status: number, readonly details?: Record<string, unknown>) { super(message); }
}

const billInclude = { customer: true, items: { orderBy: { sortOrder: "asc" as const } }, prescription: true, payments: { orderBy: { paidAt: "asc" as const } } } satisfies Prisma.BillInclude;
type FullBill = Prisma.BillGetPayload<{ include: typeof billInclude }>;

export async function getBill(id: string) {
  const bill = await db.bill.findUnique({ where: { id }, include: billInclude });
  return bill ? billDto(bill) : null;
}

function dateFromInput(date: string) { return new Date(`${date}T00:00:00.000Z`); }
export function isPrescriptionPresent(value: PrescriptionInput | null) {
  if (!value) return false;
  return [value.right.distance, value.right.near, value.left.distance, value.left.near].some((row) => row.sph !== null || row.cyl !== null || row.axis !== null);
}
export function prescriptionFields(value: PrescriptionInput) {
  const num = (field: string | null) => field === null ? null : new Prisma.Decimal(field);
  const axis = (field: number | null) => field === null ? null : new Prisma.Decimal(field);
  return {
    rDistSph: num(value.right.distance.sph), rDistCyl: num(value.right.distance.cyl), rDistAxis: axis(value.right.distance.axis),
    rNearSph: num(value.right.near.sph), rNearCyl: num(value.right.near.cyl), rNearAxis: axis(value.right.near.axis),
    lDistSph: num(value.left.distance.sph), lDistCyl: num(value.left.distance.cyl), lDistAxis: axis(value.left.distance.axis),
    lNearSph: num(value.left.near.sph), lNearCyl: num(value.left.near.cyl), lNearAxis: axis(value.left.near.axis),
  };
}

export function billDto(bill: FullBill) {
  const paid = bill.payments.filter((payment) => payment.voidedAt === null).reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0));
  const prescription = bill.prescription;
  const value = (number: Prisma.Decimal | null) => number?.toFixed(2) ?? null;
  const axis = (number: Prisma.Decimal | null) => number?.toNumber() ?? null;
  return {
    id: bill.id, bill_number: bill.billNumber, status: bill.status, revision: bill.revision,
    cancelled_at: bill.cancelledAt?.toISOString() ?? null, cancel_reason: bill.cancelReason,
    customer: { id: bill.customerId, name: bill.customerName, mobile: bill.customerMobile.trim() },
    salutation: bill.salutation, order_date: bill.orderDate.toISOString().slice(0, 10), frame_model: bill.frameModel,
    lens_type: bill.lensTypeCode ? { code: bill.lensTypeCode, label: bill.lensTypeLabel } : null,
    lens_description: bill.lensDescription,
    items: bill.items.map((item) => ({ code: item.itemCode, label: item.label, description: item.description, amount: item.amount.toFixed(2), sort_order: item.sortOrder })),
    prescription: prescription ? {
      right: { distance: { sph: value(prescription.rDistSph), cyl: value(prescription.rDistCyl), axis: axis(prescription.rDistAxis) }, near: { sph: value(prescription.rNearSph), cyl: value(prescription.rNearCyl), axis: axis(prescription.rNearAxis) } },
      left: { distance: { sph: value(prescription.lDistSph), cyl: value(prescription.lDistCyl), axis: axis(prescription.lDistAxis) }, near: { sph: value(prescription.lNearSph), cyl: value(prescription.lNearCyl), axis: axis(prescription.lNearAxis) } },
    } : null,
    payments: bill.payments.map((payment) => ({ id: payment.id, amount: payment.amount.toFixed(2), kind: payment.kind, method: payment.method, paid_at: payment.paidAt.toISOString(), voided_at: payment.voidedAt?.toISOString() ?? null, void_reason: payment.voidReason })),
    total: bill.totalAmount.toFixed(2), paid: paid.toFixed(2), balance: bill.totalAmount.minus(paid).toFixed(2),
    shop_snapshot: bill.shopSnapshot, created_at: bill.createdAt.toISOString(),
  };
}

export type BillDTO = ReturnType<typeof billDto>;

export async function createBill(userId: string, role: "OWNER" | "STAFF", input: CreateBillInput, idempotencyKey: string) {
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const createdAt = new Date();
  const financialYear = indianFinancialYear(createdAt);
  const total = new Decimal(input.items.frame).plus(input.items.glass).plus(input.items.others);
  const advance = new Decimal(input.advance.amount);

  return db.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${idempotencyKey}, 0))::text AS lock_result`);
    await tx.idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 48 * 60 * 60 * 1000) } } });
    const replay = await tx.idempotencyKey.findUnique({ where: { key: idempotencyKey } });
    if (replay) {
      if (replay.userId !== userId || replay.requestHash !== requestHash || !replay.billId) throw new BillServiceError("IDEMPOTENCY_MISMATCH", "This idempotency key was already used with a different request.", 422);
      const original = await tx.bill.findUnique({ where: { id: replay.billId }, include: billInclude });
      if (!original) throw new BillServiceError("INTERNAL", "The saved bill could not be loaded.", 500);
      return { bill: billDto(original), replay: true };
    }

    const settings = await tx.shopSettings.findUnique({ where: { id: 1 } });
    if (!settings) throw new BillServiceError("INTERNAL", "Shop settings are not initialized.", 500);
    const options = Array.isArray(settings.lensOptions) ? settings.lensOptions as Array<{ code: string; label: string }> : [];
    const lens = input.lens_type_code ? options.find((option) => option.code === input.lens_type_code) : null;
    if (input.lens_type_code && !lens) throw new BillServiceError("LENS_OPTION_UNKNOWN", "Select a current lens option.", 422);

    const orderDate = dateFromInput(input.order_date);
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(createdAt);
    const todayParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const today = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
    const todayDate = dateFromInput(today);
    if (orderDate > todayDate) throw new BillServiceError("VALIDATION_FAILED", "Order date cannot be in the future.", 422, { fields: { order_date: "Order date cannot be in the future." } });
    if (role === "STAFF" && orderDate < new Date(todayDate.getTime() - 7 * 86400000)) throw new BillServiceError("VALIDATION_FAILED", "Staff can back-date orders by up to 7 days.", 422, { fields: { order_date: "Staff can back-date orders by up to 7 days." } });

    const customer = await tx.customer.upsert({ where: { mobile: input.mobile }, create: { name: input.customer_name, mobile: input.mobile }, update: { name: input.customer_name } });
    const sequenceKey = billSequenceKey(settings.billPrefix, createdAt);
    const sequence = await tx.$queryRaw<Array<{ last_value: number }>>(Prisma.sql`
      INSERT INTO bill_sequences (seq_key, last_value) VALUES (${sequenceKey}, 1)
      ON CONFLICT (seq_key) DO UPDATE SET last_value = bill_sequences.last_value + 1
      RETURNING last_value
    `);
    const billNumber = formatBillNumber(settings.billPrefix, financialYear, Number(sequence[0]?.last_value));
    const snapshot = {
      shop_name: settings.shopName, address: settings.address, mobile_numbers: settings.mobileNumbers,
      phone: settings.phone, footer_notes: settings.footerNotes, terms_text: settings.termsText,
      bill_prefix: settings.billPrefix, lens_options: options,
    } satisfies Prisma.InputJsonObject;
    const bill = await tx.bill.create({ data: {
      billNumber, customerId: customer.id, salutation: input.salutation, customerName: input.customer_name, customerMobile: input.mobile,
      orderDate, frameModel: input.frame_model, lensTypeCode: lens?.code ?? null, lensTypeLabel: lens?.label ?? null,
      lensDescription: input.lens_description, totalAmount: new Prisma.Decimal(total.toFixed(2)), shopSnapshot: snapshot, createdById: userId,
      items: { create: [
        { itemCode: BillItemCode.FRAME, label: "Frame", amount: input.items.frame, sortOrder: 1 },
        { itemCode: BillItemCode.GLASS, label: "Glass/CR.SV/BF(EX-KT-D)", amount: input.items.glass, sortOrder: 2 },
        { itemCode: BillItemCode.OTHERS, label: "Others", description: input.items.others_description, amount: input.items.others, sortOrder: 3 },
      ] },
      ...(input.prescription && isPrescriptionPresent(input.prescription) ? { prescription: { create: { customerId: customer.id, patientName: input.customer_name, recordedOn: orderDate, ...prescriptionFields(input.prescription) } } } : {}),
      ...(advance.gt(0) ? { payments: { create: { amount: new Prisma.Decimal(advance.toFixed(2)), kind: "ADVANCE", method: input.advance.method as PaymentMethod, recordedById: userId } } } : {}),
    }, include: billInclude });
    const dto = billDto(bill);
    await tx.idempotencyKey.create({ data: { key: idempotencyKey, userId, requestHash, billId: bill.id } });
    await tx.auditLog.create({ data: { entityType: "BILL", entityId: bill.id, action: "CREATE", userId, afterJson: dto as Prisma.InputJsonValue } });
    return { bill: dto, replay: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 10000, timeout: 15000 });
}
