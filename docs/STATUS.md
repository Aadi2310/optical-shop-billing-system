# Implementation status

## Milestones

- **M0 — Scaffold and theme: complete.** Next.js 15, React 19, strict TypeScript, Tailwind v4, base-ui shadcn configuration, neutral light/dark tokens and the supplied chart component are in place. The original pasted file combined the component with a self-importing demo, so the component portion is retained verbatim in `components/ui/shadcn-studio-chart-component-01.tsx` and the app uses its typed adapter. The dashboard remains theme-aware.
- **M1 — Database, authentication and seed: complete.** PostgreSQL 16 migrations, first-owner/shop-settings seed, Argon2id/JWT sessions, login/logout, throttling and lockout, token-version invalidation, password changes, and owner staff-account management are implemented. User creation/update writes audit records; deactivation and password reset revoke sessions; the final active owner cannot be demoted or deactivated.
- **M2 — Shop settings: complete.** Owners can edit shop identity, bill prefix, footer/terms and ordered lens options; staff are read-only. Validation limits and settings audit snapshots are enforced.
- **M3 — Customers: complete.** Search, normalized mobile lookup, customer profiles, purchase/prescription history, active-bill spend and owner-only customer edits are implemented.
- **M4 — Create bill: complete.** The responsive New Bill form supports live Decimal totals, optional prescriptions with decimal SPH/CYL/AXIS, customer lookup and prescription copy, settings-backed lens choices, unsaved-change protection and idempotent saving. Bill numbers use a transactional Asia/Kolkata financial-year sequence; bill, items, prescription, advance, shop snapshot and audit entry are created atomically.
- **M5 — Bills list and view: complete.** Search, inclusive date range, status/payment filters, sorting and pagination are implemented. Bill detail includes payments, prescription and the shared print preview. Server-side permissions are tested.
- **M6 — Print layout: complete.** `PrintBill` is shared by the preview, print route and PDF route. Its black-and-white A4 layout is calibrated against the supplied photo; the owner-approved baseline and overlay are recorded in `docs/PRINT_LAYOUT.md`. Noto Sans and Noto Sans Devanagari regular/bold font files are bundled with their OFL notice.
- **M7 — PDF and print: complete.** A bill-scoped signed print token, bounded Chromium PDF rendering, print route, downloadable A4 PDF, blocked-popup fallback, one-page maximum-length check and Devanagari rendering are implemented.
- **M8 — Payments: complete.** Staff/owners can add balance payments; owners can void with a reason. Bill-row locking prevents concurrent overpayment; payment actions are audited.
- **M9 — Edit, cancel and audit: complete.** Owner edits use revision checks and field-level audit diffs. Cancellation is irreversible, keeps payment records and adds the required print overlay. Global and bill audit views are available.
- **M10 — Dashboard: complete.** Live, no-store Asia/Kolkata monthly metrics exclude cancelled bills and handle empty/zero cases through the supplied chart component.
- **M11 — Hardening and deployment: complete.** The app shell provides authenticated navigation, theme toggle and logout; owner-only links remain backed by server authorization. CSP nonce and security headers, production HSTS, `/healthz`, database-backed `/readyz`, structured Pino error logs that omit customer data, multi-stage Docker/Compose, migrations/seed startup, encrypted backup and restore instructions, coverage/accessibility CI and deployment documentation are present.

## Current verification

- Clean test database accepted both migrations and the idempotent seed.
- `npm run typecheck` and `npm run lint` pass.
- Latest coverage suite: 38 passed, 1 environment-dependent accessibility test skipped; selected backend line coverage 91.88% overall, 92.85% for `lib/`, and API handler groups meet the 90% gate.
- PDF integration test passes with the bundled Noto fonts, including one-page maximum-length output and Devanagari text.
- Accessibility and keyboard-only bill creation passed against the final production container, including the owner users page; the generic Vitest accessibility test is skipped because it has no browser URL configured.
- The final Docker image built as `optical-billing:m11`. `/readyz`, `/healthz`, CSP, HSTS, frame/MIME protection and both bundled Noto font routes returned successfully in the container.
