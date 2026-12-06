"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function AuthControl() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const res = await fetch("/auth/session", { cache: "no-store" });
        if (res.ok) {
          if (active) setSignedIn(true);
          window.localStorage.setItem("adp_signed_in", "1");
          window.localStorage.removeItem("adp_token");
          return;
        }
      } catch {
        // A legacy token may still upgrade if the session check was offline.
      }

      const legacyToken = window.localStorage.getItem("adp_token");
      if (legacyToken) {
        try {
          const migrated = await fetch("/auth/session", {
            method: "POST",
            headers: { Authorization: `Bearer ${legacyToken}` },
          });
          if (migrated.ok) {
            window.localStorage.setItem("adp_signed_in", "1");
            window.localStorage.removeItem("adp_token");
            if (active) setSignedIn(true);
            return;
          }
        } catch {
          // Fall through and show signed out when no valid cookie is available.
        }
      }

      window.localStorage.removeItem("adp_signed_in");
      window.localStorage.removeItem("adp_token");
      if (active) setSignedIn(false);
    };
    const onAuthChanged = () => { void refresh(); };
    void refresh();
    window.addEventListener("storage", onAuthChanged);
    window.addEventListener("adp-auth-change", onAuthChanged);
    return () => {
      active = false;
      window.removeEventListener("storage", onAuthChanged);
      window.removeEventListener("adp-auth-change", onAuthChanged);
    };
  }, []);

  async function signOut() {
    window.localStorage.removeItem("adp_token");
    window.localStorage.removeItem("adp_signed_in");
    await fetch("/auth/logout", { method: "POST" }).catch(() => undefined);
    window.dispatchEvent(new Event("adp-auth-change"));
    setSignedIn(false);
    router.push("/login");
  }

  if (signedIn === null) {
    return <span className="ml-auto text-sm text-white/75" aria-live="polite">Checking session…</span>;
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
