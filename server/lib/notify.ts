import { createHmac } from "node:crypto";
import type { Approval } from "./db";
import { agentById } from "./org";

// ---------- Telegram: the owner hears about approvals on his phone and decides with one tap ----------

const tgBase = () => `${(process.env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/$/, "")}/bot${process.env.TELEGRAM_BOT_TOKEN}`;
export const telegramReady = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_OWNER_CHAT_ID);

export async function telegram(method: string, body: Record<string, unknown>) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return null;
  try {
    const res = await fetch(`${tgBase()}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    return (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  } catch {
    return null; // a notification failing must never break the agents' work
  }
}

const KIND = { spend: "💸 Spend money", deploy: "🚀 Go live", publish: "📣 Publish", email: "✉️ Send email from your Gmail" } as const;

export async function notifyApproval(a: Approval & { _id: unknown }) {
  if (!telegramReady()) return;
  const who = agentById(a.requestedBy)?.name ?? a.requestedBy;
  const id = String(a._id);
  // An email is shown exactly as it would go out (Telegram allows 4096 characters; the app always shows all of it).
  const body = a.kind === "email" && a.email
    ? `To: ${a.email.to}\nSubject: ${a.email.subject}\n\n${a.email.body.length > 3200 ? `${a.email.body.slice(0, 3200)}…\n(Too long for Telegram: read all of it in the app before approving.)` : a.email.body}`
    : `${a.title}\n\n${a.details.slice(0, 3000)}`;
  await telegram("sendMessage", {
    chat_id: process.env.TELEGRAM_OWNER_CHAT_ID,
    text:
      `${KIND[a.kind]}${a.amountPKR ? ` · Rs ${a.amountPKR.toLocaleString("en-PK")}` : ""}\n` +
      `${body}\n\nAsked by ${who}`,
    reply_markup: {
      inline_keyboard: [[
        { text: "✅ Approve", callback_data: `approve:${id}` },
        { text: "❌ Reject", callback_data: `reject:${id}` },
      ]],
    },
  });
}

export async function notifyOwner(text: string) {
  if (!telegramReady()) return;
  await telegram("sendMessage", { chat_id: process.env.TELEGRAM_OWNER_CHAT_ID, text: text.slice(0, 4000) });
}

// ---------- Action webhook: what actually carries out an approved action (n8n, Make, your own service) ----------

export async function fireActionWebhook(a: Approval & { _id: unknown }) {
  const url = process.env.ACTION_WEBHOOK_URL;
  if (!url) return { sent: false as const, reason: "ACTION_WEBHOOK_URL not set" };
  const payload = JSON.stringify({
    id: String(a._id), kind: a.kind, title: a.title, details: a.details, amountPKR: a.amountPKR ?? null,
    requestedBy: a.requestedBy, ownerNote: a.ownerNote ?? null, approvedAt: new Date().toISOString(),
  });
  // Signed so the receiver can check the request really came from HQ.
  const signature = createHmac("sha256", process.env.ACTION_WEBHOOK_SECRET || process.env.CRON_SECRET || "")
    .update(payload)
    .digest("hex");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-skcyber-signature": `sha256=${signature}` },
      body: payload,
      signal: AbortSignal.timeout(20_000),
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false as const, reason: (err as Error).message };
  }
}
