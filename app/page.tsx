// Dashboard: open batch, totals, recent imports, outage switch.
import Link from "next/link";
import { readTable } from "@/lib/db";
import { money } from "@/lib/hours";
import { payTotals, type Batch, type Employee, type ImportRecord, type TimeEntry } from "@/lib/seed";
import OutageToggle from "@/components/OutageToggle";
import RateLimitToggle from "@/components/RateLimitToggle";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const batches = (await readTable("batches")) as Batch[];
  const entries = (await readTable("timeEntries")) as TimeEntry[];
  const employees = (await readTable("employees")) as Employee[];
  const imports = (await readTable("imports")) as ImportRecord[];
  const settings = await readTable("settings");

  const open = batches.find((b) => b.status === "open");
  const openEntries = open ? entries.filter((e) => e.batchId === open.id) : [];
  const byId = new Map(employees.map((e) => [e.associateId, e]));
  let openGross = 0;
  let openHours = 0;
  for (const e of openEntries) {
    const emp = byId.get(e.associateId);
    if (!emp) continue;
    openHours += e.hours;
    openGross += payTotals([e], emp.payRate).gross;
  }
  const recent = [...imports].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, 5);
  const outage = settings[0]?.outage === true;
  const rateLimitEnabled = settings[0]?.rateLimitEnabled === true;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Dashboard</h1>
      </div>

      <section className="rounded bg-white p-4 shadow-sm" aria-labelledby="flow-heading">
        <h2 id="flow-heading" className="text-base font-semibold">Deltek → Middleware → ADP</h2>
        <ol className="mt-2 grid gap-3 text-sm text-gray-600 md:grid-cols-3">
          <li><span className="font-semibold text-gray-800">1. Deltek</span> — supervisors approve employee timesheets.</li>
          <li><span className="font-semibold text-gray-800">2. Middleware</span> — reads approved time and maps employee IDs and paycodes.</li>
          <li><span className="font-semibold text-gray-800">3. ADP</span> — receives <code>POST /payroll/v1/time-entries</code>, creates the pay-period batch, validates lines, and logs results.</li>
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-500">Open batch</h2>
          {open ? (
            <>
              <p className="mt-1 text-lg font-bold">
                <Link href={`/batches/${open.id}`} className="text-adp-red hover:underline">{open.id}</Link>
              </p>
              <p className="text-sm text-gray-600">{open.payPeriodStart} to {open.payPeriodEnd}</p>
              <p className="mt-2 text-sm">{openEntries.length} lines · {openHours}h · ${money(openGross)} gross</p>
            </>
          ) : (
            <p className="mt-1 text-sm text-gray-600">No payroll batch yet. One is created when approved Deltek hours arrive.</p>
          )}
        </div>
        <div className="rounded bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-500">Employees</h2>
          <p className="mt-1 text-lg font-bold">{employees.length} active</p>
          <p className="text-sm text-gray-600">
            <Link href="/employees" className="text-adp-red hover:underline">View directory</Link>
          </p>
        </div>
        <div className="rounded bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-500">Imports received</h2>
          <p className="mt-1 text-lg font-bold">{imports.length}</p>
          <p className="text-sm text-gray-600">
            <Link href="/imports" className="text-adp-red hover:underline">View import log</Link>
          </p>
        </div>
      </div>

      <div className="rounded bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Outage simulation</h2>
        <p className="mb-3 text-sm text-gray-600">
          Turn this on to make the import endpoint answer 500, as if ADP were down. Turn it off to let imports through again.
        </p>
        <OutageToggle initial={outage} />
      </div>

      <div className="rounded bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Bulk import rate limit</h2>
        <p className="mb-3 text-sm text-gray-600">
          Turn this on to make the import endpoint answer 429 when a second bulk import arrives within 30 seconds of the previous one, as real ADP throttles bulk uploads. Off by default, so normal testing and middleware re-sends are never blocked.
        </p>
        <RateLimitToggle initial={rateLimitEnabled} />
      </div>

      <div className="rounded bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-base font-semibold">Recent imports</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-gray-600">No imports yet. The middleware creates a pay-period batch and sends approved Deltek hours to POST /payroll/v1/time-entries.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Batch</th>
                <th className="px-3 py-2">Lines</th>
                <th className="px-3 py-2">Accepted</th>
                <th className="px-3 py-2">Rejected</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((imp) => (
                <tr key={imp.id} className="border-t">
                  <td className="px-3 py-2">{new Date(imp.receivedAt).toLocaleString()}</td>
                  <td className="px-3 py-2">{imp.batchId}</td>
                  <td className="px-3 py-2">{imp.lines}</td>
                  <td className="px-3 py-2">{imp.accepted}</td>
                  <td className="px-3 py-2">{imp.rejected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-base font-semibold">All batches</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-gray-600">No batches. The integration creates one when it delivers the first approved timesheet for a pay period.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {batches.map((b) => (
              <li key={b.id}>
                <Link href={`/batches/${b.id}`} className="text-adp-red hover:underline">{b.id}</Link>
                {" — "}{b.payPeriodStart} to {b.payPeriodEnd} · {b.status}
                {b.status === "closed" && b.gross !== undefined && ` · gross $${money(b.gross)}`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
