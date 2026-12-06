import { requireAuth, unauthorized } from "./auth";
import { readTable, writeTable } from "./db";
import { parseTime } from "./hours";
import type { Batch, Employee, ImportRecord, Paycode, TimeEntry } from "./seed";

// Compare payable content, excluding audit history and transport metadata.
export function entryContent(e: TimeEntry) {
  return { sourceRef: e.sourceRef, associateId: e.associateId, workDate: e.workDate,
    startTime: e.startTime ?? null, endTime: e.endTime ?? null,
    mealHours: e.mealHours ?? 0.5, paycode: e.paycode, hours: e.hours, batchId: e.batchId,
    department: e.department ?? null, costCenter: e.costCenter ?? null };
}
export function sameEntry(a: TimeEntry, b: TimeEntry) {
  return JSON.stringify(entryContent(a)) === JSON.stringify(entryContent(b));
}

export async function getEntry(req: Request, sourceRef: string) {
  if (!requireAuth(req)) return unauthorized();
  const entry = (await readTable<TimeEntry>("timeEntries")).find((e) => e.sourceRef === sourceRef);
  if (!entry) return Response.json({ code: "entry_not_found", error: "Time entry not found." }, { status: 404 });
  const batch = (await readTable<Batch>("batches")).find((b) => b.id === entry.batchId);
  return Response.json({ entry, batch }, { headers: { "Cache-Control": "no-store" } });
}

export async function correctEntry(req: Request, sourceRef: string, partial = false) {
  if (!requireAuth(req)) return unauthorized();
  if ((await readTable("settings"))[0]?.outage === true) {
    return Response.json({ error: "ADP service unavailable." }, { status: 500 });
  }
  const body = await req.json().catch(() => null);
  let raw = body?.entry;
  if (partial) {
    const changes = body?.changes;
    const allowed = ["associateId", "workDate", "startTime", "endTime", "mealHours", "paycode", "hours", "department", "costCenter"];
    if (!changes || typeof changes !== "object" || Array.isArray(changes) ||
        !Object.keys(changes).length || Object.keys(changes).some((key) => !allowed.includes(key))) {
      return Response.json({ error: "changes must contain one or more editable entry fields." }, { status: 400 });
    }
    if (!body?.expected || typeof body.expected !== "object" || Array.isArray(body.expected)) {
      return Response.json({ error: "expected previous entry is required." }, { status: 400 });
    }
    raw = { ...body.expected, ...changes };
  }
  if (!raw || !body?.expected || !body?.batch || raw.sourceRef !== sourceRef) {
    return Response.json({ error: "entry (with matching sourceRef), expected previous entry, and batch are required." }, { status: 400 });
  }
  const rows = await readTable<TimeEntry>("timeEntries");
  const index = rows.findIndex((e) => e.sourceRef === sourceRef);
  if (index < 0) return Response.json({ error: "Time entry not found." }, { status: 404 });
  const previous = rows[index];
  const batch = (await readTable<Batch>("batches")).find((b) => b.id === previous.batchId);
  if (!batch || batch.status !== "open") {
    return Response.json({ code: "batch_closed", error: "Corrections require the original batch to be open." }, { status: 409 });
  }
  if (body.batch.payPeriodStart !== batch.payPeriodStart || body.batch.payPeriodEnd !== batch.payPeriodEnd) {
    return Response.json({ code: "batch_mismatch", error: "A correction must stay in the original pay-period batch." }, { status: 409 });
  }
  const employees = await readTable<Employee>("employees");
  const paycodes = await readTable<Paycode>("paycodes");
  let error = "";
  if (!employees.some((e) => e.associateId === raw.associateId)) error = "Unknown associate ID.";
  else if (!paycodes.some((p) => p.code === raw.paycode)) error = "Unknown paycode.";
  else if (typeof raw.workDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.workDate) || raw.workDate < batch.payPeriodStart || raw.workDate > batch.payPeriodEnd) error = "workDate must be within the original batch period.";
  else if (typeof raw.hours !== "number" || !Number.isFinite(raw.hours) || raw.hours <= 0 || raw.hours > 24) error = "hours must be above 0 and at most 24.";
  else if (raw.mealHours != null && (typeof raw.mealHours !== "number" || !Number.isFinite(raw.mealHours) || raw.mealHours < 0 || raw.mealHours > 24)) error = "Invalid mealHours.";
  else if ((raw.startTime != null || raw.endTime != null) && (typeof raw.startTime !== "string" || typeof raw.endTime !== "string" || parseTime(raw.startTime) === null || parseTime(raw.endTime) === null || parseTime(raw.endTime)! <= parseTime(raw.startTime)!)) error = "Valid startTime and endTime are required, with end after start.";
  if (error) return Response.json({ error }, { status: 400 });
  const entry: TimeEntry = { sourceRef, associateId: raw.associateId, workDate: raw.workDate,
    startTime: raw.startTime ?? null, endTime: raw.endTime ?? null, mealHours: raw.mealHours ?? 0.5,
    paycode: raw.paycode, hours: raw.hours, batchId: previous.batchId,
    department: raw.department ?? previous.department ?? null,
    costCenter: raw.costCenter ?? previous.costCenter ?? null };
  if (sameEntry(previous, entry)) {
    return Response.json({ code: "duplicate", error: "The same line content is already imported." }, { status: 409 });
  }
  if (!sameEntry(previous, body.expected)) {
    return Response.json({ code: "correction_conflict", error: "The line changed since it was read. Read it again before correcting." }, { status: 409 });
  }
  // Replace the same array element. Audit history is saved with the entry,
  // so an accepted correction never adds a second payable line.
  entry.corrections = [...(previous.corrections ?? []), {
    correctedAt: new Date().toISOString(), before: entryContent(previous), after: entryContent(entry),
  }];
  rows[index] = entry;
  await writeTable("timeEntries", rows);
  // A changed timecard must be reviewed again by payroll.
  const approvals = await readTable("approvals");
  await writeTable("approvals", approvals.filter((a) =>
    !([previous.associateId, entry.associateId].includes(String(a.associateId)) && a.period === `${batch.payPeriodStart}..${batch.payPeriodEnd}`)));
  const imports = await readTable<ImportRecord>("imports");
  imports.push({ id: `COR-${Date.now()}`, receivedAt: new Date().toISOString(), batchId: batch.id,
    lines: 1, accepted: 1, rejected: 0, operation: "correction", results: [{ sourceRef, status: 200 }] });
  await writeTable("imports", imports);
  return Response.json({ entry, corrected: true });
}

