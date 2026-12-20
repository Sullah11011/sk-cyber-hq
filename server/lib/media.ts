import { randomBytes } from "node:crypto";
import { GridFSBucket, ObjectId } from "mongodb";
import sharp from "sharp";
import { db } from "./db";
import { today } from "./budget";

/**
 * Photos and generated media. Stored in the database (GridFS) and served at /api/media/<token>,
 * where the token is 32 random hex characters, so links work in the app and browser without the owner token.
 *
 * Free sources, tried in order:
 *  - images: Pollinations (no key) → Cloudflare Workers AI (free daily allowance, key) → Hugging Face (token) → Gemini (paid)
 *  - videos: Hugging Face ZeroGPU "Wan 2.2" (free, no key needed; HF_TOKEN gives more daily GPU) → a motion video made here with ffmpeg
 *  - better photos: the AI decides the fixes and sharp applies them (free)
 */
export type MediaKind = "photo" | "image" | "video";
export type MediaItem = { token: string; url: string; kind: MediaKind; mime: string; caption?: string };
type Meta = { token: string; kind: MediaKind; mime: string; by: string; prompt?: string; source?: string };

const bucket = async () => new GridFSBucket(await db(), { bucketName: "media" });
export const mediaUrl = (token: string) => `/api/media/${token}`;
export const isToken = (t: string) => /^[a-f0-9]{32}$/.test(t);
const fetchT = (url: string, init: RequestInit = {}, ms = 90_000) => fetch(url, { ...init, signal: AbortSignal.timeout(ms) });

export async function saveMedia(buf: Buffer, meta: Omit<Meta, "token">): Promise<MediaItem> {
  const token = randomBytes(16).toString("hex");
  const b = await bucket();
  await new Promise<void>((resolve, reject) => {
    const up = b.openUploadStream(token, { metadata: { ...meta, token } });
    up.on("finish", () => resolve()).on("error", reject);
    up.end(buf);
  });
  return { token, url: mediaUrl(token), kind: meta.kind, mime: meta.mime, caption: meta.prompt };
}

export async function findMedia(token: string) {
  if (!isToken(token)) return null;
  const d = await db();
  return d.collection<{ _id: ObjectId; length: number; metadata: Meta }>("media.files").findOne({ filename: token });
}

export async function readMedia(token: string): Promise<{ buf: Buffer; meta: Meta } | null> {
  const f = await findMedia(token);
  if (!f) return null;
  const chunks: Buffer[] = [];
  const b = await bucket();
  await new Promise<void>((resolve, reject) => {
    b.openDownloadStream(f._id).on("data", (c: Buffer) => chunks.push(c)).on("end", () => resolve()).on("error", reject);
  });
  return { buf: Buffer.concat(chunks), meta: f.metadata };
}

