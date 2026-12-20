import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { startMeeting } from "@/lib/meetings";
import { whoFrom } from "@/lib/people";
import { db, type Meeting } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const d = await db();
  const rows = await d
    .collection<Meeting>("meetings")
    .find({}, { projection: { turns: 0 } })
    .sort({ createdAt: -1 })
    .limit(30)
    .toArray();
  return Response.json(rows);
}

const Body = z.object({ topic: z.string().min(2).max(500), agentIds: z.array(z.string()).max(6).default([]) });

export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { topic, agentIds }");
  try {
    return Response.json(await startMeeting(parsed.data.topic, parsed.data.agentIds, whoFrom(req)));
  } catch (e) {
    console.error("[meeting] start failed:", String((e as Error)?.message || e).slice(0, 300));
    return bad("Couldn't start the meeting just now. Please try again in a moment.", 503);
  }
}
