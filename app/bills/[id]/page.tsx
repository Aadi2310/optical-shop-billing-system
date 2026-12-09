"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import type { BillDTO } from "@/lib/bill-service";
import { formatMoney } from "@/lib/money";
export default function BillDetailPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ["bill", id], queryFn: async () => { const response = await fetch(`/api/v1/bills/${id}`, { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Could not load this bill."); return body.data as BillDTO; }, enabled: Boolean(id) });
  if (query.isLoading) return <main className="mx-auto max-w-5xl px-4 py-8"><div className="h-64 animate-pulse rounded-xl bg-muted" /></main>;
  if (query.isError || !query.data) return <main className="mx-auto max-w-5xl space-y-4 px-4 py-8"><Link href="/bills/new" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeftIcon className="size-4" />New bill</Link><p className="text-sm text-destructive">{query.error?.message ?? "Bill not found."}</p></main>;
  const bill = query.data;
  const rows = bill.prescription ? (["distance", "near"] as const).map((distance) => ({ distance, right: bill.prescription!.right[distance], left: bill.prescription!.left[distance] })) : [];
  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><Link href="/bills/new" className="mb-2 inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeftIcon className="size-4" />Create another bill</Link><h1 className="text-2xl font-semibold">Bill {bill.bill_number}</h1><p className="mt-1 text-sm text-muted-foreground">{bill.customer.name} · {bill.customer.mobile} · {dateLabel(bill.order_date)}</p></div><Link href={`/bills/new?mobile=${bill.customer.mobile}`} className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create another bill</Link></div>
    <section className="grid gap-4 sm:grid-cols-3"><Stat label="Total" amount={bill.total} /><Stat label="Advance paid" amount={bill.paid} /><Stat label="Balance" amount={bill.balance} /></section>
    <section className="space-y-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><h2 className="font-semibold">Bill items</h2><div className="divide-y">{bill.items.map((item) => <div key={item.code} className="flex justify-between gap-4 py-3 text-sm"><span>{item.label}{item.description ? ` · ${item.description}` : ""}</span><span>{formatMoney(item.amount)}</span></div>)}</div>{bill.frame_model && <p className="text-sm text-muted-foreground">Frame model: {bill.frame_model}</p>}{bill.lens_type && <p className="text-sm text-muted-foreground">Lens: {bill.lens_type.label}{bill.lens_description ? ` · ${bill.lens_description}` : ""}</p>}</section>
    {bill.prescription && <section className="overflow-x-auto rounded-xl bg-card p-5 ring-1 ring-foreground/10"><h2 className="mb-3 font-semibold">Prescription</h2><table className="w-full min-w-[540px] text-sm"><thead><tr><th className="p-2 text-left">Range</th><th colSpan={3} className="p-2">Right</th><th colSpan={3} className="p-2">Left</th></tr><tr>{["", "SPH", "CYL", "AXIS", "SPH", "CYL", "AXIS"].map((label, index) => <th key={index} className="p-2 text-center font-medium text-muted-foreground">{label}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={row.distance} className="border-t"><th className="p-2 text-left font-medium capitalize">{row.distance}</th>{[row.right, row.left].flatMap((eye, eyeIndex) => [eye.sph, eye.cyl, eye.axis].map((value, index) => <td key={`${eyeIndex}-${index}`} className="p-2 text-center">{value ?? "—"}</td>))}</tr>)}</tbody></table></section>}
    <p className="text-xs text-muted-foreground">Order date {dateLabel(bill.order_date)} · Recorded {new Date(bill.created_at).toLocaleString("en-IN")}</p>
  </main>;
}
function Stat({ label, amount }: { label: string; amount: string }) { return <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-medium">{formatMoney(amount)}</p></div>; }
function dateLabel(value: string) { return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN"); }
