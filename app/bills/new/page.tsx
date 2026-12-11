"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, LoaderCircleIcon, SaveIcon } from "lucide-react";
import { cloneElement, useEffect, useRef, useState } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Decimal from "decimal.js";
import { z } from "zod";
import { createBillSchema } from "@/lib/schemas/bill";
import { normalizeMobile } from "@/lib/schemas/customers";
import { formatMoney } from "@/lib/money";

type FormInput = z.input<typeof createBillSchema>;
type FormOutput = z.output<typeof createBillSchema>;
type LensOption = { code: string; label: string };
type SettingsDto = { lens_options: LensOption[] };
type PrescriptionDto = { recorded_on: string; right: EyeDto; left: EyeDto };
type EyeDto = { distance: { sph: string | null; cyl: string | null; axis: number | null }; near: { sph: string | null; cyl: string | null; axis: number | null } };
type Lookup = { id: string; name: string; bill_count: number; last_visit: string | null; latest_prescription: PrescriptionDto | null };
const blankEye = { distance: { sph: "", cyl: "", axis: "" }, near: { sph: "", cyl: "", axis: "" } };
const defaults: FormInput = {
  customer_name: "", salutation: "MR", mobile: "", order_date: "", frame_model: "",
  prescription: { right: structuredClone(blankEye), left: structuredClone(blankEye) },
  lens_type_code: "", lens_description: "",
  items: { frame: "0.00", glass: "0.00", others: "0.00", others_description: "" },
  advance: { amount: "0.00", method: "CASH" },
};

