import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";
import { customerCreatedAtRange, mobileSearchPrefix } from "@/lib/customers";

function csvCell(value: string) {
  const safe = /^[=+@\-\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const params = request.nextUrl.searchParams;
    const q = params.get("q")?.trim() ?? "";
    const yearText = params.get("year") ?? "";
    const monthText = params.get("month") ?? "";
    const year = Number(yearText);
    const month = Number(monthText);
    if (q.length > 80 || Boolean(yearText) !== Boolean(monthText) || (yearText && (!Number.isInteger(year) || year < 2000 || year > 2100)) || (monthText && (!Number.isInteger(month) || month < 1 || month > 12))) return jsonError(requestId, "VALIDATION_FAILED", "Check the search and month/year filters.", 422);
    const prefix = mobileSearchPrefix(q);
    const where = { ...(q ? { OR: [{ name: { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const } }, ...(prefix ? [{ mobile: { startsWith: prefix } }] : [])] } : {}), ...(yearText ? { createdAt: customerCreatedAtRange(year, month) } : {}) };
    const customers = await db.customer.findMany({ where, orderBy: [{ createdAt: "asc" }, { name: "asc" }], select: { name: true, mobile: true, createdAt: true } });
    const rows = [["Customer Name", "Mobile", "Added On"], ...customers.map((customer) => [customer.name, customer.mobile.trim(), customer.createdAt.toISOString().slice(0, 10)])];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
    const response = new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="customers-${yearText || "all"}${monthText ? `-${monthText.padStart(2, "0")}` : ""}.csv"`, "Cache-Control": "no-store" } });
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
