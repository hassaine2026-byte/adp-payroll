// "Reset to sample data" button. Calls POST /api/seed, which restores all
// tables to the seed data. No auth needed (sample app).
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ResetButton() {
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function reset() {
    if (!window.confirm("Reset all data back to the sample data? Imported lines will be removed.")) return;
    const res = await fetch("/api/seed", { method: "POST" });
    if (!res.ok) { setMsg("Reset failed."); return; }
    setMsg("Sample data restored.");
    router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button onClick={reset} className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-100">
        Reset to sample data
      </button>
      {msg && <span className="text-sm text-gray-600">{msg}</span>}
    </span>
  );
}
