// Live check: the dull test photo gets visibly better. Prints measurements only.
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}
(async () => {
  const { readMedia, enhancePhoto, autoCorrection } = await import("../lib/media");
  const src = "db30e42c3871b54ff3f8b1e7b09eb616";
  const before = await autoCorrection((await readMedia(src))!.buf);
  const out = await enhancePhoto({ photo: src, brightness: 1.1, contrast: 1.1, saturation: 1.05, warmth: 0.15, sharpen: true, note: "test" }, "test");
  const after = await autoCorrection((await readMedia(out.token))!.buf);
  console.log("before:", JSON.stringify(before));
  console.log("after: ", JSON.stringify(after));
  console.log("result:", out.url);
  process.exit(after.mean > before.mean + 20 && after.spread > before.spread ? 0 : 1);
})();
