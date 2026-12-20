import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import type { Activity, Api, Goal, Org, OwnerMessage } from "../api";
import type { Settings } from "../settings";
import { say, stopSpeaking, useListen } from "../voice";
import { Btn, C, Card, Chip, T } from "../ui";

export function HQ(props: {
  api: Api; settings: Settings; org: Org | null; reloadOrg: () => Promise<void>;
  openAgent: (agentId: string) => void; openApprovals: () => void;
}) {
  const { api, org } = props;
  const [goals, setGoals] = useState<Goal[]>([]);
  const [feed, setFeed] = useState<Activity[]>([]);
  const [goalText, setGoalText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const voice = useListen(props.settings.lang);
  const [inbox, setInbox] = useState<OwnerMessage[]>([]);
  const [playing, setPlaying] = useState(false);
  const alive = useRef(true);

  const names: Record<string, string> = {};
  org?.departments.forEach((d) => d.agents.forEach((a) => (names[a.id] = a.name)));

  // Agents speak up on their own. Read their messages out, each in its own voice, then mark them heard.
  const playInbox = useCallback(async (msgs: OwnerMessage[]) => {
    if (!msgs.length) return;
    setPlaying(true);
    const heard: string[] = [];
    for (const m of msgs) {
      if (!alive.current) break;
      await say(`${names[m.agent] ?? m.agent}. ${m.text}`, { speaker: m.agent, lang: props.settings.lang });
      heard.push(m._id);
    }
    if (heard.length) await api.markHeard(heard).catch(() => {});
    setInbox((x) => x.filter((m) => !heard.includes(m._id)));
    setPlaying(false);
  }, [api, org, props.settings.lang]);

  useEffect(() => {
    alive.current = true;
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        const msgs = await api.inbox();
        setInbox(msgs);
        if (props.settings.handsFree && msgs.length && !voice.listening) await playInbox(msgs);
      } catch {}
      busy = false;
    };
    check();
    const t = setInterval(check, 30_000);
    return () => {
      alive.current = false;
      clearInterval(t);
      stopSpeaking();
    };
  }, [api, props.settings.handsFree, playInbox]);

  const load = useCallback(async () => {
    try {
      const [g, f] = await Promise.all([api.goals(), api.feed(), props.reloadOrg()]);
      setGoals(g.filter((x) => x.status === "active"));
      setFeed(f);
      setMsg(null);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const addGoal = async (text: string) => {
    if (!text.trim()) return;
    setBusy("goal");
    try {
      await api.addGoal(text.trim());
      setGoalText("");
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(null);
  };

  const runNow = async () => {
    setBusy("run");
    try {
      const r = await api.runNow();
      setMsg(r.report.join("\n") || "Nothing to do right now.");
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
    setBusy(null);
  };

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} tintColor={C.dim} />}
    >
      <Text style={T.h1}>{org?.company ?? "SK Cyber Technologies"}</Text>

      {inbox.length > 0 && (
        <Card style={{ borderColor: C.blue }}>
          <Text style={T.h2}>{inbox.length} message{inbox.length > 1 ? "s" : ""} from your agents</Text>
          {inbox.map((m) => (
            <Text key={m._id} style={T.body}>
              <Text style={{ fontWeight: "700" }}>{names[m.agent] ?? m.agent}: </Text>
              {m.text}
            </Text>
          ))}
          <Btn title={playing ? "Playing…" : "Play them"} kind="primary" busy={playing} onPress={() => playInbox(inbox)} />
        </Card>
      )}

      {org && org.pendingApprovals > 0 && (
        <Card style={{ borderColor: C.accent }}>
          <Text style={T.h2}>{org.pendingApprovals} waiting for your approval</Text>
          <Btn title="Review approvals" onPress={props.openApprovals} kind="primary" />
        </Card>
      )}

      <Card>
        <Text style={T.h2}>Your goals</Text>
        {goals.length === 0 && <Text style={T.dim}>No goals yet. The chief agent plans work from these.</Text>}
        {goals.map((g) => (
          <View key={g._id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={[T.body, { flex: 1 }]}>• {g.text}</Text>
            <Btn small title="Done" onPress={async () => { await api.finishGoal(g._id); load(); }} />
          </View>
        ))}
        <TextInput
          value={voice.listening ? voice.partial : goalText}
          onChangeText={setGoalText}
          placeholder="New goal, e.g. Launch an Urdu voice shopping app"
          placeholderTextColor={C.dim}
          style={{ color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10 }}
          onSubmitEditing={() => addGoal(goalText)}
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Btn title="Add goal" kind="primary" busy={busy === "goal"} onPress={() => addGoal(goalText)} />
          </View>
          <View style={{ flex: 1 }}>
            <Btn
              title={voice.listening ? "Listening…" : "Say a goal"}
              onPress={() => (voice.listening ? voice.stop() : voice.listen((t) => addGoal(t)))}
            />
          </View>
        </View>
        {voice.error && <Text style={T.error}>{voice.error}</Text>}
      </Card>

      <Btn title="Wake the agents now" onPress={runNow} busy={busy === "run"} />
      <Text style={T.dim}>They also wake by themselves every 30 minutes and on events.</Text>
      {msg && <Text style={T.dim}>{msg}</Text>}

      {org?.departments.map((d) => (
        <Card key={d.id}>
          <Text style={T.h2}>{d.name}</Text>
          <Text style={T.dim}>{d.purpose}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.agents.map((a) => (
              <Chip
                key={a.id}
                label={`${a.name}${a.openTasks ? ` · ${a.openTasks}` : ""}`}
                onPress={() => props.openAgent(a.id)}
              />
            ))}
          </View>
        </Card>
      ))}

      <Card>
        <Text style={T.h2}>What the agents did</Text>
        {feed.length === 0 && <Text style={T.dim}>Nothing yet.</Text>}
        {feed.slice(0, 25).map((a) => (
          <Text key={a._id} style={T.body}>
            <Text style={{ fontWeight: "700" }}>{a.agent}: </Text>
            {a.text}
          </Text>
        ))}
      </Card>
    </ScrollView>
  );
}
