// GET /api/employees/:associateId — one employee, 404 when unknown.
import { readTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Employee } from "@/lib/seed";

export async function GET(req: Request, { params }: { params: { associateId: string } }) {
  if (!requireAuth(req)) return unauthorized();
  const employees = (await readTable("employees")) as Employee[];
  const employee = employees.find((e) => e.associateId === params.associateId);
  if (!employee) {
    return Response.json({ error: `Unknown associate ID: ${params.associateId}.` }, { status: 404 });
  }
  return Response.json({ employee });
}
