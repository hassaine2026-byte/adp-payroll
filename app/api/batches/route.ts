// GET /api/batches — list all payroll batches.
// POST /api/batches — create the open batch for a pay period, or return the
// one that already exists for that period.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import { findBatchByPeriod, type Batch } from "@/lib/seed";

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const batches = (await readTable("batches")) as Batch[];
  return Response.json({ batches });
}

export async function POST(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const { payPeriodStart, payPeriodEnd } = body;
  if (!payPeriodStart || !payPeriodEnd) {
    return Response.json({ error: "payPeriodStart and payPeriodEnd are required." }, { status: 400 });
  }
  if (payPeriodEnd < payPeriodStart) {
    return Response.json({ error: "payPeriodEnd must be on or after payPeriodStart." }, { status: 400 });
  }
  const existing = await findBatchByPeriod(payPeriodStart, payPeriodEnd);
  if (existing) return Response.json({ batch: existing });
  const batches = (await readTable("batches")) as Batch[];
  // New batch id is built from the period start date.
  const batch: Batch = {
    id: `B-${payPeriodStart}`,
    payPeriodStart,
    payPeriodEnd,
    status: "open",
  };
  batches.push(batch);
  await writeTable("batches", batches);
  return Response.json({ batch }, { status: 201 });
}
