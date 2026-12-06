// GET /api/imports — the import log, newest first.
import { readTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { ImportRecord } from "@/lib/seed";

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const imports = (await readTable("imports")) as ImportRecord[];
  const sorted = [...imports].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  return Response.json({ imports: sorted });
}
