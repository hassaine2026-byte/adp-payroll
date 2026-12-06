// "Bulk import rate limit" switch. Stored in the DB settings table, so the
// import endpoint sees it too: while on, a second bulk import within 30
// seconds of the previous one answers 429 with a Retry-After header.
// Off by default, so normal testing and middleware re-sends are never
// blocked by surprise.
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authHeaders, getToken, needLogin } from "./api";

export default function RateLimitToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function toggle() {
    if (!getToken()) { setMsg(needLogin()); return; }
    const next = !on;
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ rateLimitEnabled: next }),
    });
    if (!res.ok) { setMsg("Could not save the setting."); return; }
    setOn(next);
    setMsg(next ? "Rate limit is ON. A second bulk import within 30 seconds will get 429." : "Rate limit is off.");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        onClick={toggle}
        className={`rounded px-4 py-2 text-sm font-semibold text-white ${on ? "bg-amber-700" : "bg-gray-500"}`}
      >
        {on ? "Bulk import rate limit: ON" : "Turn on bulk import rate limit"}
      </button>
      {msg && <span className="text-sm text-gray-600">{msg}</span>}
    </div>
  );
}
