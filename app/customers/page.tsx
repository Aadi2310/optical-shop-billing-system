"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

type Customer = { id: string; name: string; mobile: string; created_at: string };
type CustomerList = { items: Customer[]; page: number; page_size: number; total_count: number };
async function getCustomers(q: string, page: number): Promise<CustomerList> {
  const response = await fetch(`/api/v1/customers?q=${encodeURIComponent(q)}&page=${page}&page_size=20`, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? "Could not load customers.");
  return { items: body.data as Customer[], page: body.meta.page as number, page_size: body.meta.page_size as number, total_count: body.meta.total_count as number };
}

export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const customers = useQuery({ queryKey: ["customers", search, page], queryFn: () => getCustomers(search, page) });
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-lg font-semibold">Customers</h1><p className="text-sm text-muted-foreground">Search customers by name or mobile number.</p></div><Link href="/bills/new" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link></div>
    <section className="overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-foreground/10">
      <div className="border-b p-4"><label htmlFor="customer-search" className="mb-2 block text-sm font-medium text-muted-foreground">Search customers</label><div className="relative max-w-lg"><SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input id="customer-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm" placeholder="Name or mobile number" /></div></div>
      {customers.isLoading ? <div className="space-y-3 p-5"><div className="h-10 animate-pulse rounded bg-muted" /><div className="h-10 animate-pulse rounded bg-muted" /></div> : customers.isError ? <div className="p-6 text-sm text-destructive">{customers.error.message}<button type="button" onClick={() => void customers.refetch()} className="ml-3 underline">Retry</button></div> : customers.data?.items.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="text-muted-foreground"><tr><th className="p-4 font-medium">Customer</th><th className="p-4 font-medium">Mobile</th><th className="p-4 font-medium">Added</th></tr></thead><tbody>{customers.data.items.map((customer) => <tr key={customer.id} className="border-t"><td className="p-4"><Link className="font-medium underline-offset-4 hover:underline" href={`/customers/${customer.id}`}>{customer.name}</Link></td><td className="p-4">{customer.mobile}</td><td className="p-4 text-muted-foreground">{new Date(customer.created_at).toLocaleDateString("en-IN")}</td></tr>)}</tbody></table></div><div className="flex items-center justify-between border-t p-4 text-sm"><span className="text-muted-foreground">{customers.data.total_count} customers · Page {page} of {Math.max(1, Math.ceil(customers.data.total_count / customers.data.page_size))}</span><div className="flex gap-2"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><button type="button" onClick={() => setPage((current) => current + 1)} disabled={page * customers.data.page_size >= customers.data.total_count} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div></div></> : <div className="flex flex-col items-center gap-2 p-12 text-center"><span className="grid size-10 place-items-center rounded-sm bg-primary/10 text-primary"><UsersIcon className="size-5" /></span><p className="font-medium">No customers found</p><p className="text-sm text-muted-foreground">Customer records are created automatically when you save a bill.</p><Link href="/bills/new" className="mt-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Create your first bill</Link></div>}
    </section>
  </main>;
}
