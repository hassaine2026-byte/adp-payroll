// Import Log: every delivery — when it arrived, how many lines, how many
// accepted / rejected, and the exact error for each rejected line.
import { readTable } from "@/lib/db";
import type { ImportRecord } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function ImportsPage() {
  const imports = (await readTable("imports")) as ImportRecord[];
  const sorted = [...imports].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  return (
    <div>
      <h1 className="text-2xl font-bold">Import Log</h1>
      {sorted.length === 0 ? (
        <p className="mt-4 rounded bg-white p-4 text-sm text-gray-600 shadow-sm">
          No deliveries yet. Every POST to /payroll/v1/time-entries is logged here.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {sorted.map((imp) => (
            <div key={imp.id} className="rounded bg-white p-4 shadow-sm">
              <div className="flex flex-wrap gap-3 text-sm">
                <span className="font-semibold">{new Date(imp.receivedAt).toLocaleString()}</span>
                <span>Batch {imp.batchId}</span>
                {imp.operation === "correction" && <span className="font-semibold">Correction</span>}
                <span>{imp.lines} lines</span>
                <span className="text-green-700">{imp.accepted} accepted</span>
                <span className={imp.rejected > 0 ? "text-red-700" : ""}>{imp.rejected} rejected</span>
              </div>
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="bg-gray-100 text-left">
                    <th className="px-3 py-2">Source ref</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Error</th>
                  </tr>
                </thead>
                <tbody>
                  {imp.results.map((r, i) => (
                    <tr key={`${imp.id}-${i}`} className="border-t">
                      <td className="px-3 py-2 font-mono text-xs">{r.sourceRef}</td>
                      <td className="px-3 py-2">{r.status}</td>
                      <td className="px-3 py-2 text-red-700">{r.error ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