/** Uploaded photos: fix rotation, shrink to at most 1600 px, store as JPEG. */
export async function savePhoto(input: Buffer, by: string) {
  const buf = await sharp(input, { failOn: "none" }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return saveMedia(buf, { kind: "photo", mime: "image/jpeg", by });
}

/** A small copy for the AI to look at (cheaper in tokens than the full photo). */
export async function forVision(token: string): Promise<{ mime: string; data: string } | null> {
  const m = await readMedia(token);
  if (!m || !m.meta.mime.startsWith("image/")) return null;
  const buf = await sharp(m.buf).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { mime: "image/jpeg", data: buf.toString("base64") };
}

export class MediaUnavailableError extends Error {}

/** Daily counters, so media use stays inside the owner's limits (free services have daily limits too). */
async function bump(field: "images" | "videos", by = 1) {
  const d = await db();
  const r = await d.collection<{ day: string; agent: string; images?: number; videos?: number }>("usage").findOneAndUpdate(
    { day: today(), agent: "_media" },
    { $inc: { [field]: by } },
    { upsert: true, returnDocument: "after" },
  );
  return r?.[field] ?? by;
}
export const imagesPerDay = () => Number(process.env.MAX_IMAGES_PER_DAY || 30);
export const videosPerDay = () => Number(process.env.MAX_VIDEOS_PER_DAY || 6);

// ---------- Making a photo better (free: the AI decides, sharp applies) ----------

export type Enhance = {
  photo: string;
  brightness?: number; // 0.5–1.6, 1 = unchanged
  contrast?: number; // 0.5–1.6
  saturation?: number; // 0–2
  warmth?: number; // -1 (cooler) … 1 (warmer)
  sharpen?: boolean;
  autoLevels?: boolean; // stretch the tones to use the full range
  rotate?: 0 | 90 | 180 | 270;
  crop?: { left: number; top: number; width: number; height: number }; // fractions of the photo, 0–1
  note?: string; // what was done and why, one line
};

const clamp = (v: number | undefined, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

/**
 * What the numbers say about a photo: too dark → brighten toward a normal level, flat → stretch the tones,
 * washed-out colours → a little more saturation. Pure measurement, no AI.
 */
export async function autoCorrection(buf: Buffer) {
  const s = await sharp(buf).stats();
  const [r, g, b] = s.channels;
  const mean = 0.299 * r.mean + 0.587 * g.mean + 0.114 * b.mean; // 0-255 brightness
  const spread = (r.stdev + g.stdev + b.stdev) / 3; // contrast
  const colour = (Math.abs(r.mean - g.mean) + Math.abs(g.mean - b.mean) + Math.abs(r.mean - b.mean)) / 3; // rough colourfulness
  const levels = spread < 55 || mean < 90 || mean > 190;
  // After stretching the levels, still lift very dark photos a bit (and calm very bright ones).
  const brightness = mean < 70 ? 1.25 : mean < 100 ? 1.12 : mean > 200 ? 0.92 : 1;
  const saturation = colour < 12 ? 1.18 : 1;
  return { mean: Math.round(mean), spread: Math.round(spread), levels, brightness, saturation };
}

export async function enhancePhoto(e: Enhance, by: string): Promise<MediaItem> {
  const src = await readMedia(e.photo);
  if (!src) throw new MediaUnavailableError("That photo wasn't found");
  let buf = await sharp(src.buf).rotate().toBuffer();
  if (e.rotate) buf = await sharp(buf).rotate(e.rotate).toBuffer();
  if (e.crop) {
    const { width = 0, height = 0 } = await sharp(buf).metadata();
    const l = clamp(e.crop.left, 0, 0.9, 0), t = clamp(e.crop.top, 0, 0.9, 0);
    const w = clamp(e.crop.width, 0.1, 1 - l, 1 - l), h = clamp(e.crop.height, 0.1, 1 - t, 1 - t);
    if (width && height) {
      buf = await sharp(buf).extract({
        left: Math.round(l * width), top: Math.round(t * height),
        width: Math.max(1, Math.min(width - Math.round(l * width), Math.round(w * width))),
        height: Math.max(1, Math.min(height - Math.round(t * height), Math.round(h * height))),
      }).toBuffer();
    }
  }
  // Measure the photo first and correct what's clearly off, so the result is visibly better even if the AI is cautious.
  const first = await autoCorrection(buf);
  if (e.autoLevels || first.levels) buf = await sharp(buf).normalise({ lower: 1, upper: 99 }).toBuffer();
  // Measure again after stretching: dark borders or a bright window can keep the stretch from lifting a dark photo.
  const after = await autoCorrection(buf);
  const lift = after.mean < 105 ? Math.min(1.6, 118 / Math.max(after.mean, 30)) : after.mean > 200 ? 0.92 : 1;
  let img = sharp(buf).modulate({
    brightness: clamp((e.brightness ?? 1) * lift, 0.5, 1.8, 1),
    saturation: clamp((e.saturation ?? 1) * first.saturation, 0, 2, 1),
  });
  const c = clamp(e.contrast, 0.5, 1.6, 1);
  if (c !== 1) img = img.linear(c, -(128 * c) + 128);
  const w = clamp(e.warmth, -1, 1, 0);
  if (w) img = img.linear([1 + w * 0.08, 1, 1 - w * 0.08], [0, 0, 0]);
  if (e.sharpen) img = img.sharpen({ sigma: 1 });
  const out = await img.resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  return saveMedia(out, { kind: "image", mime: "image/jpeg", by, prompt: e.note || "Improved photo", source: e.photo });
}

// ---------- Creating images ----------

export type Aspect = "1:1" | "16:9" | "9:16" | "4:3" | "3:4";
export type ImageAsk = { prompt: string; from?: string; aspect?: Aspect };
type ImgProvider = "hfspace" | "pollinations" | "cloudflare" | "huggingface" | "gemini";

const SIZE: Record<Aspect, [number, number]> = {
  "1:1": [1024, 1024], "16:9": [1280, 720], "9:16": [720, 1280], "4:3": [1024, 768], "3:4": [768, 1024],
};

export function imageProviders(): ImgProvider[] {
  const e = process.env;
  const wanted = (e.IMAGE_CHAIN || "hfspace,pollinations,cloudflare,huggingface,gemini").split(",").map((s) => s.trim().toLowerCase());
  return wanted.filter((p): p is ImgProvider =>
    (p === "hfspace" && e.HF_SPACES !== "off") ||
    (p === "pollinations" && e.POLLINATIONS !== "off") ||
    (p === "cloudflare" && Boolean(e.CF_ACCOUNT_ID && e.CF_API_TOKEN)) ||
    (p === "huggingface" && Boolean(e.HF_TOKEN)) ||
    (p === "gemini" && Boolean(e.GEMINI_API_KEY) && e.GEMINI_IMAGES === "on"), // paid: only when switched on
  );
}

const resting = new Map<string, number>();
type Gen = { buf: Buffer; mime: string };

/**
 * Call a free Hugging Face Space (ZeroGPU) through its Gradio API. Works without a key;
 * HF_TOKEN (a free Hugging Face account) gives more free GPU time per day.
 */
async function gradio(space: string, endpoint: RegExp, args: Record<string, unknown>, ms = 150_000): Promise<{ url: string; data: unknown }> {
  const { Client } = await import("@gradio/client");
  const token = process.env.HF_TOKEN as `hf_${string}` | undefined;
  const work = (async () => {
    const app = await Client.connect(space, token ? { token } : {});
    const names = Object.keys((await app.view_api()).named_endpoints);
    const ep = names.find((n) => endpoint.test(n)) || names[0];
    const r = (await app.predict(ep, args)) as { data?: unknown[] };
    const out = r.data?.[0] as { url?: string; image?: { url?: string }; video?: { url?: string } } | undefined;
    const url = out?.url || out?.image?.url || out?.video?.url;
    if (!url) throw new Error(`${space} returned nothing`);
    return { url, data: r.data };
  })();
  return Promise.race([
    work,
    new Promise<never>((_, reject) => setTimeout(() => reject(Object.assign(new Error(`${space} took too long`), { status: 0 })), ms)),
  ]);
}

async function download(url: string): Promise<Buffer> {
  const token = process.env.HF_TOKEN;
  const r = await fetchT(url, token && url.includes(".hf.space") ? { headers: { authorization: `Bearer ${token}` } } : {}, 120_000);
  if (!r.ok) throw Object.assign(new Error(`download failed (${r.status})`), { status: r.status });
  return Buffer.from(await r.arrayBuffer());
}

async function genHfSpace(a: ImageAsk): Promise<Gen> {
  const errors: string[] = [];
  if (a.from) {
    // AI edit of their photo ("remove the background", "make it look professional", ...).
    const src = await readMedia(a.from);
    if (!src) throw new MediaUnavailableError("That photo wasn't found");
    const space = process.env.HF_EDIT_SPACE || "mcp-tools/FLUX.1-Kontext-Dev";
    const { url } = await gradio(space, /infer/, {
      input_image: new Blob([new Uint8Array(src.buf)], { type: src.meta.mime }), prompt: a.prompt.slice(0, 400), steps: 20,
    });
    return { buf: await sharp(await download(url)).jpeg({ quality: 90 }).toBuffer(), mime: "image/jpeg" };
  }
  const [w, h] = SIZE[a.aspect || "1:1"];
  const spaces = (process.env.HF_IMAGE_SPACES || "mcp-tools/Qwen-Image-Fast,evalstate/flux1_schnell").split(",").map((s) => s.trim());
  for (const space of spaces) {
    try {
      const args = /qwen/i.test(space)
        ? { prompt: a.prompt.slice(0, 1200), aspect_ratio: a.aspect || "1:1", num_inference_steps: 8 }
        : { prompt: a.prompt.slice(0, 500), width: w, height: h, num_inference_steps: 4 };
      const { url } = await gradio(space, /generate|infer/, args);
      return { buf: await sharp(await download(url)).jpeg({ quality: 90 }).toBuffer(), mime: "image/jpeg" };
    } catch (err) {
      errors.push(String((err as Error).message).slice(0, 120));
    }
  }
  throw Object.assign(new Error(`Hugging Face Spaces: ${errors.join(" | ")}`), { status: 503 });
}

async function genPollinations(a: ImageAsk): Promise<Gen> {
  const [w, h] = SIZE[a.aspect || "1:1"];
  const key = process.env.POLLINATIONS_API_KEY;
  const p = encodeURIComponent(a.prompt.slice(0, 900));
  const seed = Math.floor(Math.random() * 1e9);
  const url = key
    ? `https://gen.pollinations.ai/image/${p}?width=${w}&height=${h}&seed=${seed}&key=${encodeURIComponent(key)}`
    : `https://image.pollinations.ai/prompt/${p}?width=${w}&height=${h}&seed=${seed}`;
  // The free service is busy now and then (503): try up to 3 times before giving up.
  let status = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetchT(url, {}, 80_000);
      const type = r.headers.get("content-type") || "";
      status = r.status;
      if (r.ok && type.startsWith("image/")) return { buf: Buffer.from(await r.arrayBuffer()), mime: type };
      if (r.status !== 429 && r.status < 500 && r.ok) break; // answered, but not with a picture
    } catch {
      status = 0;
    }
    await new Promise((res) => setTimeout(res, 2500 * (attempt + 1)));
  }
  throw Object.assign(new Error(`Pollinations is busy (${status || "no answer"})`), { status });
}

