import { readMedia, isToken } from "@/lib/media";

export const dynamic = "force-dynamic";

// Public by unguessable link (32 random hex characters). Supports Range, so videos can seek on phones and in browsers.
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isToken(token)) return new Response("Not found", { status: 404 });
  const m = await readMedia(token);
  if (!m) return new Response("Not found", { status: 404 });
  const size = m.buf.length;
  const base = {
    "content-type": m.meta.mime,
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, immutable",
    "content-disposition": `inline; filename="${m.meta.kind}-${token.slice(0, 8)}.${m.meta.mime.split("/")[1] || "bin"}"`,
  };
  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2] || 0);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new Response(new Uint8Array(m.buf.subarray(start, end + 1)), {
      status: 206,
      headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) },
    });
  }
  return new Response(new Uint8Array(m.buf), { headers: { ...base, "content-length": String(size) } });
}
