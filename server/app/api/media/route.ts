import { z } from "zod";
import { bad, requireOwner } from "@/lib/auth";
import { savePhoto } from "@/lib/media";
import { whoFrom } from "@/lib/people";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// A photo from the phone or laptop (base64). Vercel accepts up to ~4.5 MB per request, so the app shrinks photos first.
const Body = z.object({ data: z.string().min(100).max(4_200_000), mime: z.string().regex(/^image\/(jpeg|jpg|png|webp|heic|heif)$/i) });

export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Send { data: base64 photo, mime: 'image/jpeg' }");
  try {
    const item = await savePhoto(Buffer.from(parsed.data.data.replace(/^data:[^,]+,/, ""), "base64"), whoFrom(req).name);
    return Response.json(item);
  } catch (e) {
    return bad(`That photo couldn't be read: ${String((e as Error).message).slice(0, 120)}`);
  }
}
