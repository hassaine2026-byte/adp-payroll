// GET /api/paycodes — the ADP paycode list.
import { readTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Paycode } from "@/lib/seed";

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const paycodes = (await readTable("paycodes")) as Paycode[];
  return Response.json({ paycodes });
}
