import { revalidatePath } from "next/cache";
import { bad, requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { SiteContent, siteContent } from "@/lib/site";

export const dynamic = "force-dynamic";

// Public: what the website shows (services, work, courses).
export async function GET() {
  return Response.json(await siteContent());
}

// Owner: replace any of the lists. Send { services?, work?, courses? }.
export async function PUT(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const parsed = SiteContent.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 5).join("; "));
  const d = await db();
  await d.collection<{ _id: string }>("site").updateOne({ _id: "content" }, { $set: { ...parsed.data, updatedAt: new Date() } }, { upsert: true });
  for (const p of ["/", "/work", "/academy", "/about"]) revalidatePath(p);
  return Response.json({ ok: true, content: await siteContent() });
}
