// Each Vercel project connects to its own private Blob store. The app prefix
// is a second isolation boundary. Memory is exclusively for local practice.
import { get, put } from "@vercel/blob";

const PREFIX = "adp-payroll/tables";
const persistent = process.env.VERCEL === "1" || !!process.env.BLOB_READ_WRITE_TOKEN;
const memory = new Map<string, unknown[]>();

async function defaults(): Promise<Record<string, unknown[]>> {
  const s = await import("./seed");
  return { employees: s.seedEmployees, paycodes: s.seedPaycodes, batches: [], timeEntries: [], imports: [], approvals: [], importJobs: [], settings: [{ id: "main", outage: false, rateLimitEnabled: false, lastBulkImportAt: null }] };
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function readTable<T extends Record<string, unknown> = Record<string, unknown>>(name: string): Promise<T[]> {
  if (persistent) {
    // Read origin storage, not a cached version of an overwritten table.
    // Missing credentials and storage failures throw; never substitute empty data.
    const result = await get(`${PREFIX}/${name}.json`, { access: "private", useCache: false });
    if (result && result.statusCode === 200) {
      const rows: unknown = await new Response(result.stream).json();
      if (!Array.isArray(rows)) throw new Error(`Invalid persisted table: ${name}`);
      return withEmployeeIds(name, rows as T[]);
    }
  } else if (memory.has(name)) {
    return withEmployeeIds(name, copy(memory.get(name)) as T[]);
  }
  // Defaults apply only to a table that has never been saved. Reading does not
  // write defaults: an initializing instance must not overwrite a concurrent save.
  return withEmployeeIds(name, copy((await defaults())[name] ?? []) as T[]);
}

// Backfill for employee rows saved before workAssignmentId/positionId existed:
// derive them from the associate ID (A-1001 -> WA-1001 / PF-1001), the same
// convention the seed uses. Without this, the import's workAssignmentId check
// silently skips when the stored employee has no ID yet, because the seed only
// applies to a table that has never been saved. Read-time only; nothing is
// written back, so concurrent instances cannot race.
function withEmployeeIds<T extends Record<string, unknown>>(name: string, rows: T[]): T[] {
  if (name !== "employees") return rows;
  return rows.map((r) => {
    const num = String(r.associateId ?? "").replace(/^A-/, "");
    if (!num) return r;
    return {
      ...r,
      workAssignmentId: (r.workAssignmentId as string) || `WA-${num}`,
      positionId: (r.positionId as string) || `PF-${num}`,
    };
  });
}

export async function writeTable(name: string, rows: unknown[]): Promise<void> {
  if (persistent) {
    await put(`${PREFIX}/${name}.json`, JSON.stringify(rows, null, 2), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
    return;
  }
  memory.set(name, copy(rows));
}
