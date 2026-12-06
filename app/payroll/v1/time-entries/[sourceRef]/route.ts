import { correctEntry, deleteEntry, getEntry } from "@/lib/correctEntry";
type Context = { params: Promise<{ sourceRef: string }> };
export async function GET(req: Request, { params }: Context) {
  return getEntry(req, (await params).sourceRef);
}
export async function PUT(req: Request, { params }: Context) {
  return correctEntry(req, (await params).sourceRef);
}

export async function PATCH(req: Request, { params }: Context) {
  return correctEntry(req, (await params).sourceRef, true);
}

export async function DELETE(req: Request, { params }: Context) {
  return deleteEntry(req, (await params).sourceRef);
}
