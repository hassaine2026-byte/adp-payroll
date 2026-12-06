// Admin Paycodes: the ADP paycode list with names.
import { readTable } from "@/lib/db";
import type { Paycode } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function PaycodesPage() {
  const paycodes = (await readTable("paycodes")) as Paycode[];
  return (
    <div>
      <h1 className="text-2xl font-bold">Admin Paycodes</h1>
      <p className="mt-1 text-sm text-gray-600">
        Paycodes the import endpoint accepts. OT pays at 1.5x the hourly rate; the rest pay at the normal rate.
      </p>
      <div className="mt-4 overflow-x-auto rounded bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-100 text-left">
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Pay multiplier</th>
            </tr>
          </thead>
          <tbody>
            {paycodes.map((p) => (
              <tr key={p.code} className="border-t">
                <td className="px-3 py-2 font-semibold">{p.code}</td>
                <td className="px-3 py-2">{p.name}</td>
                <td className="px-3 py-2">{p.multiplier}x</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
