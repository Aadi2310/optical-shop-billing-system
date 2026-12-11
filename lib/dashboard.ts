import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";

function localMonthRange(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const start = `${values.year}-${values.month}-01`;
  const next = new Date(Date.UTC(Number(values.year), Number(values.month), 1));
  return { start, end: next.toISOString().slice(0, 10), startInstant: new Date(`${start}T00:00:00+05:30`), endInstant: new Date(`${next.toISOString().slice(0, 10)}T00:00:00+05:30`) };
}

type MoneyCount = { total: string; count: bigint | number };
type ItemTotal = { item_code: string; total: string | null };

export async function getDashboardOverview(user: SessionUser, now = new Date()) {
  const range = localMonthRange(now);
  const [settings, totals, itemTotals, customerCount, newCustomerCount, collectedRow] = await Promise.all([
    db.shopSettings.findUnique({ where: { id: 1 }, select: { shopName: true } }),
    db.$queryRaw<MoneyCount[]>(Prisma.sql`
      SELECT COALESCE(SUM(b.total_amount), 0)::numeric(14,2)::text AS total, COUNT(*)::bigint AS count
      FROM bills b WHERE b.status = 'ACTIVE' AND b.order_date >= ${range.start}::date AND b.order_date < ${range.end}::date
    `),
    db.$queryRaw<ItemTotal[]>(Prisma.sql`
      SELECT i.item_code::text, COALESCE(SUM(i.amount), 0)::numeric(14,2)::text AS total
      FROM bill_items i JOIN bills b ON b.id = i.bill_id
      WHERE b.status = 'ACTIVE' AND b.order_date >= ${range.start}::date AND b.order_date < ${range.end}::date
      GROUP BY i.item_code
    `),
    db.customer.count(),
    db.customer.count({ where: { createdAt: { gte: range.startInstant, lt: range.endInstant } } }),
    db.$queryRaw<Array<{ total: string }>>(Prisma.sql`
      SELECT COALESCE(SUM(p.amount), 0)::numeric(14,2)::text AS total
      FROM payments p JOIN bills b ON b.id = p.bill_id
      WHERE b.status = 'ACTIVE' AND b.order_date >= ${range.start}::date AND b.order_date < ${range.end}::date
        AND p.paid_at >= ${range.startInstant}::timestamptz AND p.paid_at < ${range.endInstant}::timestamptz AND p.voided_at IS NULL
    `),
  ]);
  const sales = Number(totals[0]?.total ?? "0.00");
  const collected = Number(collectedRow[0]?.total ?? "0.00");
  const billCount = Number(totals[0]?.count ?? 0);
  const itemValues = new Map(itemTotals.map((row) => [row.item_code, Number(row.total ?? "0.00")]));
  const balances = await db.$queryRaw<Array<{ count: bigint | number; total: string }>>(Prisma.sql`
    SELECT COUNT(*) FILTER (WHERE balance > 0)::bigint AS count, COALESCE(SUM(balance), 0)::numeric(14,2)::text AS total
    FROM (
      SELECT b.id, b.total_amount - COALESCE(SUM(p.amount) FILTER (WHERE p.voided_at IS NULL), 0) AS balance
      FROM bills b LEFT JOIN payments p ON p.bill_id = b.id
      WHERE b.status = 'ACTIVE' AND b.order_date >= ${range.start}::date AND b.order_date < ${range.end}::date
      GROUP BY b.id, b.total_amount
    ) monthly
  `);
  const pendingCount = Number(balances[0]?.count ?? 0);
  const paidCount = Math.max(0, billCount - pendingCount);
  const percentage = (part: number, whole: number) => whole > 0 ? Math.max(0, Math.min(100, Math.round(part * 100 / whole))) : 0;
  return {
    month: range.start.slice(0, 7),
    company: { name: settings?.shopName ?? "Parigh Opticals", email: user.email },
    sales: sales.toFixed(2), collected: collected.toFixed(2), pending_balance: balances[0]?.total ?? "0.00",
    bill_count: billCount, customer_count: customerCount, new_customer_count: newCustomerCount,
    pending_bill_count: pendingCount, fully_paid_percent: percentage(paidCount, billCount), collected_percent: percentage(collected, sales),
    revenue_slices: [
      { id: "frame", label: "Frame", value: itemValues.get("FRAME") ?? 0, strength: 100 },
      { id: "glass", label: "Glass", value: itemValues.get("GLASS") ?? 0, strength: 60 },
      { id: "others", label: "Others", value: itemValues.get("OTHERS") ?? 0, strength: 20 },
    ],
  };
}
