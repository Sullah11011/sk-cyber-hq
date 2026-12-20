import { ObjectId } from "mongodb";
import { bad, requireOwner } from "@/lib/auth";
import { endMeeting } from "@/lib/meetings";
import { whoFrom } from "@/lib/people";
import { kick } from "@/lib/kick";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await params;
  if (!ObjectId.isValid(id)) return bad("Bad id");
  try {
    const r = await endMeeting(id, whoFrom(req));
    if (r.tasksCreated) kick("work");
    return Response.json(r);
  } catch (e) {
    return bad(String((e as Error).message));
  }
}
