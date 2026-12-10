import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { notFound, redirect } from "next/navigation";
import { PrintBill } from "@/components/print/PrintBill";
import { getBill } from "@/lib/bill-service";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth";
import { verifyPrintToken } from "@/lib/print/pdf";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }>; searchParams: Promise<{ autoprint?: string; pt?: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function PrintBillPage({ params, searchParams }: Context) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  const query = await searchParams;
  const printToken = query.pt;
  const tokenAuthorized = printToken ? await verifyPrintToken(printToken, id) : false;
  if (!tokenAuthorized) {
    const session = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!session) redirect("/login");
    const request = new NextRequest("http://localhost/print/bills", { headers: { Cookie: `${SESSION_COOKIE}=${session}` } });
    if (!await getSessionUser(request)) redirect("/login");
  }
  const bill = await getBill(id);
  if (!bill) notFound();
  return <main className="print-route"><PrintBill bill={bill} autoPrint={query.autoprint === "1"} /></main>;
}
