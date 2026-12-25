import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, jsonListData, newRequestId, validationDetails } from "@/lib/api";
import { BillServiceError, createBill } from "@/lib/bill-service";
import { createBillSchema } from "@/lib/schemas/bill";
import { db } from "@/lib/db";
import { mobileSearchPrefix } from "@/lib/customers";

const statuses = ["ALL", "ACTIVE", "CANCELLED"] as const;
const paymentStatuses = ["ALL", "DUE", "PAID"] as const;
const sortOrders = ["order_date_desc", "order_date_asc", "total_desc", "created_desc"] as const;
function validDate(value: string | null) { return value === null || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value; }

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const params = request.nextUrl.searchParams;
    const q = params.get("q")?.trim() ?? "";
    const from = params.get("from");
    const to = params.get("to");
    const status = params.get("status") ?? "ALL";
    const payment = params.get("payment") ?? "ALL";
    const page = Number(params.get("page") ?? 1);
    const pageSize = Number(params.get("page_size") ?? 20);
    const sort = params.get("sort") ?? "order_date_desc";
    if (q.length > 80 || !validDate(from) || !validDate(to) || from && to && from > to || !statuses.includes(status as typeof statuses[number]) || !paymentStatuses.includes(payment as typeof paymentStatuses[number]) || !sortOrders.includes(sort as typeof sortOrders[number]) || !Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return jsonError(requestId, "VALIDATION_FAILED", "Check the bill search filters.", 422, { fields: { filters: "Dates, search, status, payment, sort or paging values are invalid." } });
    }
    const conditions: Prisma.Sql[] = [];
    if (from) conditions.push(Prisma.sql`b.order_date >= ${from}::date`);
    if (to) conditions.push(Prisma.sql`b.order_date <= ${to}::date`);
    if (status !== "ALL") conditions.push(Prisma.sql`b.status = ${status}::bill_status`);
    if (q) {
      const prefix = mobileSearchPrefix(q);
      const literal = q.replace(/[\\%_]/g, "\\$&");
      const pattern = `%${literal}%`;
      conditions.push(Prisma.sql`(b.customer_name ILIKE ${pattern} OR b.bill_number ILIKE ${pattern}${prefix ? Prisma.sql` OR b.customer_mobile::text ILIKE ${`%${prefix}%`}` : Prisma.empty})`);
    }
    const paidSum = Prisma.sql`COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.bill_id = b.id AND p.voided_at IS NULL), 0)`;
    if (payment === "DUE") conditions.push(Prisma.sql`b.total_amount > ${paidSum}`);
    if (payment === "PAID") conditions.push(Prisma.sql`b.total_amount = ${paidSum}`);
    const where = conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
    const orderBy: Record<typeof sortOrders[number], Prisma.Sql> = {
      order_date_desc: Prisma.sql`b.order_date DESC, b.created_at DESC`,
      order_date_asc: Prisma.sql`b.order_date ASC, b.created_at ASC`,
      total_desc: Prisma.sql`b.total_amount DESC, b.created_at DESC`,
      created_desc: Prisma.sql`b.created_at DESC`,
    };
    const [counts, rows] = await Promise.all([
      db.$queryRaw<Array<{ total_count: bigint }>>(Prisma.sql`SELECT COUNT(*)::bigint AS total_count FROM bills b ${where}`),
      db.$queryRaw<Array<{ id: string; bill_number: string; customer_name: string; customer_mobile: string; order_date: string; total: string; paid: string; balance: string; status: "ACTIVE" | "CANCELLED"; created_at: Date }>>(Prisma.sql`
        SELECT b.id, b.bill_number, b.customer_name, b.customer_mobile,
          to_char(b.order_date, 'YYYY-MM-DD') AS order_date,
          b.total_amount::text AS total, ${paidSum}::numeric(12,2)::text AS paid,
          (b.total_amount - ${paidSum})::numeric(12,2)::text AS balance,
          b.status::text AS status, b.created_at
        FROM bills b ${where}
        ORDER BY ${orderBy[sort as typeof sortOrders[number]]}, b.id
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      `),
    ]);
    const data = rows.map((row) => ({ id: row.id, bill_number: row.bill_number, customer_name: row.customer_name, customer_mobile: row.customer_mobile.trim(), order_date: row.order_date, total: row.total, paid: row.paid, balance: row.balance, status: row.status, created_at: row.created_at.toISOString() }));
    const response = jsonListData(requestId, data, { page, page_size: pageSize, total_count: Number(counts[0]?.total_count ?? 0) });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}

export async function POST(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = createBillSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Check the bill fields.", 422, validationDetails(parsed.error.issues));
    const suppliedKey = request.headers.get("idempotency-key") ?? "";
    const key = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(suppliedKey) ? suppliedKey : null;
    if (!key) return jsonError(requestId, "VALIDATION_FAILED", "A valid Idempotency-Key UUID is required.", 422, { fields: { "Idempotency-Key": "A valid UUID is required." } });
    const result = await createBill(user.id, user.role, parsed.data, key);
    const response = jsonData(requestId, result.bill, result.replay ? 200 : 201);
    if (result.replay) response.headers.set("Idempotent-Replay", "true");
    return response;
  } catch (error) {
    if (error instanceof BillServiceError) return jsonError(requestId, error.code, error.message, error.status, error.details);
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
