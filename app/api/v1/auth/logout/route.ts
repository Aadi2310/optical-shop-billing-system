import { NextRequest } from "next/server";
import { hasCsrfHeader, jsonData, jsonError, newRequestId } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const requestId = newRequestId();
  if (!hasCsrfHeader(request)) return jsonError(requestId, "FORBIDDEN", "The request could not be verified.", 403);
  const response = jsonData(requestId, { logged_out: true });
  clearSessionCookie(response);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
