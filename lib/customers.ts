import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export function prescriptionHasValues(value: {
  rDistSph: Prisma.Decimal | null; rDistCyl: Prisma.Decimal | null; rDistAxis: Prisma.Decimal | null;
  rNearSph: Prisma.Decimal | null; rNearCyl: Prisma.Decimal | null; rNearAxis: Prisma.Decimal | null;
  lDistSph: Prisma.Decimal | null; lDistCyl: Prisma.Decimal | null; lDistAxis: Prisma.Decimal | null;
  lNearSph: Prisma.Decimal | null; lNearCyl: Prisma.Decimal | null; lNearAxis: Prisma.Decimal | null;
}) {
  return Object.values(value).some((field) => field !== null);
}

export function prescriptionDto(p: {
  id: string; patientName: string; recordedOn: Date; rDistSph: Prisma.Decimal | null; rDistCyl: Prisma.Decimal | null; rDistAxis: Prisma.Decimal | null;
  rNearSph: Prisma.Decimal | null; rNearCyl: Prisma.Decimal | null; rNearAxis: Prisma.Decimal | null; lDistSph: Prisma.Decimal | null; lDistCyl: Prisma.Decimal | null;
  lDistAxis: Prisma.Decimal | null; lNearSph: Prisma.Decimal | null; lNearCyl: Prisma.Decimal | null; lNearAxis: Prisma.Decimal | null;
}) {
  const number = (value: Prisma.Decimal | null) => value?.toFixed(2) ?? null;
  const axis = (value: Prisma.Decimal | null) => value?.toNumber() ?? null;
  return {
    id: p.id, patient_name: p.patientName, recorded_on: dateOnly(p.recordedOn),
    right: { distance: { sph: number(p.rDistSph), cyl: number(p.rDistCyl), axis: axis(p.rDistAxis) }, near: { sph: number(p.rNearSph), cyl: number(p.rNearCyl), axis: axis(p.rNearAxis) } },
    left: { distance: { sph: number(p.lDistSph), cyl: number(p.lDistCyl), axis: axis(p.lDistAxis) }, near: { sph: number(p.lNearSph), cyl: number(p.lNearCyl), axis: axis(p.lNearAxis) } },
  };
}

export function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function customerCreatedAtRange(year: number, month: number) {
  const offset = 330 * 60_000;
  return { gte: new Date(Date.UTC(year, month - 1, 1) - offset), lt: new Date(Date.UTC(year, month, 1) - offset) };
}

export function mobileSearchPrefix(value: string) {
  if (!/^[+0-9\s-]+$/.test(value)) return null;
  let normalized = value.replace(/[\s-]/g, "");
  if (normalized.startsWith("+91")) normalized = normalized.slice(3);
  else if (normalized.length === 12 && normalized.startsWith("91")) normalized = normalized.slice(2);
  else if (normalized.length === 11 && normalized.startsWith("0")) normalized = normalized.slice(1);
  const digits = normalized.replace(/\D/g, "");
  return digits.length >= 4 && digits.length <= 10 ? digits : null;
}

export function decimalSum(values: Array<Prisma.Decimal | null | undefined>) {
  return values.reduce<Prisma.Decimal>((total, value) => total.plus(value ?? 0), new Prisma.Decimal(0));
}

export async function customerTotals(customerId: string) {
  const [billCount, latestBill, activeTotal] = await Promise.all([
    db.bill.count({ where: { customerId } }),
    db.bill.findFirst({ where: { customerId }, orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }], select: { orderDate: true } }),
    db.bill.aggregate({ where: { customerId, status: "ACTIVE" }, _sum: { totalAmount: true } }),
  ]);
  return { bill_count: billCount, last_visit: latestBill ? dateOnly(latestBill.orderDate) : null, total_spent: (activeTotal._sum.totalAmount ?? new Prisma.Decimal(0)).toFixed(2) };
}


