import { AuditEntityType, Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonError, jsonListData, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";

const entityTypes = ["BILL", "SETTINGS", "USER"] as const;
function dateParam(value: string | null) { return value === null || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value; }

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only an owner can view the audit log.", 403);
    const params = request.nextUrl.searchParams;
    const entityType = params.get("entity_type") ?? "ALL";
    const from = params.get("from");
    const to = params.get("to");
    const page = Number(params.get("page") ?? 1);
    const pageSize = Number(params.get("page_size") ?? 20);
    if (!dateParam(from) || !dateParam(to) || from && to && from > to || entityType !== "ALL" && !entityTypes.includes(entityType as typeof entityTypes[number]) || !Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return jsonError(requestId, "VALIDATION_FAILED", "Check the audit filters and paging values.", 422);
    const conditions: Prisma.AuditLogWhereInput[] = [];
    if (entityType !== "ALL") conditions.push({ entityType: entityType as AuditEntityType });
    if (from || to) conditions.push({ createdAt: { ...(from ? { gte: new Date(`${from}T00:00:00+05:30`) } : {}), ...(to ? { lt: new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86400000) } : {}) } });
    const where: Prisma.AuditLogWhereInput = conditions.length ? { AND: conditions } : {};
    const [total, rows] = await Promise.all([
      db.auditLog.count({ where }),
      db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { user: { select: { id: true, name: true, role: true } } } }),
    ]);
    const data = rows.map((row) => ({ id: row.id.toString(), entity_type: row.entityType, entity_id: row.entityId, action: row.action, reason: row.reason, before: row.beforeJson, after: row.afterJson, created_at: row.createdAt.toISOString(), actor: row.user }));
    const response = jsonListData(requestId, data, { page, page_size: pageSize, total_count: total });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
