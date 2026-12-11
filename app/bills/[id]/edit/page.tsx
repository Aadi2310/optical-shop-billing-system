"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import Decimal from "decimal.js";
import { useEffect, useState, type FormEvent } from "react";
import type { BillDTO } from "@/lib/bill-service";
import { formatMoney } from "@/lib/money";

type Eye = { sph: string; cyl: string; axis: string };
type Prescription = { right: { distance: Eye; near: Eye }; left: { distance: Eye; near: Eye } };
type Draft = { salutation: string; customer_name: string; mobile: string; order_date: string; frame_model: string; lens_type_code: string; lens_description: string; items: { frame: string; glass: string; others: string; others_description: string }; prescription: Prescription };
type LensOption = { code: string; label: string };
const blankEye = (): Eye => ({ sph: "", cyl: "", axis: "" });
const emptyPrescription = (): Prescription => ({ right: { distance: blankEye(), near: blankEye() }, left: { distance: blankEye(), near: blankEye() } });

function draftFromBill(bill: BillDTO): Draft {
  const prescription = emptyPrescription();
  if (bill.prescription) for (const eye of ["right", "left"] as const) for (const distance of ["distance", "near"] as const) {
    const value = bill.prescription[eye][distance];
    prescription[eye][distance] = { sph: value.sph ?? "", cyl: value.cyl ?? "", axis: value.axis === null ? "" : String(value.axis) };
  }
  return {
    salutation: bill.salutation, customer_name: bill.customer.name, mobile: bill.customer.mobile, order_date: bill.order_date,
    frame_model: bill.frame_model ?? "", lens_type_code: bill.lens_type?.code ?? "", lens_description: bill.lens_description ?? "",
    items: { frame: bill.items.find((item) => item.code === "FRAME")?.amount ?? "0.00", glass: bill.items.find((item) => item.code === "GLASS")?.amount ?? "0.00", others: bill.items.find((item) => item.code === "OTHERS")?.amount ?? "0.00", others_description: bill.items.find((item) => item.code === "OTHERS")?.description ?? "" },
    prescription,
  };
}

