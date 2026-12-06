// POST /payroll/v1/time-entries — the main import endpoint.
// Body: { batch: { payPeriodStart, payPeriodEnd }, entries: [
//   { sourceRef, associateId, workDate, startTime, endTime, mealHours, paycode, hours } ] }
// Status codes:
//   201 — every line accepted.
//   207 — partial: some lines accepted, some rejected (per-line results).
//   400 — validation failed: unknown associate ID, unknown paycode, hours
//         not in (0, 24], workDate outside the batch period, or end time
//         not after start time. (When every line fails validation.)
//   404 — batch not found for the period (only when no batch can be made).
//   409 — closed batch, or a duplicate sourceRef (treated as already done,
//         hours are NOT added twice).
//   500 — the "Simulate ADP outage" switch is on.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import { parseTime } from "@/lib/hours";
import { sameEntry } from "@/lib/correctEntry";
import {
  findBatchByPeriod,
  type Batch,
  type Employee,
  type ImportRecord,
  type ImportResult,
  type Paycode,
  type TimeEntry,
} from "@/lib/seed";

// Shared by both route paths: /api/payroll/v1/time-entries and
// /payroll/v1/time-entries (the middleware posts to the latter).
export async function importTimeEntries(req: Request) {
  if (!requireAuth(req)) return unauthorized();

  // Outage switch: fail every import with 500 while it is on.
  const settingsRows = await readTable("settings");
  if (settingsRows[0]?.outage === true) {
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

  // Find the batch for this period; create an open one if there is none.
  let batch = await findBatchByPeriod(payPeriodStart, payPeriodEnd);
  if (!batch) {
    const batches = (await readTable("batches")) as Batch[];
    batch = { id: `B-${payPeriodStart}`, payPeriodStart, payPeriodEnd, status: "open" };
    batches.push(batch);
    await writeTable("batches", batches);
  }
  if (batch.status === "closed") {
    return Response.json(
      { error: `Batch ${batch.id} is closed. Closed batches do not accept imports.` },
      { status: 409 }
    );
  }

  const employees = (await readTable("employees")) as Employee[];
  const paycodes = (await readTable("paycodes")) as Paycode[];
  const stored = (await readTable("timeEntries")) as TimeEntry[];
  const knownRefs = new Map(stored.map((e) => [e.sourceRef, e]));
  const seenThisRequest = new Set<string>();

  const results: ImportResult[] = [];
  const acceptedEntries: TimeEntry[] = [];

  for (const raw of body.entries) {
    const sourceRef = raw?.sourceRef ?? "(missing sourceRef)";

    // A source reference identifies a line, not an employee. Reusing it for
    // another paycode is ambiguous: POST never replaces a saved line.
    if (raw?.sourceRef && seenThisRequest.has(raw.sourceRef)) {
      results.push({ sourceRef, status: 409, code: "duplicate_in_request", error: `Source reference ${sourceRef} appears more than once in this request. Give each separate line its own sourceRef.` });
      continue;
    }
    if (typeof raw?.sourceRef === "string" && knownRefs.has(raw.sourceRef)) {
      const existing = knownRefs.get(raw.sourceRef)!;
      const identical = sameEntry(existing, {
        sourceRef: raw.sourceRef, associateId: raw.associateId, workDate: raw.workDate,
        startTime: raw.startTime ?? null, endTime: raw.endTime ?? null,
        mealHours: raw.mealHours ?? 0.5, paycode: raw.paycode, hours: raw.hours, batchId: batch.id,
      });
      results.push(identical
        ? { sourceRef, status: 409, code: "duplicate", error: `Line ${sourceRef} is already imported with the same content. No hours were added.` }
        : { sourceRef, status: 409, code: "source_ref_in_use", error: `Source reference ${sourceRef} already identifies a different line. For an additional line, use a new sourceRef; to correct the existing line, use PUT /payroll/v1/time-entries/${encodeURIComponent(sourceRef)}.` });
      continue;
    }

    // Per-line validation, in a fixed order so the error is exact.
    const fail = (message: string) => results.push({ sourceRef, status: 400, error: message });
    if (typeof raw?.sourceRef !== "string" || !raw.sourceRef.trim()) { fail("sourceRef is required."); continue; }
    if (!raw.associateId) { fail("associateId is required."); continue; }
    if (!employees.some((e) => e.associateId === raw.associateId)) {
      fail(`Unknown associate ID: ${raw.associateId}.`); continue;
    }
    if (!raw.paycode) { fail("paycode is required."); continue; }
    if (!paycodes.some((p) => p.code === raw.paycode)) {
      fail(`Unknown paycode: ${raw.paycode}.`); continue;
    }
    if (!raw.workDate) { fail("workDate is required."); continue; }
    if (raw.workDate < payPeriodStart || raw.workDate > payPeriodEnd) {
      fail(`workDate ${raw.workDate} is outside the batch period ${payPeriodStart} to ${payPeriodEnd}.`); continue;
    }
    if (typeof raw.hours !== "number" || raw.hours <= 0 || raw.hours > 24) {
      fail(`hours must be above 0 and at most 24 (got ${raw.hours}).`); continue;
    }
    if (raw.startTime && raw.endTime) {
      const s = parseTime(raw.startTime);
      const e = parseTime(raw.endTime);
      if (s === null || e === null) {
        fail("startTime and endTime must be HH:MM (24-hour)."); continue;
      }
      if (e <= s) { fail("endTime must be after startTime."); continue; }
    }

    seenThisRequest.add(raw.sourceRef);
    acceptedEntries.push({
      sourceRef: raw.sourceRef,
      associateId: raw.associateId,
      workDate: raw.workDate,
      startTime: raw.startTime ?? null,
      endTime: raw.endTime ?? null,
      mealHours: typeof raw.mealHours === "number" ? raw.mealHours : 0.5,
      paycode: raw.paycode,
      hours: raw.hours,
      batchId: batch.id,
    });
    results.push({ sourceRef: raw.sourceRef, status: 201 });
  }

  // Save accepted lines and log the whole delivery.
  if (acceptedEntries.length > 0) {
    await writeTable("timeEntries", [...stored, ...acceptedEntries]);
  }
  const accepted = results.filter((r) => r.status === 201).length;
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
    return Response.json(payload, { status: 409 });
  }
  if (accepted === 0) {
    return Response.json(payload, { status: 400 });
  }
  if (rejected > 0) {
    return Response.json(payload, { status: 207 });
  }
  return Response.json(payload, { status: 201 });
}
