import { finishConnect } from "@/lib/gmail";
import { notifyOwner } from "@/lib/notify";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(title: string, text: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title></head>
<body style="font-family:system-ui,sans-serif;background:#111a33;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0">
<main style="max-width:28rem;padding:2rem;text-align:center"><h1 style="font-size:1.4rem">${esc(title)}</h1><p style="color:#d7e5ee">${esc(text)}</p></main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

// Google sends Saad back here after he allows sending. The one-time state proves the link came from the owner.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const code = u.searchParams.get("code") || "";
  const state = u.searchParams.get("state") || "";
  const error = u.searchParams.get("error");
  if (error) return page("Gmail not connected", `Google said: ${error}. Nothing was saved.`, 400);
  if (!code || !state) return page("Gmail not connected", "This link is missing its sign-in details.", 400);
  try {
    const email = await finishConnect(code, state);
    await notifyOwner(`✉️ Gmail connected as ${email}. Agents can now draft emails; each one is sent only after you approve it.`);
    return page("Gmail connected", `Connected as ${email}. Your agents can draft emails, and each one is sent only after you approve it. You can close this tab.`);
  } catch (err) {
    return page("Gmail not connected", (err as Error).message, 400);
  }
}
