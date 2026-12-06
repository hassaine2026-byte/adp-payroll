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

- **Dashboard** — open batch, totals, recent imports, an outage switch
  ("Simulate ADP outage") that makes the import endpoint answer 500, and a
  bulk-import rate limit switch that makes a second bulk import within 30
  seconds answer 429.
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
Webb, A-1003 Priya Nair, A-1004 Tom Alvarez, A-1005 Lena Fischer), each with a
work assignment ID (WA-1001 to WA-1005) and a position ID (PF-1001 to PF-1005),
and 6 reference paycodes. Batches, timecards, import logs, and approvals start empty.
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
| POST | `/oauth/token` | Simulated OAuth2 client credentials grant (see below). |
| GET | `/api/employees` | List all employees. |
| POST | `/api/employees` | Add an employee. |
| GET | `/api/employees/:associateId` | One employee (404 when unknown). |
| GET | `/api/paycodes` | Paycode list. |
| GET | `/api/codelists` | Pay cycles, earnings (paycodes), and pay rates. |
| GET | `/api/timecards?associateId=A-1001&period=2026-11-30..2026-12-13` | Timecard, totals, gross pay, approval state. |
| PUT | `/api/timecards` | Edit one entry's punches (`sourceRef`, `startTime`, `endTime`, `mealHours`, `paycode`); hours recompute. |
| POST | `/api/timecards/approve` | Approve a timecard for a period. |
| POST | `/api/timecards/unapprove` | Remove an approval. |
| GET | `/api/batches` | List batches. |
| POST | `/api/batches` | Create (or return) the open batch for a pay period. |
| GET | `/api/batches/:id` | One batch with every line and totals (404 when unknown). |
| POST | `/payroll/v1/time-entries` | **Main import endpoint** (see below). Also mounted at `/api/payroll/v1/time-entries`. |
| GET | `/payroll/v1/time-entries/status/:resourceSetID` | Poll an async import (see below). Also mounted at `/api/payroll/v1/time-entries/status/:resourceSetID`. |
| DELETE | `/payroll/v1/time-entries/:sourceRef` | Delete one imported line (200 with the deleted line, 404 when unknown). Also mounted at `/api/payroll/v1/time-entries/:sourceRef`. |
| GET | `/api/imports` | Import log, newest first. |
| GET/POST | `/api/settings` | Settings, including the outage switch (`{ "outage": true }`) and the bulk-import rate limit (`{ "rateLimitEnabled": true }`). |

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
      "hours": 8,
      "workAssignmentId": "WA-1001",
      "department": "Implementation",
      "costCenter": "CC-100"
    }
  ]
}
```

`workAssignmentId`, `department`, and `costCenter` are optional per line.
When `workAssignmentId` is present it must match the employee; when it is
absent the check is skipped. `department` and `costCenter` are the labor
allocation for the line: where the hours are charged. They are stored on the
line and shown on the batch detail page and the timecard.

Status codes:

- **200** — every line was a change or a removal (no new lines).
- **201** — every line accepted.
- **207** — partial: some lines accepted, some rejected. The response lists a
  per-line result (`sourceRef`, `status`, `error`) for every line.
- **400** — validation failed: unknown associate ID, unknown paycode, hours
  not in (0, 24], workDate outside the batch period, or end time not after
  start time.
- **404** — batch or employee not found, or a change/remove for an unknown
  `sourceRef` (per line).
- **409** — closed batch, or a duplicate `sourceRef`. A duplicate is treated
  as already done and adds no hours.
- **429** — the bulk-import rate limit is on and another bulk import arrived
  within 30 seconds of the previous one. The `Retry-After` header tells how
  many seconds to wait.
- **500** — the outage switch is on.

Duplicate protection: `sourceRef` is unique. Sending the same delivery twice
returns 409 per line and never double-adds hours.

### Change codes — add, change, remove

Each entry may carry `changeCode` (default `"add"`), the same idea as real
ADP's `_changeCode`:

- `"add"` — create a new line. An existing `sourceRef` returns 409.
- `"change"` — replace the line with the same `sourceRef` in place. The
  full corrected line is sent; the old line is not kept as a second payable
  line, and the change is recorded in the line's `corrections` history.
  An unknown `sourceRef` returns 404 per line.
- `"remove"` — delete the line with that `sourceRef`. An unknown `sourceRef`
  returns 404 per line.

A change or remove must stay in the original batch: a line from another pay
period returns 409 per line.

### Auto-Change delete — 0 hours removes the line

Like real ADP's Transaction ID Auto-Change, sending an existing `sourceRef`
with `hours: 0` deletes that line, even without `changeCode`. A 0-hour line
for an unknown `sourceRef` is rejected with 400, because hours must be above
0 for a new line.

### Async import — `Prefer: respond-async`

Send the import with the header `Prefer: respond-async` to get **202
Accepted** instead of waiting for the result:

```
POST /payroll/v1/time-entries
Prefer: respond-async
→ 202 { "resourceSetID": "RS-...", "status": "processing",
        "location": "/payroll/v1/time-entries/status/RS-..." }
  Headers: Location: /payroll/v1/time-entries/status/RS-..., Retry-After: 2
