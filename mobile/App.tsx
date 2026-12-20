import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api, type Org } from "./src/api";
import { DEFAULTS, loadSettings, type Settings } from "./src/settings";
import { HQ } from "./src/screens/HQ";
import { Talk } from "./src/screens/Talk";
import { Meetings } from "./src/screens/Meetings";
import { Approvals } from "./src/screens/Approvals";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { Welcome } from "./src/screens/Welcome";
import { Vpn } from "./src/screens/Vpn";
import { decorSpots, type Gender } from "./src/theme";
import { C, Decor, applyLook, currentLook } from "./src/ui";

type Tab = "hq" | "talk" | "meet" | "approve" | "vpn" | "settings";
const TABS: { id: Tab; label: string }[] = [
  { id: "hq", label: "HQ" },
  { id: "talk", label: "Talk" },
  { id: "meet", label: "Meet" },
  { id: "approve", label: "Approve" },
  { id: "vpn", label: "VPN" },
  { id: "settings", label: "Settings" },
];
const SPOTS = decorSpots(14);

export default function App() {
  const { width } = useWindowDimensions();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tab, setTab] = useState<Tab>("hq");
  const [org, setOrg] = useState<Org | null>(null);
  const [talkAgent, setTalkAgent] = useState("chief");
  const [lookKey, setLookKey] = useState("neutral"); // changing it re-mounts the screens in the new look
  // What's been typed and picked on the welcome screen, kept here so a theme switch doesn't lose it.
  const [draft, setDraft] = useState<{ name: string; gender: Gender }>({ name: "", gender: "" });

  const theme = useCallback((g: Gender) => {
    applyLook(g);
    setLookKey(`${g || "neutral"}-${Date.now()}`);
  }, []);

  useEffect(() => {
    loadSettings().then((s) => {
      theme(s.gender);
      setSettings(s);
      if (!s.serverUrl || !s.token) setTab("settings");
    });
  }, [theme]);

  const client = useMemo(() => api(settings ?? DEFAULTS), [settings]);
  const reloadOrg = useCallback(async () => {
    try {
      setOrg(await client.org());
    } catch {
      /* shown on the screens */
    }
  }, [client]);

  useEffect(() => {
    if (settings?.serverUrl && settings.token) reloadOrg();
  }, [settings, reloadOrg]);

  // Saving settings may change the name or the look.
  const saved = useCallback((s: Settings) => {
    if (s.gender !== settings?.gender) theme(s.gender);
    setSettings(s);
  }, [settings, theme]);

  if (!settings) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={C.text} />
      </View>
    );
  }

  const look = currentLook();
  const wide = width >= 900; // laptop or tablet in landscape
  const needsWelcome = !settings.name || !settings.gender;

  return (
    <SafeAreaProvider>
      <SafeAreaView key={lookKey} style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style={look.statusBar} />
        <Decor spots={SPOTS} />
        {needsWelcome ? (
          <Welcome
            settings={{ ...settings, name: draft.name || settings.name, gender: draft.gender || settings.gender }}
            onPreview={(g, name) => { setDraft({ name, gender: g }); theme(g); }}
            onDone={(s) => {
              setSettings(s);
              setTab(!s.serverUrl || !s.token ? "settings" : "hq");
            }}
          />
        ) : (
          <View style={{ flex: 1, flexDirection: wide ? "row" : "column" }}>
            {wide && (
              // Laptop: tabs down the left side.
              <View
                style={{
                  width: 210, backgroundColor: C.card, paddingVertical: 18, paddingHorizontal: 10, gap: 4,
                  borderRightWidth: look.id === "male" ? 2 : 1, borderRightColor: look.id === "male" ? C.accent : C.line,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingBottom: 14 }}>
                  {look.id === "female" ? (
                    <Text style={{ fontSize: 18 }}>🧸</Text>
                  ) : (
                    <Image source={require("./assets/logo-mark.png")} style={{ width: 32, height: 28 }} resizeMode="contain" />
                  )}
                  <Text style={{ color: C.text, fontSize: 18, fontWeight: "800" }}>SK Cyber HQ</Text>
                </View>
                {TABS.map((t) => {
                  const on = tab === t.id;
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => setTab(t.id)}
                      style={(state) => {
                        const hovered = (state as { hovered?: boolean }).hovered; // the web adds "hovered"
                        return {
                          flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12,
                          borderRadius: look.id === "male" ? 4 : 12,
                          backgroundColor: on ? C.line : hovered || state.pressed ? C.bg : "transparent",
                        };
                      }}
                    >
                      <Text style={{ fontSize: 20 }}>{look.icons[t.id]}</Text>
                      <Text style={{ color: on ? C.text : C.dim, fontSize: 15, fontWeight: on ? "800" : "500", textTransform: look.id === "male" ? "uppercase" : "none" }}>
                        {t.label}
                        {t.id === "approve" && org?.pendingApprovals ? ` (${org.pendingApprovals})` : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          <View style={{ flex: 1 }}>
            <View
              style={{
                paddingHorizontal: 16, paddingVertical: 8, backgroundColor: C.card,
                borderBottomWidth: look.id === "male" ? 2 : 1, borderBottomColor: look.id === "male" ? C.accent : C.line,
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: look.id === "neutral" ? C.dim : C.text, fontSize: 14,
                  fontWeight: look.id === "male" ? "900" : "700", letterSpacing: look.id === "male" ? 1 : 0,
                }}
              >
                {look.greet(settings.name)}
              </Text>
            </View>
            <View style={{ flex: 1, width: "100%", maxWidth: wide ? 1000 : undefined, alignSelf: "center" }}>
              {tab === "hq" && (
                <HQ
                  api={client} settings={settings} org={org} reloadOrg={reloadOrg}
                  openAgent={(id) => { setTalkAgent(id); setTab("talk"); }}
                  openApprovals={() => setTab("approve")}
                />
              )}
              {tab === "talk" && <Talk api={client} settings={settings} org={org} agentId={talkAgent} setAgentId={setTalkAgent} />}
              {tab === "meet" && <Meetings api={client} settings={settings} org={org} />}
              {tab === "approve" && <Approvals api={client} settings={settings} org={org} onChange={reloadOrg} />}
              {tab === "vpn" && <Vpn api={client} />}
              {tab === "settings" && (
                <SettingsScreen
                  settings={settings}
                  onChanged={saved}
                  onSaved={(s) => { saved(s); setTab("hq"); }}
                />
              )}
            </View>
            {!wide && (
            <View
              style={{
                flexDirection: "row", backgroundColor: C.card,
                borderTopWidth: look.id === "male" ? 2 : 1, borderTopColor: look.id === "male" ? C.accent : C.line,
              }}
            >
              {TABS.map((t) => {
                const on = tab === t.id;
                return (
                  <Pressable key={t.id} onPress={() => setTab(t.id)} style={{ flex: 1, alignItems: "center", paddingVertical: 8 }}>
                    <Text style={{ fontSize: 20 }}>{look.icons[t.id]}</Text>
                    <Text
                      style={{
                        fontSize: 11, color: on ? (look.id === "neutral" ? C.text : C.accent) : C.dim,
                        fontWeight: on ? "800" : "400", textTransform: look.id === "male" ? "uppercase" : "none",
                      }}
                    >
                      {t.label}
                      {t.id === "approve" && org?.pendingApprovals ? ` (${org.pendingApprovals})` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            )}
          </View>
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
