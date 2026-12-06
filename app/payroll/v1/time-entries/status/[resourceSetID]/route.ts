// GET /payroll/v1/time-entries/status/{resourceSetID} — poll an async
// import (Prefer: respond-async). Same handler as the /api mount; the
// middleware posts to the path without the /api prefix.
import { getImportJobStatus } from "@/lib/importEntries";

type Context = { params: Promise<{ resourceSetID: string }> };

export async function GET(req: Request, { params }: Context) {
  return getImportJobStatus(req, (await params).resourceSetID);
}
