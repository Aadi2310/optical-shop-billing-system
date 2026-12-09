import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonListData, jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";
import { prescriptionDto } from "@/lib/customers";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hasValues = (p: { rDistSph: unknown; rDistCyl: unknown; rDistAxis: unknown; rNearSph: unknown; rNearCyl: unknown; rNearAxis: unknown; lDistSph: unknown; lDistCyl: unknown; lDistAxis: unknown; lNearSph: unknown; lNearCyl: unknown; lNearAxis: unknown }) => [p.rDistSph, p.rDistCyl, p.rDistAxis, p.rNearSph, p.rNearCyl, p.rNearAxis, p.lDistSph, p.lDistCyl, p.lDistAxis, p.lNearSph, p.lNearCyl, p.lNearAxis].some((value) => value !== null);

export async function GET(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const { id } = await params;
    if (!uuid.test(id) || !await db.customer.findUnique({ where: { id }, select: { id: true } })) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
    const pageSize = Number(request.nextUrl.searchParams.get("page_size") ?? 20);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) return jsonError(requestId, "VALIDATION_FAILED", "Check the page and page_size values.", 422);
    const populated = { OR: [{ rDistSph: { not: null } }, { rDistCyl: { not: null } }, { rDistAxis: { not: null } }, { rNearSph: { not: null } }, { rNearCyl: { not: null } }, { rNearAxis: { not: null } }, { lDistSph: { not: null } }, { lDistCyl: { not: null } }, { lDistAxis: { not: null } }, { lNearSph: { not: null } }, { lNearCyl: { not: null } }, { lNearAxis: { not: null } }] };
    const where = { customerId: id, ...populated };
    const [total, prescriptions] = await Promise.all([
      db.customerPrescription.count({ where }),
      db.customerPrescription.findMany({ where, orderBy: [{ recordedOn: "desc" }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return jsonListData(requestId, prescriptions.filter(hasValues).map(prescriptionDto), { page, page_size: pageSize, total_count: total });
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
