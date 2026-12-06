// Add employee form (Employees page).
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authHeaders, getToken, needLogin } from "./api";

export default function AddEmployeeForm() {
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!getToken()) { setMsg(needLogin()); return; }
    const form = new FormData(e.currentTarget);
    const body = {
      associateId: String(form.get("associateId") || "").trim(),
      name: String(form.get("name") || "").trim(),
      department: String(form.get("department") || "").trim(),
      payRate: Number(form.get("payRate")),
    };
    const res = await fetch("/api/employees", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error || "Could not add the employee."); return; }
    setMsg(`Added ${body.name} (${body.associateId}).`);
    e.currentTarget.reset();
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm">
        Associate ID
        <input name="associateId" required placeholder="A-1006" className="mt-1 w-full rounded border px-2 py-1.5" />
      </label>
      <label className="text-sm">
        Name
        <input name="name" required placeholder="Full name" className="mt-1 w-full rounded border px-2 py-1.5" />
      </label>
      <label className="text-sm">
        Department
        <input name="department" required placeholder="Implementation" className="mt-1 w-full rounded border px-2 py-1.5" />
      </label>
      <label className="text-sm">
        Hourly pay rate ($)
        <input name="payRate" required type="number" step="0.01" min="0.01" placeholder="60.00" className="mt-1 w-full rounded border px-2 py-1.5" />
      </label>
      <div className="sm:col-span-2 lg:col-span-4">
        <button className="rounded bg-adp-red px-4 py-2 text-sm font-semibold text-white hover:bg-adp-darkred">
          Add employee
        </button>
        {msg && <span className="ml-3 text-sm text-gray-600">{msg}</span>}
      </div>
    </form>
  );
}
