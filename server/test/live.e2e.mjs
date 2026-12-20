// End-to-end on the LIVE site: photo -> Designer improves it -> video arrives in the chat. Prints no secrets.
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const base = "https://sk-cyber-hq.vercel.app";
const h = { "content-type": "application/json", authorization: `Bearer ${env.OWNER_TOKEN}`, "x-user-name": "Saad", "x-user-gender": "male" };
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(0) + "s";

// 1. Upload a photo (the dull test cafe photo already stored, re-uploaded through the real upload route).
const photo = Buffer.from(await (await fetch(`${base}/api/media/05a04953917033644d52ca36e0dc0d7f`)).arrayBuffer());
const up = await (await fetch(`${base}/api/media`, { method: "POST", headers: h, body: JSON.stringify({ data: photo.toString("base64"), mime: "image/jpeg" }) })).json();
console.log("upload:", up.url ? `ok ${up.url}` : JSON.stringify(up), secs());

// 2. Ask the Designer.
const before = (await (await fetch(`${base}/api/chat?agentId=designer`, { headers: h })).json()).length;
const r = await (await fetch(`${base}/api/chat`, {
  method: "POST", headers: h,
  body: JSON.stringify({ agentId: "designer", message: "Quick test: make this photo look better, and make a short 3 second video of a cute pink teddy bear waving in a cafe.", photos: up.token ? [up.token] : [] }),
})).json();
console.log("say:", r.say);
console.log("media:", (r.media || []).map((m) => `${m.kind} ${base}${m.url}`).join(" , ") || "none", "| videosQueued:", r.videosQueued, "| notes:", (r.notes || []).join(" | ") || "none", secs());

// 3. Wait for the video to arrive in the chat (up to 5 minutes).
if (r.videosQueued) {
  for (let i = 0; i < 30; i++) {
    await new Promise((res) => setTimeout(res, 10_000));
    const lines = await (await fetch(`${base}/api/chat?agentId=designer`, { headers: h })).json();
    const v = lines.slice(before).flatMap((l) => l.media || []).find((m) => m.kind === "video");
    const failed = lines.slice(before).find((l) => /didn't work/.test(l.text || ""));
    if (v) { console.log("video:", `${base}${v.url}`, secs()); break; }
    if (failed) { console.log("video failed:", failed.text, secs()); break; }
    if (i === 29) console.log("video: not yet after 5 minutes");
  }
}
process.exit(0);
