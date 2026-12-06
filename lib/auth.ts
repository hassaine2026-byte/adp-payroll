// Bearer token auth for the API. Login issues a signed token (1 hour);
// every other API route checks it. The token is stateless (HMAC signed),
// so it works the same on local dev and on Vercel.
import crypto from "node:crypto";

const SECRET = process.env.ADP_SESSION_SECRET || "adp-sample-secret-change-me";
const ONE_HOUR_MS = 60 * 60 * 1000;

export function signToken(username: string): { token: string; expiresIn: number } {
  const exp = Date.now() + ONE_HOUR_MS;
  const payload = `${username}.${exp}`;
  const sig = crypto.createHmac("sha256", SECRET).update(payload).digest("hex");
  const token = Buffer.from(`${payload}.${sig}`).toString("base64url");
  return { token, expiresIn: 3600 };
}

export function verifyToken(token: string): boolean {
  try {
    const decoded = Buffer.from(token, "base64url").toString("utf8");
    const [username, exp, sig] = decoded.split(".");
    if (!username || !exp || !sig) return false;
    if (Number(exp) < Date.now()) return false;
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
  return token !== "" && verifyToken(token);
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized. Send Authorization: Bearer <token>." }, { status: 401 });
}
