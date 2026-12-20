import { timingSafeEqual } from "node:crypto";
import { decide } from "@/lib/approvals";
import { runAgent } from "@/lib/agents";
import { kick } from "@/lib/kick";
import { telegram } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Update = {
  callback_query?: { id: string; data?: string; from: { id: number }; message?: { chat: { id: number }; message_id: number; text?: string } };
  message?: { chat: { id: number }; from?: { id: number }; text?: string };
};

const owner = () => String(process.env.TELEGRAM_OWNER_CHAT_ID || "");

function validSecret(req: Request) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET || "";
  const got = req.headers.get("x-telegram-bot-api-secret-token") || "";
  return expected.length > 0 && got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

// Telegram calls this. Only the owner's chat is obeyed: approve/reject buttons, and text to the chief.
export async function POST(req: Request) {
  if (!validSecret(req)) return Response.json({ error: "Not authorised" }, { status: 401 });
  const u = (await req.json().catch(() => ({}))) as Update;

  const cb = u.callback_query;
  if (cb) {
    if (String(cb.from.id) !== owner() || String(cb.message?.chat.id) !== owner()) {
      await telegram("answerCallbackQuery", { callback_query_id: cb.id, text: "Only the owner can decide." });
      return Response.json({ ok: true });
    }
    const [decision, id] = (cb.data || "").split(":");
    if ((decision === "approve" || decision === "reject") && id) {
      const r = await decide(id, decision);
      // An email that couldn't go out (daily limit while still waiting, or a Gmail error) is reported on the spot.
      const held = r?.email && !r.email.sent && r.approval.status === "pending";
      const answer = !r ? "Already decided" : held ? (r.email?.error ?? "Not sent").slice(0, 190) : decision === "approve" ? "Approved" : "Rejected";
      await telegram("answerCallbackQuery", { callback_query_id: cb.id, text: answer, show_alert: Boolean(held) });
      if (r && !held && cb.message) {
        const verdict =
          decision === "reject" ? "❌ Rejected"
          : r.email ? (r.email.sent ? "✅ Approved and sent" : `⚠️ Approved, but not sent: ${r.email.error}`)
          : "✅ Approved";
        await telegram("editMessageText", {
          chat_id: cb.message.chat.id, message_id: cb.message.message_id,
          text: `${cb.message.text ?? ""}\n\n${verdict}`.slice(0, 4096),
        });
      }
      if (r && !held && decision === "approve") kick("work");
    }
    return Response.json({ ok: true });
  }

  const msg = u.message;
  if (msg?.text && String(msg.chat.id) === owner() && String(msg.from?.id ?? msg.chat.id) === owner()) {
    const run = await runAgent("chief", [{ role: "user", content: `${msg.text}\n\n(Saad sent this to you on Telegram.)` }]);
    await telegram("sendMessage", { chat_id: msg.chat.id, text: run.out.say || "On it." });
    if (run.tasksCreated) kick("work");
  }
  return Response.json({ ok: true });
}
