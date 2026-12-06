// POST /auth/login — sample login. Username `payroll`, password `adp123`.
// Returns a bearer token (1 hour) used by every other API route.
import { signToken } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.username === "payroll" && body.password === "adp123") {
    const { token, expiresIn } = signToken("payroll");
    return Response.json({ token, expiresIn, tokenType: "Bearer" });
  }
  return Response.json({ error: "Invalid username or password." }, { status: 401 });
}
