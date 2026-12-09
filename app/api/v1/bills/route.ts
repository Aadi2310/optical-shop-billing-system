import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { BillServiceError, createBill } from "@/lib/bill-service";
import { createBillSchema } from "@/lib/schemas/bill";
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
