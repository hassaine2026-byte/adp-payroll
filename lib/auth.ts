// Bearer token auth for the API. Login issues a signed token (1 hour);
// every other API route checks it. The token is stateless (HMAC signed),
// so it works the same on local dev and on Vercel.
import crypto from "node:crypto";

const SECRET = process.env.ADP_SESSION_SECRET || "adp-sample-secret-change-me";
if (process.env.VERCEL && !process.env.ADP_SESSION_SECRET) {
  throw new Error("ADP_SESSION_SECRET must be configured for Vercel deployments.");
}
const ONE_HOUR_MS = 60 * 60 * 1000;
export const SESSION_COOKIE = "adp_session";
const TEN_YEARS_SECONDS = 10 * 365 * 24 * 60 * 60;

export function signToken(username: string): { token: string; expiresIn: number } {
  const exp = Date.now() + ONE_HOUR_MS;
  const payload = `${username}.${exp}`;
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");
  const token = Buffer.from(`${payload}.${sig}`).toString("base64url");
  return { token, expiresIn: 3600 };
}

function signPersistentSession(username: string): string {
  // exp=0 is a server-signed browser session which ends only when its cookie
  // is cleared. API bearer tokens remain short-lived for integrations.
  const payload = `${username}.0`;
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

function cookieOptions(maxAge: number) {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

export function sessionCookie(username: string): string {
  return `${SESSION_COOKIE}=${signPersistentSession(username)}; ${cookieOptions(TEN_YEARS_SECONDS)}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${cookieOptions(0)}; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

export function verifyToken(token: string): boolean {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const [username, exp, sig] = decoded.split(".");
    if (!username || exp === undefined || !sig) return false;
    if (exp !== "0" && (!Number.isFinite(Number(exp)) || Number(exp) < Date.now())) return false;
    const expected = crypto.createHmac("sha256", SECRET).update(`${username}.${exp}`).digest("hex");
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

// True when the request carries a valid Bearer token.
export function requireAuth(req: Request): boolean {
  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (token !== "" && verifyToken(token)) return true;
  const cookies = req.headers.get("cookie") || "";
  const session = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const cookieToken = session?.slice(SESSION_COOKIE.length + 1) ?? "";
  return cookieToken !== "" && verifyToken(cookieToken);
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized. Send Authorization: Bearer <token>." }, { status: 401 });
}
