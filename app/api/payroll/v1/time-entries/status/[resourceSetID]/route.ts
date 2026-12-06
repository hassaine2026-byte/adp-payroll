// GET /payroll/v1/time-entries/status/{resourceSetID} — poll an async
// import (Prefer: respond-async). The first poll runs the import and
// returns its result; later polls return the stored result.
import { getImportJobStatus } from "@/lib/importEntries";

type Context = { params: Promise<{ resourceSetID: string }> };

export async function GET(req: Request, { params }: Context) {
  return getImportJobStatus(req, (await params).resourceSetID);
}
