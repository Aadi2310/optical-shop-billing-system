import { NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonData, jsonError, newRequestId } from "@/lib/api";
import { db } from "@/lib/db";
import { customerTotals } from "@/lib/customers";
import { mobileSchema } from "@/lib/schemas/customers";
import { prescriptionDto } from "@/lib/customers";

export async function GET(request: NextRequest) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to continue.", 401);
    const parsed = mobileSchema.safeParse(request.nextUrl.searchParams.get("mobile") ?? "");
    if (!parsed.success) return jsonError(requestId, "VALIDATION_FAILED", "Enter a valid mobile number.", 422);
    const customer = await db.customer.findUnique({ where: { mobile: parsed.data } });
    if (!customer) return jsonData(requestId, null);
    const [summary, latestPrescription] = await Promise.all([
      customerTotals(customer.id),
      db.customerPrescription.findFirst({ where: { customerId: customer.id, OR: [{ rDistSph: { not: null } }, { rDistCyl: { not: null } }, { rDistAxis: { not: null } }, { rNearSph: { not: null } }, { rNearCyl: { not: null } }, { rNearAxis: { not: null } }, { lDistSph: { not: null } }, { lDistCyl: { not: null } }, { lDistAxis: { not: null } }, { lNearSph: { not: null } }, { lNearCyl: { not: null } }, { lNearAxis: { not: null } }] }, orderBy: [{ recordedOn: "desc" }, { createdAt: "desc" }] }),
    ]);
    const response = jsonData(requestId, { id: customer.id, name: customer.name, mobile: customer.mobile.trim(), ...summary, latest_prescription: latestPrescription ? prescriptionDto(latestPrescription) : null });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return jsonError(requestId, "INTERNAL", "An unexpected error occurred.", 500);
  }
}
