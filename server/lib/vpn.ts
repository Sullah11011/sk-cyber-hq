// The company VPN: a free Tailscale network where an always-on phone (the Infinix) is the exit node.
// The server only READS the network's state from Tailscale's API, so the app can show whether the VPN is up.
// Credentials (owner sets them in .env.local): an OAuth client (never expires, read-only "devices" scope),
// or a plain API access token. Neither is ever sent to the app.

export type VpnDevice = {
  name: string;
  os: string;
  online: boolean;
  lastSeen: string | null;
  address: string | null;
  exitNode: "approved" | "waiting" | "no";
};
export type VpnStatus = {
  configured: boolean;
  server: VpnDevice | null; // the exit node your devices route through
  devices: VpnDevice[];
  error?: string;
};

const API = "https://api.tailscale.com/api/v2";
let cached: { token: string; until: number } | null = null;

export const vpnReady = () =>
  Boolean(process.env.TAILSCALE_API_KEY || (process.env.TAILSCALE_OAUTH_CLIENT_ID && process.env.TAILSCALE_OAUTH_CLIENT_SECRET));

async function token(): Promise<string> {
  if (process.env.TAILSCALE_API_KEY) return process.env.TAILSCALE_API_KEY;
  if (cached && cached.until > Date.now()) return cached.token;
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.TAILSCALE_OAUTH_CLIENT_ID || "",
      client_secret: process.env.TAILSCALE_OAUTH_CLIENT_SECRET || "",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Tailscale sign-in failed (${res.status})`);
  const j = (await res.json()) as { access_token: string; expires_in?: number };
  cached = { token: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 120) * 1000 };
  return j.access_token;
}

type RawDevice = {
  name?: string; hostname?: string; os?: string; lastSeen?: string; connectedToControl?: boolean;
  addresses?: string[]; advertisedRoutes?: string[]; enabledRoutes?: string[];
};

const EXIT = ["0.0.0.0/0", "::/0"];
// A device counts as online if Tailscale says it is connected now, or it was seen in the last 3 minutes.
const isOnline = (d: RawDevice) =>
  d.connectedToControl === true || (d.lastSeen ? Date.now() - Date.parse(d.lastSeen) < 3 * 60_000 : false);

export function toDevice(d: RawDevice): VpnDevice {
  const advertises = (d.advertisedRoutes ?? []).some((r) => EXIT.includes(r));
  const enabled = (d.enabledRoutes ?? []).some((r) => EXIT.includes(r));
  return {
    name: (d.hostname || d.name || "device").split(".")[0],
    os: d.os || "",
    online: isOnline(d),
    lastSeen: d.lastSeen ?? null,
    address: d.addresses?.find((a) => a.startsWith("100.")) ?? null,
    exitNode: enabled ? "approved" : advertises ? "waiting" : "no",
  };
}

export async function vpnStatus(): Promise<VpnStatus> {
  if (!vpnReady()) return { configured: false, server: null, devices: [] };
  try {
    const res = await fetch(`${API}/tailnet/-/devices?fields=all`, {
      headers: { authorization: `Bearer ${await token()}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Tailscale answered ${res.status}`);
    const j = (await res.json()) as { devices?: RawDevice[] };
    const devices = (j.devices ?? []).map(toDevice);
    const server = devices.find((d) => d.exitNode === "approved") ?? devices.find((d) => d.exitNode === "waiting") ?? null;
    return { configured: true, server, devices };
  } catch (err) {
    return { configured: true, server: null, devices: [], error: (err as Error).message.slice(0, 160) };
  }
}
