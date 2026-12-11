import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonData, jsonError, newRequestId } from "@/lib/api";
import { getDashboardOverview } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    const user = await getSessionUser(request);
    if (!user) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const response = jsonData(requestId, await getDashboardOverview(user));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "Dashboard data could not be loaded.", 500);
  }
}
