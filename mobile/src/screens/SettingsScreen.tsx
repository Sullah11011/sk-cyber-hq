import React, { useState } from "react";
import { ScrollView, Switch, Text, TextInput, View } from "react-native";
import { api, type Health } from "../api";
import { saveSettings, type Settings } from "../settings";
import { Btn, C, Card, Chip, T } from "../ui";

const LABELS: Record<string, string> = {
  database: "Database (MongoDB)",
  claude: "Claude (required)",
  gpt: "GPT brain (optional)",
  gemini: "Gemini brain (optional)",
  github: "GitHub: agents save code",
  telegram: "Telegram: approvals on your phone",
  actionWebhook: "Action webhook: approved actions get carried out",
};

export function SettingsScreen(props: { settings: Settings; onSaved: (s: Settings) => void; onChanged: (s: Settings) => void }) {
  const [s, setS] = useState(props.settings);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);

  // Name and style apply at once (the look switches straight away), keeping anything else typed here.
  const keep = async (next: Settings) => {
    setS(next);
    if (!next.name.trim()) return;
    await saveSettings(next);
    props.onChanged(next);
  };

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const client = api(s);
      const org = await client.org();
      setHealth(await client.health().catch(() => null));
      await saveSettings(s);
      setStatus(`Connected to ${org.company}.`);
    } catch (e) {
      setStatus(`Couldn't connect: ${(e as Error).message}`);
    }
    setBusy(false);
  };

  const input = { color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10 };
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Text style={T.h1}>Settings</Text>
      <Card>
        <Text style={T.h2}>You</Text>
        <Text style={T.dim}>Your name (your bots call you by it)</Text>
        <TextInput
          value={s.name}
          onChangeText={(v) => setS({ ...s, name: v })}
          onEndEditing={() => keep({ ...s, name: s.name.trim().replace(/\s+/g, " ").slice(0, 40) })}
          placeholder="Your name"
          placeholderTextColor={C.dim}
          autoCapitalize="words"
          autoCorrect={false}
          style={input}
        />
        <Text style={T.dim}>App style</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="👨 Male" on={s.gender === "male"} onPress={() => keep({ ...s, gender: "male" })} />
          <Chip label="👩 Female 🧸" on={s.gender === "female"} onPress={() => keep({ ...s, gender: "female" })} />
        </View>
      </Card>
      <Card>
        <Text style={T.h2}>Server</Text>
        <Text style={T.dim}>Your Vercel address</Text>
        <TextInput
          value={s.serverUrl}
          onChangeText={(v) => setS({ ...s, serverUrl: v.trim() })}
          placeholder="https://sk-cyber-hq.vercel.app"
          placeholderTextColor={C.dim}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={input}
        />
        <Text style={T.dim}>Owner token (OWNER_TOKEN on the server). Stored encrypted on this phone.</Text>
        <TextInput
          value={s.token}
          onChangeText={(v) => setS({ ...s, token: v.trim() })}
          placeholder="Owner token"
          placeholderTextColor={C.dim}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={input}
        />
      </Card>
      <Card>
        <Text style={T.h2}>Voice</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="English" on={s.lang === "en-US"} onPress={() => setS({ ...s, lang: "en-US" })} />
          <Chip label="اردو Urdu" on={s.lang === "ur-PK"} onPress={() => setS({ ...s, lang: "ur-PK" })} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={T.body}>Hands-free: keep listening after each reply</Text>
          <Switch value={s.handsFree} onValueChange={(v) => setS({ ...s, handsFree: v })} />
        </View>
      </Card>
      <Btn title="Save and connect" kind="primary" onPress={save} busy={busy} />
      {status && <Text style={T.body}>{status}</Text>}
      {health && (
        <Card>
          <Text style={T.h2}>What's set up</Text>
          {Object.entries(LABELS).map(([key, label]) => (
            <Text key={key} style={T.body}>
              {health.configured[key] ? "✅" : "⬜️"} {label}
            </Text>
          ))}
          {health.configured.telegram && (
            <Btn
              title="Connect Telegram approvals"
              onPress={async () => {
                const r = await api(s).setupTelegram().catch((e) => ({ ok: false, description: (e as Error).message }));
                setStatus(r.ok ? "Telegram connected. Approvals will arrive there with buttons." : `Telegram: ${r.description ?? "failed"}`);
              }}
            />
          )}
          <Btn title="Done" kind="primary" onPress={() => props.onSaved(s)} />
        </Card>
      )}
    </ScrollView>
  );
}
