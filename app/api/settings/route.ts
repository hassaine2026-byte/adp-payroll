// GET /api/settings — app settings (currently the outage switch).
// POST /api/settings — update settings, e.g. { "outage": true }.
import { readTable, writeTable } from "@/lib/db";
import { requireAuth, unauthorized } from "@/lib/auth";

async function getSettings() {
  const rows = await readTable("settings");
  return rows[0] ?? { id: "main", outage: false };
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
  await writeTable("settings", [settings]);
  return Response.json({ settings });
}
