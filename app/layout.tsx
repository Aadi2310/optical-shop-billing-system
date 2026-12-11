import type { Metadata } from "next";
import { headers } from "next/headers";
import { QueryProvider } from "@/components/query-provider";
import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import "@/components/print/print.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Parigh Opticals Billing",
  description: "Billing workspace for Parigh Opticals",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider nonce={nonce}>
          <QueryProvider><AppShell>{children}</AppShell></QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