function todayInKolkata() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${date.year}-${date.month}-${date.day}`;
}
function safeAmount(value: string | undefined) {
  const normalized = (value ?? "0").replace(/,/g, "");
  return /^\d+(?:\.\d{1,2})?$/.test(normalized) ? new Decimal(normalized) : new Decimal(0);
}
function eyeValue(value: string | number | null | undefined) { return value === null || value === undefined ? "" : String(value); }

export default function NewBillPage() {
  const form = useForm<FormInput>({ resolver: zodResolver(createBillSchema) as never, defaultValues: defaults });
  const { register, control, handleSubmit, setValue, setError, formState: { errors, isSubmitting, isDirty } } = form;
  const router = useRouter();
  const values = useWatch({ control });
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [lookupState, setLookupState] = useState<"idle" | "loading" | "not-found" | "error">("idle");
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [reauthOpen, setReauthOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [reauthError, setReauthError] = useState<string | null>(null);
  const prefilled = useRef(false);

  const settingsQuery = useQuery({ queryKey: ["shop-settings"], queryFn: async () => { const response = await fetch("/api/v1/settings/shop", { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Could not load lens options."); return body.data as SettingsDto; } });

  useEffect(() => {
    setValue("order_date", todayInKolkata(), { shouldDirty: false });
    const mobileFromUrl = new URLSearchParams(window.location.search).get("mobile");
    if (mobileFromUrl) setValue("mobile", mobileFromUrl);
    const subscription = form.watch((_value, info) => {
      if (info.name === "mobile" && prefilled.current) {
        for (const eye of ["right", "left"] as const) for (const distance of ["distance", "near"] as const) {
          setValue(`prescription.${eye}.${distance}.sph`, "");
          setValue(`prescription.${eye}.${distance}.cyl`, "");
          setValue(`prescription.${eye}.${distance}.axis`, "");
        }
        prefilled.current = false;
        setPrefillDate(null);
      }
      if (info.name?.startsWith("prescription.") && prefilled.current) { prefilled.current = false; setPrefillDate(null); }
      if (info.name) setIdempotencyKey(crypto.randomUUID());
    });
    return () => subscription.unsubscribe();
  }, [form, setValue]);

  useEffect(() => {
    for (const eye of ["right", "left"] as const) for (const distance of ["distance", "near"] as const) {
      const cylinder = String(values.prescription?.[eye]?.[distance]?.cyl ?? "").trim();
      const axisName = `prescription.${eye}.${distance}.axis` as const;
      const axis = String(values.prescription?.[eye]?.[distance]?.axis ?? "").trim();
      const parsedCylinder = new Decimal(cylinder || "0");
      if ((!cylinder || !parsedCylinder.isFinite() || parsedCylinder.isZero()) && axis) setValue(axisName, "", { shouldDirty: true, shouldValidate: true });
    }
  }, [values.prescription, setValue]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const rawMobile = String(values.mobile ?? "");
  const normalizedMobile = normalizeMobile(rawMobile);
  useEffect(() => {
    setLookup(null);
    if (!/^[6-9][0-9]{9}$/.test(normalizedMobile)) { setLookupState("idle"); return; }
    setLookupState("loading");
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/v1/customers/lookup?mobile=${encodeURIComponent(normalizedMobile)}`, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error("Lookup failed");
        setLookup(body.data as Lookup | null);
        setLookupState(body.data ? "idle" : "not-found");
      } catch { setLookupState("error"); }
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [normalizedMobile]);

  const frame = safeAmount(values.items?.frame);
  const glass = safeAmount(values.items?.glass);
  const others = safeAmount(values.items?.others);
  const advance = safeAmount(values.advance?.amount);
  const total = frame.plus(glass).plus(others);
  const balance = Decimal.max(total.minus(advance), 0);
  const advancePercent = total.isZero() ? 0 : Decimal.min(advance.div(total).mul(100), 100).toNumber();

  const mutation = useMutation({
    mutationFn: async (input: FormOutput) => {
      const response = await fetch("/api/v1/bills", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web", "Idempotency-Key": idempotencyKey }, body: JSON.stringify(input) });
      const body = await response.json();
      if (!response.ok) {
        const fields = body.error?.details?.fields as Record<string, string> | undefined;
        if (fields) for (const [path, message] of Object.entries(fields)) setError(path as FieldPath<FormInput>, { type: "server", message });
        throw Object.assign(new Error(body.error?.message ?? "The bill could not be saved."), { code: body.error?.code });
      }
      return body.data as { id: string; bill_number: string; total: string; paid: string; balance: string };
    },
    onSuccess: (data) => router.push(`/bills/${data.id}`),
    onError: (error) => { if ((error as Error & { code?: string }).code === "UNAUTHENTICATED") setReauthOpen(true); },
  });

  async function reauthenticateAndRetry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReauthError(null);
    try {
      const response = await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web" }, body: JSON.stringify({ email: loginEmail, password: loginPassword }) });
      const body = await response.json();
      if (!response.ok) { setReauthError(body.error?.message ?? "Sign in failed."); return; }
      const pendingValues = mutation.variables;
      if (pendingValues) mutation.mutate(pendingValues);
      setReauthOpen(false);
      setLoginPassword("");
    } catch {
      setReauthError("Unable to reach the server. Your bill details are still here.");
    }
  }

  function useExistingName() { if (lookup) setValue("customer_name", lookup.name, { shouldDirty: true, shouldValidate: true }); }
  function guardNavigation(event: React.MouseEvent<HTMLAnchorElement>) { if (isDirty && !window.confirm("Discard the unsaved bill details?")) event.preventDefault(); }
  function copyPrescription() {
    const p = lookup?.latest_prescription;
    if (!p) return;
    for (const eye of ["right", "left"] as const) for (const distance of ["distance", "near"] as const) {
      const values = p[eye][distance];
      setValue(`prescription.${eye}.${distance}.sph`, eyeValue(values.sph));
      setValue(`prescription.${eye}.${distance}.cyl`, eyeValue(values.cyl));
      setValue(`prescription.${eye}.${distance}.axis`, eyeValue(values.axis));
    }
    prefilled.current = true;
    setPrefillDate(p.recorded_on);
  }

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
    <div className="flex items-center justify-between gap-4"><div><Link href="/" onClick={guardNavigation} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground"><ChevronLeftIcon className="size-4" />Dashboard</Link><h1 className="text-lg font-semibold">New Bill</h1></div><Link href="/customers" onClick={guardNavigation} className="text-sm font-medium underline-offset-4 hover:underline">Customers</Link></div>
    <form onSubmit={handleSubmit((raw) => { const parsed = createBillSchema.safeParse(raw); if (parsed.success) mutation.mutate(parsed.data); })} noValidate className="grid items-start gap-6 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><h2 className="font-semibold">Customer Details</h2><div className="grid gap-4 sm:grid-cols-2"><Field id="salutation" label="Title" error={errors.salutation?.message}><select id="salutation" className={inputClass} {...register("salutation")}><option value="MR">Mr.</option><option value="MRS">Mrs.</option><option value="MS">Ms.</option><option value="MASTER">Master</option></select></Field><Field id="customer-name" label="Customer name" error={errors.customer_name?.message}><input id="customer-name" autoFocus className={inputClass} autoComplete="name" maxLength={80} {...register("customer_name")} /></Field><Field id="mobile" label="Mobile number" error={errors.mobile?.message}><input id="mobile" inputMode="tel" autoComplete="tel-national" className={inputClass} placeholder="10-digit or +91 number" {...register("mobile")} /></Field><Field id="order-date" label="Order date" error={errors.order_date?.message}><input id="order-date" type="date" max={todayInKolkata()} className={inputClass} {...register("order_date")} /></Field></div>
          {(lookup || lookupState === "loading" || lookupState === "not-found" || lookupState === "error") && <div className="rounded-lg border bg-background p-3 text-sm">{lookupState === "loading" ? <p className="text-muted-foreground">Looking up this mobile number…</p> : lookup ? <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-medium">Existing customer: {lookup.name}</p><p className="text-muted-foreground">{lookup.bill_count} bills{lookup.last_visit ? ` · Last visit ${new Date(`${lookup.last_visit}T00:00:00`).toLocaleDateString("en-IN")}` : ""}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={useExistingName} className="rounded-md border px-3 py-1.5 text-xs font-medium">Use this name</button>{lookup.latest_prescription && <button type="button" onClick={copyPrescription} className="rounded-md border px-3 py-1.5 text-xs font-medium">Copy latest prescription</button>}</div></div> : lookupState === "not-found" ? <p className="text-muted-foreground">New customer. A customer record will be created when this bill is saved.</p> : <p className="text-muted-foreground">Customer lookup is unavailable. You can still save this bill.</p>}{prefillDate && <p className="mt-2 text-xs text-muted-foreground">Prescription copied from {new Date(`${prefillDate}T00:00:00`).toLocaleDateString("en-IN")}. Review and edit before saving.</p>}</div>}
        </section>

        <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><div><h2 className="font-semibold">Prescription Details</h2><p className="mt-1 text-sm text-muted-foreground">Optional. Leave every field blank for sunglasses or when no prescription is available.</p></div>{errors.prescription?.message && <p role="alert" className="text-sm text-destructive">{errors.prescription.message}</p>}<div className="overflow-x-auto"><table className="w-full min-w-[610px] border-collapse text-sm"><thead><tr><th className="p-2 text-left text-muted-foreground" rowSpan={2}>Prescription</th><th className="border-b p-2 text-center font-medium" colSpan={3}>Right Eye</th><th className="border-b p-2 text-center font-medium" colSpan={3}>Left Eye</th></tr><tr>{["SPH","CYL","AXIS","SPH","CYL","AXIS"].map((label,index)=><th key={`${label}-${index}`} className="p-2 text-center text-xs font-medium text-muted-foreground">{label}</th>)}</tr></thead><tbody>{(["distance","near"] as const).map((distance)=><tr key={distance} className="border-t"><th className="p-2 text-left font-medium">{distance === "distance" ? "Distance" : "Near"}</th>{(["right","left"] as const).flatMap((eye)=>(["sph","cyl","axis"] as const).map((field)=>{const name=`prescription.${eye}.${distance}.${field}` as FieldPath<FormInput>; const cylinderName=`prescription.${eye}.${distance}.cyl` as FieldPath<FormInput>; const cylinder=String(form.getValues(cylinderName) ?? ""); const axisDisabled=field==="axis" && (!cylinder || !new Decimal((cylinder || "0").replace(/,/g, "")).isFinite() || new Decimal((cylinder || "0").replace(/,/g, "")).isZero()); return <td key={`${eye}-${field}`} className="p-1"><input aria-label={`${eye} ${distance} ${field}`} aria-invalid={Boolean(errors.prescription?.[eye]?.[distance]?.[field])} aria-describedby={errors.prescription?.[eye]?.[distance]?.[field] ? `${eye}-${distance}-${field}-error` : undefined} inputMode="decimal" disabled={axisDisabled} className={`${inputClass} min-w-20 px-2 disabled:opacity-50`} {...register(name)} />{errors.prescription?.[eye]?.[distance]?.[field] && <p id={`${eye}-${distance}-${field}-error`} className="max-w-24 text-xs text-destructive">{String(errors.prescription[eye]?.[distance]?.[field]?.message)}</p>}</td>;}))}</tr>)}</tbody></table></div><p className="text-xs text-muted-foreground">SPH/CYL values use 0.25 steps; AXIS accepts 1 to 180 with up to two decimal places when cylinder is non-zero.</p></section>

        <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><h2 className="font-semibold">Lens Details</h2><Field id="frame-model" label="Frame model" error={errors.frame_model?.message}><input id="frame-model" maxLength={60} className={inputClass} placeholder="Optional" {...register("frame_model")} /></Field><fieldset><legend className="mb-2 text-sm font-medium text-muted-foreground">Lens type</legend>{settingsQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading lens options…</p> : settingsQuery.isError ? <p className="text-sm text-destructive">{settingsQuery.error.message}</p> : <div className="flex flex-wrap gap-2">{settingsQuery.data?.lens_options.map((option)=><label key={option.code} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm has-[:checked]:bg-primary/10 has-[:checked]:text-primary ${errors.lens_type_code ? "border-destructive" : ""}`}><input type="radio" value={option.code} className="sr-only" {...register("lens_type_code")} />{option.label}</label>)}<label className="cursor-pointer rounded-lg border px-3 py-2 text-sm has-[:checked]:bg-primary/10 has-[:checked]:text-primary"><input type="radio" value="" className="sr-only" {...register("lens_type_code")} />None</label></div>}</fieldset><Field id="lens-description" label="Lens description" error={errors.lens_description?.message}><input id="lens-description" maxLength={120} className={inputClass} placeholder="Optional additional details" {...register("lens_description")} /></Field></section>

        <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><h2 className="font-semibold">Billing Details</h2><div className="grid gap-4 sm:grid-cols-2"><AmountField id="frame-amount" label="Frame (₹)" name="items.frame" register={register} error={errors.items?.frame?.message} /><AmountField id="glass-amount" label="Glass/CR.SV/BF(EX-KT-D) (₹)" name="items.glass" register={register} error={errors.items?.glass?.message} /><AmountField id="others-amount" label="Others (₹)" name="items.others" register={register} error={errors.items?.others?.message} /><Field id="others-description" label="Others description" error={errors.items?.others_description?.message}><input id="others-description" maxLength={60} className={inputClass} placeholder="Optional" {...register("items.others_description")} /></Field><AmountField id="advance-amount" label="Advance (₹)" name="advance.amount" register={register} error={errors.advance?.amount?.message} /><Field id="payment-method" label="Payment method" error={errors.advance?.method?.message}><select id="payment-method" className={inputClass} {...register("advance.method")}><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="OTHER">Other</option></select></Field></div>{errors.items?.message && <p className="text-sm text-destructive">{errors.items.message}</p>}</section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:col-span-2"><section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"><h2 className="font-semibold">Summary</h2><SummaryRow label="Frame" value={formatMoney(frame)} /><SummaryRow label="Glass/CR.SV/BF(EX-KT-D)" value={formatMoney(glass)} /><SummaryRow label="Others" value={formatMoney(others)} /><div className="border-t pt-4"><SummaryRow label="Total" value={formatMoney(total)} prominent /></div><SummaryRow label="Advance" value={formatMoney(advance)} /><SummaryRow label="Balance" value={formatMoney(balance)} prominent /><div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-1" role="img" aria-label={`Advance is ${Math.round(advancePercent)} percent of total`}>{Array.from({length:24},(_,index)=><span key={index} className={`h-2 rounded-sm ${index < Math.round(advancePercent/100*24) ? "bg-primary" : "bg-muted"}`} />)}</div><p className="text-xs text-muted-foreground">Advance paid: {Math.round(advancePercent)}%</p><button type="submit" disabled={isSubmitting || mutation.isPending || settingsQuery.isLoading || settingsQuery.isError} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">{mutation.isPending ? <><LoaderCircleIcon className="size-4 animate-spin" />Saving bill…</> : <><SaveIcon className="size-4" />Save bill</>}</button>{mutation.isError && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}<p className="text-xs text-muted-foreground">The bill number is assigned after the server saves it.</p></section></aside>
      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-4 border-t bg-background p-3 lg:hidden"><span className="text-sm">Balance <strong className="ml-1">{formatMoney(balance)}</strong></span><button type="submit" disabled={isSubmitting || mutation.isPending || settingsQuery.isLoading || settingsQuery.isError} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">{mutation.isPending ? "Saving…" : "Save bill"}</button></div>
    </form>
    {reauthOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="reauth-title" className="w-full max-w-md space-y-4 rounded-xl bg-card p-6 shadow-xl"><div><h2 id="reauth-title" className="text-lg font-semibold">Sign in to save this bill</h2><p className="mt-1 text-sm text-muted-foreground">Your form is still filled in. After signing in, we’ll retry the save with the same request key.</p></div><form onSubmit={reauthenticateAndRetry} className="space-y-4"><label className="grid gap-2 text-sm font-medium">Email<input autoFocus required type="email" autoComplete="username" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} className={inputClass} /></label><label className="grid gap-2 text-sm font-medium">Password<input required type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} className={inputClass} /></label>{reauthError && <p role="alert" className="text-sm text-destructive">{reauthError}</p>}<div className="flex justify-end gap-3"><button type="button" onClick={() => setReauthOpen(false)} className="h-10 rounded-lg border px-4 text-sm">Keep editing</button><button type="submit" className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Sign in and retry</button></div></form></section></div>}
  </main>;
}

const inputClass = "h-10 w-full rounded-lg border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";
function Field({id,label,error,children}:{id:string;label:string;error?:string;children:React.ReactNode}) { const control=cloneElement(children as React.ReactElement<Record<string, unknown>>, { "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined }); return <div className="min-w-0 space-y-2"><label htmlFor={id} className="block text-sm font-medium text-muted-foreground">{label}</label>{control}{error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}</div>; }
function AmountField({id,label,name,register,error}:{id:string;label:string;name:"items.frame"|"items.glass"|"items.others"|"advance.amount";register:ReturnType<typeof useForm<FormInput>>["register"];error?:string}) { const field=register(name); return <Field id={id} label={label} error={error}><input {...field} id={id} inputMode="decimal" onKeyDown={(event)=>{if(event.key==="Enter")event.preventDefault();}} onBlur={(event)=>{field.onBlur(event);const raw=event.currentTarget.value.replace(/,/g,"");if(/^\d+(?:\.\d{1,2})?$/.test(raw)){const normalized=new Decimal(raw).toFixed(2);field.onChange({target:{name:field.name,value:normalized},type:"change"});}}} className={inputClass} /></Field>; }
function SummaryRow({label,value,prominent=false}:{label:string;value:string;prominent?:boolean}) { return <div className="flex items-center justify-between gap-3"><span className="text-sm text-muted-foreground">{label}</span><span className={prominent?"text-2xl font-medium":"text-sm font-medium"}>{value}</span></div>; }
