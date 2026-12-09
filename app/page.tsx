"use client";

import { useTheme } from "next-themes";
import {
  ClockIcon,
  IndianRupeeIcon,
  ReceiptIcon,
  UsersIcon,
  WalletIcon,
  UserPlusIcon,
  MoonIcon,
  SunIcon,
} from "lucide-react";
import { OverviewCard } from "@/components/dashboard/overview-card";
import Link from "next/link";
import type { CohortIndicator, RevenueSlice, SalesMetric } from "@/components/ui/shadcn-studio-chart-component-01";

const metrics: SalesMetric[] = [
  { icon: IndianRupeeIcon, title: "Sales this month", value: "₹1.25L" },
  { icon: ReceiptIcon, title: "Bills this month", value: "42" },
  { icon: WalletIcon, title: "Pending balance", value: "₹14,500" },
  { icon: UsersIcon, title: "Customers", value: "320" },
];

const revenueSlices: RevenueSlice[] = [
  { id: "frame", label: "Frame", value: 52300, strength: 100 },
  { id: "glass", label: "Glass", value: 49100, strength: 60 },
  { id: "others", label: "Others", value: 23500, strength: 20 },
];

const cohortIndicators: CohortIndicator[] = [
  { icon: ClockIcon, label: "Pending balances: 8" },
  { icon: UserPlusIcon, label: "New customers this month: 12" },
];

export default function DashboardComponentPreview() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold">Dashboard component preview</h1>
          <p className="text-sm text-muted-foreground">Sample figures for light and dark theme review.</p>
        </div>
        <div className="flex items-center gap-2">        <Link href="/customers" className="inline-flex h-10 items-center rounded-lg border bg-card px-3 text-sm font-medium">Customers</Link>
        <Link href="/bills/new" className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">Create bill</Link>
        <button
          type="button"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          className="inline-flex h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
        >
          {isDark ? <SunIcon aria-hidden="true" className="size-4" /> : <MoonIcon aria-hidden="true" className="size-4" />}
          {isDark ? "Light theme" : "Dark theme"}
        </button>
        </div>
      </div>
      <OverviewCard
        title="Shop overview"
        company={{ name: "PARIGH OPTICALS", email: "Preview data" }}
        metrics={metrics}
        revenueTitle="Revenue by item"
        revenueSlices={revenueSlices}
        revenueTotal="₹1.25L"
        revenueTotalLabel="Total sales"
        planCompletedLabel="Amount collected"
        planCompleted={76}
        salesPlanTitle="Fully paid"
        salesPlanPercentage={81}
        salesPlanCaption="Bills with no balance due"
        cohortTitle="Shop activity indicators"
        cohortDescription="42 bills were created this month and 8 are waiting for the balance payment."
        cohortIndicators={cohortIndicators}
      />
    </main>
  );
}

