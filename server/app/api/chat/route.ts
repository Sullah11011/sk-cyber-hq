import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { runAgent } from "@/lib/agents";
import { agentById } from "@/lib/org";
import { db } from "@/lib/db";
import { kick } from "@/lib/kick";
import { AllBrainsBusyError, OutOfTimeError } from "@/lib/llm";
import { whoFrom } from "@/lib/people";
import { isToken, mediaUrl, type MediaItem } from "@/lib/media";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // making pictures can take a while on free services

const Body = z.object({
  agentId: z.string(),
  message: z.string().max(8000).default(""),
  photos: z.array(z.string().refine(isToken)).max(4).default([]), // ids from POST /api/media
}).refine((b) => b.message.trim() || b.photos.length, "Say something or send a photo");
type Msg = { agentId: string; role: "user" | "assistant"; content: string; photos?: string[]; createdAt: Date };

function compact(stored: string) {
  try {
    const o = JSON.parse(stored) as { say?: string; work?: string; media?: MediaItem[] };
    const work = o.work ? `\n[Work I gave: ${o.work.slice(0, 500)}${o.work.length > 500 ? "…" : ""}]` : "";
    const made = o.media?.length ? `\n[I made: ${o.media.map((m) => `${m.kind} "${(m.caption || "").slice(0, 60)}" [photo:${m.token}]`).join(", ")}]` : "";
    return JSON.stringify({ say: o.say || "" }) + work + made;
  } catch {
    return stored.slice(0, 800);
  }
}

// Talk to one agent. The last 20 messages with that agent are kept as the conversation.
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { agentId, message, photos? }");
  const { agentId, photos } = parsed.data;
  const message = parsed.data.message.trim() || (photos.length > 1 ? "Here are some photos." : "Here's a photo.");
  if (!agentById(agentId)) return bad("Unknown agent", 404);

  const who = whoFrom(req);
  const d = await db();
  const col = d.collection<Msg>("chats");
  const history = (await col.find({ agentId }).sort({ createdAt: -1 }).limit(20).toArray()).reverse();
  const messages = [
    // Old replies go back in short form (what was said + the start of any work) to save tokens on every message.
    ...history.map((m) => ({
      role: m.role,
      content: m.role === "assistant" ? compact(m.content) : `${m.content}${m.photos?.length ? ` ${m.photos.map((p) => `[photo:${p}]`).join(" ")}` : ""}`,
    })),
    { role: "user" as const, content: `${message}\n\n(${who.name} said this to you directly.)` },
  ];
  let run: Awaited<ReturnType<typeof runAgent>>;
  try {
    run = await runAgent(agentId, messages, { who, photos, deadline: Date.now() + 150_000 });
  } catch (err) {
    // Limits and slow brains are normal: answer kindly instead of failing the request.
    const busy = err instanceof AllBrainsBusyError || err instanceof OutOfTimeError;
    if (!busy) console.error("[chat]", String((err as Error)?.message || err).slice(0, 300));
    const wait = err instanceof AllBrainsBusyError ? Math.max(10, Math.ceil(err.retryInMs / 1000)) : 30;
    return Response.json({
      say: busy
        ? `My AI brains are busy right now. Try me again in about ${wait} seconds, ${who.name}.`
        : `Something went wrong on my side, ${who.name}. Please try again in a moment.`,
      code: null, work: null, tasksCreated: 0, approvalsCreated: 0, media: [], notes: [], videosQueued: 0, retryInSeconds: wait,
    });
  }
  const now = new Date();
  const say = [run.out.say, ...run.notes].filter(Boolean).join(" ");
  await col.insertMany([
    { agentId, role: "user", content: message, photos, createdAt: now },
    { agentId, role: "assistant", content: JSON.stringify({ ...run.out, say, media: run.media }), createdAt: new Date(now.getTime() + 1) },
  ]);
  if (run.tasksCreated) kick("work");
  return Response.json({
    say,
    code: run.code,
    work: run.out.work ?? null,
    tasksCreated: run.tasksCreated,
    approvalsCreated: run.approvalsCreated,
    media: run.media,
    notes: run.notes,
    videosQueued: run.videosQueued,
  });
}

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const agentId = new URL(req.url).searchParams.get("agentId");
  if (!agentId) return bad("agentId is required");
  const d = await db();
  const rows = await d.collection<Msg>("chats").find({ agentId }).sort({ createdAt: -1 }).limit(40).toArray();
  return Response.json(
    rows.reverse().map((m) => {
      if (m.role === "user") {
        return { role: m.role, text: m.content, media: (m.photos ?? []).map((t) => ({ token: t, url: mediaUrl(t), kind: "photo", mime: "image/jpeg" })) };
      }
      try {
        const o = JSON.parse(m.content);
        return { role: m.role, text: o.say || "", work: o.work ?? null, media: o.media ?? [] };
      } catch {
        return { role: m.role, text: m.content, media: [] };
      }
    }),
  );
}
