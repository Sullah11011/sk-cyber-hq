import { bad, requireOwner } from "@/lib/auth";
import { telegram } from "@/lib/notify";

export const dynamic = "force-dynamic";

// The owner calls this once to point the Telegram bot at this server.
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET) return bad("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET first");
  const body = (await req.json().catch(() => ({}))) as { action?: string; text?: string };

  // Owner's network can't reach Telegram, so the server finds the owner's chat id for him:
  // he messages the bot, then this reads the bot's pending updates (works only before the webhook is set).
  if (body.action === "find-chat") {
    await telegram("deleteWebhook", {});
    const me = (await telegram("getMe", {})) as { ok: boolean; result?: { username?: string } } | null;
    const up = (await telegram("getUpdates", { allowed_updates: ["message"] })) as
      | { ok: boolean; result?: { message?: { chat: { id: number; type: string; first_name?: string } } }[] }
      | null;
    const chats = (up?.result ?? []).map((x) => x.message?.chat).filter((c) => c && c.type === "private");
    const last = chats[chats.length - 1];
    return Response.json({ ok: Boolean(me?.ok), bot: me?.result?.username ?? null, chatId: last?.id ?? null, name: last?.first_name ?? null });
  }
  if (body.action === "test") {
    const r = await telegram("sendMessage", { chat_id: process.env.TELEGRAM_OWNER_CHAT_ID, text: body.text || "SK Cyber HQ: Telegram alerts are on." });
    return Response.json(r ?? { ok: false });
  }

  const base = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (!base) return bad("Set APP_URL");
  const r = await telegram("setWebhook", {
    url: `${base.replace(/\/$/, "")}/api/telegram`,
    secret_token: process.env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
  });
  return Response.json(r ?? { ok: false });
}
