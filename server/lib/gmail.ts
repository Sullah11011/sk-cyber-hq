// Saad's Gmail, for sending emails he has approved one by one. Scope: gmail.send only (it can't read his mail).
// The refresh token is stored encrypted in MongoDB ("secrets", _id "gmail"), never in the app or in env files.
// Nothing here is called by an agent directly: only lib/approvals.ts sends, after Saad approves that exact email.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { db } from "./db";

export const GMAIL_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.send"];
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

/** At most this many approved emails go out per day (Pakistan time), whatever is approved. */
export const dailyEmailCap = () => Math.max(1, Math.min(100, Number(process.env.GMAIL_DAILY_CAP || 20)));

export const gmailConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

let cached: { token: string; until: number } | null = null; // short-lived access token

type Stored = { _id: "gmail"; email: string; token: string; connectedAt: Date };
export type SentEmail = { _id?: any; to: string; subject: string; approvalId: string; gmailId: string; requestedBy: string; sentAt: Date };

// ---------- the refresh token, encrypted at rest ----------
function key() {
  const secret = process.env.CRON_SECRET || process.env.OWNER_TOKEN;
  if (!secret) throw new Error("CRON_SECRET is not set");
  return createHash("sha256").update(`gmail-token:${secret}`).digest();
}
function seal(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
function open(sealed: string) {
  const [iv, tag, body] = sealed.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

export async function gmailAccount(): Promise<{ email: string; connectedAt: Date } | null> {
  const d = await db();
  const doc = await d.collection<Stored>("secrets").findOne({ _id: "gmail" });
  return doc ? { email: doc.email, connectedAt: doc.connectedAt } : null;
}

// ---------- connecting (owner only; see app/api/gmail) ----------
export function redirectUri() {
  const base = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (!base) throw new Error("Set APP_URL");
  return `${base.replace(/\/$/, "")}/api/gmail/callback`;
}

/** A one-time sign-in link, valid 10 minutes. */
export async function startConnect(): Promise<string> {
  if (!gmailConfigured()) throw new Error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first");
  const state = randomBytes(24).toString("hex");
  const d = await db();
  await d.collection<{ state: string; at: Date }>("gmail_states").insertOne({ state, at: new Date() });
  await d.collection<{ state: string; at: Date }>("gmail_states").deleteMany({ at: { $lt: new Date(Date.now() - 600_000) } });
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // always hand back a refresh token
    include_granted_scopes: "false",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Google sent Saad back with a code: check the one-time state, swap the code for tokens, store the refresh token. */
export async function finishConnect(code: string, state: string): Promise<string> {
  const d = await db();
  const used = await d
    .collection<{ state: string; at: Date }>("gmail_states")
    .findOneAndDelete({ state, at: { $gte: new Date(Date.now() - 600_000) } });
  if (!used) throw new Error("This sign-in link has expired or was already used. Start again from the app.");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string; error?: string };
  if (!res.ok || !j.refresh_token) throw new Error(`Google didn't return a sign-in (${j.error || res.status}). Try again.`);
  if (!(j.scope || "").includes("gmail.send")) throw new Error("Sending permission wasn't granted. Try again and tick the Gmail box.");
  // The id_token came straight from Google over TLS in this request, so reading its email claim is safe.
  let email = "";
  try {
    const payload = JSON.parse(Buffer.from((j.id_token || "").split(".")[1] || "", "base64url").toString("utf8")) as { email?: string };
    email = payload.email || "";
  } catch {
    /* keep empty */
  }
  if (!email) throw new Error("Couldn't read which Gmail account signed in. Try again.");
  await d
    .collection<Stored>("secrets")
    .updateOne({ _id: "gmail" }, { $set: { email, token: seal(j.refresh_token), connectedAt: new Date() } }, { upsert: true });
  cached = null;
  return email;
}

export async function disconnect() {
  const d = await db();
  const doc = await d.collection<Stored>("secrets").findOne({ _id: "gmail" });
  if (doc) {
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(open(doc.token))}`, { method: "POST", signal: AbortSignal.timeout(10_000) });
    } catch {
      /* revoking is best effort; the stored token is deleted either way */
    }
    await d.collection<Stored>("secrets").deleteOne({ _id: "gmail" });
  }
  cached = null;
}

// ---------- sending ----------

async function accessToken(): Promise<{ token: string; from: string }> {
  const d = await db();
  const doc = await d.collection<Stored>("secrets").findOne({ _id: "gmail" });
  if (!doc) throw new Error("Gmail isn't connected yet");
  if (cached && cached.until > Date.now()) return { token: cached.token, from: doc.email };
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: open(doc.token),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token) {
    if (j.error === "invalid_grant") throw new Error("Gmail sign-in has expired. Reconnect Gmail, then approve again.");
    throw new Error(`Gmail sign-in failed (${j.error || res.status})`);
  }
  cached = { token: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 120) * 1000 };
  return { token: j.access_token, from: doc.email };
}

const NO_BREAKS = /[\r\n]/;
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/;
export const validAddress = (s: string) => EMAIL.test(s) && s.length <= 254;

/** "=?UTF-8?B?...?=" so Urdu and other non-ASCII subjects arrive intact. */
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`);
const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, "$&\r\n").trimEnd();

export function buildMessage(m: { from: string; fromName?: string; to: string; subject: string; body: string }) {
  if (!validAddress(m.to) || NO_BREAKS.test(m.to)) throw new Error(`"${m.to}" isn't a valid email address`);
  if (NO_BREAKS.test(m.subject)) throw new Error("The subject can't contain line breaks");
  const from = m.fromName ? `${encodeHeader(m.fromName)} <${m.from}>` : m.from;
  const lines = [
    `From: ${from}`,
    `To: ${m.to}`,
    `Subject: ${encodeHeader(m.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(Buffer.from(m.body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64")),
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

/** Emails sent since midnight, Pakistan time. */
export async function sentToday(): Promise<number> {
  const now = new Date();
  const pk = new Date(now.getTime() + 5 * 3600_000);
  const midnight = new Date(Date.UTC(pk.getUTCFullYear(), pk.getUTCMonth(), pk.getUTCDate()) - 5 * 3600_000);
  const d = await db();
  return d.collection<SentEmail>("emails_sent").countDocuments({ sentAt: { $gte: midnight } });
}

/** Send one email Saad approved. Throws with a plain-words reason when it can't. */
export async function sendApproved(e: { to: string; subject: string; body: string; approvalId: string; requestedBy: string }) {
  if (!gmailConfigured()) throw new Error("Gmail isn't set up on the server yet");
  if ((await sentToday()) >= dailyEmailCap()) throw new Error(`Today's limit of ${dailyEmailCap()} emails is reached`);
  const { token, from } = await accessToken();
  const raw = buildMessage({ from, fromName: process.env.GMAIL_FROM_NAME || "Saad Ullah", to: e.to, subject: e.subject, body: e.body });
  const res = await fetch(SEND_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!res.ok || !j.id) throw new Error(`Gmail didn't send it: ${j.error?.message || res.status}`);
  const d = await db();
  await d.collection<SentEmail>("emails_sent").insertOne({
    to: e.to, subject: e.subject, approvalId: e.approvalId, gmailId: j.id, requestedBy: e.requestedBy, sentAt: new Date(),
  });
  return { id: j.id, from };
}
