import { requireOwner } from "@/lib/auth";
import { db, type Approval } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const status = new URL(req.url).searchParams.get("status") || "pending";
  const d = await db();
  const rows = await d
    .collection<Approval>("approvals")
    .find(status === "all" ? {} : { status: status as Approval["status"] })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return Response.json(rows);
}
