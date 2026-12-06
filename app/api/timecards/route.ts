// GET /api/timecards?associateId=A-1001&period=2026-11-30..2026-12-13
//   One employee's timecard for a pay period: entries, REG / OT / PTO
//   totals, gross pay, and approval state.
// PUT /api/timecards — edit one entry's punches directly (payroll staff
//   can change start/end times; hours recompute from them).
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import { computeHours, parseTime } from "@/lib/hours";
import { payTotals, type Approval, type Batch, type Employee, type TimeEntry } from "@/lib/seed";

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const url = new URL(req.url);
  const associateId = url.searchParams.get("associateId") || "";
  const period = url.searchParams.get("period") || "";
  const [start, end] = period.split("..");
  if (!associateId || !start || !end) {
    return Response.json(
      { error: "Query params associateId and period (YYYY-MM-DD..YYYY-MM-DD) are required." },
      { status: 400 }
    );
  }
  const employees = (await readTable("employees")) as Employee[];
  const employee = employees.find((e) => e.associateId === associateId);
  if (!employee) {
    return Response.json({ error: `Unknown associate ID: ${associateId}.` }, { status: 404 });
  }
  const entries = ((await readTable("timeEntries")) as TimeEntry[])
    .filter((e) => e.associateId === associateId && e.workDate >= start && e.workDate <= end)
    .sort((a, b) => a.workDate.localeCompare(b.workDate));
  const approvals = (await readTable("approvals")) as Approval[];
  const approval = approvals.find((a) => a.associateId === associateId && a.period === period);
  const totals = payTotals(entries, employee.payRate);
  return Response.json({
    employee,
    period: { start, end },
    approved: approval?.approved ?? false,
    entries,
    totals,
  });
}

export async function PUT(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const { sourceRef, startTime, endTime, mealHours, paycode } = body;
  if (!sourceRef) {
    return Response.json({ error: "sourceRef is required." }, { status: 400 });
  }
  const entries = (await readTable("timeEntries")) as TimeEntry[];
  const entry = entries.find((e) => e.sourceRef === sourceRef);
  if (!entry) {
    return Response.json({ error: `Unknown time entry: ${sourceRef}.` }, { status: 404 });
  }
  const batch = (await readTable("batches") as Batch[]).find((b) => b.id === entry.batchId);
  if (!batch || batch.status === "closed") {
    return Response.json({ error: "A closed or missing batch cannot be edited." }, { status: 409 });
  }
  const nextStart = startTime !== undefined ? startTime : entry.startTime;
  const nextEnd = endTime !== undefined ? endTime : entry.endTime;
  const nextMeal = mealHours !== undefined ? mealHours : entry.mealHours;
  // End must be after start when both punches are present.
  if (nextStart && nextEnd) {
    const s = parseTime(nextStart);
    const e = parseTime(nextEnd);
    if (s === null || e === null) {
      return Response.json({ error: "startTime and endTime must be HH:MM (24-hour)." }, { status: 400 });
    }
    if (e <= s) {
      return Response.json({ error: "endTime must be after startTime." }, { status: 400 });
    }
  }
  if (paycode !== undefined) {
    const paycodes = (await readTable("paycodes")) as { code: string }[];
    if (!paycodes.some((p) => p.code === paycode)) {
      return Response.json({ error: `Unknown paycode: ${paycode}.` }, { status: 400 });
    }
    entry.paycode = paycode;
  }
  entry.startTime = nextStart;
  entry.endTime = nextEnd;
  entry.mealHours = nextMeal;
  // Hours recompute from the punches, never typed directly.
  const hours = computeHours(nextStart, nextEnd, nextMeal);
  if (hours === null || hours <= 0 || hours > 24) {
    return Response.json({ error: "Hours must be above 0 and at most 24." }, { status: 400 });
  }
  entry.hours = hours;
  await writeTable("timeEntries", entries);
  return Response.json({ entry });
}
