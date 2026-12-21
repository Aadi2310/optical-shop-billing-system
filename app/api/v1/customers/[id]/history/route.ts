import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";

type Context = { params: Promise<{ id: string }> };
const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

export async function DELETE(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only the owner can delete customer history.", 403);
    const { id } = await params;
    if (!validId(id)) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "Confirm deletion to continue.", 422); }
    if (!body || typeof body !== "object" || !("confirm" in body) || body.confirm !== "DELETE ALL HISTORY") return jsonError(requestId, "VALIDATION_FAILED", "Type DELETE ALL HISTORY to confirm.", 422);
    const result = await db.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({ where: { id }, select: { id: true } });
      if (!customer) return null;
      const bills = await tx.bill.findMany({ where: { customerId: id }, select: { id: true } });
      const billIds = bills.map((bill) => bill.id);
      if (billIds.length) {
        await tx.auditLog.deleteMany({ where: { entityType: "BILL", entityId: { in: billIds } } });
        await tx.idempotencyKey.deleteMany({ where: { billId: { in: billIds } } });
        await tx.payment.deleteMany({ where: { billId: { in: billIds } } });
        await tx.billItem.deleteMany({ where: { billId: { in: billIds } } });
        await tx.customerPrescription.deleteMany({ where: { customerId: id } });
        await tx.bill.deleteMany({ where: { id: { in: billIds } } });
      } else {
        await tx.customerPrescription.deleteMany({ where: { customerId: id } });
      }
      return { bills: billIds.length };
    });
    if (!result) return jsonError(requestId, "NOT_FOUND", "Customer not found.", 404);
    return jsonData(requestId, { deleted_bill_count: result.bills, message: "Customer bill and prescription history deleted. The customer profile remains." });
  } catch {
    return jsonError(requestId, "INTERNAL", "Could not delete customer history.", 500);
  }
}
