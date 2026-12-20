import { after } from "next/server";

/**
 * Wake the agents in the background, after the current response has been sent.
 * This is what makes the company self-driven between scheduled heartbeats:
 * a new goal, an approval, an event or a finished meeting starts work at once,
 * and a tick that leaves work in the queue starts the next one.
 */
export function kick(mode: "plan" | "work", depth = 0) {
  const base = selfUrl();
  const secret = process.env.CRON_SECRET;
  if (!base || !secret || process.env.AUTO_KICK === "off") return;
  after(async () => {
    try {
      await fetch(`${base}/api/cron/tick?mode=${mode}&depth=${depth}`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
        // Only wait long enough for the request to land; the tick runs in its own function.
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      /* the timeout is expected; the tick keeps running */
    }
  });
}

function selfUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return null;
}

/** Start making a queued video in its own 5-minute function, after the current response is sent. */
export function kickRender(jobId: string) {
  const base = selfUrl();
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return false;
  after(async () => {
    try {
      await fetch(`${base}/api/media/render?job=${encodeURIComponent(jobId)}`, {
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      /* the timeout is expected; the render keeps running */
    }
  });
  return true;
}
