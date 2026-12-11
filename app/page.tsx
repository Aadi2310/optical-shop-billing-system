"use client";

import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { ClockIcon, IndianRupeeIcon, ReceiptIcon, UsersIcon, WalletIcon, UserPlusIcon, MoonIcon, SunIcon } from "lucide-react";
import { OverviewCard } from "@/components/dashboard/overview-card";
import Link from "next/link";
import type { CohortIndicator, RevenueSlice, SalesMetric } from "@/components/ui/shadcn-studio-chart-component-01";

type Dashboard = {
  month: string;
  company: { name: string; email: string };
  sales: string;
  collected: string;
  pending_balance: string;
  bill_count: number;
  customer_count: number;
  new_customer_count: number;
  pending_bill_count: number;
  fully_paid_percent: number;
  collected_percent: number;
  revenue_slices: RevenueSlice[];
};

const compactCurrency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });
const money = (value: string) => Number(value).toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function DashboardPage() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const userQuery = useQuery({ queryKey: ["me"], queryFn: async () => { const response = await fetch("/api/v1/auth/me", { cache: "no-store" }); if (!response.ok) return null; const body = await response.json(); return body.data.user as { role: string }; } });
  const overview = useQuery({ queryKey: ["dashboard", "overview"], queryFn: async (): Promise<Dashboard> => { const response = await fetch("/api/v1/dashboard/overview", { cache: "no-store" }); const body = await response.json(); if (!response.ok) throw new Error(body.error?.message ?? "Dashboard data could not be loaded."); return body.data; }, refetchInterval: 60_000 });

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-lg font-semibold">Dashboard</h1><p className="text-sm text-muted-foreground">Shop overview and this month’s activity</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/bills" className="inline-flex h-10 items-center rounded-lg border bg-card px-3 text-sm font-medium">Bills</Link>
          <Link href="/customers" className="inline-flex h-10 items-center rounded-lg border bg-card px-3 text-sm font-medium">Customers</Link>
          {userQuery.data?.role === "OWNER" && <Link href="/audit" className="inline-flex h-10 items-center rounded-lg border bg-card px-3 text-sm font-medium">Audit log</Link>}
          <Link href="/bills/new" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link>
          <button type="button" onClick={() => setTheme(isDark ? "light" : "dark")} className="inline-flex h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2" aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}>
            {isDark ? <SunIcon aria-hidden="true" className="size-4" /> : <MoonIcon aria-hidden="true" className="size-4" />}{isDark ? "Light theme" : "Dark theme"}
          </button>
        </div>
      </div>
      {overview.isLoading ? <div role="status" aria-label="Loading shop overview" className="rounded-xl bg-card p-6 ring-1 ring-foreground/10"><div className="grid gap-6 lg:grid-cols-5"><div className="space-y-6 lg:col-span-3"><div className="h-6 w-40 animate-pulse rounded bg-muted"/><div className="h-12 w-64 animate-pulse rounded bg-muted"/><div className="grid gap-4 sm:grid-cols-2">{[1,2,3,4].map((item)=><div key={item} className="h-20 animate-pulse rounded-xl bg-muted"/> )}</div></div><div className="h-64 animate-pulse rounded-xl bg-muted lg:col-span-2"/></div><div className="mt-6 h-48 animate-pulse rounded-xl bg-muted"/></div>
        : overview.isError ? <section className="rounded-xl bg-card p-8 text-center ring-1 ring-foreground/10"><p className="text-sm text-destructive">{overview.error.message}</p><button type="button" onClick={() => void overview.refetch()} className="mt-3 rounded-lg border px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2">Retry</button></section>
        : overview.data && (() => {
          const data = overview.data;
          const metrics: SalesMetric[] = [
            { icon: IndianRupeeIcon, title: "Sales this month", value: compactCurrency.format(Number(data.sales)) },
            { icon: ReceiptIcon, title: "Bills this month", value: String(data.bill_count) },
            { icon: WalletIcon, title: "Pending balance", value: compactCurrency.format(Number(data.pending_balance)) },
            { icon: UsersIcon, title: "Customers", value: data.customer_count.toLocaleString("en-IN") },
          ];
          const slices: RevenueSlice[] = data.sales === "0.00" ? [{ id: "empty", label: "No bills yet", value: 1, strength: 10 }] : data.revenue_slices;
          const indicators: CohortIndicator[] = [
            { icon: ClockIcon, label: `Pending balances: ${data.pending_bill_count}` },
            { icon: UserPlusIcon, label: `New customers this month: ${data.new_customer_count}` },
          ];
          return <OverviewCard className="w-full" title="Shop overview" company={data.company} metrics={metrics} revenueTitle="Revenue by item" revenueSlices={slices} revenueTotal={compactCurrency.format(Number(data.sales))} revenueTotalLabel="Total sales" planCompletedLabel="Amount collected" planCompleted={data.collected_percent} salesPlanTitle="Fully paid" salesPlanPercentage={data.fully_paid_percent} salesPlanCaption="Bills with no balance due" cohortTitle="Shop activity indicators" cohortDescription={`${data.bill_count} ${data.bill_count === 1 ? "bill was" : "bills were"} created this month and ${data.pending_bill_count} ${data.pending_bill_count === 1 ? "is" : "are"} waiting for the balance payment. Amount collected: ${money(data.collected)}.`} cohortIndicators={indicators}/>;
        })()}
    </main>
  );
}
