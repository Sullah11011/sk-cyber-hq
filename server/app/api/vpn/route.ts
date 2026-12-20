import { requireOwner } from "@/lib/auth";
import { vpnStatus } from "@/lib/vpn";

export const dynamic = "force-dynamic";

// Owner: is the company VPN up? Which device is the exit node, and which devices are online?
export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  return Response.json(await vpnStatus());
}
