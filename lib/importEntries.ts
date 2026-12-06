// POST /payroll/v1/time-entries — the main import endpoint.
// Body: { batch: { payPeriodStart, payPeriodEnd }, entries: [
//   { sourceRef, associateId, workDate, startTime, endTime, mealHours,
//     paycode, hours, changeCode?, workAssignmentId?, department?, costCenter? } ] }
// changeCode (per line, default "add"): "add" creates a line, "change"
// replaces the line with the same sourceRef in place, "remove" deletes it.
// An "add" line with hours 0 for an existing sourceRef also deletes that
// line (real ADP Auto-Change behavior).
// Status codes:
//   200 — every line was a change or a removal (no new lines).
//   201 — every line accepted as new.
//   207 — partial: some lines accepted, some rejected (per-line results).
//   400 — validation failed: unknown associate ID, unknown paycode, hours
//         not in (0, 24], workDate outside the batch period, or end time
//         not after start time. (When every line fails validation.)
//   404 — batch not found for the period (only when no batch can be made),
//         or a change/remove for an unknown sourceRef (per line).
//   409 — closed batch, or a duplicate sourceRef (treated as already done,
//         hours are NOT added twice).
//   429 — the bulk-import rate limit is on and another bulk import arrived
//         within 30 seconds (Retry-After header tells how long to wait).
//   500 — the "Simulate ADP outage" switch is on.
// Async: send Prefer: respond-async to get 202 Accepted with a Location
// header; poll GET /payroll/v1/time-entries/status/{resourceSetID}.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import { parseTime } from "@/lib/hours";
import { sameEntry, entryContent } from "@/lib/correctEntry";
import {
  findBatchByPeriod,
  type Batch,
  type Employee,
  type ImportJob,
  type ImportRecord,
  type ImportResult,
  type Paycode,
  type Settings,
  type TimeEntry,
} from "@/lib/seed";

// Bulk-import throttle window, in seconds. Only enforced while the
// rateLimitEnabled setting is on (off by default).
export const RATE_LIMIT_WINDOW_SECONDS = 30;

type RawLine = Record<string, unknown>;

// Per-line validation, in a fixed order so the error is exact. Returns the
// error message, or null when the line is valid. hours must be above 0 here:
// a 0-hour line is handled before validation (it deletes the line).
function validateLine(
  raw: RawLine,
  payPeriodStart: string,
  payPeriodEnd: string,
  employees: Employee[],
  paycodes: Paycode[]
): string | null {
  if (typeof raw?.sourceRef !== "string" || !raw.sourceRef.trim()) return "sourceRef is required.";
  if (!raw.associateId) return "associateId is required.";
  const employee = employees.find((e) => e.associateId === raw.associateId);
  if (!employee) return `Unknown associate ID: ${raw.associateId}.`;
  if (raw.workAssignmentId !== undefined && raw.workAssignmentId !== null) {
    if (employee.workAssignmentId && raw.workAssignmentId !== employee.workAssignmentId) {
      return `workAssignmentId ${raw.workAssignmentId} does not match employee ${raw.associateId}.`;
    }
  }
  if (!raw.paycode) return "paycode is required.";
  if (!paycodes.some((p) => p.code === raw.paycode)) return `Unknown paycode: ${raw.paycode}.`;
  if (!raw.workDate) return "workDate is required.";
  if (raw.workDate < payPeriodStart || raw.workDate > payPeriodEnd) {
    return `workDate ${raw.workDate} is outside the batch period ${payPeriodStart} to ${payPeriodEnd}.`;
  }
  if (typeof raw.hours !== "number" || raw.hours <= 0 || raw.hours > 24) {
    return `hours must be above 0 and at most 24 (got ${raw.hours}).`;
  }
  if (raw.startTime && raw.endTime) {
    const s = parseTime(raw.startTime as string);
    const e = parseTime(raw.endTime as string);
    if (s === null || e === null) {
      return "startTime and endTime must be HH:MM (24-hour).";
    }
    if (e <= s) return "endTime must be after startTime.";
  }
  if (raw.department !== undefined && raw.department !== null && typeof raw.department !== "string") {
    return "department must be a string.";
  }
  if (raw.costCenter !== undefined && raw.costCenter !== null && typeof raw.costCenter !== "string") {
    return "costCenter must be a string.";
  }
  return null;
}

