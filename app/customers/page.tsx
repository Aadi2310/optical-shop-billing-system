"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { DownloadIcon, SearchIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

type Customer = { id: string; name: string; mobile: string; created_at: string };
type CustomerList = { items: Customer[]; page: number; page_size: number; total_count: number };
async function getCustomers(q: string, page: number, year: string, month: string): Promise<CustomerList> {
  const params = new URLSearchParams({ q, page: String(page), page_size: "20" });
  if (year && month) { params.set("year", year); params.set("month", month); }
  const response = await fetch(`/api/v1/customers?${params}`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? "Could not load customers.");
  return { items: body.data as Customer[], page: body.meta.page as number, page_size: body.meta.page_size as number, total_count: body.meta.total_count as number };
}

export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const currentUser = useQuery({ queryKey: ["customer-page-user"], queryFn: async () => { const response = await fetch("/api/v1/auth/me", { cache: "no-store" }); if (!response.ok) throw new Error("Could not check your account role."); return (await response.json()).data.user as { role: "OWNER" | "STAFF" }; } });
  const isOwner = currentUser.data?.role === "OWNER";
  const customers = useQuery({ queryKey: ["customers", search, page, year, month], queryFn: () => getCustomers(search, page, year, month) });
  function downloadCsv() {
    const params = new URLSearchParams({ q: search });
    if (year && month) { params.set("year", year); params.set("month", month); }
    window.location.assign(`/api/v1/customers/export?${params}`);
  }
  async function deleteHistory(customer: Customer) {
    if (!window.confirm(`Permanently delete every bill, payment, prescription, and related bill audit record for ${customer.name}? The customer profile will remain.`)) return;
    if (window.prompt('Type DELETE ALL HISTORY to permanently remove this history:') !== "DELETE ALL HISTORY") return;
    setBusyId(customer.id); setNotice("");
    try {
      const response = await fetch(`/api/v1/customers/${customer.id}/history`, { method: "DELETE", headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web" }, body: JSON.stringify({ confirm: "DELETE ALL HISTORY" }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Could not delete history.");
      setNotice(`Deleted history for ${customer.name} (${body.data.deleted_bill_count} bills).`);
      await customers.refetch();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not delete history."); }
    finally { setBusyId(""); }
  }
  const currentYear = new Date().getFullYear();
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-lg font-semibold">Customers</h1><p className="text-sm text-muted-foreground">Search and group customers by the month and year they were added.</p></div><div className="flex gap-2"><button type="button" onClick={downloadCsv} className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium"><DownloadIcon className="size-4" />Download CSV</button><Link href="/bills/new" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link></div></div>
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}
    {isOwner && <p role="note" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-muted-foreground">Deleting history permanently removes the customer’s bills, payments, prescriptions, and related bill audit records. The customer profile remains.</p>}
    <section className="overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-end gap-4 border-b p-4"><div className="min-w-64 flex-1"><label htmlFor="customer-search" className="mb-2 block text-sm font-medium text-muted-foreground">Search customers</label><div className="relative max-w-lg"><SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input id="customer-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" placeholder="Name or mobile number" /></div></div><div><label htmlFor="customer-month" className="mb-2 block text-sm text-muted-foreground">Month</label><select id="customer-month" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1); }} className="h-10 rounded-lg border bg-background px-3 text-sm"><option value="">All months</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={String(i + 1)}>{new Date(2000, i, 1).toLocaleString("en", { month: "long" })}</option>)}</select></div><div><label htmlFor="customer-year" className="mb-2 block text-sm text-muted-foreground">Year</label><select id="customer-year" value={year} onChange={(event) => { setYear(event.target.value); setPage(1); }} className="h-10 rounded-lg border bg-background px-3 text-sm"><option value="">All years</option>{Array.from({ length: 15 }, (_, i) => currentYear - i).map((value) => <option key={value} value={String(value)}>{value}</option>)}</select></div></div>
      {(month || year) && (!month || !year) && <p className="px-4 pt-3 text-sm text-muted-foreground">Choose both month and year to filter.</p>}
      {customers.isLoading ? <div className="space-y-3 p-5"><div className="h-10 animate-pulse rounded bg-muted" /><div className="h-10 animate-pulse rounded bg-muted" /></div> : customers.isError ? <div className="p-6 text-sm text-destructive">{customers.error.message}<button type="button" onClick={() => void customers.refetch()} className="ml-3 underline">Retry</button></div> : customers.data?.items.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="text-muted-foreground"><tr><th className="p-4 font-medium">Customer</th><th className="p-4 font-medium">Mobile</th><th className="p-4 font-medium">Added</th>{isOwner && <th className="p-4 font-medium">History deletion</th>}</tr></thead><tbody>{customers.data.items.map((customer) => <tr key={customer.id} className="border-t"><td className="p-4"><Link className="font-medium underline-offset-4 hover:underline" href={`/customers/${customer.id}`}>{customer.name}</Link></td><td className="p-4">{customer.mobile}</td><td className="p-4 text-muted-foreground">{new Date(customer.created_at).toLocaleDateString("en-IN")}</td>{isOwner && <td className="p-4"><button type="button" disabled={busyId === customer.id} onClick={() => void deleteHistory(customer)} aria-label={`Permanently delete bill and prescription history for ${customer.name}`} className="text-destructive underline underline-offset-2 disabled:opacity-50">{busyId === customer.id ? "Deleting…" : "Delete bill and prescription history"}</button></td>}</tr>)}</tbody></table></div><div className="flex items-center justify-between border-t p-4 text-sm"><span className="text-muted-foreground">{customers.data.total_count} customers · Page {page} of {Math.max(1, Math.ceil(customers.data.total_count / customers.data.page_size))}</span><div className="flex gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><button type="button" onClick={() => setPage((current) => current + 1)} disabled={page * customers.data.page_size >= customers.data.total_count} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div></div></> : <div className="flex flex-col items-center gap-2 p-12 text-center"><span className="grid size-10 place-items-center rounded-sm bg-primary/10 text-primary"><UsersIcon className="size-5" /></span><p className="font-medium">No customers found</p><p className="text-sm text-muted-foreground">Customer records are created automatically when you save a bill.</p><Link href="/bills/new" className="mt-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Create your first bill</Link></div>}
    </section>
  </main>;
}
