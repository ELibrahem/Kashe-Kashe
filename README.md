# Event Decoration Platform — Backend

NestJS (ESM) modular monolith with TypeORM and PostgreSQL. The database schema is
owned by versioned TypeORM migrations; `synchronize` is disabled.

## Requirements

- Node.js 22+ (developed on Node 26)
- PostgreSQL 18 (or any supported PostgreSQL version)
- A database named `event_decoration_platform` (see below)

## 1. Environment

Copy the example file and fill in real credentials:

```powershell
Copy-Item .env.example .env
```

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | HTTP port (default `3000`) |
| `DB_HOST` | PostgreSQL host |
| `DB_PORT` | PostgreSQL port (default `5432`) |
| `DB_USERNAME` | PostgreSQL user |
| `DB_PASSWORD` | PostgreSQL password |
| `DB_NAME` | Database name (`event_decoration_platform`) |
| `DB_SSL` | `true` for TLS connections, otherwise `false` |
| `JWT_ACCESS_SECRET` | Access-token signing secret (≥ 32 characters) |
| `JWT_ACCESS_TTL_SECONDS` | Access-token lifetime (default `900`) |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh-token lifetime (default `30`) |
| `OTP_TTL_SECONDS` | Verification-code lifetime (default `600`) |
| `OTP_RESEND_COOLDOWN_SECONDS` | Resend cooldown (default `60`) |
| `OTP_MAX_ATTEMPTS` | Attempts allowed per code (default `5`) |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_SECURE` | SMTP transport |
| `MAIL_USER` / `MAIL_PASSWORD` / `MAIL_FROM` | SMTP credentials and sender |
| `CORS_ORIGINS` | Comma-separated allowed browser origins |
| `REQUEST_BODY_LIMIT` | JSON body size limit (default `100kb`) |

Environment variables are validated at startup with Joi. The app refuses to boot
when a required database or JWT variable is missing. SMTP variables are required
in production; in development an unconfigured transport only disables email
delivery (registration returns `503 EMAIL_DELIVERY_FAILED`).

## 2. Database

### Local development cluster (this workspace)

This workspace uses a project-local PostgreSQL 18 cluster on port `5433`
(configured in `.env`). It is independent of the Windows `postgresql-x64-18`
service and stores its data in `.pgdata/` (git-ignored).

```powershell
$pg = 'C:\Program Files\PostgreSQL\18\bin'
$data = 'C:\project kshkaseh\backend\.pgdata'

# Start
& "$pg\pg_ctl.exe" start -D $data `
  -o "-p 5433 -c listen_addresses=127.0.0.1" `
  -l "$data\server.log" -w

# Stop
& "$pg\pg_ctl.exe" stop -D $data -m fast -w
```

The cluster starts manually; it does not run as a Windows service.

### Using another PostgreSQL server

Create the database once (run as a PostgreSQL superuser):

```sql
CREATE DATABASE event_decoration_platform;
```

Optionally create a dedicated application role:

```sql
CREATE ROLE event_app LOGIN PASSWORD 'replace_me';
GRANT ALL PRIVILEGES ON DATABASE event_decoration_platform TO event_app;
\c event_decoration_platform
GRANT ALL ON SCHEMA public TO event_app;
```

Then set `DB_USERNAME` / `DB_PASSWORD` in `.env` accordingly.

## 3. Migrations

Migrations run from the compiled `dist/` output, so build first.

```powershell
npm run build              # compile entities + data source
npm run migration:show     # list applied/pending migrations
npm run migration:run      # apply pending migrations
npm run migration:revert   # revert the last migration
```

Generate a new migration after changing entities:

```powershell
npm run migration:generate -- src/database/migrations/DescriptiveName
npm run build              # rebuild so the new migration is runnable
```

Never enable `synchronize`. Do not apply migrations automatically on application
boot.

## 4. Run

```powershell
npm run start:dev    # watch mode
npm run build
npm run start:prod   # node dist/main
```

The API base path is `/api/v1`.

### Authentication endpoints

| Method | Path | Auth |
|---|---|---|
| `POST` | `/auth/register` | public |
| `POST` | `/auth/login` | public |
| `POST` | `/auth/verify-email` | public |
| `POST` | `/auth/resend-verification` | public |
| `POST` | `/auth/refresh` | public (refresh token) |
| `POST` | `/auth/logout` | Bearer access token |

Registration creates an unverified `customer` and emails a 6-digit code. No
access or refresh token is issued until the address is verified. Access tokens
last 15 minutes; refresh tokens are opaque, stored only as SHA-256 digests, and
rotated on every refresh. Reusing a revoked refresh token revokes the whole
session family.

## 5. Quality checks

```powershell
npm run typecheck
npm run lint
npm test
```

## 6. Structure

```text
src/
  common/            # guards, filters, decorators, crypto helpers
  config/            # Joi env validation + typed config groups
  database/          # CLI DataSource + migrations
  modules/
    auth/            # register, login, verify, refresh, logout
    users/           # users, refresh_tokens, email_verification_codes
    products/        # products
    carts/           # carts, cart_items
    orders/          # orders, order_items
    payments/        # payments
    reviews/         # reviews
  core.module.ts     # ConfigModule + TypeORM connection + JWT
  app.module.ts      # feature module composition + global guards
  configure-app.ts   # shared pipes, filters, middleware
  main.ts            # bootstrap only
```

Each table is owned by exactly one feature module.