export default function EditBillPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reason, setReason] = useState("");
  const billQuery = useQuery({ queryKey: ["bill", id], queryFn: async () => { const response = await fetch(`/api/v1/bills/${id}`, { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Could not load this bill."); return body.data as BillDTO; }, enabled: Boolean(id) });
  const settingsQuery = useQuery({ queryKey: ["shop-settings"], queryFn: async () => { const response = await fetch("/api/v1/settings/shop", { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Could not load lens options."); return body.data as { lens_options: LensOption[] }; } });
  useEffect(() => { if (billQuery.data && !draft) setDraft(draftFromBill(billQuery.data)); }, [billQuery.data, draft]);
  const save = useMutation({ mutationFn: async (body: unknown) => { const response = await fetch(`/api/v1/bills/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web" }, body: JSON.stringify(body) }); const result = await response.json(); if (!response.ok) { const error = new Error(result.error?.message ?? "Could not save bill changes.") as Error & { code?: string }; error.code = result.error?.code; throw error; } return result.data as BillDTO; }, onSuccess: (bill) => router.replace(`/bills/${bill.id}`) });
  if (billQuery.isLoading || !draft) return <main className="mx-auto max-w-5xl px-4 py-8"><div className="h-80 animate-pulse rounded-xl bg-muted" /></main>;
  if (billQuery.isError || !billQuery.data) return <main className="mx-auto max-w-5xl space-y-4 px-4 py-8"><p className="text-sm text-destructive">{billQuery.error?.message ?? "Bill not found."}</p><Link href="/bills" className="text-sm underline">Back to bills</Link></main>;
  const bill = billQuery.data;
  if (bill.status === "CANCELLED") return <main className="mx-auto max-w-5xl space-y-4 px-4 py-8"><h1 className="text-2xl font-semibold">Bill {bill.bill_number} is cancelled</h1><p className="text-sm text-muted-foreground">Cancelled bills cannot be edited.</p><Link href={`/bills/${id}`} className="text-sm underline">Return to bill</Link></main>;
  const safeAmount = (value: string) => /^\d+(?:\.\d{1,2})?$/.test(value) ? new Decimal(value) : new Decimal(0);
  const total = safeAmount(draft.items.frame).plus(safeAmount(draft.items.glass)).plus(safeAmount(draft.items.others));
  function setField<K extends keyof Draft>(key: K, value: Draft[K]) { setDraft((current) => current ? { ...current, [key]: value } : current); }
  function changeEye(eye: "right" | "left", distance: "distance" | "near", key: keyof Eye, value: string) { setDraft((current) => current ? { ...current, prescription: { ...current.prescription, [eye]: { ...current.prescription[eye], [distance]: { ...current.prescription[eye][distance], [key]: value } } } } : current); }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({ ...draft, revision: bill.revision, reason });
  }
  const labelClass = "grid gap-1 text-sm font-medium";
  const inputClass = "h-10 rounded-md border bg-background px-3 font-normal";
  const editError = save.error as (Error & { code?: string }) | null;
  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div><Link href={`/bills/${id}`} className="text-sm text-muted-foreground">← Bill {bill.bill_number}</Link><h1 className="mt-2 text-2xl font-semibold">Edit bill</h1><p className="mt-1 text-sm text-muted-foreground">Revision {bill.revision} · Changes are recorded in the audit log.</p></div>
    <form onSubmit={submit} className="space-y-5">
      <section className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:grid-cols-2"><label className={labelClass}>Salutation<select className={inputClass} value={draft.salutation} onChange={(event) => setField("salutation", event.target.value)}><option value="MR">Mr.</option><option value="MRS">Mrs.</option><option value="MS">Ms.</option><option value="MASTER">Master</option></select></label><label className={labelClass}>Customer name<input required maxLength={80} className={inputClass} value={draft.customer_name} onChange={(event) => setField("customer_name", event.target.value)} /></label><label className={labelClass}>Mobile number<input required inputMode="tel" className={inputClass} value={draft.mobile} onChange={(event) => setField("mobile", event.target.value)} /></label><label className={labelClass}>Order date<input required type="date" className={inputClass} value={draft.order_date} onChange={(event) => setField("order_date", event.target.value)} /></label><label className={labelClass}>Frame model<input maxLength={60} className={inputClass} value={draft.frame_model} onChange={(event) => setField("frame_model", event.target.value)} /></label><label className={labelClass}>Lens type<select className={inputClass} value={draft.lens_type_code} onChange={(event) => setField("lens_type_code", event.target.value)}><option value="">None</option>{(settingsQuery.data?.lens_options ?? []).map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}</select></label><label className={`${labelClass} sm:col-span-2`}>Lens description<input maxLength={120} className={inputClass} value={draft.lens_description} onChange={(event) => setField("lens_description", event.target.value)} /></label></section>
      <section className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:grid-cols-3">{([["frame", "Frame"], ["glass", "Glass/CR.SV/BF(EX-KT-D)"], ["others", "Others"]] as const).map(([key, title]) => <label key={key} className={labelClass}>{title}<input required type="number" min="0" step="0.01" className={inputClass} value={draft.items[key]} onChange={(event) => setDraft((current) => current ? { ...current, items: { ...current.items, [key]: event.target.value } } : current)} /></label>)}<label className={`${labelClass} sm:col-span-3`}>Others description<input maxLength={60} className={inputClass} value={draft.items.others_description} onChange={(event) => setDraft((current) => current ? { ...current, items: { ...current.items, others_description: event.target.value } } : current)} /></label></section>
      <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><div><h2 className="font-semibold">Prescription</h2><p className="text-xs text-muted-foreground">Leave values blank to clear them. AXIS requires a non-zero CYL.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-sm"><thead><tr><th className="p-2 text-left">Range</th><th colSpan={3}>Right eye</th><th colSpan={3}>Left eye</th></tr><tr>{["", "SPH", "CYL", "AXIS", "SPH", "CYL", "AXIS"].map((field, index) => <th key={index} className="p-2 text-center text-xs text-muted-foreground">{field}</th>)}</tr></thead><tbody>{(["distance", "near"] as const).map((distance) => <tr key={distance} className="border-t"><th className="p-2 text-left capitalize">{distance}</th>{(["right", "left"] as const).flatMap((eye) => (["sph", "cyl", "axis"] as const).map((field) => <td key={`${eye}-${field}`} className="p-1"><input aria-label={`${eye} ${distance} ${field}`} inputMode="decimal" className="h-9 w-20 rounded-md border bg-background px-2" value={draft.prescription[eye][distance][field]} onChange={(event) => changeEye(eye, distance, field, event.target.value)} /></td>))}</tr>)}</tbody></table></div></section>
      <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><div className="flex flex-wrap justify-between gap-4"><div><h2 className="font-semibold">Change reason</h2><p className="text-sm text-muted-foreground">Required for the audit record (3–200 characters).</p></div><div className="text-right text-sm"><div>New total: <strong>{formatMoney(total.toFixed(2))}</strong></div><div>Already paid: {formatMoney(bill.paid)}</div></div></div><label className={`${labelClass} font-normal`}><span className="sr-only">Reason for editing</span><textarea required minLength={3} maxLength={200} rows={3} className="rounded-md border bg-background p-3" value={reason} onChange={(event) => setReason(event.target.value)} /></label>{save.error && <div role="alert" className="text-sm text-destructive"><p>{save.error.message}</p>{editError?.code === "REVISION_CONFLICT" && <button type="button" onClick={() => window.location.reload()} className="mt-2 underline">Reload latest bill</button>}</div>}<div className="flex flex-wrap justify-end gap-3"><Link href={`/bills/${id}`} className="inline-flex h-10 items-center rounded-lg border px-4 text-sm">Discard</Link><button type="submit" disabled={save.isPending} className="h-10 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground disabled:opacity-50">{save.isPending ? "Saving…" : "Save changes"}</button></div></section>
    </form>
  </main>;
}