function toEntry(raw: RawLine, batchId: string): TimeEntry {
  return {
    sourceRef: raw.sourceRef as string,
    associateId: raw.associateId as string,
    workDate: raw.workDate as string,
    startTime: (raw.startTime as string | null) ?? null,
    endTime: (raw.endTime as string | null) ?? null,
    mealHours: typeof raw.mealHours === "number" ? raw.mealHours : 0.5,
    paycode: raw.paycode as string,
    hours: raw.hours as number,
    batchId,
    department: typeof raw.department === "string" ? raw.department : null,
    costCenter: typeof raw.costCenter === "string" ? raw.costCenter : null,
  };
}

// Runs one import: finds or creates the batch, applies every line, saves,
// and logs the delivery. Shared by the sync response and by the async
// status poll (which runs the import on first poll).
export async function executeImport(
  payPeriodStart: string,
  payPeriodEnd: string,
  entries: unknown[]
): Promise<{ httpStatus: number; payload: Record<string, unknown> }> {
  // Find the batch for this period; create an open one if there is none.
  let batch = await findBatchByPeriod(payPeriodStart, payPeriodEnd);
  if (!batch) {
    const batches = (await readTable("batches")) as Batch[];
    batch = { id: `B-${payPeriodStart}`, payPeriodStart, payPeriodEnd, status: "open" };
    batches.push(batch);
    await writeTable("batches", batches);
  }
  if (batch.status === "closed") {
    return {
      httpStatus: 409,
      payload: { error: `Batch ${batch.id} is closed. Closed batches do not accept imports.` },
    };
  }

  const employees = (await readTable("employees")) as Employee[];
  const paycodes = (await readTable("paycodes")) as Paycode[];
  const stored = (await readTable("timeEntries")) as TimeEntry[];
  const knownRefs = new Map(stored.map((e) => [e.sourceRef, e]));
  const seenThisRequest = new Set<string>();

  const results: ImportResult[] = [];
  const acceptedEntries: TimeEntry[] = [];
  let working = [...stored];
  let mutated = false;

  for (const item of entries) {
    const raw = (item ?? {}) as RawLine;
    const sourceRef = typeof raw.sourceRef === "string" && raw.sourceRef
      ? raw.sourceRef
      : "(missing sourceRef)";

    const changeCode =
      typeof raw.changeCode === "string" ? raw.changeCode : "add";
    if (!["add", "change", "remove"].includes(changeCode)) {
      results.push({ sourceRef, status: 400, error: `Unknown changeCode: ${changeCode}. Use add, change, or remove.` });
      continue;
    }

    // A source reference identifies a line, not an employee. Reusing it for
    // another paycode is ambiguous: POST never replaces a saved line, unless
    // changeCode says so.
    if (typeof raw.sourceRef === "string" && seenThisRequest.has(raw.sourceRef)) {
      results.push({ sourceRef, status: 409, code: "duplicate_in_request", error: `Source reference ${sourceRef} appears more than once in this request. Give each separate line its own sourceRef.` });
      continue;
    }
    if (typeof raw.sourceRef === "string") seenThisRequest.add(raw.sourceRef);

    const existing = typeof raw.sourceRef === "string" ? knownRefs.get(raw.sourceRef) : undefined;
    if (existing) {
      // The line already exists. What happens next depends on the change code.
      if (existing.batchId !== batch.id) {
        results.push({ sourceRef, status: 409, code: "batch_mismatch", error: `Line ${sourceRef} belongs to batch ${existing.batchId}, not the batch for this period. Corrections must stay in the original batch.` });
        continue;
      }
      if (changeCode === "remove" || raw.hours === 0) {
        // Real ADP Auto-Change: 0 hours (or an explicit remove) deletes the line.
        working = working.filter((e) => e.sourceRef !== sourceRef);
        mutated = true;
        results.push({ sourceRef, status: 200, code: "removed", error: `Line ${sourceRef} was removed.` });
        continue;
      }
      if (changeCode === "change") {
        const error = validateLine(raw, batch.payPeriodStart, batch.payPeriodEnd, employees, paycodes);
        if (error) {
          results.push({ sourceRef, status: 400, error });
          continue;
        }
        const next = toEntry(raw, existing.batchId);
        // A change replaces the line, but fields the payload does not mention
        // stay as they were (same as the PUT correction). Otherwise correcting
        // only the hours would silently wipe the department and cost center.
        if (typeof raw.department !== "string") next.department = existing.department ?? null;
        if (typeof raw.costCenter !== "string") next.costCenter = existing.costCenter ?? null;
        if (sameEntry(existing, next)) {
          results.push({ sourceRef, status: 409, code: "duplicate", error: `Line ${sourceRef} is already imported with the same content. No hours were added.` });
          continue;
        }
        next.corrections = [
          ...(existing.corrections ?? []),
          { correctedAt: new Date().toISOString(), before: entryContent(existing), after: entryContent(next) },
        ];
        working = working.map((e) => (e.sourceRef === sourceRef ? next : e));
        mutated = true;
        results.push({ sourceRef, status: 200, code: "changed" });
        continue;
      }
      // Plain add of an existing sourceRef: a duplicate, never a second line.
      const identical = sameEntry(existing, toEntry(raw, batch.id));
      results.push(identical
        ? { sourceRef, status: 409, code: "duplicate", error: `Line ${sourceRef} is already imported with the same content. No hours were added.` }
        : { sourceRef, status: 409, code: "source_ref_in_use", error: `Source reference ${sourceRef} already identifies a different line. For an additional line, use a new sourceRef; to correct the existing line, use PUT /payroll/v1/time-entries/${encodeURIComponent(sourceRef)}.` });
      continue;
    }

    // The line is new. Change and remove need an existing line to act on.
    if (changeCode === "change") {
      results.push({ sourceRef, status: 404, code: "entry_not_found", error: `Cannot change line ${sourceRef}: no imported line has that source reference.` });
      continue;
    }
    if (changeCode === "remove") {
      results.push({ sourceRef, status: 404, code: "entry_not_found", error: `Cannot remove line ${sourceRef}: no imported line has that source reference.` });
      continue;
    }

    // Per-line validation, in a fixed order so the error is exact.
    const error = validateLine(raw, payPeriodStart, payPeriodEnd, employees, paycodes);
    if (error) {
      results.push({ sourceRef, status: 400, error });
      continue;
    }
    const entry = toEntry(raw, batch.id);
    acceptedEntries.push(entry);
    results.push({ sourceRef: raw.sourceRef as string, status: 201 });
  }

  // Save accepted lines, changes, and removals, and log the whole delivery.
  if (acceptedEntries.length > 0 || mutated) {
    await writeTable("timeEntries", [...working, ...acceptedEntries]);
  }
  const accepted = results.filter((r) => r.status === 201 || r.status === 200).length;
  const rejected = results.length - accepted;
  const imports = (await readTable("imports")) as ImportRecord[];
  const record: ImportRecord = {
    id: `IMP-${Date.now()}`,
    receivedAt: new Date().toISOString(),
    batchId: batch.id,
    lines: results.length,
    accepted,
    rejected,
    results,
  };
  imports.push(record);
  await writeTable("imports", imports);

  const payload = { batchId: batch.id, accepted, rejected, results };
  if (accepted === 0 && results.length > 0 && results.every((r) => r.status === 409)) {
    return { httpStatus: 409, payload };
  }
  if (accepted === 0) {
    return { httpStatus: 400, payload };
  }
  if (rejected > 0) {
    return { httpStatus: 207, payload };
  }
  if (results.some((r) => r.status === 200)) {
    return { httpStatus: 200, payload };
  }
  return { httpStatus: 201, payload };
}

