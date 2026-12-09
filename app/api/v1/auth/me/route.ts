import { NextRequest } from "next/server";
import { jsonData, jsonError, newRequestId } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const response = jsonData(requestId, { user });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
