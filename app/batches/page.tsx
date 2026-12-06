// Payroll Batches: list batches created by the integration.
import Link from "next/link";
import { readTable } from "@/lib/db";
import { money } from "@/lib/hours";
import { payTotals, type Batch, type Employee, type TimeEntry } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function BatchesPage() {
  const batches = (await readTable("batches")) as Batch[];
  const entries = (await readTable("timeEntries")) as TimeEntry[];
  const employees = (await readTable("employees")) as Employee[];
  const byId = new Map(employees.map((e) => [e.associateId, e]));

  return (
    <div>
      <h1 className="text-2xl font-bold">Payroll Batches</h1>
      <div className="mt-4 space-y-3">
        {batches.length === 0 && (
          <p className="rounded bg-white p-4 text-sm text-gray-600 shadow-sm">
            No payroll batches yet. A batch will appear here when the middleware sends approved Deltek hours for a pay period.
          </p>
        )}
        {batches.map((b) => {
          const lines = entries.filter((e) => e.batchId === b.id);
          let gross = 0;
          let hours = 0;
          for (const e of lines) {
            const emp = byId.get(e.associateId);
            if (!emp) continue;
            hours += e.hours;
            gross += payTotals([e], emp.payRate).gross;
          }
          if (lines.length === 0 && b.gross !== undefined) gross = b.gross;
          return (
            <div key={b.id} className="rounded bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <Link href={`/batches/${b.id}`} className="text-lg font-bold text-adp-red hover:underline">
                  {b.id}
                </Link>
                <span className={`rounded px-2 py-0.5 text-xs font-semibold ${b.status === "open" ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>
                  {b.status}
                </span>
                <span className="text-sm text-gray-600">{b.payPeriodStart} to {b.payPeriodEnd}</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">
                {lines.length} lines · {hours}h · ${money(gross)} gross
                {b.status === "closed" && " · read-only"}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
