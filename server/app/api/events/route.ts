import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { db, logActivity, type Task } from "@/lib/db";
import { kick } from "@/lib/kick";

export const dynamic = "force-dynamic";

// Things that wake the agents up: a new email, a new lead, a security alert, a Fiverr order...
// Point n8n (or any webhook) here with the owner token.
const ROUTES: Record<string, string> = {
  email: "inbox-calendar",
  lead: "lead-hunter",
  security_alert: "soc-analyst",
  fiverr_order: "fiverr-manager",
  order: "store-manager",
  trade: "trading-desk",
};

const Body = z.object({ type: z.string(), summary: z.string().min(1).max(4000), data: z.unknown().optional() });

export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { type, summary, data? }");
  const { type, summary, data } = parsed.data;
  const assignedTo = ROUTES[type] ?? "chief";
  const now = new Date();
  const d = await db();
  await d.collection<Task>("tasks").insertOne({
    title: `Event: ${type}`,
    details: `${summary}${data ? `\n\nData: ${JSON.stringify(data).slice(0, 3000)}` : ""}`,
    assignedTo, createdBy: "event", status: "open", createdAt: now, updatedAt: now,
  });
  await logActivity("event", `${type} → ${assignedTo}: ${summary.slice(0, 120)}`);
  kick("work");
  return Response.json({ assignedTo });
}
