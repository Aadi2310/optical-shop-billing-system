import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonError, jsonListData, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only an owner can view the audit log.", 403);
    const { id } = await params;
    if (!uuid.test(id)) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    if (!await db.bill.findUnique({ where: { id }, select: { id: true } })) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    const search = request.nextUrl.searchParams;
    const page = Number(search.get("page") ?? 1);
    const pageSize = Number(search.get("page_size") ?? 20);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return jsonError(requestId, "VALIDATION_FAILED", "Check the page and page_size values.", 422);
    const where = { entityType: "BILL" as const, entityId: id };
    const [total, rows] = await Promise.all([
      db.auditLog.count({ where }),
      db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { user: { select: { id: true, name: true, role: true } } } }),
    ]);
    const data = rows.map((row) => ({ id: row.id.toString(), action: row.action, reason: row.reason, before: row.beforeJson, after: row.afterJson, created_at: row.createdAt.toISOString(), actor: row.user }));
    const response = jsonListData(requestId, data, { page, page_size: pageSize, total_count: total });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
