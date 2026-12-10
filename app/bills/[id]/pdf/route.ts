import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { jsonError, newRequestId } from "@/lib/api";
import { getBill } from "@/lib/bill-service";
import { createPrintToken, PdfTimeoutError, renderBillPdf } from "@/lib/print/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: Context) {
  const requestId = newRequestId();
  try {
    if (!await getSessionUser(request)) return jsonError(requestId, "UNAUTHENTICATED", "Sign in to download this bill.", 401);
    const { id } = await params;
    if (!uuid.test(id)) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    const bill = await getBill(id);
    if (!bill) return jsonError(requestId, "NOT_FOUND", "Bill not found.", 404);
    const token = await createPrintToken(id);
    const pdf = await renderBillPdf(id, token);
    const fileName = `${bill.bill_number.replace(/[^A-Z0-9-]+/gi, "-")}.pdf`;
    const body = new Uint8Array(pdf.byteLength);
    body.set(pdf);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(pdf.byteLength),
        "Cache-Control": "private, no-store",
        "X-Request-Id": requestId,
      },
    });
  } catch (error) {
    if (error instanceof PdfTimeoutError) return jsonError(requestId, "PDF_TIMEOUT", "The PDF took too long to render. Please try again.", 504);
    return jsonError(requestId, "INTERNAL", "Could not generate this PDF.", 500);
  }
}
