// POST /auth/login — issues a bearer token for the API.
// Returns a bearer token (1 hour) used by every other API route.
import { signToken } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password.trim() : "";
  if (username === "payroll" && password === "adp123") {
    const { token, expiresIn } = signToken("payroll");
    return Response.json({ token, expiresIn, tokenType: "Bearer" });
  }
  return Response.json({ error: "Invalid username or password." }, { status: 401 });
}
