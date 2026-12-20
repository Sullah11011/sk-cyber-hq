import { z } from "zod";
import { ObjectId } from "mongodb";
import { bad, requireOwner } from "@/lib/auth";
import { db, logActivity, type Goal } from "@/lib/db";
import { kick } from "@/lib/kick";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const d = await db();
  return Response.json(await d.collection<Goal>("goals").find().sort({ createdAt: -1 }).limit(50).toArray());
}

const Body = z.object({ text: z.string().min(3).max(2000) });

export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { text }");
  const d = await db();
  const r = await d.collection<Goal>("goals").insertOne({ text: parsed.data.text, status: "active", createdAt: new Date() });
  await logActivity("owner", `New goal: ${parsed.data.text}`);
  kick("plan");
  return Response.json({ id: r.insertedId });
}

const Patch = z.object({ id: z.string(), status: z.enum(["active", "done"]) });

export async function PATCH(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !ObjectId.isValid(parsed.data.id)) return bad("Send { id, status }");
  const d = await db();
  await d.collection<Goal>("goals").updateOne({ _id: new ObjectId(parsed.data.id) }, { $set: { status: parsed.data.status } });
  return Response.json({ ok: true });
}
