// Reference data for the ADP Payroll practice app. Payroll batches, timecards,
// imports, and approvals start empty and arrive through the integration API.
import { readTable } from "./db";

export type Employee = {
  associateId: string;
  name: string;
  department: string;
  status: "Active" | "Inactive";
  payRate: number;
};

export type Paycode = { code: string; name: string; multiplier: number };

export type Batch = {
  id: string;
  payPeriodStart: string;
  payPeriodEnd: string;
  status: "open" | "closed";
  gross?: number;
};

export type TimeEntry = {
  sourceRef: string;
  associateId: string;
  workDate: string;
  startTime: string | null;
  endTime: string | null;
  mealHours: number;
  paycode: string;
  hours: number;
  batchId: string;
  corrections?: { correctedAt: string; before: Record<string, unknown>; after: Record<string, unknown> }[];
};

export type ImportResult = { sourceRef: string; status: number; code?: string; error?: string };

export type ImportRecord = {
  operation?: "correction";
  id: string;
  receivedAt: string;
  batchId: string;
  lines: number;
  accepted: number;
  rejected: number;
  results: ImportResult[];
};

export type Approval = { associateId: string; period: string; approved: boolean };

export const seedEmployees: Employee[] = [
  { associateId: "A-1001", name: "Sarah Chen", department: "Implementation", status: "Active", payRate: 62.5 },
  { associateId: "A-1002", name: "Marcus Webb", department: "Support", status: "Active", payRate: 58.0 },
  { associateId: "A-1003", name: "Priya Nair", department: "Implementation", status: "Active", payRate: 55.0 },
  { associateId: "A-1004", name: "Tom Alvarez", department: "Field Services", status: "Active", payRate: 60.0 },
  { associateId: "A-1005", name: "Lena Fischer", department: "Implementation", status: "Active", payRate: 57.0 },
];

export const seedPaycodes: Paycode[] = [
  { code: "REG", name: "Regular Hours", multiplier: 1 },
  { code: "OT", name: "Overtime", multiplier: 1.5 },
  { code: "VAC", name: "Vacation", multiplier: 1 },
  { code: "SICK", name: "Sick Leave", multiplier: 1 },
  { code: "HOL", name: "Holiday", multiplier: 1 },
  { code: "TRVL", name: "Travel", multiplier: 1 },
];

export const seedBatches: Batch[] = [];

// Gross pay for one employee's entries. OT pays 1.5x; VAC/SICK/HOL pay at
// the normal rate (grouped as PTO in the totals).
export function payTotals(entries: TimeEntry[], payRate: number) {
  let reg = 0;
  let ot = 0;
  let pto = 0;
  for (const e of entries) {
    if (e.paycode === "REG") reg += e.hours;
    else if (e.paycode === "OT") ot += e.hours;
    else pto += e.hours; // VAC, SICK, HOL, TRVL all pay at the normal rate
  }
  const gross = reg * payRate + ot * payRate * 1.5 + pto * payRate;
  return { reg, ot, pto, totalHours: reg + ot + pto, gross };
}

// Find a batch by pay period, or null.
export async function findBatchByPeriod(start: string, end: string): Promise<Batch | null> {
  const batches = (await readTable("batches")) as Batch[];
  return batches.find((b) => b.payPeriodStart === start && b.payPeriodEnd === end) ?? null;
}
