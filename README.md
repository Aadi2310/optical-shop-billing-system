# Parigh Opticals Billing

Next.js 15 billing app for a single optical shop, backed by PostgreSQL 16 and Prisma. Production runtime targets Node.js 22 and Asia/Kolkata business dates.

## Run with Docker Compose

1. Copy `.env.example` to `.env` and set unique values for `POSTGRES_PASSWORD`, `JWT_SECRET` (at least 32 random bytes), `SEED_OWNER_EMAIL`, and `SEED_OWNER_PASSWORD` (at least 12 characters). Do not commit `.env`.
2. Start the application with `docker compose up --build -d`.
3. The web container waits for Postgres, runs `prisma migrate deploy`, runs the idempotent first-owner/settings seed, then starts Next.js on port 3000. Visit `http://localhost:${APP_PORT:-3000}`; PostgreSQL is published only on `127.0.0.1:5432`, not on the network. Set `APP_PORT` if port 3000 is already in use.
4. Check readiness with `curl http://localhost:${APP_PORT:-3000}/readyz`. The first owner is seeded only when there are no users; later seed runs do not reset accounts or settings.
5. Sign in as the seeded owner, then open **Users** in the navigation to create staff accounts, reset passwords, or disable access. The `/healthz` endpoint is a public liveness check; `/readyz` also checks the database.

For production, put Caddy or another reverse proxy on the host in front of `web`, terminate TLS there, and publish only the proxy’s HTTPS port. Both app and PostgreSQL ports bind to loopback so they are not exposed directly on the LAN. Set `PUBLIC_BASE_URL` to the public HTTPS origin. Keep the Postgres service on the private Compose network.

## Local development

Use Node.js 22 and a PostgreSQL 16 database. Set `DATABASE_URL`, `JWT_SECRET`, `PUBLIC_BASE_URL`, `INTERNAL_BASE_URL`, `SEED_OWNER_EMAIL`, and `SEED_OWNER_PASSWORD` in a local `.env`, then run:

```sh
npm ci
npx prisma migrate deploy
npm run db:seed
npm run dev
```

`npm run lint`, `npm run typecheck`, and `npm test` run static checks and Vitest. `npm run test:coverage` measures backend lines and gates the aggregate `lib/` and API handler groups at 90% and the selected backend overall at 70%. Integration tests require an isolated database whose URL contains `optical_billing_test`; they never run against the shop database. `npm run build` creates the production Next.js build.

## Per-device encrypted backups on Windows

Backups stay on the machine running this clone. They are written to the ignored `backups/` folder in the project by default and never enter Git. Install Docker Desktop and the official `age` command line tools on that device, copy `.env.example` to `.env`, and start the app normally. Then open PowerShell in the project directory and run:

```powershell
./scripts/setup-backups.ps1
```

The setup generates an age key for this device, stores its private key under `%LOCALAPPDATA%\ParighOpticals\age-identity.txt` with access restricted to the current Windows user, writes the public recipient and local backup folder to `.env`, and registers a daily 2:15 AM task for the current user. Keep a separate offline copy of the private key if you need to restore after this device is lost. A Git clone on another device does not contain this device's backup files or private key; run setup on each device that should keep its own backups.

The scheduled task runs `scripts/backup-db.ps1`. It dumps PostgreSQL to a temporary local file with a current-user-only ACL, encrypts the dump with age, atomically publishes the encrypted file, removes temporary plaintext after completion, and prunes encrypted backups older than 29 days. To run it manually, use `./scripts/backup-db.ps1`.

Verify a Windows backup without touching the shop database by running `./scripts/verify-backup-restore.ps1 -BackupFile <path-to-sql.age> -IdentityFile <path-to-age-identity.txt>`. The script decrypts into an ACL-restricted temporary folder, restores into a disposable PostgreSQL 16 container, checks customer, bill, payment, prescription, and audit table counts, then removes the temporary container and plaintext. Keep an offline copy of the private key and record the backup time and restore duration. Linux backups made by `scripts/backup-db.sh` use PostgreSQL custom format and can be restored with `pg_restore --clean --if-exists --no-owner` into a disposable database.

## Security and operations

Sessions use an eight-hour HttpOnly, Secure, SameSite=Lax cookie. Middleware applies a per-request script nonce CSP, clickjacking and MIME protections, a same-origin referrer policy, and production HSTS. `JWT_SECRET` must be unique, random, and at least 32 bytes. Structured Pino logs include request IDs and error codes but omit customer mobile numbers, prescriptions, and credentials. The app is designed for one web instance because login throttling and the PDF browser pool are in memory.
