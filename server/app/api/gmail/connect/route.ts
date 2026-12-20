import { bad, requireOwner } from "@/lib/auth";
import { startConnect } from "@/lib/gmail";

export const dynamic = "force-dynamic";

// Owner: get a one-time Google sign-in link (valid 10 minutes). Open it in a browser signed in to Saad's Gmail.
export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  try {
    return Response.json({ url: await startConnect() });
  } catch (err) {
    return bad((err as Error).message, 503);
  }
}
