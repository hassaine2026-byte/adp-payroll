"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function hasSession(): boolean {
  const token = window.localStorage.getItem("adp_token");
  if (!token) return false;

  try {
    const normalized = token.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = window.atob(normalized);
    const expiresAt = Number(decoded.split(".")[1]);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      window.localStorage.removeItem("adp_token");
      return false;
    }
    return true;
  } catch {
    window.localStorage.removeItem("adp_token");
    return false;
  }
}

export default function AuthControl() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const refresh = () => setSignedIn(hasSession());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("adp-auth-change", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("adp-auth-change", refresh);
    };
  }, []);

  function signOut() {
    window.localStorage.removeItem("adp_token");
    window.dispatchEvent(new Event("adp-auth-change"));
    setSignedIn(false);
    router.push("/login");
  }

  if (!signedIn) {
    return (
      <Link href="/login" className="ml-auto rounded bg-white/15 px-3 py-1 text-sm hover:bg-white/25">
        Sign in
      </Link>
    );
  }

  return (
    <div className="ml-auto flex items-center gap-3">
      <span className="text-sm text-white/85">Signed in</span>
      <button
        type="button"
        onClick={signOut}
        className="rounded bg-white/15 px-3 py-1 text-sm hover:bg-white/25"
      >
        Sign out
      </button>
    </div>
  );
}
