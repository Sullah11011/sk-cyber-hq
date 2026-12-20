// Live check of photos + media with the real database and services. Prints no secrets.
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}
const scrub = (s: string) => s.replace(/(sk-ant|AIza|gsk_|hf_)[\w-]+/g, "[key]");

(async () => {
  const { savePhoto, queueVideo, renderVideo } = await import("../lib/media");
  const { runAgent } = await import("../lib/agents");
  const step = process.argv[2] || "photo";

  if (step === "photo") {
    // A dull, slightly dark test photo: a free picture, darkened and desaturated on purpose.
    const sharp = (await import("sharp")).default;
    let pic = Buffer.alloc(0);
    for (let i = 0; i < 4 && !pic.length; i++) {
      const r = await fetch("https://image.pollinations.ai/prompt/a%20small%20cafe%20table%20with%20coffee%20cup%20by%20a%20window?width=1024&height=768&seed=11");
      if ((r.headers.get("content-type") || "").startsWith("image/")) pic = Buffer.from(await r.arrayBuffer());
      else await new Promise((res) => setTimeout(res, 4000));
    }
    if (!pic.length) throw new Error("Pollinations busy; try again");
    const dull = await sharp(pic).modulate({ brightness: 0.62, saturation: 0.55 }).jpeg().toBuffer();
    const photo = await savePhoto(dull, "test");
    console.log("uploaded photo:", photo.url);
    const t0 = Date.now();
    const run = await runAgent("designer", [{ role: "user", content: "What do you see in this photo? Make it look better. Also create one new square image: a cute pink teddy bear holding a coffee cup, for our cafe's Instagram." }], {
      photos: [photo.token], who: { name: "Saad", gender: "male" }, deadline: Date.now() + 150_000,
    });
    console.log("secs:", ((Date.now() - t0) / 1000).toFixed(0));
    console.log("say:", run.out.say);
    console.log("enhance asked:", JSON.stringify(run.out.enhance ?? []).slice(0, 300));
    console.log("images asked:", (run.out.images ?? []).map((i) => i.prompt.slice(0, 80)).join(" | "));
    console.log("media made:", run.media.map((m) => `${m.kind} ${m.url}`).join(" , ") || "none");
    console.log("notes:", run.notes.join(" | ") || "none");
    process.exit(run.media.length ? 0 : 1);
  }

  if (step === "video") {
    const t0 = Date.now();
    const id = await queueVideo({ prompt: "a cute pink teddy bear sitting at a cafe table", motion: "the teddy bear waves, gentle camera push in", seconds: 3, aspect: "16:9" }, "designer", "designer");
    const job = await renderVideo(id);
    console.log("video:", job?.status, job?.via, job?.result?.url ?? "", job?.error ?? "", "secs:", ((Date.now() - t0) / 1000).toFixed(0));
    process.exit(job?.status === "done" ? 0 : 1);
  }
})().catch((e) => {
  console.error("LIVE ERR", scrub(String(e?.stack || e)).slice(0, 800));
  process.exit(1);
});
