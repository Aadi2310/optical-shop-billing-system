import { BillItemCode, Prisma } from "@prisma/client";
import Decimal from "decimal.js";
import { db } from "@/lib/db";
import { BillServiceError, billDto, isPrescriptionPresent, prescriptionFields } from "@/lib/bill-service";
import type { EditBillInput, PrescriptionInput } from "@/lib/schemas/bill";

const billInclude = { customer: true, items: { orderBy: { sortOrder: "asc" as const } }, prescription: true, payments: { orderBy: { paidAt: "asc" as const } } } satisfies Prisma.BillInclude;
type FullBill = Prisma.BillGetPayload<{ include: typeof billInclude }>;

function editableSnapshot(bill: FullBill) {
  const dto = billDto(bill);
  return {
    salutation: dto.salutation,
    customer_name: dto.customer.name,
    mobile: dto.customer.mobile,
    order_date: dto.order_date,
    frame_model: dto.frame_model,
    lens_type_code: dto.lens_type?.code ?? null,
    lens_description: dto.lens_description,
    items: Object.fromEntries(dto.items.map((item) => [item.code.toLowerCase(), item.amount])),
    others_description: dto.items.find((item) => item.code === "OTHERS")?.description ?? null,
    prescription: dto.prescription,
  };
}

function diffValues(before: unknown, after: unknown, path = "", beforeDiff: Record<string, unknown> = {}, afterDiff: Record<string, unknown> = {}) {
  if (JSON.stringify(before) === JSON.stringify(after)) return { before: beforeDiff, after: afterDiff };
  if (before && after && typeof before === "object" && typeof after === "object" && !Array.isArray(before) && !Array.isArray(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) diffValues((before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key], path ? `${path}.${key}` : key, beforeDiff, afterDiff);
  } else {
    beforeDiff[path] = before;
    afterDiff[path] = after;
  }
  return { before: beforeDiff, after: afterDiff };
}

