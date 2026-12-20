import { z } from "zod";
import { ObjectId } from "mongodb";
import { bad, requireOwner } from "@/lib/auth";
import { db, type OwnerMessage } from "@/lib/db";

export const dynamic = "force-dynamic";

// Messages agents chose to tell the owner. ?all=1 includes ones already heard.
export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const all = new URL(req.url).searchParams.get("all") === "1";
  const d = await db();
  const rows = await d
    .collection<OwnerMessage>("inbox")
    .find(all ? {} : { heard: false })
    .sort({ createdAt: 1 })
    .limit(50)
    .toArray();
  return Response.json(rows);
}

const Body = z.object({ ids: z.array(z.string()).max(100) });

// Mark messages as heard.
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { ids }");
  const ids = parsed.data.ids.filter((i) => ObjectId.isValid(i)).map((i) => new ObjectId(i));
  const d = await db();
  const r = await d.collection<OwnerMessage>("inbox").updateMany({ _id: { $in: ids } }, { $set: { heard: true } });
  return Response.json({ marked: r.modifiedCount });
}
