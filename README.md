# ADP Payroll — Time-to-Payroll Integration

The ADP Payroll side of a Deltek-to-ADP time-to-payroll REST API integration.
Deltek Timekeeping sends approved time entries; this app receives them, validates
them, and posts them into payroll batches. It is one of three apps in the
integration (Deltek Timekeeping, ADP Payroll, Integration Middleware), each
deployed as its own Vercel project.

This app is the receiving payroll system in an integration practice project.
The middleware authenticates, reads approved Deltek time, maps its paycodes to
ADP paycodes, and posts the resulting hours here. The browser session persists
until sign-out; API bearer tokens remain short-lived for Postman and services.

## What it does

- **Dashboard** — open batch, totals, recent imports, and an outage switch
  ("Simulate ADP outage") that makes the import endpoint answer 500.
- **Employees** — associate ID, department, status, hourly pay rate; add employee form.
- **Timecards** — pick an employee and a pay period; punch-based grid (date, in,
  out, meal, paycode, hours, flag). In and out punches are editable directly on
  the timecard and hours recompute from them. REG / OT / PTO totals are shown
  separately and gross pay is computed (OT at 1.5x, PTO at the normal rate).
  Approve / Unapprove buttons.
- **Payroll Batches** — starts empty. The middleware creates a batch for the
  pay period as approved Deltek hours arrive. Open a batch to see each imported
  line and its totals.
- **Import Log** — every delivery: when it arrived, lines, accepted, rejected,
  and the exact error for each rejected line.
- **Admin Paycodes** — REG, OT, VAC, SICK, HOL, TRVL with names.

## Hours rule

`hours = (end - start) - mealHours`, rounded to the nearest 0.25. Times are
24-hour HH:MM. Meal defaults to 0.5. End must be after start; hours must be
above 0 and at most 24.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Local development uses an in-memory practice store by default, even when the
repository is linked to Vercel. To use a Blob store locally, set an explicit
`BLOB_READ_WRITE_TOKEN` for a non-production store.

### Seed / reset

The app starts with 5 reference employees (A-1001 Sarah Chen, A-1002 Marcus
Webb, A-1003 Priya Nair, A-1004 Tom Alvarez, A-1005 Lena Fischer) and 6
reference paycodes. Batches, timecards, import logs, and approvals start empty.
The first valid delivery for a pay period creates its payroll batch.

## API

Base URL: `http://localhost:3000` locally. Browser API calls use an HttpOnly
session cookie created at login. API clients use `Authorization: Bearer <token>`.
Sign in first:

```
POST /auth/login
{ "username": "payroll", "password": "adp123" }
→ { "token": "...", "expiresIn": 3600 }
```

For a browser session, send `client: "browser"` in the login body. The
response sets a persistent, HttpOnly session cookie that is cleared by
`POST /auth/logout`. The JSON bearer token still expires after one hour and is
intended for Postman or a service integration, not browser session management.

| Method | Route | Description |
| ------ | ----- | ----------- |
| POST | `/auth/login` | Sample login, returns a bearer token (1 hour). |
| GET | `/api/employees` | List all employees. |
| POST | `/api/employees` | Add an employee. |
| GET | `/api/employees/:associateId` | One employee (404 when unknown). |
| GET | `/api/paycodes` | Paycode list. |
| GET | `/api/timecards?associateId=A-1001&period=2026-11-30..2026-12-13` | Timecard, totals, gross pay, approval state. |
| PUT | `/api/timecards` | Edit one entry's punches (`sourceRef`, `startTime`, `endTime`, `mealHours`, `paycode`); hours recompute. |
| POST | `/api/timecards/approve` | Approve a timecard for a period. |
| POST | `/api/timecards/unapprove` | Remove an approval. |
| GET | `/api/batches` | List batches. |
| POST | `/api/batches` | Create (or return) the open batch for a pay period. |
| GET | `/api/batches/:id` | One batch with every line and totals (404 when unknown). |
| POST | `/payroll/v1/time-entries` | **Main import endpoint** (see below). Also mounted at `/api/payroll/v1/time-entries`. |
| GET | `/api/imports` | Import log, newest first. |
| GET/POST | `/api/settings` | Settings, including the outage switch (`{ "outage": true }`). |

### Import endpoint — `POST /payroll/v1/time-entries`

```json
{
  "batch": { "payPeriodStart": "2026-11-30", "payPeriodEnd": "2026-12-13" },
  "entries": [
    {
      "sourceRef": "DEL-2026W49-L01",
      "associateId": "A-1001",
      "workDate": "2026-11-30",
      "startTime": "09:00",
      "endTime": "17:30",
      "mealHours": 0.5,
      "paycode": "REG",
      "hours": 8
    }
  ]
}
```

Status codes:

- **201** — every line accepted.
- **207** — partial: some lines accepted, some rejected. The response lists a
  per-line result (`sourceRef`, `status`, `error`) for every line.
- **400** — validation failed: unknown associate ID, unknown paycode, hours
  not in (0, 24], workDate outside the batch period, or end time not after
  start time.
- **404** — batch or employee not found.
- **409** — closed batch, or a duplicate `sourceRef`. A duplicate is treated
  as already done and adds no hours.
- **500** — the outage switch is on.

Duplicate protection: `sourceRef` is unique. Sending the same delivery twice
returns 409 per line and never double-adds hours.

## Data layer

`lib/db.ts` exposes one small interface, `readTable(name)` /
`writeTable(name, rows)`. All business code goes through it. Two backends sit
behind it:

1. **Vercel Blob** in Vercel deployments (connected-store OIDC) or with an
   explicit `BLOB_READ_WRITE_TOKEN` — one private JSON file per table at
   `adp-payroll/tables/<name>.json`.
2. **In-memory practice store** for local development by default.

