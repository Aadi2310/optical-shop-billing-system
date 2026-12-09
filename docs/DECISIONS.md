# Decisions

- The repository was empty, so the project starts as a Next.js 15 App Router application with strict TypeScript and Tailwind CSS v4 as specified.
- The supplied dashboard component and physical bill reference image are stored at their specified repository paths; no substitute design or print geometry is used.
- Shop mobile numbers use the same normalized 10-digit format as customer numbers, and settings require at least one shop mobile; the specification gives the shop number list no explicit limit.
- Shop address remains free text because the specification sets no address-length limit. Lens option codes are stable uppercase identifiers generated when options are added; labels remain editable.
- Dependency versions use compatible release ranges where the specification does not pin a version; the lockfile will record exact versions when dependencies can be installed.
- Customer mobile search only treats an all-numeric/space/hyphen query as a mobile prefix; name search remains literal and case-insensitive. Customer count includes all bills, while total spent sums ACTIVE bills only.
- New bills snapshot customer name/mobile and shop details; customer names are refreshed on mobile match, while older bill and prescription names stay with their original bill. Idempotency locks serialize same-key retries within PostgreSQL transactions.
- Initial shop settings seed the note and five delivery/payment terms transcribed from the supplied Parigh Opticals bill photo; owners can edit them through shop settings and each bill retains its settings snapshot.