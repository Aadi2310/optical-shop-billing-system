import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { BillServiceError } from "@/lib/bill-service";
import { cancelBill } from "@/lib/bill-admin-service";
import { cancelBillSchema } from "@/lib/schemas/bill";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
    if (!hasJsonContentType(request)) return jsonError(requestId, "UNSUPPORTED_MEDIA_TYPE", "Send a JSON request body.", 415);
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only an owner can cancel a bill.", 403);
    const { id } = await params;
    if (!uuid.test(id)) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = cancelBillSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Enter a reason to cancel this bill.", 422, validationDetails(parsed.error.issues));
    return jsonData(requestId, await cancelBill(id, user.id, parsed.data.reason));
  } catch (error) {
    if (error instanceof BillServiceError) return jsonError(requestId, error.code, error.message, error.status, error.details);
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
