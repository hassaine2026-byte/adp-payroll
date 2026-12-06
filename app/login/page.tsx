// Sign in page. Issues a bearer token for the API (used by Postman and by
// the in-app actions). Sample login: payroll / adp123.
"use client";

import { useState } from "react";

export default function LoginPage() {
  const [username, setUsername] = useState("payroll");
  const [password, setPassword] = useState("adp123");
  const [msg, setMsg] = useState("");
  const [token, setToken] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error || "Sign-in failed."); return; }
    window.localStorage.setItem("adp_token", data.token);
    setToken(data.token);
    setMsg(`Signed in. Token is good for ${data.expiresIn} seconds.`);
  }

  function signOut() {
    window.localStorage.removeItem("adp_token");
    setToken("");
    setMsg("Signed out.");
  }

  return (
    <div className="mx-auto max-w-md rounded bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold">Sign in</h1>
      <p className="mt-1 text-sm text-gray-600">
        Sample login for the payroll app. The token is stored in this browser and sent with API calls.
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-sm">
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5" />
        </label>
        <label className="block text-sm">
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded border px-2 py-1.5" />
        </label>
        <button className="rounded bg-adp-red px-4 py-2 text-sm font-semibold text-white hover:bg-adp-darkred">
          Sign in
        </button>
        <button type="button" onClick={signOut} className="ml-2 rounded border border-gray-300 px-4 py-2 text-sm">
          Sign out
        </button>
      </form>
      {msg && <p className="mt-3 text-sm text-gray-600">{msg}</p>}
      {token && (
        <div className="mt-3">
          <p className="text-sm font-semibold">Bearer token (paste into Postman):</p>
          <p className="mt-1 break-all rounded bg-gray-100 p-2 text-xs">{token}</p>
        </div>
      )}
    </div>
  );
}