async function lockBill(tx: Prisma.TransactionClient, billId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT id FROM bills WHERE id = ${billId}::uuid FOR UPDATE`);
  if (!rows.length) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
  const bill = await tx.bill.findUnique({ where: { id: billId }, include: billInclude });
  if (!bill) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
  return bill;
}

function orderDate(value: string) {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const todayParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  if (value > `${todayParts.year}-${todayParts.month}-${todayParts.day}`) throw new BillServiceError("VALIDATION_FAILED", "Order date cannot be in the future.", 422, { fields: { order_date: "Order date cannot be in the future." } });
  return parsed;
}

export async function editBill(billId: string, userId: string, input: EditBillInput) {
  return db.$transaction(async (tx) => {
    const bill = await lockBill(tx, billId);
    if (bill.status === "CANCELLED") throw new BillServiceError("BILL_CANCELLED", "Cancelled bills cannot be edited.", 409);
    if (bill.revision !== input.revision) throw new BillServiceError("REVISION_CONFLICT", "This bill changed after you opened it. Reload the latest version before editing.", 409, { current_revision: bill.revision });
    const before = editableSnapshot(bill);
    const total = new Decimal(input.items.frame).plus(input.items.glass).plus(input.items.others);
    const paid = bill.payments.filter((payment) => payment.voidedAt === null).reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0));
    if (total.lt(paid)) throw new BillServiceError("EDIT_TOTAL_BELOW_PAID", "The new total cannot be less than payments already recorded.", 422, { paid: paid.toFixed(2), total: total.toFixed(2) });
    const parsedOrderDate = orderDate(input.order_date);
    const settings = await tx.shopSettings.findUnique({ where: { id: 1 } });
    if (!settings) throw new BillServiceError("INTERNAL", "Shop settings are not initialized.", 500);
    const options = Array.isArray(settings.lensOptions) ? settings.lensOptions as Array<{ code: string; label: string }> : [];
    const lens = input.lens_type_code ? options.find((option) => option.code === input.lens_type_code) : null;
    if (input.lens_type_code && !lens) throw new BillServiceError("LENS_OPTION_UNKNOWN", "Select a current lens option.", 422);
    const customer = await tx.customer.upsert({ where: { mobile: input.mobile }, create: { name: input.customer_name, mobile: input.mobile }, update: { name: input.customer_name } });
    const blankPrescription: PrescriptionInput = { right: { distance: { sph: null, cyl: null, axis: null }, near: { sph: null, cyl: null, axis: null } }, left: { distance: { sph: null, cyl: null, axis: null }, near: { sph: null, cyl: null, axis: null } } };
    const prescription = input.prescription ?? blankPrescription;
    const hasPrescription = isPrescriptionPresent(prescription);
    const prescriptionRelation = bill.prescription
      ? { update: { customerId: customer.id, patientName: input.customer_name, recordedOn: parsedOrderDate, ...prescriptionFields(prescription) } }
      : hasPrescription
        ? { create: { customerId: customer.id, patientName: input.customer_name, recordedOn: parsedOrderDate, ...prescriptionFields(prescription) } }
        : undefined;
    await tx.bill.update({ where: { id: billId }, data: {
      customerId: customer.id,
      customerName: input.customer_name,
      customerMobile: input.mobile,
      salutation: input.salutation,
      orderDate: parsedOrderDate,
      frameModel: input.frame_model,
      lensTypeCode: lens?.code ?? null,
      lensTypeLabel: lens?.label ?? null,
      lensDescription: input.lens_description,
      totalAmount: new Prisma.Decimal(total.toFixed(2)),
      revision: { increment: 1 },
      updatedById: userId,
      items: { update: [
        { where: { billId_itemCode: { billId, itemCode: BillItemCode.FRAME } }, data: { amount: input.items.frame } },
        { where: { billId_itemCode: { billId, itemCode: BillItemCode.GLASS } }, data: { amount: input.items.glass } },
        { where: { billId_itemCode: { billId, itemCode: BillItemCode.OTHERS } }, data: { amount: input.items.others, description: input.items.others_description } },
      ] },
      ...(prescriptionRelation ? { prescription: prescriptionRelation } : {}),
    } });
    const updated = await tx.bill.findUnique({ where: { id: billId }, include: billInclude });
    if (!updated) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
    const after = editableSnapshot(updated);
    const diff = diffValues(before, after);
    await tx.auditLog.create({ data: { entityType: "BILL", entityId: billId, action: "UPDATE", userId, reason: input.reason, beforeJson: diff.before as Prisma.InputJsonValue, afterJson: diff.after as Prisma.InputJsonValue } });
    return billDto(updated);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 });
}

export async function cancelBill(billId: string, userId: string, reason: string) {
  return db.$transaction(async (tx) => {
    const bill = await lockBill(tx, billId);
    if (bill.status === "CANCELLED") throw new BillServiceError("BILL_CANCELLED", "This bill is already cancelled.", 409);
    const before = { status: bill.status, revision: bill.revision, cancelled_at: null, cancel_reason: null };
    await tx.bill.update({ where: { id: billId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: userId, cancelReason: reason, revision: { increment: 1 }, updatedById: userId } });
    const updated = await tx.bill.findUnique({ where: { id: billId }, include: billInclude });
    if (!updated) throw new BillServiceError("NOT_FOUND", "Bill not found.", 404);
    const after = { status: updated.status, revision: updated.revision, cancelled_at: updated.cancelledAt?.toISOString() ?? null, cancel_reason: updated.cancelReason };
    await tx.auditLog.create({ data: { entityType: "BILL", entityId: billId, action: "CANCEL", userId, reason, beforeJson: before, afterJson: after } });
    return billDto(updated);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 });
}

export function mapUniqueMobileError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new BillServiceError("MOBILE_EXISTS", "A customer already uses this mobile number.", 409);
  throw error;
}
