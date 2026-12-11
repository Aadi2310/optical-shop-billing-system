import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { hasCsrfHeader, hasJsonContentType, jsonData, jsonError, newRequestId, validationDetails } from "@/lib/api";
import { getBill } from "@/lib/bill-service";
import { BillServiceError } from "@/lib/bill-service";
import { editBill } from "@/lib/bill-admin-service";
import { editBillSchema } from "@/lib/schemas/bill";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const { id } = await params;
    if (!uuid.test(id)) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    const bill = await getBill(id);
    if (!bill) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    const response = jsonData(requestId, bill);
    response.headers.set("Cache-Control", "no-store");
    return response;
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
    if (user.role !== "OWNER") return jsonError(requestId, "FORBIDDEN", "Only an owner can edit a bill.", 403);
    const { id } = await params;
    if (!uuid.test(id)) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    let body: unknown;
    try { body = await request.json(); } catch { return jsonError(requestId, "VALIDATION_FAILED", "The request body must be valid JSON.", 422); }
    const parsed = editBillSchema.safeParse(body);
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Check the bill fields.", 422, validationDetails(parsed.error.issues));
    return jsonData(requestId, await editBill(id, user.id, parsed.data));
  } catch (error) {
    if (error instanceof BillServiceError) return jsonError(requestId, error.code, error.message, error.status, error.details);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return jsonError(requestId, "MOBILE_EXISTS", "A customer already uses this mobile number.", 409);
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
