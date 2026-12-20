import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { allowLead, LeadInput, saveLead, visitorKey, type Lead } from "@/lib/leads";
import { kick } from "@/lib/kick";

export const dynamic = "force-dynamic";

// Public: the website's contact form.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = LeadInput.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return Response.json({ error: first?.message || "Please check the form and try again.", field: first?.path?.[0] ?? null }, { status: 400 });
  }
  // A filled hidden field means a spam bot: answer as if it worked, store nothing.
  if (parsed.data.website) return Response.json({ ok: true });
  try {
    if (!(await allowLead(visitorKey(req)))) {
      return Response.json({ error: "You've sent several messages in the last hour. Please email us instead." }, { status: 429 });
    }
    await saveLead(parsed.data);
    kick("work");
    return Response.json({ ok: true });
  } catch (err) {
    console.error("lead failed", (err as Error).message);
    return Response.json({ error: "Your message couldn't be saved right now. Please email sullah11011@gmail.com." }, { status: 503 });
  }
}

// Owner: recent enquiries.
export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const d = await db();
  const rows = await d.collection<Lead>("leads").find({}).sort({ createdAt: -1 }).limit(100).toArray();
  return Response.json(rows);
}
