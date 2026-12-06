import { requireAuth, unauthorized } from "@/lib/auth";
import { readTable, writeTable } from "@/lib/db";
import type { Batch } from "@/lib/seed";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!requireAuth(req)) return unauthorized();
  const { id } = await params;
  const batches = await readTable<Batch>("batches");
  const batch = batches.find((item) => item.id === id);
  if (!batch) return Response.json({ error: "Batch not found." }, { status: 404 });
  if (batch.status === "closed") return Response.json({ batch });
  batch.status = "closed";
  await writeTable("batches", batches);
  return Response.json({ batch });
}
