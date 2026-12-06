// "Simulate ADP outage" switch. Stored in the DB settings table, so the
// import endpoint sees it too: while on, POST /payroll/v1/time-entries
// answers 500.
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authHeaders, getToken, needLogin } from "./api";

export default function OutageToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function toggle() {
    if (!getToken()) { setMsg(needLogin()); return; }
    const next = !on;
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ outage: next }),
    });
    if (!res.ok) { setMsg("Could not save the setting."); return; }
    setOn(next);
    setMsg(next ? "Outage simulation is ON. Imports will fail with 500." : "Outage simulation is off.");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        onClick={toggle}
        className={`rounded px-4 py-2 text-sm font-semibold text-white ${on ? "bg-red-700" : "bg-gray-500"}`}
      >
        {on ? "Outage simulation: ON" : "Simulate ADP outage"}
      </button>
      {msg && <span className="text-sm text-gray-600">{msg}</span>}
    </div>
  );
}