// DELETE /payroll/v1/time-entries/:sourceRef — remove one imported line.
// Returns 200 with the deleted line, 404 when the sourceRef is unknown,
// 409 when the original batch is closed, 500 while the outage switch is on.
export async function deleteEntry(req: Request, sourceRef: string) {
  if (!requireAuth(req)) return unauthorized();
  if ((await readTable("settings"))[0]?.outage === true) {
    return Response.json({ error: "ADP service unavailable." }, { status: 500 });
  }
  const rows = await readTable<TimeEntry>("timeEntries");
  const index = rows.findIndex((e) => e.sourceRef === sourceRef);
  if (index < 0) {
    return Response.json({ code: "entry_not_found", error: `No imported line has source reference ${sourceRef}.` }, { status: 404 });
  }
  const entry = rows[index];
  const batch = (await readTable<Batch>("batches")).find((b) => b.id === entry.batchId);
  if (!batch || batch.status !== "open") {
    return Response.json({ code: "batch_closed", error: "Deleting a line requires the original batch to be open." }, { status: 409 });
  }
  rows.splice(index, 1);
  await writeTable("timeEntries", rows);
  // A changed timecard must be reviewed again by payroll.
  const approvals = await readTable("approvals");
  await writeTable("approvals", approvals.filter((a) =>
    !(a.associateId === entry.associateId && a.period === `${batch.payPeriodStart}..${batch.payPeriodEnd}`)));
  const imports = await readTable<ImportRecord>("imports");
  imports.push({ id: `DEL-${Date.now()}`, receivedAt: new Date().toISOString(), batchId: batch.id,
    lines: 1, accepted: 1, rejected: 0, operation: "deletion", results: [{ sourceRef, status: 200 }] });
  await writeTable("imports", imports);
  return Response.json({ entry, deleted: true });
}
