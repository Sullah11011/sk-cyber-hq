import { requireOwner } from "@/lib/auth";
import { dailyEmailCap, disconnect, gmailAccount, gmailConfigured, sentToday } from "@/lib/gmail";

export const dynamic = "force-dynamic";

// Owner: is Gmail connected, as which address, and how many emails went out today.
export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const account = gmailConfigured() ? await gmailAccount() : null;
  return Response.json({
    configured: gmailConfigured(),
    connected: Boolean(account),
    email: account?.email ?? null,
    connectedAt: account?.connectedAt ?? null,
    sentToday: account ? await sentToday() : 0,
    dailyCap: dailyEmailCap(),
  });
}

// Owner: disconnect Gmail (revokes the sign-in at Google and deletes it here).
export async function DELETE(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  await disconnect();
  return Response.json({ ok: true });
}
