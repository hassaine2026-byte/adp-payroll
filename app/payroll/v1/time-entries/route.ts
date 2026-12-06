// Import endpoint. Also mounted at /payroll/v1/time-entries (no /api
// prefix) because that is the path the middleware posts to.
import { importTimeEntries } from "@/lib/importEntries";

export async function POST(req: Request) {
  return importTimeEntries(req);
}
