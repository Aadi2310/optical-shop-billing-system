import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { BillServiceError } from "@/lib/bill-service";
import { voidPayment } from "@/lib/payment-service";
import { voidPaymentSchema } from "@/lib/schemas/payment";

type Context = { params: Promise<{ id: string; paymentId: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only an owner can void a payment.", 403);
    const { id, paymentId } = await params;
    if (!uuid.test(id) || !uuid.test(paymentId)) return jsonError(requestId, "NOT_FOUND", "Payment not found.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = voidPaymentSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Enter a reason to void this payment.", 422, validationDetails(parsed.error.issues));
    const bill = await voidPayment(id, paymentId, user.id, parsed.data.reason);
    return jsonData(requestId, bill);
  } catch (error) {
    if (error instanceof BillServiceError) return jsonError(requestId, error.code, error.message, error.status, error.details);
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
