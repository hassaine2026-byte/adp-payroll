// GET /api/batches/:id — one batch with every line and totals.
// A closed batch is read-only; its stored gross is shown when it has no lines.
import { readTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import { payTotals, type Batch, type Employee, type TimeEntry } from "@/lib/seed";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!requireAuth(req)) return unauthorized();
  const { id } = await params;
  const batches = (await readTable("batches")) as Batch[];
  const batch = batches.find((b) => b.id === id);
  if (!batch) {
    return Response.json({ error: `Unknown batch: ${id}.` }, { status: 404 });
  }
  const entries = ((await readTable("timeEntries")) as TimeEntry[]).filter(
    (e) => e.batchId === batch.id
  );
  const employees = (await readTable("employees")) as Employee[];
  const byId = new Map(employees.map((e) => [e.associateId, e]));
  let totalHours = 0;
  let gross = 0;
  for (const e of entries) {
    const emp = byId.get(e.associateId);
    if (!emp) continue;
    totalHours += e.hours;
    gross += payTotals([e], emp.payRate).gross;
  }
  // Closed batch with no lines keeps its seed gross figure.
  if (entries.length === 0 && batch.gross !== undefined) gross = batch.gross;
  return Response.json({
    batch,
    entries,
    totals: { lines: entries.length, totalHours, gross },
  });
}
