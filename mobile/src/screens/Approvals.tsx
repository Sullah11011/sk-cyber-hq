import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import type { Api, Approval, Org } from "../api";
import type { Settings } from "../settings";
import { say, useListen } from "../voice";
import { parseDecision } from "../logic";
import { Btn, C, Card, T } from "../ui";

const KIND: Record<Approval["kind"], string> = { spend: "Spend money", deploy: "Go live", publish: "Publish", email: "Send email" };

// You are the only approver. Approve or reject by tap, or say "approve" / "reject".
export function Approvals(props: { api: Api; settings: Settings; org: Org | null; onChange: () => void }) {
  const { api, settings, org } = props;
  const [items, setItems] = useState<Approval[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const voice = useListen(settings.lang);

  const names: Record<string, string> = {};
  org?.departments.forEach((d) => d.agents.forEach((a) => (names[a.id] = a.name)));

  const load = useCallback(() => api.approvals().then(setItems).catch((e) => setErr(e.message)), [api]);
  useEffect(() => {
    load();
  }, [load]);

  const decide = async (a: Approval, decision: "approve" | "reject", note?: string) => {
    setBusy(a._id);
    try {
      await api.decide(a._id, decision, note);
      Haptics.notificationAsync(decision === "approve" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
      setItems((x) => x.filter((i) => i._id !== a._id));
      props.onChange();
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(null);
  };

  // Voice review: reads each request, then listens for "approve" or "reject" (anything else is kept as a note and skips).
  const reviewByVoice = async () => {
    for (const a of items) {
      await say(
        `${names[a.requestedBy] ?? a.requestedBy} asks to ${(KIND[a.kind] ?? a.kind).toLowerCase()}: ${a.title}.` +
          (a.amountPKR ? ` ${a.amountPKR} rupees.` : "") + " Approve or reject?",
        { lang: settings.lang },
      );
      const answer = await new Promise<string>((resolve) => voice.listen(resolve));
      const decision = parseDecision(answer);
      if (decision === "approve") await decide(a, "approve");
      else if (decision === "reject") await decide(a, "reject", answer);
      else await say("Skipped.", { lang: settings.lang });
    }
    await say("That's all the approvals.", { lang: settings.lang });
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={C.dim} />}
    >
      <Text style={T.h1}>Approvals</Text>
      <Text style={T.dim}>Only spending, going live, publishing and emails in your name come to you. Agents decide everything else.</Text>
      {items.length > 0 && (
        <Btn title={voice.listening ? "Listening…" : "Review by voice"} kind="primary" onPress={reviewByVoice} />
      )}
      {items.length === 0 && <Text style={T.body}>Nothing waiting. 👍</Text>}
      {err && <Text style={T.error}>{err}</Text>}
      {items.map((a) => (
        <Card key={a._id} style={{ borderColor: C.accent }}>
          <Text style={[T.dim, { color: C.accent, fontWeight: "700" }]}>
            {KIND[a.kind]}{a.amountPKR ? ` · Rs ${a.amountPKR.toLocaleString()}` : ""}
          </Text>
          <Text style={T.h2}>{a.title}</Text>
          <Text style={T.body}>{a.details}</Text>
          <Text style={T.dim}>Asked by {names[a.requestedBy] ?? a.requestedBy}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Btn title="Approve" kind="good" busy={busy === a._id} onPress={() => decide(a, "approve")} />
            </View>
            <View style={{ flex: 1 }}>
              <Btn title="Reject" kind="danger" disabled={busy === a._id} onPress={() => decide(a, "reject")} />
            </View>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}
