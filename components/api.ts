// Small client helpers for API calls from the browser.
// Browser requests authenticate with the HttpOnly same-origin session cookie.
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("adp_signed_in");
}

export function authHeaders(): HeadersInit {
  return { "Content-Type": "application/json" };
}

export function needLogin(): string {
  return "Sign in first (top right) to use this action.";
}