```

Then poll the status endpoint:

```
GET /payroll/v1/time-entries/status/RS-...
→ 200 { "resourceSetID": "RS-...", "status": "completed",
        "batchId": "B-2026-11-30", "accepted": 1, "rejected": 0, "results": [...] }
```

The import runs on the first poll. Without the `Prefer` header the import
answers synchronously, exactly as before (201/207/200).

### Deleting a line

`DELETE /payroll/v1/time-entries/:sourceRef` removes one imported line. It
returns 200 with the deleted line, 404 when the `sourceRef` is unknown, and
409 when the original batch is closed. The deletion is logged in the import
log and resets the timecard approval, like a correction.

## OAuth2 client credentials (simulated)

`POST /oauth/token` trades a client ID and secret for a bearer token, in the
shape of real ADP OAuth2. The token is the same HMAC-signed 1-hour bearer
token the username/password login issues, and every API route accepts it the
same way. This is a simulated flow, not real ADP OAuth2. The
username/password login (`payroll` / `adp123`) is unchanged.

```
POST /oauth/token
Content-Type: application/json
{ "grant_type": "client_credentials",
  "client_id": "adp-practice-client",
  "client_secret": "adp-practice-secret" }
→ { "access_token": "...", "token_type": "Bearer", "expires_in": 3600 }
```

A form-encoded body (`application/x-www-form-urlencoded`) is accepted too.
Wrong credentials return 401 `{ "error": "invalid_client" }`; any other
`grant_type` returns 400 `{ "error": "unsupported_grant_type" }`.

## Code lists

`GET /api/codelists` returns the reference lists an integration reads before
it sends hours, instead of guessing a code: `payCycles` (Weekly, Bi-weekly,
Semi-monthly, Monthly), `earnings` (the paycode list with multipliers), and
`payRates` (each employee's hourly rate).

## Bulk-import rate limit

Real ADP asks senders to wait between bulk uploads. This app has the same
throttle behind a switch, off by default: turn it on from the dashboard
("Bulk import rate limit") or `POST /api/settings { "rateLimitEnabled": true }`.
While it is on, a second bulk import within 30 seconds of the previous one
returns **429** with a `Retry-After` header (seconds to wait) and a
`retryAfter` field in the body. The first import after the window passes
goes through. The limit never applies while the switch is off, so normal
testing and middleware re-sends are never blocked by surprise.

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
lib/oauth.ts          Simulated OAuth2 client credentials grant
lib/correctEntry.ts   Line corrections (PUT/PATCH), deletes, and content comparison
lib/importEntries.ts  Import endpoint logic: validation, change codes,
                      async jobs, and the bulk-import rate limit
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
