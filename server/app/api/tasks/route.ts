import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { agentById } from "@/lib/org";
import { db, type Task } from "@/lib/db";
import { kick } from "@/lib/kick";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const agentId = url.searchParams.get("agentId");
  const d = await db();
  const rows = await d
    .collection<Task>("tasks")
    .find(agentId ? { assignedTo: agentId } : {})
    .sort({ updatedAt: -1 })
    .limit(60)
    .toArray();
  return Response.json(rows);
}

const Body = z.object({ assignTo: z.string(), title: z.string().min(2), details: z.string().default("") });

// The owner can hand work to any agent directly.
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !agentById(parsed.data.assignTo)) return bad("Send { assignTo, title, details }");
  const now = new Date();
  const d = await db();
  const r = await d.collection<Task>("tasks").insertOne({
    title: parsed.data.title, details: parsed.data.details, assignedTo: parsed.data.assignTo, createdBy: "owner", status: "open", createdAt: now, updatedAt: now,
  });
  kick("work");
  return Response.json({ id: r.insertedId });
}
