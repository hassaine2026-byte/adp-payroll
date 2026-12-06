"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CloseBatchButton({ batchId }: { batchId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function closeBatch() {
    setPending(true);
    setMessage("");
    try {
      const res = await fetch(`/api/batches/${encodeURIComponent(batchId)}/close`, { method: "POST" });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage(result.error || "Could not close batch. Sign in and try again."); return; }
      router.refresh();
    } catch { setMessage("Could not reach payroll. Try again."); }
    finally { setPending(false); }
  }
  return <div className="mt-4 rounded bg-white p-4 shadow-sm">
    {!confirming ? <button type="button" onClick={() => setConfirming(true)} className="rounded border border-red-700 px-3 py-2 text-sm font-semibold text-red-700">Close batch</button> : <div>
      <p className="mb-2 text-sm">Close this batch? It will stop accepting imports and corrections.</p>
      <div className="flex gap-2"><button type="button" disabled={pending} onClick={closeBatch} className="rounded bg-adp-red px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Closing…" : "Confirm close"}</button>
      <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="rounded border px-3 py-2 text-sm">Cancel</button></div>
    </div>}
    {message && <p role="alert" className="mt-2 text-sm text-red-700">{message}</p>}
  </div>;
}
