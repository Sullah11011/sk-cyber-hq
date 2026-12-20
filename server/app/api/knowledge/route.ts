import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { ingest, search } from "@/lib/knowledge";
import { seedCompanyKnowledge } from "@/lib/knowledge-seed";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Owner: search the knowledge base the agents use. GET /api/knowledge?q=...
export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const q = new URL(req.url).searchParams.get("q") || "";
  if (!q.trim()) return bad("Add ?q=what to look up");
  return Response.json({ results: await search(q, 8, 0) });
}

const Body = z.union([
  z.object({ seed: z.literal(true) }),
  z.object({ title: z.string().min(2).max(160), text: z.string().min(20).max(200_000), source: z.string().max(40).default("upload") }),
]);

// Owner: teach the agents a document ({ title, text }), or refresh the website facts ({ seed: true }).
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { title, text } or { seed: true }");
  try {
    if ("seed" in parsed.data) return Response.json(await seedCompanyKnowledge());
    return Response.json(await ingest(parsed.data.source, parsed.data.title, parsed.data.text));
  } catch (err) {
    return Response.json({ error: `Couldn't add it to the knowledge base: ${(err as Error).message.slice(0, 200)}` }, { status: 503 });
  }
}