async function genCloudflare(a: ImageAsk): Promise<Gen> {
  const model = process.env.CF_IMAGE_MODEL || "@cf/black-forest-labs/flux-1-schnell";
  const r = await fetchT(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${model}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CF_API_TOKEN}` },
    body: JSON.stringify({ prompt: a.prompt, steps: 4 }),
  });
  const j = (await r.json().catch(() => ({}))) as { result?: { image?: string }; errors?: { message: string }[] };
  if (!r.ok || !j.result?.image) throw Object.assign(new Error(`Cloudflare: ${j.errors?.[0]?.message ?? r.status}`), { status: r.status });
  return { buf: Buffer.from(j.result.image, "base64"), mime: "image/jpeg" };
}

async function genHuggingFace(a: ImageAsk): Promise<Gen> {
  const model = process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell";
  const r = await fetchT(`https://router.huggingface.co/hf-inference/models/${model}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.HF_TOKEN}`, accept: "image/png" },
    body: JSON.stringify({ inputs: a.prompt }),
  });
  if (!r.ok) throw Object.assign(new Error(`Hugging Face: ${(await r.text()).slice(0, 160)}`), { status: r.status });
  return { buf: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "image/png" };
}

async function genGemini(a: ImageAsk): Promise<Gen> {
  const model = process.env.IMAGE_MODEL || "gemini-3.1-flash-image";
  const parts: unknown[] = [{ text: a.from ? `Edit this image: ${a.prompt}` : a.prompt }];
  if (a.from) {
    const src = await forVision(a.from);
    if (src) parts.push({ inlineData: { mimeType: src.mime, data: src.data } });
  }
  const r = await fetchT(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ["IMAGE"], ...(a.aspect ? { imageConfig: { aspectRatio: a.aspect } } : {}) } }),
  });
  const j = (await r.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[];
  };
  if (!r.ok) throw Object.assign(new Error(`Gemini: ${j.error?.message?.slice(0, 160) ?? r.status}`), { status: r.status });
  const img = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!img) throw new Error("Gemini returned no image");
  return { buf: Buffer.from(img.data, "base64"), mime: img.mimeType };
}

