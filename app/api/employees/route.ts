// GET /api/employees — list all employees.
// POST /api/employees — add one employee.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Employee } from "@/lib/seed";

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const employees = (await readTable("employees")) as Employee[];
  return Response.json({ employees });
}

export async function POST(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const { associateId, name, department, payRate, status, workAssignmentId, positionId } = body;
  if (!associateId || !name || !department || payRate === undefined) {
    return Response.json(
      { error: "associateId, name, department and payRate are required." },
      { status: 400 }
    );
  }
  if (typeof payRate !== "number" || payRate <= 0) {
    return Response.json({ error: "payRate must be a number above 0." }, { status: 400 });
  }
  if (workAssignmentId !== undefined && typeof workAssignmentId !== "string") {
    return Response.json({ error: "workAssignmentId must be a string." }, { status: 400 });
  }
  if (positionId !== undefined && typeof positionId !== "string") {
    return Response.json({ error: "positionId must be a string." }, { status: 400 });
  }
  const employees = (await readTable("employees")) as Employee[];
  if (employees.some((e) => e.associateId === associateId)) {
    return Response.json({ error: `Employee ${associateId} already exists.` }, { status: 409 });
  }
  const employee: Employee = {
    associateId,
    name,
    department,
    status: status === "Inactive" ? "Inactive" : "Active",
    payRate,
    ...(typeof workAssignmentId === "string" && workAssignmentId ? { workAssignmentId } : {}),
    ...(typeof positionId === "string" && positionId ? { positionId } : {}),
  };
  employees.push(employee);
  await writeTable("employees", employees);
  return Response.json({ employee }, { status: 201 });
}
