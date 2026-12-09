"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useEffect } from "react";
import { Controller, useFieldArray, useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { shopSettingsSchema, type ShopSettingsInput } from "@/lib/schemas/shop-settings";

type SettingsDto = ShopSettingsInput & { updated_at: string };
type ApiError = { error?: { message?: string; details?: { fields?: Record<string, string> } } };
type ApiResult<T> = { data: T } & ApiError;

const emptySettings: ShopSettingsInput = {
  shop_name: "",
  address: "",
  mobile_numbers: [],
  phone: "",
  bill_prefix: "PO",
  footer_notes: "",
  terms_text: "",
  lens_options: [],
};

async function readJson<T>(response: Response) {
  const body = (await response.json()) as ApiResult<T>;
  if (!response.ok) throw body;
  return body.data;
}

export default function ShopSettingsPage() {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["shop-settings"],
    queryFn: async () => readJson<SettingsDto>(await fetch("/api/v1/settings/shop", { cache: "no-store" })),
  });
  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => readJson<{ user: { role: "OWNER" | "STAFF" } }>(await fetch("/api/v1/auth/me", { cache: "no-store" })),
  });
  const canEdit = meQuery.data?.user.role === "OWNER";
  const form = useForm<ShopSettingsInput>({
    resolver: zodResolver(shopSettingsSchema),
    defaultValues: emptySettings,
  });
  const { control, register, handleSubmit, reset, setError, formState: { errors, isDirty } } = form;
  const lensArray = useFieldArray({ control, name: "lens_options", keyName: "fieldId" });

  useEffect(() => {
    if (settingsQuery.data) reset(settingsQuery.data);
  }, [settingsQuery.data, reset]);

  const saveMutation = useMutation({
    mutationFn: async (values: ShopSettingsInput) => {
      const response = await fetch("/api/v1/settings/shop", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Requested-With": "optical-web" },
        body: JSON.stringify(values),
      });
      return readJson<SettingsDto>(response);
    },
    onSuccess: async (data) => {
      reset(data);
      await queryClient.invalidateQueries({ queryKey: ["shop-settings"] });
    },
    onError: (error: ApiError) => {
      const fields = error.error?.details?.fields;
      if (fields) {
        for (const [name, message] of Object.entries(fields)) {
          setError(name as FieldPath<ShopSettingsInput>, { type: "server", message });
        }
      }
    },
  });

  const retry = () => {
    void Promise.all([settingsQuery.refetch(), meQuery.refetch()]);
  };

  if (settingsQuery.isLoading || meQuery.isLoading) {
    return <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8"><div className="h-40 animate-pulse rounded-xl bg-muted" /></main>;
  }

  if (settingsQuery.isError || meQuery.isError || !settingsQuery.data || !meQuery.data) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="mb-6 text-lg font-semibold">Shop Settings</h1>
        <section className="rounded-xl bg-card p-6 ring-1 ring-foreground/10">
          <p className="mb-4 text-sm text-destructive">Unable to load shop settings.</p>
          <button type="button" onClick={retry} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Retry</button>
        </section>
      </main>
    );
  }

  const onSubmit = handleSubmit((values) => saveMutation.mutate(values));
  const serverMessage = saveMutation.isError ? saveMutation.error.error?.message ?? "Settings could not be saved." : null;
  const mobileNumberError = errors.mobile_numbers?.message ?? (Array.isArray(errors.mobile_numbers)
    ? errors.mobile_numbers.find(Boolean)?.message
    : undefined);

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold">Shop Settings</h1>
          <p className="text-sm text-muted-foreground">Shop details and the lens choices available when creating a bill.</p>
        </div>
        {canEdit && (
          <button type="submit" form="shop-settings-form" disabled={!isDirty || saveMutation.isPending} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
            <SaveIcon aria-hidden="true" className="size-4" />
            {saveMutation.isPending ? "Saving…" : "Save settings"}
          </button>
        )}
      </div>

      {!canEdit && <p className="mb-4 rounded-lg bg-muted p-3 text-sm text-muted-foreground">You can view shop settings. Only the owner can make changes.</p>}

      <form id="shop-settings-form" onSubmit={onSubmit} className="space-y-6">
        <fieldset disabled={!canEdit || saveMutation.isPending} className="space-y-6 disabled:opacity-90">
          <section className="space-y-4 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10">
            <h2 className="text-lg font-semibold">Shop details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="shop-name" label="Shop name" error={errors.shop_name?.message}>
                <input id="shop-name" aria-invalid={Boolean(errors.shop_name)} aria-describedby={errors.shop_name ? "shop-name-error" : undefined} className="h-10 w-full rounded-lg border bg-background px-3 text-sm" maxLength={80} {...register("shop_name")} />
              </Field>
              <Field id="shop-phone" label="Phone" error={errors.phone?.message}>
                <input id="shop-phone" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "shop-phone-error" : undefined} className="h-10 w-full rounded-lg border bg-background px-3 text-sm" maxLength={20} {...register("phone")} />
              </Field>
              <Field id="shop-address" label="Address" error={errors.address?.message}>
                <textarea id="shop-address" aria-invalid={Boolean(errors.address)} aria-describedby={errors.address ? "shop-address-error" : undefined} className="min-h-20 w-full rounded-lg border bg-background px-3 py-2 text-sm" {...register("address")} />
              </Field>
              <Field id="mobile-numbers" label="Mobile numbers (comma separated)" error={mobileNumberError}>
                <Controller
                  control={control}
                  name="mobile_numbers"
                  render={({ field }) => (
                    <input
                      id="mobile-numbers"
                      className="h-10 w-full rounded-lg border bg-background px-3 text-sm"
                      value={field.value.join(", ")}
                      onChange={(event) => field.onChange(event.target.value.split(",").map((value) => value.trim()).filter(Boolean))}
                      onBlur={field.onBlur}
                      ref={field.ref}
                      aria-invalid={Boolean(mobileNumberError)}
                      aria-describedby={mobileNumberError ? "mobile-numbers-error" : undefined}
                    />
                  )}
                />
              </Field>
              <Field id="bill-prefix" label="Bill prefix" error={errors.bill_prefix?.message}>
                <input id="bill-prefix" aria-invalid={Boolean(errors.bill_prefix)} aria-describedby={errors.bill_prefix ? "bill-prefix-error" : undefined} className="h-10 w-full rounded-lg border bg-background px-3 text-sm uppercase" maxLength={10} {...register("bill_prefix")} />
              </Field>
            </div>
          </section>

          <section className="space-y-4 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Lens options</h2>
                <p className="text-sm text-muted-foreground">Labels are printed on bills. Existing bills retain their saved lens label.</p>
              </div>
              {canEdit && <button type="button" onClick={() => lensArray.append({ code: `OPT_${crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`, label: "New option" })} disabled={lensArray.fields.length >= 12} className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium disabled:opacity-50"><PlusIcon aria-hidden="true" className="size-4" />Add option</button>}
            </div>
            {errors.lens_options?.root?.message && <p className="text-sm text-destructive">{errors.lens_options.root.message}</p>}
            <div className="space-y-3">
              {lensArray.fields.map((option, index) => (
                <div key={option.fieldId} className="flex items-start gap-2">
                  <Field id={`lens-option-${index}`} label={`Lens option ${index + 1}`} error={errors.lens_options?.[index]?.label?.message}>
                    <input id={`lens-option-${index}`} aria-invalid={Boolean(errors.lens_options?.[index]?.label)} aria-describedby={errors.lens_options?.[index]?.label ? `lens-option-${index}-error` : undefined} className="h-10 w-full rounded-lg border bg-background px-3 text-sm" maxLength={24} {...register(`lens_options.${index}.label`)} />
                  </Field>
                  {canEdit && <div className="flex gap-1 pt-7">
                    <button type="button" aria-label={`Move ${option.label} up`} onClick={() => lensArray.move(index, index - 1)} disabled={index === 0} className="rounded-lg border p-2 disabled:opacity-40"><ArrowUpIcon aria-hidden="true" className="size-4" /></button>
                    <button type="button" aria-label={`Move ${option.label} down`} onClick={() => lensArray.move(index, index + 1)} disabled={index === lensArray.fields.length - 1} className="rounded-lg border p-2 disabled:opacity-40"><ArrowDownIcon aria-hidden="true" className="size-4" /></button>
                    <button type="button" aria-label={`Remove ${option.label}`} onClick={() => lensArray.remove(index)} disabled={lensArray.fields.length <= 1} className="rounded-lg border p-2 text-destructive disabled:opacity-40"><Trash2Icon aria-hidden="true" className="size-4" /></button>
                  </div>}
                </div>
              ))}
            </div>
            {errors.lens_options?.message && <p className="text-sm text-destructive">{errors.lens_options.message}</p>}
          </section>

          <section className="grid gap-6 rounded-xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:grid-cols-2">
            <Field id="footer-notes" label={`Footer notes (${form.watch("footer_notes").length}/200)`} error={errors.footer_notes?.message}>
              <textarea id="footer-notes" aria-invalid={Boolean(errors.footer_notes)} aria-describedby={errors.footer_notes ? "footer-notes-error" : undefined} className="min-h-28 w-full rounded-lg border bg-background px-3 py-2 text-sm" maxLength={200} {...register("footer_notes")} />
            </Field>
            <Field id="terms-text" label={`Terms and conditions (${form.watch("terms_text").length}/600)`} error={errors.terms_text?.message}>
              <textarea id="terms-text" aria-invalid={Boolean(errors.terms_text)} aria-describedby={errors.terms_text ? "terms-text-error" : undefined} className="min-h-28 w-full rounded-lg border bg-background px-3 py-2 text-sm" maxLength={600} {...register("terms_text")} />
            </Field>
          </section>
        </fieldset>

        {serverMessage && <p role="alert" className="text-sm text-destructive">{serverMessage}</p>}
        {saveMutation.isSuccess && <p role="status" className="text-sm text-muted-foreground">Settings saved.</p>}
      </form>
    </main>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-muted-foreground">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
