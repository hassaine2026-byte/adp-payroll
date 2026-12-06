// POST /api/seed — restore the sample data. Idempotent: safe to run any
// number of times. No auth (sample app), same as the UI reset button.
import { seedAll } from "@/lib/seed";

export async function POST() {
  const counts = await seedAll();
  return Response.json({ seeded: true, counts });
}
