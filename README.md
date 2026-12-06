# ADP Payroll — Time-to-Payroll Integration

The ADP Payroll side of a Deltek-to-ADP time-to-payroll REST API integration.
Deltek Timekeeping sends approved time entries; this app receives them, validates
them, and posts them into payroll batches. It is one of three apps in the
integration (Deltek Timekeeping, ADP Payroll, Integration Middleware), each
deployed as its own Vercel project.

This app proves API integration skills: designing the integration, bearer token
auth, paycode mapping, error handling with 400/500 status codes, and testing
with Postman.

## What it does

- **Dashboard** — open batch, totals, recent imports, and an outage switch
  ("Simulate ADP outage") that makes the import endpoint answer 500.
- **Employees** — associate ID, department, status, hourly pay rate; add employee form.
- **Timecards** — pick an employee and a pay period; punch-based grid (date, in,
  out, meal, paycode, hours, flag). In and out punches are editable directly on
  the timecard and hours recompute from them. REG / OT / PTO totals are shown
  separately and gross pay is computed (OT at 1.5x, PTO at the normal rate).
  Approve / Unapprove buttons.
- **Payroll Batches** — closed batch B-2026-24 (Nov 16–29, read-only, gross
  $14,619.00) and open batch B-2026-25 (Nov 30–Dec 13, starts empty). Open a
  batch to see every line and its totals.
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

Local development uses JSON files under `data/tables/` (gitignored). No Blob
token is needed locally.

### Seed / reset

The app ships with sample data: 5 employees (A-1001 Sarah Chen, A-1002 Marcus
Webb, A-1003 Priya Nair, A-1004 Tom Alvarez, A-1005 Lena Fischer), 6 paycodes,
closed batch B-2026-24 and open batch B-2026-25. Seeding is idempotent.

- `POST /api/seed` restores all tables to the sample data (no auth).
- The **Reset to sample data** button on the Dashboard does the same thing.

## API

Base URL: `http://localhost:3000` locally. All routes except login need
`Authorization: Bearer <token>` (401 otherwise). Sign in first:

```
POST /auth/login
{ "username": "payroll", "password": "adp123" }
→ { "token": "...", "expiresIn": 3600 }
```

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
| POST | `/api/seed` | Restore sample data (no auth). |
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

1. **Vercel Blob** when `BLOB_READ_WRITE_TOKEN` is set — one JSON file per
   table at `adp-payroll/tables/<name>.json`.
2. **Local JSON files** under `data/tables/` when the token is not set.

On Vercel (`VERCEL=1`) the Blob token is **required**; the app fails loudly at
startup if it is missing and never silently falls back to local files. A
Postgres backend can be added later behind the same interface.

Environment variables:

| Variable | Required | Notes |
| -------- | -------- | ----- |
| `BLOB_READ_WRITE_TOKEN` | On Vercel only | From the connected Blob store. |
| `ADP_SESSION_SECRET` | No | HMAC secret for bearer tokens (defaults to a sample value). |

## Deploy

Deployment is a two-step process because the Vercel project must exist first:

1. Create the empty project `adp-payroll` in the Vercel dashboard under Hass
   Team, and connect the Blob store so `BLOB_READ_WRITE_TOKEN` is set.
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
                      payroll/v1/time-entries, imports, seed, settings)
components/           Client components (timecard grid, outage switch, add employee, reset)
lib/db.ts             Data layer (Blob / local JSON behind readTable / writeTable)
lib/seed.ts           Sample data, seedAll(), and gross-pay math
lib/auth.ts           Bearer token signing and checking
lib/hours.ts          Hours rule and time parsing
deploy.sh             Deploy script (run after the Vercel project exists)
```
