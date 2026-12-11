"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { MoonIcon, SunIcon } from "lucide-react";
import { useState } from "react";

type CurrentUser = { id: string; name: string; email: string; role: "OWNER" | "STAFF" };
const links = [
  { href: "/", label: "Dashboard" },
  { href: "/bills/new", label: "New Bill" },
  { href: "/bills", label: "Bills" },
  { href: "/customers", label: "Customers" },
  { href: "/settings/shop", label: "Shop Settings" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const publicPage = path === "/login" || path === "/readyz" || path === "/healthz" || path.startsWith("/print/");
  const userQuery = useQuery({ queryKey: ["shell-user"], enabled: !publicPage, retry: false, queryFn: async () => {
    const response = await fetch("/api/v1/auth/me", { cache: "no-store" });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Your workspace could not be reached. Try again.");
    return (await response.json()).data.user as CurrentUser;
  } });

  if (publicPage) return <>{children}</>;
  if (userQuery.isLoading) return <main role="status" aria-label="Checking your session" className="grid min-h-screen place-items-center text-sm text-muted-foreground"><p>Loading your workspace…</p></main>;
  if (userQuery.isError) return <main className="grid min-h-screen place-items-center p-4"><section className="space-y-3 rounded-xl bg-card p-6 text-center ring-1 ring-foreground/10"><p role="alert" className="text-sm text-destructive">{userQuery.error.message}</p><button type="button" onClick={() => void userQuery.refetch()} className="rounded-lg border px-4 py-2 text-sm">Retry</button></section></main>;
  if (!userQuery.data) {
    if (typeof window !== "undefined" && path !== "/login") router.replace(`/login?next=${encodeURIComponent(path)}`);
    return <main role="status" className="grid min-h-screen place-items-center text-sm text-muted-foreground">Redirecting to sign in…</main>;
  }
  const user = userQuery.data;
  const visibleLinks = [...links, ...(user.role === "OWNER" ? [{ href: "/settings/users", label: "Users" }, { href: "/audit", label: "Audit" }] : [])];
  async function logout() {
    await fetch("/api/v1/auth/logout", { method: "POST", headers: { "X-Requested-With": "optical-web" } });
    await userQuery.refetch();
    router.replace("/login");
    router.refresh();
  }
  const nav = <nav aria-label="Main navigation" className="space-y-1">{visibleLinks.map((link) => <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)} aria-current={path === link.href || link.href !== "/" && path.startsWith(`${link.href}/`) ? "page" : undefined} className={`block rounded-lg px-3 py-2 text-sm font-medium ${path === link.href || link.href !== "/" && path.startsWith(`${link.href}/`) ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}>{link.label}</Link>)}</nav>;
  return <div className="min-h-screen lg:flex">
    <aside className="hidden w-64 shrink-0 border-r border-border bg-card p-4 lg:block"><Link href="/" className="mb-7 block px-3 text-base font-semibold">Parigh Opticals</Link>{nav}</aside>
    <div className="min-w-0 flex-1">
      <header className="flex h-14 items-center justify-between border-b border-border bg-card px-4 sm:px-6"><div className="flex items-center gap-3"><button type="button" className="rounded-lg border px-3 py-2 text-sm lg:hidden" aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={() => setMenuOpen((value) => !value)}>Menu</button><Link href="/" className="font-semibold lg:hidden">Parigh Opticals</Link><span className="hidden text-sm text-muted-foreground sm:inline">{user.name} · {user.role === "OWNER" ? "Owner" : "Staff"}</span></div><div className="flex items-center gap-2 sm:gap-3"><span className="hidden text-sm text-muted-foreground md:inline">{user.email}</span><button type="button" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`} className="inline-flex size-10 items-center justify-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2">{resolvedTheme === "dark" ? <SunIcon aria-hidden="true" className="size-4" /> : <MoonIcon aria-hidden="true" className="size-4" />}</button><button type="button" onClick={() => void logout()} className="rounded-lg border px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2">Log out</button></div></header>
      {menuOpen && <div id="mobile-nav" className="border-b border-border bg-card p-4 lg:hidden">{nav}</div>}
      {children}
    </div>
  </div>;
}
