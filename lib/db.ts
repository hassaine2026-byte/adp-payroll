// Data layer. All business code reads and writes through readTable / writeTable.
// Two backends behind this one interface:
//  - Blob backend when BLOB_READ_WRITE_TOKEN is set (used on Vercel).
//  - In-memory store otherwise (module-level Map). The app keeps working
//    without a Blob token, including on Vercel; the memory store lives for
//    the life of this server instance and is seeded with the practice data
//    from lib/seed.ts on first access, so the app always opens with the
//    practice company, paycodes and batches.
// A Postgres backend can be added later by adding one more backend here;
// route handlers never touch Blob, files, or SQL directly.

const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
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
    const { list } = await import("@vercel/blob");
    const key = `${BLOB_PREFIX}/${name}.json`;
    const { blobs } = await list({ prefix: key });
    const hit = blobs.find((b) => b.pathname === key);
    if (!hit) return [];
    const res = await fetch(hit.url);
    if (!res.ok) return [];
    return (await res.json()) as T[];
  }
  await ensureMemorySeeded();
  return deepCopy(memoryTables.get(name) ?? []) as T[];
}

// Save one table (overwrites the whole table).
export async function writeTable(name: string, rows: unknown[]): Promise<void> {
  if (useBlob) {
    const { put } = await import("@vercel/blob");
    await put(`${BLOB_PREFIX}/${name}.json`, JSON.stringify(rows, null, 2), {
      access: "public",
      addRandomSuffix: false,
    });
    return;
  }
  await ensureMemorySeeded();
  memoryTables.set(name, deepCopy(rows));
}
