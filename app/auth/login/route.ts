// POST /auth/login — issues a bearer token for the API.
// Returns a bearer token (1 hour) used by every other API route.
import { sessionCookie, signToken } from "@/lib/auth";

export async function POST(req: Request) {
  const parsed = await req.json().catch(() => ({}));
  const body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password.trim() : "";
  if (username === "payroll" && password === "adp123") {
    const { token, expiresIn } = signToken("payroll");
    const response = Response.json(
      { token, expiresIn, tokenType: "Bearer" },
      { headers: { "Cache-Control": "no-store" } }
    );
    if (body.client === "browser") response.headers.append("Set-Cookie", sessionCookie("payroll"));
    return response;
  }
  return Response.json(
    { error: "Invalid username or password." },
    { status: 401, headers: { "Cache-Control": "no-store" } }
  );
}
