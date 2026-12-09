import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonData, jsonError, newRequestId } from "@/lib/api";
import { getBill } from "@/lib/bill-service";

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
