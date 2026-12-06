// GET /api/employees/:associateId — one employee, 404 when unknown.
import { readTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Employee } from "@/lib/seed";

export async function GET(req: Request, { params }: { params: Promise<{ associateId: string }> }) {
  if (!requireAuth(req)) return unauthorized();
  const { associateId } = await params;
  const employees = (await readTable("employees")) as Employee[];
  const employee = employees.find((e) => e.associateId === associateId);
  if (!employee) {
    return Response.json({ error: `Unknown associate ID: ${associateId}.` }, { status: 404 });
  }
  return Response.json({ employee });
}
