import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonListData, jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import Decimal from "decimal.js";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function GET(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const { id } = await params;
    if (!uuid.test(id)) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    if (!await db.customer.findUnique({ where: { id }, select: { id: true } })) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
    const pageSize = Number(request.nextUrl.searchParams.get("page_size") ?? 20);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return jsonError(requestId, "VALIDATION_FAILED", "Check the page and page_size values.", 422);
    const [total, bills] = await Promise.all([
      db.bill.count({ where: { customerId: id } }),
      db.bill.findMany({ where: { customerId: id }, orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: { payments: true } }),
    ]);
    const data = bills.map((bill) => {
      const paid = bill.payments.filter((payment) => !payment.voidedAt).reduce((sum, payment) => sum.plus(payment.amount), new Decimal(0));
      return { id: bill.id, bill_number: bill.billNumber, order_date: bill.orderDate.toISOString().slice(0, 10), total: bill.totalAmount.toFixed(2), paid: paid.toFixed(2), balance: bill.totalAmount.minus(paid).toFixed(2), status: bill.status };
    });
    return jsonListData(requestId, data, { page, page_size: pageSize, total_count: total });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
