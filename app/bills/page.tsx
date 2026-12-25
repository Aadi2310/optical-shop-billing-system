"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/money";

type BillRow = { id: string; bill_number: string; customer_name: string; customer_mobile: string; order_date: string; total: string; paid: string; balance: string; status: "ACTIVE" | "CANCELLED" };
type Filters = { q: string; from: string; to: string; status: string; payment: string; sort: string };
const emptyFilters: Filters = { q: "", from: "", to: "", status: "ALL", payment: "ALL", sort: "order_date_desc" };
async function loadBills(filters: Filters, page: number) {
  const query = new URLSearchParams({ ...filters, page: String(page), page_size: "20" });
  const response = await fetch(`/api/v1/bills?${query.toString()}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? "Could not load bills.");
  return body as { data: BillRow[]; meta: { page: number; page_size: number; total_count: number } };
}
function dateLabel(date: string) { return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN"); }

export default function BillsPage() {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = draft.q.trim();
      setFilters((current) => current.q === q ? current : { ...current, q });
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft.q]);
  const bills = useQuery({ queryKey: ["bills", filters, page], queryFn: () => loadBills(filters, page) });
  function update<K extends keyof Filters>(key: K, value: Filters[K]) { setDraft((current) => ({ ...current, [key]: value })); }
  function apply(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setPage(1); setFilters({ ...draft, q: draft.q.trim() }); }
  const results = bills.data;
  const meta = results?.meta;

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-lg font-semibold">Bills</h1><p className="text-sm text-muted-foreground">Search orders, payments and customer details.</p></div><Link href="/bills/new" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link></div>
    <section className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <form onSubmit={apply} className="grid gap-4 border-b p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="bills-query" label="Search"><div className="relative"><SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input id="bills-query" value={draft.q} maxLength={80} onChange={(event) => update("q", event.target.value)} placeholder="Customer, mobile or bill number" className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" /></div></Field>
        <Field id="bills-from" label="From date"><input id="bills-from" type="date" value={draft.from} onChange={(event) => update("from", event.target.value)} className={inputClass} /></Field>
        <Field id="bills-to" label="To date"><input id="bills-to" type="date" value={draft.to} onChange={(event) => update("to", event.target.value)} className={inputClass} /></Field>
        <Field id="bills-status" label="Bill status"><select id="bills-status" value={draft.status} onChange={(event) => update("status", event.target.value)} className={inputClass}><option value="ALL">All bills</option><option value="ACTIVE">Active</option><option value="CANCELLED">Cancelled</option></select></Field>
        <Field id="bills-payment" label="Payment status"><select id="bills-payment" value={draft.payment} onChange={(event) => update("payment", event.target.value)} className={inputClass}><option value="ALL">All payments</option><option value="DUE">Balance due</option><option value="PAID">Paid</option></select></Field>
        <Field id="bills-sort" label="Sort by"><select id="bills-sort" value={draft.sort} onChange={(event) => update("sort", event.target.value)} className={inputClass}><option value="order_date_desc">Order date: newest</option><option value="order_date_asc">Order date: oldest</option><option value="total_desc">Total: highest</option><option value="created_desc">Created: newest</option></select></Field>
        <div className="flex items-end"><button type="submit" className="h-10 w-full rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Apply filters</button></div>
      </form>
      {bills.isLoading ? <div className="space-y-3 p-5"><div className="h-10 animate-pulse rounded bg-muted" /><div className="h-10 animate-pulse rounded bg-muted" /><div className="h-10 animate-pulse rounded bg-muted" /></div> : bills.isError ? <div className="p-6 text-sm text-destructive">{bills.error.message}<button type="button" onClick={() => void bills.refetch()} className="ml-3 underline">Retry</button></div> : results?.data.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="text-muted-foreground"><tr><th className="p-4 font-medium">Bill</th><th className="p-4 font-medium">Customer</th><th className="p-4 font-medium">Order date</th><th className="p-4 text-right font-medium">Total</th><th className="p-4 text-right font-medium">Balance</th><th className="p-4 font-medium">Status</th></tr></thead><tbody>{results.data.map((bill) => <tr key={bill.id} className="border-t"><td className="p-4"><Link href={`/bills/${bill.id}`} className="font-medium underline-offset-4 hover:underline">{bill.bill_number}</Link></td><td className="p-4"><p className="font-medium">{bill.customer_name}</p><p className="text-xs text-muted-foreground">{bill.customer_mobile}</p></td><td className="p-4">{dateLabel(bill.order_date)}</td><td className="p-4 text-right">{formatMoney(bill.total)}</td><td className="p-4 text-right">{formatMoney(bill.balance)}</td><td className="p-4"><StatusChip bill={bill} /></td></tr>)}</tbody></table></div><div className="flex items-center justify-between gap-3 border-t p-4 text-sm"><span className="text-muted-foreground">{meta?.total_count ?? 0} bills · Page {page} of {Math.max(1, Math.ceil((meta?.total_count ?? 0) / (meta?.page_size ?? 20)))}</span><div className="flex gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><button type="button" onClick={() => setPage((current) => current + 1)} disabled={page * (meta?.page_size ?? 20) >= (meta?.total_count ?? 0)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div></div></> : <div className="p-12 text-center"><p className="font-medium">No bills match these filters</p><p className="mt-1 text-sm text-muted-foreground">Change the search or date range, or create a bill.</p><Link href="/bills/new" className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link></div>}
    </section>
  </main>;
}

const inputClass = "h-10 w-full rounded-lg border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";
function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) { return <div className="space-y-2"><label htmlFor={id} className="block text-sm font-medium text-muted-foreground">{label}</label>{children}</div>; }
function StatusChip({ bill }: { bill: BillRow }) { const paid = bill.balance === "0.00"; const cancelled = bill.status === "CANCELLED"; return <span className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${cancelled ? "bg-muted text-destructive" : paid ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}>{cancelled ? "Cancelled" : paid ? "Paid" : "Balance due"}</span>; }