const GEN: Record<ImgProvider, (a: ImageAsk) => Promise<Gen>> = {
  hfspace: genHfSpace, pollinations: genPollinations, cloudflare: genCloudflare, huggingface: genHuggingFace, gemini: genGemini,
};
// Who can edit an existing photo with AI (the rest can only make new pictures).
const CAN_EDIT: ImgProvider[] = ["hfspace", "gemini"];

/** Make the picture itself (not saved, not counted): used for images and as the first frame of videos. */
async function makePicture(a: ImageAsk): Promise<Gen> {
  const all = imageProviders();
  if (!all.length) throw new MediaUnavailableError("No image service is switched on.");
  const ready = all.filter((p) => (resting.get(p) ?? 0) < Date.now());
  if (!ready.length) throw new MediaUnavailableError("Every image service is at its limit right now; try again later.");
  // An edit of their photo only goes to services that can edit; never silently swap in an unrelated new picture.
  const order: ImgProvider[] = a.from ? ready.filter((p) => CAN_EDIT.includes(p)) : ready;
  if (!order.length) throw new MediaUnavailableError("No AI photo editor is free right now; try again in a minute.");
  const errors: string[] = [];
  for (const p of order) {
    try {
      return await GEN[p](a);
    } catch (err) {
      const status = (err as { status?: number }).status ?? 0;
      errors.push((err as Error).message);
      if (status === 429 || status === 402 || status === 403) resting.set(p, Date.now() + 2 * 3600_000);
      else if (status >= 500 || status === 0) resting.set(p, Date.now() + 60_000);
    }
  }
  throw new MediaUnavailableError(`Couldn't create the image: ${errors.join(" | ").slice(0, 300)}`);
}

