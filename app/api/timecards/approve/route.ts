// POST /api/timecards/approve — approve one employee's timecard for a period.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Approval } from "@/lib/seed";

export async function POST(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const { associateId, period } = body;
  if (!associateId || !period) {
    return Response.json({ error: "associateId and period are required." }, { status: 400 });
  }
  const approvals = (await readTable("approvals")) as Approval[];
  const existing = approvals.find((a) => a.associateId === associateId && a.period === period);
  if (existing) existing.approved = true;
  else approvals.push({ associateId, period, approved: true });
  await writeTable("approvals", approvals);
  return Response.json({ associateId, period, approved: true });
}
