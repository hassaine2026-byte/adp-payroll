// Timecard grid: punch-based rows (date, in, out, meal, paycode, hours,
// flag). In/out are editable directly on the timecard; hours recompute
// from them on save. Also shows REG / OT / PTO totals, gross pay, and the
// Approve / Unapprove buttons.
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authHeaders, getToken, needLogin } from "./api";
import { money } from "@/lib/hours";

export type TimecardEntry = {
  sourceRef: string;
  associateId: string;
  workDate: string;
  startTime: string | null;
  endTime: string | null;
  mealHours: number;
  paycode: string;
  hours: number;
  batchId: string;
  department?: string | null;
  costCenter?: string | null;
};

export type Totals = { reg: number; ot: number; pto: number; totalHours: number; gross: number };

function Row({
  entry,
  paycodes,
  onSaved,
}: {
  entry: TimecardEntry;
  paycodes: string[];
  onSaved: () => void;
}) {
  const [start, setStart] = useState(entry.startTime ?? "");
  const [end, setEnd] = useState(entry.endTime ?? "");
  const [meal, setMeal] = useState(String(entry.mealHours));
  const [paycode, setPaycode] = useState(entry.paycode);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const edited = start !== (entry.startTime ?? "") || end !== (entry.endTime ?? "")
    || meal !== String(entry.mealHours) || paycode !== entry.paycode;

  // Imported hours are authoritative until payroll edits the row. Then show
  // the same punch calculation that Save will apply.
  const preview = (() => {
    const toMin = (t: string) => {
      const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t);
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const s = toMin(start);
    const e = toMin(end);
    if (s === null || e === null) return null;
    return Math.round(((e - s) / 60 - Number(meal || 0)) * 4) / 4;
  })();

  async function save() {
    if (!getToken()) { setMsg(needLogin()); return; }
    setSaving(true);
    setMsg("");
    const res = await fetch("/api/timecards", {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({
        sourceRef: entry.sourceRef,
        startTime: start || null,
        endTime: end || null,
        mealHours: Number(meal),
        paycode,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setMsg(data.error || "Save failed."); return; }
    setMsg("Saved.");
    onSaved();
  }

  const flag = edited
    ? preview === null || preview <= 0 || preview > 24 ? "Invalid hours" : "Edited"
    : "";
  const displayedHours = edited ? preview ?? entry.hours : entry.hours;

  return (
    <tr className="border-t">
      <td className="px-3 py-2">{entry.workDate}</td>
      <td className="px-3 py-2">
        <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="w-28 rounded border px-1 py-1" />
      </td>
      <td className="px-3 py-2">
        <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="w-28 rounded border px-1 py-1" />
      </td>
      <td className="px-3 py-2">
        <input type="number" step="0.25" min="0" max="24" value={meal} onChange={(e) => setMeal(e.target.value)} className="w-20 rounded border px-1 py-1" />
      </td>
      <td className="px-3 py-2">
        <select value={paycode} onChange={(e) => setPaycode(e.target.value)} className="rounded border px-1 py-1">
          {paycodes.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">{displayedHours}</td>
      <td className="px-3 py-2">{entry.department ?? "-"}</td>
      <td className="px-3 py-2">{entry.costCenter ?? "-"}</td>
      <td className="px-3 py-2 text-sm text-amber-700">{flag}</td>
      <td className="px-3 py-2">
        <button onClick={save} disabled={saving || !edited || preview === null || preview <= 0 || preview > 24} className="rounded bg-adp-red px-2 py-1 text-xs font-semibold text-white disabled:opacity-50">
          Save
        </button>
        {msg && <span className="ml-2 text-xs text-gray-600">{msg}</span>}
      </td>
    </tr>
  );
}

export default function TimecardGrid({
  entries,
  paycodes,
  totals,
  payRate,
  approved,
  associateId,
  period,
}: {
  entries: TimecardEntry[];
  paycodes: string[];
  totals: Totals;
  payRate: number;
  approved: boolean;
  associateId: string;
  period: string;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState("");

  async function setApproval(approve: boolean) {
    if (!getToken()) { setMsg(needLogin()); return; }
    const res = await fetch(approve ? "/api/timecards/approve" : "/api/timecards/unapprove", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ associateId, period }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error || "Could not update approval."); return; }
    setMsg(approve ? "Timecard approved." : "Approval removed.");
    router.refresh();
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4 rounded bg-white p-4 shadow-sm">
        <div className="text-sm">REG <strong>{totals.reg}h</strong></div>
        <div className="text-sm">OT <strong>{totals.ot}h</strong></div>
        <div className="text-sm">PTO <strong>{totals.pto}h</strong></div>
        <div className="text-sm">Total <strong>{totals.totalHours}h</strong></div>
        <div className="text-sm">Rate <strong>${money(payRate)}/h</strong></div>
        <div className="text-sm">Gross pay <strong>${money(totals.gross)}</strong></div>
        <span className={`rounded px-2 py-1 text-xs font-semibold ${approved ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>
          {approved ? "Approved" : "Not approved"}
        </span>
        <span className="ml-auto flex gap-2">
          <button onClick={() => setApproval(true)} className="rounded bg-green-700 px-3 py-1.5 text-sm font-semibold text-white">Approve</button>
          <button onClick={() => setApproval(false)} className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm">Unapprove</button>
        </span>
        {msg && <span className="w-full text-sm text-gray-600">{msg}</span>}
      </div>

      {entries.length === 0 ? (
        <p className="rounded bg-white p-4 text-sm text-gray-600 shadow-sm">
          No time entries for this employee and period yet. Lines arrive through the import endpoint
          (POST /payroll/v1/time-entries) and show up here.
        </p>
      ) : (
        <div className="overflow-x-auto rounded bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-100 text-left">
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">In</th>
                <th className="px-3 py-2">Out</th>
                <th className="px-3 py-2">Meal (h)</th>
                <th className="px-3 py-2">Paycode</th>
                <th className="px-3 py-2">Hours</th>
                <th className="px-3 py-2">Department</th>
                <th className="px-3 py-2">Cost center</th>
                <th className="px-3 py-2">Flag</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <Row key={JSON.stringify([e.sourceRef, e.startTime, e.endTime, e.mealHours, e.paycode, e.hours])} entry={e} paycodes={paycodes} onSaved={() => router.refresh()} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-gray-500">
        Edit In / Out / Meal / Paycode, then Save. Hours recompute as (Out - In) - Meal, rounded to the nearest 0.25. OT pays 1.5x; PTO (VAC, SICK, HOL) pays at the normal rate.
      </p>
    </div>
  );
}