export async function generateImage(a: ImageAsk, by: string): Promise<MediaItem> {
  if ((await bump("images")) > imagesPerDay()) {
    await bump("images", -1);
    throw new MediaUnavailableError(`Today's limit of ${imagesPerDay()} new images is used up.`);
  }
  try {
    const { buf, mime } = await makePicture(a);
    return await saveMedia(buf, { kind: "image", mime, by, prompt: a.prompt, source: a.from });
  } catch (err) {
    await bump("images", -1);
    throw err;
  }
}

// ---------- Videos (free: AI picture → Wan 2.2 on Hugging Face ZeroGPU; fallback: motion video with ffmpeg) ----------

export type VideoAsk = { prompt: string; motion?: string; seconds?: number; from?: string; aspect?: "16:9" | "9:16" | "1:1" };
export type Job = {
  _id?: ObjectId; kind: "video"; status: "queued" | "running" | "done" | "failed"; ask: VideoAsk; by: string;
  chatAgent?: string; result?: MediaItem; error?: string; via?: string; createdAt: Date; updatedAt: Date;
};

export async function queueVideo(ask: VideoAsk, by: string, chatAgent?: string) {
  if ((await bump("videos")) > videosPerDay()) {
    await bump("videos", -1);
    throw new MediaUnavailableError(`Today's limit of ${videosPerDay()} videos is used up.`);
  }
  const d = await db();
  const now = new Date();
  const r = await d.collection<Job>("jobs").insertOne({ kind: "video", status: "queued", ask, by, chatAgent, createdAt: now, updatedAt: now });
  return String(r.insertedId);
}

async function wanVideo(first: Gen, motion: string, seconds: number): Promise<Buffer> {
  const { Client } = await import("@gradio/client");
  const space = process.env.HF_VIDEO_SPACE || "zerogpu-aoti/wan2-2-fp8da-aoti-faster";
  const token = process.env.HF_TOKEN as `hf_${string}` | undefined;
  const app = await Client.connect(space, token ? { token } : {});
  const r = (await app.predict("/generate_video", {
    input_image: new Blob([new Uint8Array(first.buf)], { type: first.mime }),
    prompt: motion,
    duration_seconds: seconds,
    steps: 6,
  })) as { data?: { video?: { url?: string }; url?: string }[] };
  const out = r.data?.[0];
  const url = out?.video?.url || out?.url;
  if (!url) throw new Error("the video service returned nothing");
  const v = await fetchT(url, token ? { headers: { authorization: `Bearer ${token}` } } : {}, 120_000);
  if (!v.ok) throw new Error(`couldn't download the video (${v.status})`);
  return Buffer.from(await v.arrayBuffer());
}

