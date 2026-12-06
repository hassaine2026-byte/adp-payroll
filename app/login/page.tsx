// Browser sessions use an HttpOnly cookie; the API bearer token is for tools.
"use client";

import { useState } from "react";
import Link from "next/link";

type Notice = { kind: "error" | "success" | "info"; text: string };

function notifyAuthChanged() {
  window.dispatchEvent(new Event("adp-auth-change"));
}

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [token, setToken] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;

    // A failed re-login must not leave a previous session looking current.
    window.localStorage.removeItem("adp_token");
    window.localStorage.removeItem("adp_signed_in");
    setToken("");
    setShowToken(false);
    setNotice(null);
    setIsSubmitting(true);

    try {
      await fetch("/auth/logout", { method: "POST" });
      notifyAuthChanged();
      const res = await fetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // This demo account has no intentional whitespace in either field;
        // trim copy/paste padding so it cannot cause a false sign-in failure.
        body: JSON.stringify({ username: username.trim(), password: password.trim(), client: "browser" }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || typeof data.token !== "string" || !data.token) {
        setNotice({
          kind: "error",
          text: "Those credentials didn’t match. Check the username and password, including any extra spaces, and try again.",
        });
        return;
      }

      window.localStorage.setItem("adp_signed_in", "1");
      notifyAuthChanged();
      setToken(data.token);
      setShowToken(false);
      setNotice({
        kind: "success",
        text: "Signed in. This browser will stay signed in until you sign out.",
      });
    } catch {
      setNotice({
        kind: "error",
        text: "Couldn’t reach the payroll sign-in service. Check your connection and try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setNotice({ kind: "success", text: "Bearer token copied for Postman." });
    } catch {
      setShowToken(true);
      setNotice({ kind: "info", text: "Copy is unavailable here. Select the token below to copy it." });
    }
  }

  return (
    <div className="mx-auto max-w-md rounded bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold">Sign in to ADP Payroll</h1>
      <p className="mt-1 text-sm text-gray-600">
        Sign in to manage payroll batches and use the integration API.
      </p>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-sm" htmlFor="username">
          Username
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1 w-full rounded border px-2 py-2"
          />
        </label>

        <label className="block text-sm" htmlFor="password">
          Password
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border px-2 py-2"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-pressed={showPassword}
            className="text-sm text-adp-red underline underline-offset-2"
          >
            {showPassword ? "Hide password" : "Show password"}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded bg-adp-red px-4 py-2 text-sm font-semibold text-white hover:bg-adp-darkred disabled:cursor-wait disabled:opacity-60"
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
          </button>
          {token && (
            <Link href="/" className="rounded border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
              Open dashboard
            </Link>
          )}
        </div>
      </form>

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`mt-4 rounded px-3 py-2 text-sm ${
            notice.kind === "error"
              ? "bg-red-50 text-red-800"
              : notice.kind === "success"
                ? "bg-green-50 text-green-800"
                : "bg-blue-50 text-blue-800"
          }`}
        >
          {notice.text}
        </p>
      )}

      {token && (
        <div className="mt-4 border-t pt-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">API bearer token (Postman / middleware)</p>
            <button
              type="button"
              onClick={() => setShowToken((visible) => !visible)}
              aria-expanded={showToken}
              className="text-sm text-adp-red underline underline-offset-2"
            >
              {showToken ? "Hide token" : "Show token"}
            </button>
          </div>
          {showToken && (
            <div className="mt-2">
              <p className="break-all rounded bg-gray-100 p-2 font-mono text-xs">{token}</p>
              <button
                type="button"
                onClick={copyToken}
                className="mt-2 rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
              >
                Copy token
              </button>
            </div>
          )}
        </div>
      )}

      <p className="mt-4 text-xs text-gray-500">
        Your browser session is stored in a protected cookie until you sign out. The separate API bearer token expires after 3,600 seconds.
      </p>
    </div>
  );
}
