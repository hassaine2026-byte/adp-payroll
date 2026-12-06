import { requireAuth, sessionCookie, verifyToken } from "@/lib/auth";

export async function GET(req: Request) {
  if (!requireAuth(req)) return Response.json({ signedIn: false }, { status: 401 });
  return Response.json({ signedIn: true }, { headers: { "Cache-Control": "no-store" } });
}

// Upgrade a browser's previous one-hour localStorage token to an HttpOnly
// persistent cookie without interrupting an already signed-in user.
export async function POST(req: Request) {
  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token || !verifyToken(token)) {
    return Response.json({ error: "A valid bearer token is required." }, { status: 401 });
  }
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": sessionCookie("payroll"), "Cache-Control": "no-store" },
  });
}