// Runs a stored async job on first status poll and saves the result.
export async function completeImportJob(job: ImportJob): Promise<ImportJob> {
  const outcome = await executeImport(job.batch.payPeriodStart, job.batch.payPeriodEnd, job.entries);
  const done: ImportJob = {
    ...job,
    status: "completed",
    result: { httpStatus: outcome.httpStatus, payload: outcome.payload },
  };
  const jobs = (await readTable("importJobs")) as ImportJob[];
  const index = jobs.findIndex((j) => j.id === job.id);
  if (index >= 0) jobs[index] = done;
  await writeTable("importJobs", jobs);
  return done;
}

// GET /payroll/v1/time-entries/status/{resourceSetID} — poll an async import.
export async function getImportJobStatus(req: Request, resourceSetID: string) {
  if (!requireAuth(req)) return unauthorized();
  const jobs = (await readTable("importJobs")) as ImportJob[];
  const job = jobs.find((j) => j.id === resourceSetID);
  if (!job) {
    return Response.json({ error: `Unknown resourceSetID: ${resourceSetID}.` }, { status: 404 });
  }
  const done = job.status === "completed" ? job : await completeImportJob(job);
  const payload = done.result?.payload ?? {};
  return Response.json({ resourceSetID: done.id, status: done.status, ...payload });
}

