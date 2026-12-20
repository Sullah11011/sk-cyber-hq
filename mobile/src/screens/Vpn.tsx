import React, { useCallback, useEffect, useState } from "react";
import { Linking, Platform, RefreshControl, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import type { Api, VpnDevice, VpnStatus } from "../api";
import { Btn, C, Card, T } from "../ui";

const TAILSCALE = "com.tailscale.ipn";
const STORE = `https://play.google.com/store/apps/details?id=${TAILSCALE}`;

/** Open the Tailscale app, where the tunnel is switched on. If it isn't installed, open its store page. */
async function openTailscale() {
  if (Platform.OS === "android") {
    try {
      // Loaded only on Android: the intent launcher is a native module that doesn't exist in the laptop (web) version.
      const IntentLauncher = require("expo-intent-launcher") as typeof import("expo-intent-launcher");
      await IntentLauncher.startActivityAsync("android.intent.action.MAIN", {
        packageName: TAILSCALE,
        className: `${TAILSCALE}.MainActivity`,
        category: "android.intent.category.LAUNCHER",
      });
      return;
    } catch {
      // not installed, or the launcher name changed: fall through to the store page
    }
  }
  await Linking.openURL(Platform.OS === "ios" ? "https://apps.apple.com/app/tailscale/id1470499037" : STORE);
}

function ago(iso: string | null) {
  if (!iso) return "never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

function Dot({ on }: { on: boolean }) {
  return <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: on ? C.green : C.red }} />;
}

// The company VPN: an always-on phone at home (the Infinix) is the server; your other devices route through it.
export function Vpn(props: { api: Api }) {
  const { api } = props;
  const [status, setStatus] = useState<VpnStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await api.vpn());
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
    setLoading(false);
  }, [api]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const server = status?.server ?? null;
  const ready = Boolean(server?.online && server.exitNode === "approved");
  const others = (status?.devices ?? []).filter((d) => d.name !== server?.name);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.text} />}>
      <Text style={T.h1}>VPN</Text>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Dot on={ready} />
          <Text style={T.h2}>{ready ? "VPN server is online" : server ? "VPN server is offline" : "VPN server not found"}</Text>
        </View>
        {server ? (
          <Text style={T.dim}>
            {server.name}
            {server.exitNode === "waiting" ? " · waiting for approval in the Tailscale admin console" : ""}
            {!server.online ? ` · last seen ${ago(server.lastSeen)}` : ""}
          </Text>
        ) : null}
        {status && !status.configured ? (
          <Text style={T.dim}>The server can't see the VPN's status yet. Add the Tailscale OAuth client to the server's settings file.</Text>
        ) : null}
        {status?.error ? <Text style={[T.dim, { color: C.red }]}>Couldn't reach Tailscale: {status.error}</Text> : null}
        {!ready && server && !server.online ? (
          <Text style={T.dim}>Check the server phone is switched on, plugged in, on Wi-Fi, and that Tailscale is running on it.</Text>
        ) : null}
        <Btn
          title="Connect"
          kind="primary"
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            openTailscale().catch((e) => setErr((e as Error).message));
          }}
        />
        <Text style={T.dim}>
          Opens Tailscale. Tap "Exit node", choose {server?.name ?? "your server phone"}, and your internet goes through it. Choose "None" to turn the VPN off.
        </Text>
      </Card>

      {others.length > 0 && (
        <Card>
          <Text style={T.h2}>Your devices</Text>
          {others.map((d: VpnDevice) => (
            <View key={d.name} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
              <Dot on={d.online} />
              <Text style={[T.body, { flex: 1 }]}>{d.name}</Text>
              <Text style={T.dim}>{d.online ? "online" : ago(d.lastSeen)}</Text>
            </View>
          ))}
        </Card>
      )}

      <Card>
        <Text style={T.h2}>How it works</Text>
        <Text style={T.dim}>
          Your spare phone at home runs Tailscale as the VPN server. Any device signed in to the same Tailscale account can send its
          internet through it, encrypted. Traffic leaves from your home connection, so websites see your home internet.
        </Text>
      </Card>

      {err ? <Text style={[T.dim, { color: C.red }]}>{err}</Text> : null}
    </ScrollView>
  );
}
