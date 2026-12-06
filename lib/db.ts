// Data layer. All business code reads and writes through readTable / writeTable.
// Two backends behind this one interface:
//  - Blob backend on Vercel (OIDC + connected store), or with an explicit
//    local read/write token.
//  - In-memory store otherwise (module-level Map), useful for local practice.
// A Postgres backend can be added later by adding one more backend here;
// route handlers never touch Blob, files, or SQL directly.

const useBlob = process.env.VERCEL === "1" || !!process.env.BLOB_READ_WRITE_TOKEN;
const BLOB_PREFIX = "adp-payroll/tables";

// ---- In-memory fallback (no Blob token) ----

const memoryTables = new Map<string, unknown[]>();
let memorySeeded = false;
let memorySeedPromise: Promise<void> | null = null;

function deepCopy<T>(rows: T[]): T[] {
  return JSON.parse(JSON.stringify(rows)) as T[];
}

// Seed the memory store from lib/seed.ts on first access. The seed data is
// copied in directly (not through seedAll/writeTable) so seeding can never
// recurse back into this function.
async function ensureMemorySeeded(): Promise<void> {
  if (memorySeeded) return;
  if (memorySeedPromise) return memorySeedPromise;
  memorySeedPromise = (async () => {
    const s = await import("./seed");
    memoryTables.set("employees", deepCopy(s.seedEmployees));
    memoryTables.set("paycodes", deepCopy(s.seedPaycodes));
    memoryTables.set("batches", deepCopy(s.seedBatches));
    memoryTables.set("timeEntries", []);
    memoryTables.set("imports", []);
    memoryTables.set("approvals", []);
    memoryTables.set("settings", [{ id: "main", outage: false }]);
    memorySeeded = true;
  })();
  return memorySeedPromise;
}

// Read one table. Returns an empty array when the table does not exist yet.
export async function readTable<T extends Record<string, unknown> = Record<string, unknown>>(
  name: string
): Promise<T[]> {
  if (useBlob) {
    const { get, list } = await import("@vercel/blob");
    const key = `${BLOB_PREFIX}/${name}.json`;
    const { blobs } = await list({ prefix: key });
    const hit = blobs.find((b) => b.pathname === key);
    if (hit) {
      const result = await get(key, { access: "private" });
      if (result && result.statusCode !== 304) {
        return (await new Response(result.stream).json()) as T[];
      }
    }

    // First access seeds reference/master data while keeping payroll work
    // tables empty. Persist it so serverless instances share one source.
    const s = await import("./seed");
    const defaults: Record<string, unknown[]> = {
      employees: s.seedEmployees,
      paycodes: s.seedPaycodes,
      batches: s.seedBatches,
      timeEntries: [],
      imports: [],
      approvals: [],
      settings: [{ id: "main", outage: false }],
    };
    const rows = defaults[name] ?? [];
    await writeTable(name, rows);
    return deepCopy(rows) as T[];
  }
  await ensureMemorySeeded();
  return deepCopy(memoryTables.get(name) ?? []) as T[];
}

// Save one table (overwrites the whole table).
export async function writeTable(name: string, rows: unknown[]): Promise<void> {
  if (useBlob) {
    const { put } = await import("@vercel/blob");
    await put(`${BLOB_PREFIX}/${name}.json`, JSON.stringify(rows, null, 2), {
      access: "private",
      addRandomSuffix: false,
    });
    return;
  }
  await ensureMemorySeeded();
  memoryTables.set(name, deepCopy(rows));
}
