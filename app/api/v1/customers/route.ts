import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonListData, jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";
import { customerCreatedAtRange, mobileSearchPrefix } from "@/lib/customers";

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const params = request.nextUrl.searchParams;
    const q = params.get("q")?.trim() ?? "";
    if (q.length > 80) return jsonError(requestId, "VALIDATION_FAILED", "Search text cannot exceed 80 characters.", 422);
    const page = Number(params.get("page") ?? 1);
    const pageSize = Number(params.get("page_size") ?? 20);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return jsonError(requestId, "VALIDATION_FAILED", "Check the page and page_size values.", 422);
    const yearParam = params.get("year") ?? "";
    const monthParam = params.get("month") ?? "";
    const year = yearParam ? Number(yearParam) : undefined;
    const month = monthParam ? Number(monthParam) : undefined;
    if ((yearParam && (!Number.isInteger(year) || year! < 2000 || year! > 2100)) || (monthParam && (!Number.isInteger(month) || month! < 1 || month! > 12)) || Boolean(yearParam) !== Boolean(monthParam)) return jsonError(requestId, "VALIDATION_FAILED", "Select both a year and month, or clear both filters.", 422);
    const prefix = mobileSearchPrefix(q);
    const where = { ...(q ? { OR: [{ name: { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const } }, ...(prefix ? [{ mobile: { startsWith: prefix } }] : [])] } : {}), ...(year && month ? { createdAt: customerCreatedAtRange(year, month) } : {}) };
    const [total, customers] = await Promise.all([
      db.customer.count({ where }),
      db.customer.findMany({ where, orderBy: [{ createdAt: "desc" }, { name: "asc" }], skip: (page - 1) * pageSize, take: pageSize, select: { id: true, name: true, mobile: true, createdAt: true } }),
    ]);
    const data = customers.map((customer) => ({ id: customer.id, name: customer.name, mobile: customer.mobile.trim(), created_at: customer.createdAt.toISOString() }));
    const response = jsonListData(requestId, data, { page, page_size: pageSize, total_count: total });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
