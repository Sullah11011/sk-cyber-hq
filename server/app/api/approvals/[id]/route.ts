import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { decide } from "@/lib/approvals";
import { kick } from "@/lib/kick";

export const dynamic = "force-dynamic";

const Body = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().max(2000).optional() });

// Only the owner decides.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { decision: 'approve' | 'reject', note? }");
  const r = await decide(id, parsed.data.decision, parsed.data.note);
  if (!r) return bad("Not found or already decided", 404);
  // An email held back by the daily limit stays waiting: say why instead of pretending it was approved.
  if (r.email && !r.email.sent && r.approval.status === "pending") return bad(r.email.error || "Not sent", 409);
  if (parsed.data.decision === "approve") kick("work");
  return Response.json({ ...r.approval, webhook: r.webhook, email: r.email });
}
