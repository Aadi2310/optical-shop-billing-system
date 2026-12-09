# Implementation status

## Existing repository

The workspace initially contained only the Part 1 technical specification PDF. No application, database schema, or supplied dashboard component was present. The user has now supplied the physical bill reference photo at `docs/reference/parigh-bill.jpg`.

## Proposed and started

- M0 scaffold: Next.js 15, React 19, strict TypeScript, Tailwind CSS v4, neutral light/dark tokens, shadcn base-ui configuration, and the specified application dependencies are declared.
- The supplied chart component is copied to `components/ui/shadcn-studio-chart-component-01.tsx` without its appended demo block; a temporary sample overview page and theme toggle are in place.
- The physical bill reference photo is stored at the required reference path and has been opened for inspection.
- Documentation records this greenfield starting point and the supplied/missing assets.

## Milestone status

M0 scaffold and theme is complete: the supplied component is rendered on the temporary preview page with sample data in both light and dark themes; the page follows the neutral token system, and the shadcn base-ui configuration and required dependencies are present. TypeScript typechecking passes. The project targets Node 22 as specified; this host only provides Node 24, which was used for the preview. Npm uses a workspace-local cache because its default cache path is unavailable in this environment.

M1 database, auth, and seed is complete. The Prisma schema validates, a clean PostgreSQL 16 database accepted the initial migration, and the seed created the first owner and shop settings. JWT session handlers, Argon2id password handling, login throttling, lockout, password-change token invalidation, and the login screen are implemented. Its five integration checks pass.

M2 shop settings is complete. Owners can edit shop details, bill prefix, footer and terms text, and ordered lens options at `/settings/shop`. Staff can view but cannot change them; the API enforces this and writes a settings audit snapshot for each update. Its three integration checks pass, including validation limits.

M3 customer management is complete. Authenticated APIs support paginated search by name/mobile prefix, normalized exact mobile lookup with bill summary and latest prescription, customer profile with active-bill spend, paginated bill and prescription history, and owner-only name/mobile edits. `/customers` and `/customers/[id]` provide the list and profile screens; New Bill links into them. Mobile normalization and permission/duplicate-mobile cases are covered.

M4 bill creation is complete. `/bills/new` is linked from the dashboard and customer pages and includes customer lookup, editable prescription copy, lens choices from settings, item/payment inputs, live Decimal totals, axis validation/auto-clear, unsaved-change protection, and a responsive summary. After saving, it opens `/bills/[id]`, which shows the issued number, customer, prescription, item amounts, advance and balance. `POST /api/v1/bills` normalizes and validates input, then transactionally upserts customer, resolves lens settings, allocates an Asia/Kolkata financial-year sequence, snapshots shop settings, stores three bill items, optional prescription and advance payment, idempotency key, and audit row. Duplicate retries return the original bill; concurrent numbering is unique and gap-free. Six bill-creation integration checks and seven domain-rule checks pass.
