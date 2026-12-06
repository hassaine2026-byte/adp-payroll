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
      return rows as T[];
    }
  } else if (memory.has(name)) {
    return copy(memory.get(name)) as T[];
  }
  // Defaults apply only to a table that has never been saved. Reading does not
  // write defaults: an initializing instance must not overwrite a concurrent save.
  return copy((await defaults())[name] ?? []) as T[];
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
