// Small client helpers for API calls from the browser.
// The bearer token is stored in localStorage after sign-in.
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("adp_token");
}

export function authHeaders(): HeadersInit {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
}

export function needLogin(): string {
  return "Sign in first (top right) to use this action.";
}
