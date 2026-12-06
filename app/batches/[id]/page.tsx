// One batch: every line and totals. Closed batches are read-only.
import Link from "next/link";
import CloseBatchButton from "@/components/CloseBatchButton";
import { notFound } from "next/navigation";
import { readTable } from "@/lib/db";
import { money } from "@/lib/hours";
import { payTotals, type Batch, type Employee, type TimeEntry } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function BatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const batches = (await readTable("batches")) as Batch[];
  const batch = batches.find((b) => b.id === id);
  if (!batch) notFound();
  const entries = ((await readTable("timeEntries")) as TimeEntry[])
    .filter((e) => e.batchId === batch.id)
    .sort((a, b) => a.workDate.localeCompare(b.workDate) || a.associateId.localeCompare(b.associateId));
  const employees = (await readTable("employees")) as Employee[];
  const byId = new Map(employees.map((e) => [e.associateId, e]));
  let totalHours = 0;
  let gross = 0;
  for (const e of entries) {
    const emp = byId.get(e.associateId);
    if (!emp) continue;
    totalHours += e.hours;
    gross += payTotals([e], emp.payRate).gross;
  }
  if (entries.length === 0 && batch.gross !== undefined) gross = batch.gross;

  return (
    <div>
      <p className="text-sm">
        <Link href="/batches" className="text-adp-red hover:underline">← All batches</Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold">
        Batch {batch.id}
        <span className={`ml-3 rounded px-2 py-0.5 text-xs font-semibold ${batch.status === "open" ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>
          {batch.status}
        </span>
      </h1>
      <p className="mt-1 text-sm text-gray-600">
        Pay period {batch.payPeriodStart} to {batch.payPeriodEnd}
        {batch.status === "closed" && " · read-only, no new imports accepted"}
      </p>
      <p className="mt-3 text-sm">
        <strong>{entries.length}</strong> lines · <strong>{totalHours}h</strong> · gross <strong>${money(gross)}</strong>
      </p>

      {batch.status === "open" && <CloseBatchButton batchId={batch.id} />}

      {entries.length === 0 ? (
        <p className="mt-4 rounded bg-white p-4 text-sm text-gray-600 shadow-sm">
          {batch.status === "closed" ? "This closed batch has no time entries." : "This batch has no lines yet. Lines arrive through the payroll import API."}
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Associate</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Paycode</th>
                <th className="px-3 py-2">Department</th>
                <th className="px-3 py-2">Cost center</th>
                <th className="px-3 py-2">In</th>
                <th className="px-3 py-2">Out</th>
                <th className="px-3 py-2">Hours</th>
                <th className="px-3 py-2">Source ref</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.sourceRef} className="border-t">
                  <td className="px-3 py-2">{e.workDate}</td>
                  <td className="px-3 py-2">{e.associateId}</td>
                  <td className="px-3 py-2">{byId.get(e.associateId)?.name ?? ""}</td>
                  <td className="px-3 py-2">{e.paycode}</td>
                  <td className="px-3 py-2">{e.department ?? "-"}</td>
                  <td className="px-3 py-2">{e.costCenter ?? "-"}</td>
                  <td className="px-3 py-2">{e.startTime ?? "-"}</td>
                  <td className="px-3 py-2">{e.endTime ?? "-"}</td>
                  <td className="px-3 py-2">{e.hours}</td>
                  <td className="px-3 py-2 font-mono text-xs">{e.sourceRef}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
