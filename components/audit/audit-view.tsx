"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

type AuditRow = { id: string; entity_type?: string; entity_id?: string; action: string; reason: string | null; before: unknown; after: unknown; created_at: string; actor: { name: string; role: string } };

export function AuditView({ billId }: { billId?: string }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [entityType, setEntityType] = useState("ALL");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), page_size: "20" });
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (!billId && entityType !== "ALL") params.set("entity_type", entityType);
  const path = billId ? `/api/v1/bills/${billId}/audit?${params}` : `/api/v1/audit?${params}`;
  const query = useQuery({ queryKey: ["audit", billId ?? "all", from, to, entityType, page], queryFn: async () => { const response = await fetch(path, { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Could not load the audit log."); return body as { data: AuditRow[]; meta: { page: number; page_size: number; total_count: number } }; } });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.meta.total_count / query.data.meta.page_size)) : 1;
  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div><Link href={billId ? `/bills/${billId}` : "/"} className="text-sm text-muted-foreground">← {billId ? "Bill" : "Dashboard"}</Link><h1 className="mt-2 text-2xl font-semibold">{billId ? "Bill audit history" : "Audit log"}</h1><p className="mt-1 text-sm text-muted-foreground">Changes and payment actions are recorded with the responsible user and time.</p></div>
    <section className="flex flex-wrap items-end gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      {!billId && <label className="grid gap-1 text-sm"><span>Record type</span><select value={entityType} onChange={(event) => { setEntityType(event.target.value); setPage(1); }} className="h-10 rounded-md border bg-background px-3"><option value="ALL">All records</option><option value="BILL">Bills</option><option value="SETTINGS">Settings</option><option value="USER">Users</option></select></label>}
      <label className="grid gap-1 text-sm"><span>From</span><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="h-10 rounded-md border bg-background px-3" /></label>
      <label className="grid gap-1 text-sm"><span>To</span><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="h-10 rounded-md border bg-background px-3" /></label>
      <button type="button" onClick={() => { setFrom(""); setTo(""); setEntityType("ALL"); setPage(1); }} className="h-10 rounded-md border px-3 text-sm">Clear filters</button>
    </section>
    {query.isLoading && <div className="h-40 animate-pulse rounded-xl bg-muted" />}
    {query.isError && <section className="rounded-xl border border-destructive/40 p-5 text-sm text-destructive"><p>{query.error.message}</p><button type="button" onClick={() => void query.refetch()} className="mt-3 rounded-md border px-3 py-2 text-foreground">Retry</button></section>}
    {query.data && <>
      {query.data.data.length === 0 ? <section className="rounded-xl bg-card p-8 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">No audit records match these filters.</section> : <section className="space-y-3">{query.data.data.map((row) => <article key={row.id} className="space-y-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><header className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{row.action}</span>{row.entity_type && <span className="text-sm text-muted-foreground">{row.entity_type} · {row.entity_id}</span>}</div><time className="text-xs text-muted-foreground">{new Date(row.created_at).toLocaleString("en-IN")}</time></header><p className="text-sm">{row.actor.name} <span className="text-muted-foreground">({row.actor.role})</span>{row.reason && <span className="text-muted-foreground"> · {row.reason}</span>}</p><div className="grid gap-3 md:grid-cols-2"><AuditJson label="Before" value={row.before} /><AuditJson label="After" value={row.after} /></div></article>)}</section>}
      <nav aria-label="Audit pages" className="flex items-center justify-between"><span className="text-sm text-muted-foreground">{query.data.meta.total_count} records · Page {page} of {pages}</span><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-md border px-3 py-2 text-sm disabled:opacity-50">Previous</button><button type="button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)} className="rounded-md border px-3 py-2 text-sm disabled:opacity-50">Next</button></div></nav>
    </>}
  </main>;
}

function AuditJson({ label, value }: { label: string; value: unknown }) {
  return <div className="min-w-0"><h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h2><pre tabIndex={0} aria-label={`${label} audit values`} className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-3 text-xs">{value === null ? "—" : JSON.stringify(value, null, 2)}</pre></div>;
}
