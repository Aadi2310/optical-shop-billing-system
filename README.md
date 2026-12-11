# Parigh Opticals Billing

Next.js 15 billing app for a single optical shop, backed by PostgreSQL 16 and Prisma. Production runtime targets Node.js 22 and Asia/Kolkata business dates.

## Run with Docker Compose

1. Copy `.env.example` to `.env` and set unique values for `POSTGRES_PASSWORD`, `JWT_SECRET` (at least 32 random bytes), `SEED_OWNER_EMAIL`, and `SEED_OWNER_PASSWORD` (at least 12 characters). Do not commit `.env`.
2. Start the application with `docker compose up --build -d`.
3. The web container waits for Postgres, runs `prisma migrate deploy`, runs the idempotent first-owner/settings seed, then starts Next.js on port 3000. Visit `http://localhost:${APP_PORT:-3000}`; the database has no published host port. Set `APP_PORT` if port 3000 is already in use.
4. Check readiness with `curl http://localhost:${APP_PORT:-3000}/readyz`. The first owner is seeded only when there are no users; later seed runs do not reset accounts or settings.
5. Sign in as the seeded owner, then open **Users** in the navigation to create staff accounts, reset passwords, or disable access. The `/healthz` endpoint is a public liveness check; `/readyz` also checks the database.

For production, put Caddy or another reverse proxy in front of `web`, terminate TLS there, and publish only the proxy’s HTTPS port. Set `PUBLIC_BASE_URL` to the public HTTPS origin. Keep the Postgres service on the private Compose network.

## Local development

Use Node.js 22 and a PostgreSQL 16 database. Set `DATABASE_URL`, `JWT_SECRET`, `PUBLIC_BASE_URL`, `INTERNAL_BASE_URL`, `SEED_OWNER_EMAIL`, and `SEED_OWNER_PASSWORD` in a local `.env`, then run:

```sh
npm ci
npx prisma migrate deploy
npm run db:seed
npm run dev
```

`npm run lint`, `npm run typecheck`, and `npm test` run static checks and Vitest. `npm run test:coverage` measures backend lines and gates the aggregate `lib/` and API handler groups at 90% and the selected backend overall at 70%. Integration tests require an isolated database whose URL contains `optical_billing_test`; they never run against the shop database. `npm run build` creates the production Next.js build.

## Encrypted nightly backups and restore test

Install Docker Compose, `age`, and `age-keygen` on the backup host. Mount durable encrypted backup storage at `BACKUP_DIR`, provide its age recipient key as `BACKUP_AGE_RECIPIENT`, and run `scripts/backup-db.sh` nightly from cron. The script streams a custom-format `pg_dump` from the private database container through age encryption and removes encrypted dumps older than 29 days. Keep the age private key separate from the backup storage and app host.

Example cron entry (replace the paths and recipient):

```cron
15 2 * * * cd /srv/optical-billing && BACKUP_DIR=/mnt/encrypted/optical-billing BACKUP_AGE_RECIPIENT=age1... bash scripts/backup-db.sh >> /var/log/optical-billing-backup.log 2>&1
```

At least quarterly, verify a backup on an isolated restore environment: decrypt one `.dump.age` file with the separately stored age private key, restore it into a fresh disposable PostgreSQL 16 database with `pg_restore --clean --if-exists --no-owner`, apply `npx prisma migrate deploy`, and verify the owner, shop settings, bills, payments, prescriptions and audit rows. Never restore over production as a test. Record the backup timestamp, restore duration, and row-count checks.

## Security and operations

Sessions use an eight-hour HttpOnly, Secure, SameSite=Lax cookie. Middleware applies a per-request script nonce CSP, clickjacking and MIME protections, a same-origin referrer policy, and production HSTS. `JWT_SECRET` must be unique, random, and at least 32 bytes. Structured Pino logs include request IDs and error codes but omit customer mobile numbers, prescriptions, and credentials. The app is designed for one web instance because login throttling and the PDF browser pool are in memory.
