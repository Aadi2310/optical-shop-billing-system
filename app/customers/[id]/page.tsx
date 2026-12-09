"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, ReceiptIcon } from "lucide-react";
import { formatMoney } from "@/lib/money";

type Profile = { id: string; name: string; mobile: string; bill_count: number; last_visit: string | null; total_spent: string; recent_bills: Array<{id:string;bill_number:string;order_date:string;total:string;status:"ACTIVE"|"CANCELLED"}>; prescriptions: Array<{id:string;patient_name:string;recorded_on:string}> };
function currency(amount: string) { return formatMoney(amount); }
export default function CustomerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const profile = useQuery({ queryKey: ["customer", id], queryFn: async () => { const response = await fetch(`/api/v1/customers/${id}`, { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Could not load customer."); return body.data as Profile; }, enabled: Boolean(id) });
  if (profile.isLoading) return <main className="mx-auto max-w-7xl px-4 py-8"><div className="h-44 animate-pulse rounded-xl bg-muted" /></main>;
  if (profile.isError || !profile.data) return <main className="mx-auto max-w-7xl space-y-4 px-4 py-8"><Link href="/customers" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeftIcon className="size-4" />Customers</Link><p className="text-sm text-destructive">{profile.error?.message ?? "Customer not found."}</p><button type="button" onClick={() => void profile.refetch()} className="rounded-lg border px-3 py-2 text-sm">Retry</button></main>;
  const customer = profile.data;
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><Link href="/customers" className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeftIcon className="size-4" />Customers</Link><h1 className="text-lg font-semibold">{customer.name}</h1><p className="text-sm text-muted-foreground">{customer.mobile}</p></div><Link href={`/bills/new?mobile=${customer.mobile}`} className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link></div>
    <section className="grid gap-4 sm:grid-cols-3"><Stat label="Purchases" value={String(customer.bill_count)} /><Stat label="Total spent" value={currency(customer.total_spent)} /><Stat label="Last visit" value={customer.last_visit ? new Date(`${customer.last_visit}T00:00:00`).toLocaleDateString("en-IN") : "—"} /></section>
    <div className="grid gap-6 lg:grid-cols-2"><section className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"><h2 className="border-b p-4 font-semibold">Purchase history</h2>{customer.recent_bills.length ? <div className="divide-y">{customer.recent_bills.map((bill) => <div key={bill.id} className="flex items-center justify-between gap-4 p-4 text-sm"><div><p className="font-medium">{bill.bill_number}</p><p className="text-muted-foreground">{new Date(`${bill.order_date}T00:00:00`).toLocaleDateString("en-IN")} · {bill.status}</p></div><span>{currency(bill.total)}</span></div>)}</div> : <p className="p-5 text-sm text-muted-foreground">No bills yet.</p>}</section>
      <section className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"><h2 className="border-b p-4 font-semibold">Prescription history</h2>{customer.prescriptions.length ? <div className="divide-y">{customer.prescriptions.map((prescription) => <div key={prescription.id} className="p-4 text-sm"><p className="font-medium">{prescription.patient_name}</p><p className="text-muted-foreground">Recorded {new Date(`${prescription.recorded_on}T00:00:00`).toLocaleDateString("en-IN")}</p></div>)}</div> : <div className="flex flex-col items-center gap-2 p-8 text-center"><ReceiptIcon className="size-5 text-muted-foreground" /><p className="text-sm text-muted-foreground">No prescriptions recorded.</p></div>}</section></div>
  </main>;
}
function Stat({label,value}:{label:string;value:string}) { return <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-medium">{value}</p></div>; }
