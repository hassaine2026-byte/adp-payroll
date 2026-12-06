// Data layer. All business code reads and writes through readTable / writeTable.
// Two backends behind this one interface:
//  - Blob backend when BLOB_READ_WRITE_TOKEN is set (used on Vercel).
//  - Local JSON files under data/tables/ otherwise (local dev only).
// A Postgres backend can be added later by adding one more backend here;
// route handlers never touch Blob, files, or SQL directly.
import fs from "node:fs";
import path from "node:path";

const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
const isVercel = process.env.VERCEL === "1";

if (isVercel && !useBlob) {
  throw new Error(
    "BLOB_READ_WRITE_TOKEN is required on Vercel. Connect the Blob store to this project; the app will not silently fall back to local files."
  );
}

const LOCAL_DIR = path.join(process.cwd(), "data", "tables");
const BLOB_PREFIX = "adp-payroll/tables";

function localPath(name: string) {
  return path.join(LOCAL_DIR, `${name}.json`);
}

// Read one table. Returns an empty array when the table does not exist yet.
export async function readTable(name: string): Promise<any[]> {
  if (useBlob) {
    const { list } = await import("@vercel/blob");
    const key = `${BLOB_PREFIX}/${name}.json`;
    const { blobs } = await list({ prefix: key });
    const hit = blobs.find((b) => b.pathname === key);
    if (!hit) return [];
    const res = await fetch(hit.url);
    if (!res.ok) return [];
    return (await res.json()) as any[];
  }
  const file = localPath(name);
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Save one table (overwrites the whole table).
export async function writeTable(name: string, rows: any[]): Promise<void> {
  if (useBlob) {
    const { put } = await import("@vercel/blob");
    await put(`${BLOB_PREFIX}/${name}.json`, JSON.stringify(rows, null, 2), {
      access: "public",
      addRandomSuffix: false,
    });
    return;
  }
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  fs.writeFileSync(localPath(name), JSON.stringify(rows, null, 2));
}
