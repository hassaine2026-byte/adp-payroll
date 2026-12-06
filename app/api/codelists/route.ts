// GET /api/codelists — the reference lists an integration reads before it
// sends hours: pay cycles, earnings (paycodes), and pay rates. Real ADP
// exposes these as codelist endpoints; the sender looks up what is allowed
// instead of guessing a code.
import { readTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Employee, Paycode } from "@/lib/seed";

const PAY_CYCLES = [
  { code: "WEEKLY", name: "Weekly" },
  { code: "BIWEEKLY", name: "Bi-weekly" },
  { code: "SEMIMONTHLY", name: "Semi-monthly" },
  { code: "MONTHLY", name: "Monthly" },
];

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const paycodes = (await readTable("paycodes")) as Paycode[];
  const employees = (await readTable("employees")) as Employee[];
  return Response.json({
    payCycles: PAY_CYCLES,
    earnings: paycodes.map((p) => ({ code: p.code, name: p.name, multiplier: p.multiplier })),
    payRates: employees.map((e) => ({
      associateId: e.associateId,
      name: e.name,
      payRate: e.payRate,
    })),
  });
}
