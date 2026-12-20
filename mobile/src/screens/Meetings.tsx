import React, { useEffect, useRef, useState } from "react";
import { ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import type { Api, Meeting, Org, Turn } from "../api";
import type { Settings } from "../settings";
import { say, stopSpeaking, useListen } from "../voice";
import { Btn, C, Card, Chip, Mic, T } from "../ui";

// The meeting room: call any agents together, talk by voice, end with minutes.
export function Meetings(props: { api: Api; settings: Settings; org: Org | null }) {
  const { api, settings, org } = props;
  const [list, setList] = useState<Meeting[]>([]);
  const [open, setOpen] = useState<Meeting | null>(null);
  const [topic, setTopic] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const voice = useListen(settings.lang);
  const scroll = useRef<ScrollViewInstance>(null);
  const alive = useRef(true);

  const names: Record<string, string> = { owner: "You" };
  org?.departments.forEach((d) => d.agents.forEach((a) => (names[a.id] = a.name)));

  const refresh = () => api.meetings().then(setList).catch((e) => setErr(e.message));
  useEffect(() => {
    alive.current = true;
    refresh();
    return () => {
      alive.current = false;
      stopSpeaking();
    };
  }, []);

  const speakTurns = async (turns: Turn[]) => {
    for (const t of turns) {
      if (!alive.current) return;
      if (t.speaker === "owner") continue;
      await say(`${names[t.speaker] ?? t.speaker}. ${t.text}`, { speaker: t.speaker, lang: settings.lang });
    }
  };

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 6 ? p : [...p, id]));

  const start = async (t = topic) => {
    if (!t.trim()) return setErr("Give the meeting a topic.");
    setErr(null);
    setBusy("start");
    try {
      const m = await api.startMeeting(t.trim(), picked);
      setOpen(m);
      setBusy(null);
      await speakTurns(m.turns);
      if (settings.handsFree && alive.current) voice.listen((x) => speakIn(m, x));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };

  const speakIn = async (m: Meeting, text: string) => {
    setBusy("turn");
    setOpen({ ...m, turns: [...m.turns, { speaker: "owner", text, at: new Date().toISOString() }] });
    try {
      const updated = await api.speakInMeeting(m._id, text);
      setOpen(updated);
      setBusy(null);
      await speakTurns(updated.turns.slice(m.turns.length));
      if (settings.handsFree && alive.current) voice.listen((x) => speakIn(updated, x));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };

  const end = async () => {
    if (!open) return;
    voice.stop();
    stopSpeaking();
    setBusy("end");
    try {
      const r = await api.endMeeting(open._id);
      setOpen({ ...open, status: "ended", minutes: r.minutes });
      setBusy(null);
      refresh();
      await say(r.say, { speaker: "chief", lang: settings.lang });
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };

  // ---- Inside a meeting ----
  if (open) {
    return (
      <View style={{ flex: 1 }}>
        <View style={{ padding: 16, gap: 4 }}>
          <Text style={T.h1}>{open.topic}</Text>
          <Text style={T.dim}>In the room: You, {open.participants.map((p) => names[p] ?? p).join(", ")}</Text>
        </View>
        <ScrollView
          ref={scroll}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: 16, gap: 10 }}
        >
          {open.turns.map((t, i) => (
            <Card key={i} style={t.speaker === "owner" ? { backgroundColor: "#1d2a3d" } : undefined}>
              <Text style={[T.dim, { fontWeight: "700" }]}>{names[t.speaker] ?? t.speaker}</Text>
              <Text style={T.body}>{t.text}</Text>
            </Card>
          ))}
          {busy === "turn" && <Text style={T.dim}>The agents are answering…</Text>}
          {voice.partial ? <Text style={[T.body, { color: C.dim }]}>{voice.partial}</Text> : null}
          {open.minutes && (
            <Card style={{ borderColor: C.blue }}>
              <Text style={T.h2}>Minutes</Text>
              <Text style={T.body}>{open.minutes}</Text>
            </Card>
          )}
          {(err || voice.error) && <Text style={T.error}>{err || voice.error}</Text>}
        </ScrollView>
        <View style={{ padding: 16, gap: 12, borderTopWidth: 1, borderTopColor: C.line }}>
          {open.status === "open" ? (
            <>
              <Mic
                listening={voice.listening}
                onPress={() => (voice.listening ? voice.stop() : voice.listen((x) => speakIn(open, x)))}
                label={busy === "turn" ? "Wait for the agents…" : undefined}
              />
              <Btn title="End meeting and write minutes" kind="danger" onPress={end} busy={busy === "end"} />
            </>
          ) : (
            <Btn title="Back to meetings" onPress={() => { stopSpeaking(); setOpen(null); }} />
          )}
        </View>
      </View>
    );
  }

  // ---- Lobby ----
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Text style={T.h1}>Meeting room</Text>
      <Card>
        <Text style={T.h2}>New meeting</Text>
        <TextInput
          value={voice.listening ? voice.partial : topic}
          onChangeText={setTopic}
          placeholder="Topic, e.g. This week's client pipeline"
          placeholderTextColor={C.dim}
          style={{ color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10 }}
        />
        <Btn
          title={voice.listening ? "Listening…" : "Say the topic"}
          onPress={() => (voice.listening ? voice.stop() : voice.listen((t) => setTopic(t)))}
        />
        <Text style={T.dim}>Who joins? The chief always chairs. Pick up to 6.</Text>
        {org?.departments
          .filter((d) => d.id !== "leadership")
          .map((d) => (
            <View key={d.id} style={{ gap: 6 }}>
              <Text style={[T.dim, { fontWeight: "700" }]}>{d.name}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {d.agents.map((a) => (
                  <Chip key={a.id} label={a.name} on={picked.includes(a.id)} onPress={() => toggle(a.id)} />
                ))}
              </View>
            </View>
          ))}
        <Btn title="Start meeting" kind="primary" onPress={() => start()} busy={busy === "start"} />
        {busy === "start" && <Text style={T.dim}>The agents are joining and giving their updates. This takes a minute.</Text>}
        {(err || voice.error) && <Text style={T.error}>{err || voice.error}</Text>}
      </Card>

      <Text style={T.h2}>Past meetings</Text>
      {list.length === 0 && <Text style={T.dim}>None yet.</Text>}
      {list.map((m) => (
        <Card key={m._id}>
          <Text style={T.body}>{m.topic}</Text>
          <Text style={T.dim}>
            {new Date(m.createdAt).toLocaleString()} · {m.status === "open" ? "still open" : "ended"}
          </Text>
          <Btn small title="Open" onPress={async () => setOpen(await api.meeting(m._id))} />
        </Card>
      ))}
    </ScrollView>
  );
}
