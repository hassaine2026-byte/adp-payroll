// Timecards: pick an employee and a pay period, then see the punch-based
// grid. In/out punches are editable right on the timecard.
import Link from "next/link";
import { readTable } from "@/lib/db";
import { payTotals, type Approval, type Employee, type Paycode, type TimeEntry } from "@/lib/seed";
import TimecardGrid from "@/components/TimecardGrid";

export const dynamic = "force-dynamic";

const DEFAULT_PERIOD = "2026-11-30..2026-12-13";

export default async function TimecardsPage({
  searchParams,
}: {
  searchParams: Promise<{ associateId?: string | string[]; period?: string | string[] }>;
}) {
  const query = await searchParams;
  const employees = (await readTable("employees")) as Employee[];
  const paycodes = (await readTable("paycodes")) as Paycode[];
  // Default only on the initial visit. Invalid explicit selections must never
  // silently show the first employee's payroll data.
  const associateId = query.associateId === undefined
    ? employees[0]?.associateId ?? ""
    : typeof query.associateId === "string" ? query.associateId : "";
  const period = query.period === undefined
    ? DEFAULT_PERIOD
    : typeof query.period === "string" ? query.period : "";
  const validPeriod = /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(period)
    && period.split("..")[0] <= period.split("..")[1];
  const [start, end] = period.split("..");
  const employee = employees.find((e) => e.associateId === associateId);
  const entries = ((await readTable("timeEntries")) as TimeEntry[])
    .filter((e) => e.associateId === associateId && e.workDate >= start && e.workDate <= end)
    .sort((a, b) => a.workDate.localeCompare(b.workDate));
  const approvals = (await readTable("approvals")) as Approval[];
  const approved = approvals.find((a) => a.associateId === associateId && a.period === period)?.approved ?? false;
  const totals = employee ? payTotals(entries, employee.payRate) : { reg: 0, ot: 0, pto: 0, totalHours: 0, gross: 0 };

  return (
    <div>
      <h1 className="text-2xl font-bold">Timecards</h1>
      <form action="/timecards" method="get" className="mt-4 flex flex-wrap items-end gap-3 rounded bg-white p-4 shadow-sm">
        <label className="text-sm">
          Employee
          <select key={associateId} name="associateId" defaultValue={associateId} className="ml-2 rounded border px-2 py-1.5">
            {!employee && <option value={associateId}>Choose an employee</option>}
            {employees.map((e) => (
              <option key={e.associateId} value={e.associateId}>
                {e.name} ({e.associateId})
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Pay period
          <select key={period} name="period" defaultValue={period} className="ml-2 rounded border px-2 py-1.5">
            {!validPeriod && <option value={period}>Choose a pay period</option>}
            {validPeriod && ![DEFAULT_PERIOD, "2026-11-16..2026-11-29"].includes(period) && (
              <option value={period}>{start} to {end}</option>
            )}
            <option value="2026-11-30..2026-12-13">Nov 30 - Dec 13, 2026</option>
            <option value="2026-11-16..2026-11-29">Nov 16 - Nov 29, 2026</option>
          </select>
        </label>
        <button type="submit" className="rounded bg-adp-red px-4 py-2 text-sm font-semibold text-white">Show timecard</button>
      </form>

      {!validPeriod ? (
        <p role="alert" className="mt-4 text-sm text-red-700">Choose a valid pay period and show the timecard again.</p>
      ) : employee ? (
        <div className="mt-4">
          <h2 className="mb-3 text-lg font-semibold">
            {employee.name} ({employee.associateId}) — {start} to {end}
          </h2>
          <TimecardGrid
            key={`${associateId}:${period}`}
            entries={entries}
            paycodes={paycodes.map((p) => p.code)}
            totals={totals}
            payRate={employee.payRate}
            approved={approved}
            associateId={associateId}
            period={period}
          />
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-600">
          Unknown employee. <Link href="/employees" className="text-adp-red hover:underline">See the directory</Link>.
        </p>
      )}
    </div>
  );
}
