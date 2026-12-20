import { requireCronOrOwner } from "@/lib/auth";
import { tick } from "@/lib/tick";
import { notifyOwner } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Vercel Cron calls this (GET, plan mode). Wake-ups and chained rounds POST with ?mode=work.
async function handle(req: Request) {
  const denied = requireCronOrOwner(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") === "work" ? "work" : "plan";
  const depth = Math.max(0, Math.min(100, Number(url.searchParams.get("depth") || 0)));
  try {
    return Response.json({ ok: true, report: await tick(mode, depth) });
  } catch (err) {
    // A problem in one round (e.g. the database blinking) is logged and reported, not a crash; the next round retries.
    const msg = String((err as Error)?.message || err).slice(0, 300);
    console.error("[tick] round failed:", msg);
    await notifyOwner(`⚠️ A work round hit a problem and will retry next round: ${msg}`).catch(() => {});
    return Response.json({ ok: false, report: [`round stopped: ${msg}`] });
  }
}

export const GET = handle;
export const POST = handle;