// Shared by both route paths: /api/payroll/v1/time-entries and
// /payroll/v1/time-entries (the middleware posts to the latter).
export async function importTimeEntries(req: Request) {
  if (!requireAuth(req)) return unauthorized();

  const settingsRows = (await readTable("settings")) as Settings[];
  const settings: Settings =
    settingsRows[0] ?? { id: "main", outage: false, rateLimitEnabled: false, lastBulkImportAt: null };

  // Bulk-import throttle: only while the toggle is on (off by default, so
  // normal testing and middleware re-sends are never blocked by surprise).
  if (settings.rateLimitEnabled === true) {
    const last = settings.lastBulkImportAt ? Date.parse(settings.lastBulkImportAt) : NaN;
    const elapsed = Number.isFinite(last) ? (Date.now() - last) / 1000 : Infinity;
    if (elapsed < RATE_LIMIT_WINDOW_SECONDS) {
      const retryAfter = Math.ceil(RATE_LIMIT_WINDOW_SECONDS - elapsed);
      return Response.json(
        { error: `Too many bulk imports. Wait ${retryAfter} second(s) and try again.`, retryAfter },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }
  }

  // Outage switch: fail every import with 500 while it is on.
  if (settings.outage === true) {
    return Response.json(
      { error: "ADP service unavailable. The outage simulation is on." },
      { status: 500 }
    );
  }

  const body = await req.json().catch(() => null);
  if (!body || !body.batch || !Array.isArray(body.entries)) {
    return Response.json(
      { error: "Body must have batch { payPeriodStart, payPeriodEnd } and entries []." },
      { status: 400 }
    );
  }
  const { payPeriodStart, payPeriodEnd } = body.batch;
  if (!payPeriodStart || !payPeriodEnd) {
    return Response.json(
      { error: "batch.payPeriodStart and batch.payPeriodEnd are required." },
      { status: 400 }
    );
  }

  // This bulk import counts for the throttle window.
  if (settings.rateLimitEnabled === true) {
    await writeTable("settings", [{ ...settings, lastBulkImportAt: new Date().toISOString() }]);
  }

  // Async: store the request and answer 202. The import runs on first poll
  // of the status endpoint.
  const prefer = req.headers.get("prefer") || "";
  if (prefer.toLowerCase().includes("respond-async")) {
    const job: ImportJob = {
      id: `RS-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: "processing",
      receivedAt: new Date().toISOString(),
      batch: { payPeriodStart, payPeriodEnd },
      entries: body.entries as Record<string, unknown>[],
    };
    const jobs = (await readTable("importJobs")) as ImportJob[];
    jobs.push(job);
    await writeTable("importJobs", jobs);
    return Response.json(
      {
        resourceSetID: job.id,
        status: "processing",
        location: `/payroll/v1/time-entries/status/${job.id}`,
      },
      {
        status: 202,
        headers: {
          Location: `/payroll/v1/time-entries/status/${job.id}`,
          "Retry-After": "2",
        },
      }
    );
  }

  const outcome = await executeImport(payPeriodStart, payPeriodEnd, body.entries);
  return Response.json(outcome.payload, { status: outcome.httpStatus });
}
