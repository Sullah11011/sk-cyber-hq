import { requireOwner } from "@/lib/auth";
import { db, type Activity } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const d = await db();
  const rows = await d.collection<Activity>("activity").find().sort({ createdAt: -1 }).limit(50).toArray();
  return Response.json(rows);
}
