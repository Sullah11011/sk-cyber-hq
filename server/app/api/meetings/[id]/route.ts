import { z } from "zod";
import { ObjectId } from "mongodb";
import { bad, requireOwner } from "@/lib/auth";
import { ownerSays } from "@/lib/meetings";
import { whoFrom } from "@/lib/people";
import { db, type Meeting } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await params;
  if (!ObjectId.isValid(id)) return bad("Bad id");
  const d = await db();
  const m = await d.collection<Meeting>("meetings").findOne({ _id: new ObjectId(id) });
  return m ? Response.json(m) : bad("Not found", 404);
}

const Body = z.object({ text: z.string().min(1).max(4000) });

// The owner speaks in the meeting; the agents answer in turn.
export async function POST(req: Request, { params }: Ctx) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !ObjectId.isValid(id)) return bad("Send { text }");
  try {
    return Response.json(await ownerSays(id, parsed.data.text, whoFrom(req)));
  } catch (e) {
    return bad(String((e as Error).message));
  }
}
