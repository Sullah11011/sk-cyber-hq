import { timingSafeEqual } from "node:crypto";

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function bearer(req: Request) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}

/** Only the owner (Saad) holds OWNER_TOKEN. Returns a 401 Response if not the owner. */
export function requireOwner(req: Request): Response | null {
  const token = process.env.OWNER_TOKEN;
  if (!token) return Response.json({ error: "OWNER_TOKEN is not set on the server" }, { status: 500 });
  if (!safeEqual(bearer(req), token)) return Response.json({ error: "Not authorised" }, { status: 401 });
  return null;
}

/** The cron route accepts Vercel's CRON_SECRET, or the owner's token (to run a tick by hand). */
export function requireCronOrOwner(req: Request): Response | null {
  const t = bearer(req);
  const cron = process.env.CRON_SECRET;
  if (cron && safeEqual(t, cron)) return null;
  return requireOwner(req);
}

export function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}