/** Fallback that always works: a slow zoom over the picture, made here with ffmpeg. */
async function motionVideo(first: Gen, seconds: number, aspect: "16:9" | "9:16" | "1:1"): Promise<Buffer> {
  const { default: ffmpegPath } = await import("ffmpeg-static");
  if (!ffmpegPath) throw new Error("ffmpeg isn't available");
  const { spawn } = await import("node:child_process");
  const { mkdtemp, writeFile, readFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const [W, H] = aspect === "9:16" ? [720, 1280] : aspect === "1:1" ? [960, 960] : [1280, 720];
  const dir = await mkdtemp(join(tmpdir(), "vid-"));
  try {
    const src = join(dir, "in.jpg"), out = join(dir, "out.mp4");
    await writeFile(src, await sharp(first.buf).resize(W * 2, H * 2, { fit: "cover" }).jpeg({ quality: 90 }).toBuffer());
    const frames = Math.round(seconds * 25);
    const args = [
      "-y", "-loglevel", "error", "-i", src,
      "-vf", `zoompan=z='min(zoom+0.0012,1.18)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${W}x${H}:fps=25,format=yuv420p`,
      "-t", String(seconds), "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-movflags", "+faststart", out,
    ];
    await new Promise<void>((resolve, reject) => {
      const p = spawn(ffmpegPath, args);
      let err = "";
      p.stderr.on("data", (c) => (err += c));
      p.on("error", reject).on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${err.slice(0, 200)}`))));
    });
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Do one queued video job. Called by the render route, which has up to 5 minutes. */
export async function renderVideo(jobId: string): Promise<Job | null> {
  if (!ObjectId.isValid(jobId)) return null;
  const d = await db();
  const jobs = d.collection<Job>("jobs");
  const job = await jobs.findOneAndUpdate({ _id: new ObjectId(jobId), status: "queued" }, { $set: { status: "running", updatedAt: new Date() } }, { returnDocument: "after" });
  if (!job) return null;
  const a = job.ask;
  const aspect = a.aspect || "16:9";
  const seconds = Math.min(5, Math.max(2, a.seconds ?? 3.5));
  try {
    // First frame: their photo, or a free AI picture of the scene.
    let first: Gen;
    if (a.from) {
      const m = await readMedia(a.from);
      if (!m) throw new Error("the starting photo wasn't found");
      first = { buf: m.buf, mime: m.meta.mime };
    } else {
      first = await makePicture({ prompt: a.prompt, aspect: aspect === "1:1" ? "1:1" : aspect });
    }
    let buf: Buffer;
    let via = "wan";
    try {
      if (process.env.HF_VIDEO === "off") throw new Error("off");
      buf = await wanVideo(first, a.motion || a.prompt, seconds);
    } catch (err) {
      console.warn(`[video] Wan failed, making a motion video instead: ${String((err as Error).message).slice(0, 200)}`);
      buf = await motionVideo(first, Math.max(4, seconds), aspect);
      via = "motion";
    }
    const item = await saveMedia(buf, { kind: "video", mime: "video/mp4", by: job.by, prompt: a.prompt, source: a.from });
    const done = { ...job, status: "done" as const, result: item, via, updatedAt: new Date() };
    await jobs.updateOne({ _id: job._id }, { $set: { status: "done", result: item, via, updatedAt: done.updatedAt } });
    return done;
  } catch (err) {
    const error = String((err as Error).message).slice(0, 300);
    await jobs.updateOne({ _id: job._id }, { $set: { status: "failed", error, updatedAt: new Date() } });
    await bump("videos", -1);
    return { ...job, status: "failed", error };
  }
}
