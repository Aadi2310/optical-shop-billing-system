import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

export function newRequestId() {
  return `req_${randomUUID()}`;
}

export function jsonError(
  requestId: string,
  code: string,
  message: string,
  status: number,
  details?: Record<string, unknown>,
) {
  const response = NextResponse.json(
    { error: { code, message, ...(details ? { details } : {}), request_id: requestId } },
    { status },
  );
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export function jsonData<T>(requestId: string, data: T, status = 200) {
  const response = NextResponse.json({ data }, { status });
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export function jsonListData<T>(requestId: string, data: T, meta: { page: number; page_size: number; total_count: number }) {
  const response = NextResponse.json({ data, meta });
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export function hasJsonContentType(request: Request) {
  return request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === "application/json";
}

export function hasCsrfHeader(request: Request) {
  return request.headers.get("x-requested-with") === "optical-web";
}

export function validationDetails(issues: Array<{ path: PropertyKey[]; message: string }>) {
  const fields: Record<string, string> = {};
  for (const issue of issues) fields[issue.path.map(String).join(".")] = issue.message;
  return { fields };
}
export function jsonListData<T>(requestId: string, data: T, meta: { page: number; page_size: number; total_count: number }) {
  const response = NextResponse.json({ data, meta });
  response.headers.set("X-Request-Id", requestId);
  return response;
}