Vercel's connected Blob store can authenticate with a rotating OIDC token, so
a static `BLOB_READ_WRITE_TOKEN` is not required when `BLOB_STORE_ID` and the
deployment's OIDC identity are available. Payroll tables are private and read
through the Blob SDK. A Postgres backend can be added later behind the same
interface.

Environment variables:

| Variable | Required | Notes |
| -------- | -------- | ----- |
| `BLOB_READ_WRITE_TOKEN` | Optional | Blob read/write token; Vercel OIDC is also supported. |
| `BLOB_STORE_ID` | On Vercel | ID of the connected Blob store. |
| `ADP_SESSION_SECRET` | On Vercel | Secret HMAC key for browser sessions and bearer tokens. Local practice has a development fallback. |

## Deploy

Deployment is a two-step process because the Vercel project must exist first:

1. Create the empty project `adp-payroll` in the Vercel dashboard under Hass
   Team, and connect the private Blob store so `BLOB_STORE_ID` is available.
2. From this folder, run:

```bash
./deploy.sh adp-payroll
```

`deploy.sh` takes the project name as its argument. It uploads the source
files (excluding `node_modules`, `.next`, `.git`, and `data/`) with the Vercel
`upload_file` tool, collecting each file's SHA1 and size, then creates a
production deployment with `create_deployment` (`target: production`,
`projectSettings: { framework: "nextjs" }`, files as `{file, sha, size}`),
under team `team_O5zTuRW8Nh16kZius23M6qhR`.

## Project layout

```
app/                  Pages (Dashboard, Employees, Timecards, Batches, Import Log, Paycodes, Sign in)
app/api/              API routes (auth, employees, paycodes, timecards, batches,
                      payroll/v1/time-entries, imports, settings)
components/           Client components (timecard grid, outage switch, add employee)
lib/db.ts             Data layer (private Blob / in-memory store behind readTable / writeTable)
lib/seed.ts           Reference employees/paycodes and gross-pay math
lib/auth.ts           API bearer tokens and persistent browser sessions
lib/hours.ts          Hours rule and time parsing
deploy.sh             Deploy script (run after the Vercel project exists)
```

## Production storage configuration

This project uses its own private Vercel Blob store: **deltek-adp-data (dedicated exclusively to ADP)**. Do not connect
other application projects to this store. Each app also prefixes its table
paths with `adp-payroll/tables/` as a second isolation boundary.

Vercel deployments always use persistent storage with the connected store's
`BLOB_STORE_ID` and OIDC identity (or an explicit `BLOB_READ_WRITE_TOKEN`).
Storage failures are reported instead of falling back to an empty memory store.
Private SDK reads bypass the cache; saves explicitly overwrite the table file.
Defaults are returned only for missing tables and never written during reads,
so a new server instance cannot overwrite a concurrent save. Local development
uses memory unless an explicit Blob read/write token is provided.

Table files use whole-table replacement. This practice project expects one
sync run at a time; concurrent writers need database transactions or ETag
conflict handling before this is used for production payroll.

## Corrections after approval

`GET /payroll/v1/time-entries/:sourceRef` reads the current imported line and
its batch. `PUT` on the same route replaces the existing line in place. It
requires `{ batch: { payPeriodStart, payPeriodEnd }, entry, expected }`, where
`expected` is the entry returned by GET. Authentication is the same bearer
token or browser session as other payroll endpoints. Both routes also have
`/api/payroll/v1/time-entries/:sourceRef` aliases.

Corrections require an open original batch, valid employee/paycode/date/hours,
and a matching previous value. Closed batches, moving to another batch, stale
previous values, and identical PUTs return 409. POST still returns 409 for every
existing sourceRef and never adds a second payable line. A successful correction
returns 200, resets affected payroll approvals, records before/after content in
the entry's `corrections` history, and appears as a correction in the import log.

Sequential delivery is required by this practice app's whole-table Blob store;
concurrent payroll writers require transactional storage before real use.

## Closing a payroll batch

Open a batch and choose **Close batch**, then confirm. A signed-in payroll user
can also call `POST /api/batches/:id/close` with a bearer token. The action is
idempotent. Closed batches reject new time imports, corrections, and timecard
edits with HTTP 409. Existing lines remain visible. For practice, create a batch
for a period with `POST /api/batches`, close it, then send an import for that
period to see the closed-batch response. The storage layer uses whole-table
writes, so batch closure and imports must be run sequentially in this demo.

### Adding another line for an employee

Use `POST /payroll/v1/time-entries` with a unique `sourceRef` for each new
line. The same employee, date, or paycode can appear on multiple distinct lines.
A reused sourceRef receives HTTP 409: `duplicate` means identical content,
`source_ref_in_use` means different content. To correct a line use the PUT
endpoint described below; to add hours use a new sourceRef. A closed batch
also returns 409 with an explanatory error.

### Partial correction (PATCH)

`PATCH /payroll/v1/time-entries/:sourceRef` updates only specified fields.
First GET the line; send the complete returned `entry` as `expected` and its
pay period as `batch`, along with the fields to change. Example:

```json
{
  "batch": { "payPeriodStart": "2026-11-30", "payPeriodEnd": "2026-12-13" },
  "expected": { "sourceRef": "L13", "associateId": "A-1002", "workDate": "2026-11-30", "startTime": "09:00", "endTime": "11:30", "mealHours": 0.5, "paycode": "OT", "hours": 2, "batchId": "B-2026-11-30" },
  "changes": { "paycode": "TRVL" }
}
```

PATCH uses the same validation, conflict checks, audit history and closed-batch
restriction as PUT. It returns 200 on change, 409 for identical content or a
stale prior value, and 400 for invalid changes. Source references and batch IDs
cannot be changed with PATCH.
