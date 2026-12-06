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
  searchParams: { associateId?: string; period?: string };
}) {
  const employees = (await readTable("employees")) as Employee[];
  const paycodes = (await readTable("paycodes")) as Paycode[];
  const associateId = searchParams.associateId || employees[0]?.associateId || "A-1001";
  const period = searchParams.period || DEFAULT_PERIOD;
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
      <form method="get" className="mt-4 flex flex-wrap items-end gap-3 rounded bg-white p-4 shadow-sm">
        <label className="text-sm">
          Employee
          <select name="associateId" defaultValue={associateId} className="ml-2 rounded border px-2 py-1.5">
            {employees.map((e) => (
              <option key={e.associateId} value={e.associateId}>
                {e.name} ({e.associateId})
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Pay period
          <select name="period" defaultValue={period} className="ml-2 rounded border px-2 py-1.5">
            <option value="2026-11-30..2026-12-13">Nov 30 - Dec 13, 2026</option>
            <option value="2026-11-16..2026-11-29">Nov 16 - Nov 29, 2026</option>
          </select>
        </label>
        <button className="rounded bg-adp-red px-4 py-2 text-sm font-semibold text-white">Show timecard</button>
      </form>

      {employee ? (
        <div className="mt-4">
          <h2 className="mb-3 text-lg font-semibold">
            {employee.name} ({employee.associateId}) — {start} to {end}
          </h2>
          <TimecardGrid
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
