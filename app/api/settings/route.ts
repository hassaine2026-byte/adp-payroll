// GET /api/settings — app settings (outage switch, bulk-import rate limit).
// POST /api/settings — update settings, e.g. { "outage": true } or
// { "rateLimitEnabled": true }.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";
import type { Settings } from "@/lib/seed";

async function getSettings(): Promise<Settings> {
  const rows = (await readTable("settings")) as Settings[];
  const row = rows[0] ?? ({} as Partial<Settings>);
  // Older saved rows may predate the rate-limit fields; fill the defaults.
  return {
    id: row.id ?? "main",
    outage: row.outage === true,
    rateLimitEnabled: row.rateLimitEnabled === true,
    lastBulkImportAt: row.lastBulkImportAt ?? null,
  };
}

export async function GET(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const settings = await getSettings();
  return Response.json({ settings });
}

export async function POST(req: Request) {
  if (!requireAuth(req)) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const settings = await getSettings();
  if (typeof body.outage === "boolean") settings.outage = body.outage;
  if (typeof body.rateLimitEnabled === "boolean") settings.rateLimitEnabled = body.rateLimitEnabled;
  await writeTable("settings", [settings]);
  return Response.json({ settings });
}
