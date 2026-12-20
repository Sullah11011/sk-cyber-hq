import { requireCronOrOwner } from "@/lib/auth";
import { renderVideo } from "@/lib/media";
import { db, logActivity, type OwnerMessage } from "@/lib/db";
import { notifyOwner } from "@/lib/notify";
import { agentById } from "@/lib/org";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Makes one queued video (started in the background by kickRender), then tells the owner and drops it into the chat.
export async function POST(req: Request) {
  const denied = requireCronOrOwner(req);
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("job") || "";
  try {
    const job = await renderVideo(id);
    if (!job) return Response.json({ ok: false, error: "No such queued video" });
    const agent = agentById(job.chatAgent || "designer")?.id ?? "designer";
    const name = agentById(agent)?.name ?? "Designer";
    const d = await db();
    const now = new Date();
    if (job.status === "done" && job.result) {
      const say = job.via === "motion"
        ? "Your video is ready. The free AI video service was busy, so I made a smooth motion video from the picture instead."
        : "Your video is ready.";
      await d.collection("chats").insertOne({
        agentId: agent, role: "assistant", content: JSON.stringify({ say, media: [job.result] }), createdAt: now,
      });
      await d.collection<OwnerMessage>("inbox").insertOne({ agent, text: say, heard: false, createdAt: now });
      await logActivity(agent, `Made a video: ${job.ask.prompt.slice(0, 80)}`);
      await notifyOwner(`🎬 ${name}: ${say} ${job.result.url}`).catch(() => {});
    } else {
      const say = `Sorry, the video didn't work this time: ${job.error ?? "unknown problem"}.`;
      await d.collection("chats").insertOne({ agentId: agent, role: "assistant", content: JSON.stringify({ say }), createdAt: now });
      await logActivity(agent, `Video failed: ${job.error ?? ""}`.slice(0, 200));
    }
    return Response.json({ ok: job.status === "done", status: job.status, via: job.via, url: job.result?.url ?? null });
  } catch (e) {
    console.error("[render]", String((e as Error).message).slice(0, 300));
    return Response.json({ ok: false, error: "The video round hit a problem" });
  }
}
