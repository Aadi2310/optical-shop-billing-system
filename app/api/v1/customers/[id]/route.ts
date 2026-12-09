import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";
import { customerTotals } from "@/lib/customers";
import { customerPatchSchema } from "@/lib/schemas/customers";

type Context = { params: Promise<{ id: string }> };
function validId(id: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id); }

export async function GET(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const { id } = await params;
    if (!validId(id)) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    const customer = await db.customer.findUnique({ where: { id } });
    if (!customer) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    const [summary, recentBills, prescriptions] = await Promise.all([
      customerTotals(id),
      db.bill.findMany({ where: { customerId: id }, orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }], take: 10, select: { id: true, billNumber: true, orderDate: true, totalAmount: true, status: true } }),
      db.customerPrescription.findMany({ where: { customerId: id }, orderBy: [{ recordedOn: "desc" }, { createdAt: "desc" }] }),
    ]);
    return jsonData(requestId, {
      id: customer.id, name: customer.name, mobile: customer.mobile.trim(), created_at: customer.createdAt.toISOString(), ...summary,
      recent_bills: recentBills.map((bill) => ({ id: bill.id, bill_number: bill.billNumber, order_date: bill.orderDate.toISOString().slice(0, 10), total: bill.totalAmount.toFixed(2), status: bill.status })),
      prescriptions: prescriptions.filter((p) => [p.rDistSph, p.rDistCyl, p.rDistAxis, p.rNearSph, p.rNearCyl, p.rNearAxis, p.lDistSph, p.lDistCyl, p.lDistAxis, p.lNearSph, p.lNearCyl, p.lNearAxis].some((value) => value !== null)).map((p) => ({ id: p.id, patient_name: p.patientName, recorded_on: p.recordedOn.toISOString().slice(0, 10) })),
    });
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only the owner can change a customer.", 403);
    const { id } = await params;
    if (!validId(id)) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = customerPatchSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Check the customer fields.", 422, { fields: Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), issue.message])) });
    try {
      const customer = await db.customer.update({ where: { id }, data: parsed.data });
      return jsonData(requestId, { id: customer.id, name: customer.name, mobile: customer.mobile.trim(), updated_at: customer.updatedAt.toISOString() });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return jsonError(requestId, "MOBILE_EXISTS", "That mobile number belongs to another customer.", 409);
      throw error;
    }
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
