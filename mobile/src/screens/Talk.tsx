import React, { useEffect, useRef, useState } from "react";
import { Alert, Image, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import type { Api, ChatLine, MediaItem, Org } from "../api";
import type { Settings } from "../settings";
import { say, stopSpeaking, useListen } from "../voice";
import { pickPhoto } from "../photos";
import { Btn, C, Card, Chip, Mic, T, currentLook } from "../ui";

type Pending = { uri: string; token?: string; failed?: boolean };

// One-to-one voice conversation with any agent, with photos in and pictures/videos out.
export function Talk(props: { api: Api; settings: Settings; org: Org | null; agentId: string; setAgentId: (id: string) => void }) {
  const { api, settings, org, agentId } = props;
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [waitingVideo, setWaitingVideo] = useState(false);
  const voice = useListen(settings.lang);
  const scroll = useRef<ScrollViewInstance>(null);
  const active = useRef(true);
  const look = currentLook();

  const agents = org?.departments.flatMap((d) => d.agents) ?? [];
  const agent = agents.find((a) => a.id === agentId);

  useEffect(() => {
    active.current = true;
    api.chatHistory(agentId).then(setLines).catch((e) => setErr(e.message));
    return () => {
      active.current = false;
      stopSpeaking();
    };
  }, [agentId]);

  // A video arrives in the chat by itself a minute or two later: check every 10 s for up to 6 minutes.
  useEffect(() => {
    if (!waitingVideo) return;
    const seen = lines.length;
    let tries = 0;
    const t = setInterval(async () => {
      tries++;
      try {
        const fresh = await api.chatHistory(agentId);
        const arrived = fresh.slice(-3).some((l) => l.media?.some((m) => m.kind === "video")) && fresh.length > seen;
        if (arrived || tries > 36) {
          clearInterval(t);
          setWaitingVideo(false);
          if (arrived && active.current) {
            setLines(fresh);
            say("Your video is ready.", { speaker: agentId, lang: settings.lang });
          }
        }
      } catch {
        /* try again next time */
      }
    }, 10_000);
    return () => clearInterval(t);
  }, [waitingVideo, agentId]);

  const addPhoto = async (from: "camera" | "library") => {
    setErr(null);
    try {
      const p = await pickPhoto(from);
      if (!p) return;
      setPending((x) => [...x, { uri: p.uri }]);
      // Upload straight away, so sending is quick.
      const m = await api.uploadPhoto(p.base64).catch(() => null);
      setPending((x) => x.map((q) => (q.uri === p.uri ? { ...q, token: m?.token, failed: !m } : q)));
      if (!m) setErr("That photo didn't upload. Try again.");
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const choosePhoto = () => {
    if (Platform.OS === "web") return addPhoto("library");
    Alert.alert("Add a photo", undefined, [
      { text: "Take a photo", onPress: () => addPhoto("camera") },
      { text: "Choose from gallery", onPress: () => addPhoto("library") },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const send = async (message: string) => {
    const photos = pending.filter((p) => p.token).map((p) => p.token!);
    if (!message.trim() && !photos.length) return;
    if (pending.some((p) => !p.token && !p.failed)) return setErr("Wait a moment, the photo is still uploading.");
    setErr(null);
    setText("");
    const shown = pending.filter((p) => p.token).map((p) => p.uri);
    setPending([]);
    setLines((l) => [...l, { role: "user", text: message, localPhotos: shown }]);
    setThinking(true);
    try {
      const r = await api.chat(agentId, message, photos);
      const extra = [
        r.tasksCreated ? `${r.tasksCreated} task(s) assigned` : "",
        r.approvalsCreated ? `${r.approvalsCreated} approval(s) sent to you` : "",
        r.videosQueued ? "video on its way" : "",
      ].filter(Boolean).join(" · ");
      setLines((l) => [...l, { role: "assistant", text: r.say + (extra ? `\n(${extra})` : ""), work: r.work, codeUrl: r.code?.url ?? null, media: r.media }]);
      setThinking(false);
      if (r.videosQueued) setWaitingVideo(true);
      await say(r.say, { speaker: agentId, lang: settings.lang });
      if (settings.handsFree && active.current) voice.listen(send);
    } catch (e) {
      setThinking(false);
      setErr((e as Error).message);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, paddingBottom: 8, gap: 8 }}>
        <Text style={T.h1}>Talk to {agent?.name ?? agentId}</Text>
        {agent && <Text style={T.dim}>{agent.role} · thinks with {agent.brain}</Text>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(showAll ? agents : agents.slice(0, 8)).map((a) => (
            <Chip key={a.id} label={a.name} on={a.id === agentId} onPress={() => props.setAgentId(a.id)} />
          ))}
          {!showAll && agents.length > 8 && <Chip label="More…" onPress={() => setShowAll(true)} />}
        </ScrollView>
      </View>

      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={{ padding: 16, gap: 10 }}
      >
        {lines.map((l, i) => (
          <Card key={i} style={l.role === "user" ? { backgroundColor: C.line, alignSelf: "flex-end", maxWidth: "88%" } : { maxWidth: "95%" }}>
            {l.localPhotos?.length ? <Thumbs uris={l.localPhotos} /> : null}
            {l.role === "user" && l.media?.length ? <Thumbs uris={l.media.map((m) => api.mediaUrl(m.url))} /> : null}
            {l.text ? <Text style={T.body}>{l.text}</Text> : null}
            {l.role === "assistant" && l.media?.length ? l.media.map((m) => <MediaView key={m.token} m={m} url={api.mediaUrl(m.url)} />) : null}
            {l.work ? <WorkBlock work={l.work} /> : null}
            {l.codeUrl ? <Btn small title="Open the code on GitHub" onPress={() => Linking.openURL(l.codeUrl!)} /> : null}
          </Card>
        ))}
        {thinking && <Text style={T.dim}>{agent?.name ?? "Agent"} is {pending.length ? "looking…" : "thinking…"}</Text>}
        {waitingVideo && <Text style={T.dim}>🎬 Making your video… it will appear here by itself (usually 1–2 minutes).</Text>}
        {voice.partial ? <Text style={[T.body, { color: C.dim }]}>{voice.partial}</Text> : null}
        {(err || voice.error) && <Text style={T.error}>{err || voice.error}</Text>}
      </ScrollView>

      <View style={{ padding: 16, gap: 12, borderTopWidth: 1, borderTopColor: C.line }}>
        {pending.length ? (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {pending.map((p) => (
              <Pressable key={p.uri} onPress={() => setPending((x) => x.filter((q) => q.uri !== p.uri))} accessibilityLabel="Remove photo">
                <Image source={{ uri: p.uri }} style={{ width: 64, height: 64, borderRadius: 10, opacity: p.token ? 1 : 0.5 }} />
                <Text style={{ position: "absolute", top: 2, right: 6, color: "#fff", fontWeight: "800", textShadowColor: "#000", textShadowRadius: 3 }}>
                  {p.failed ? "!" : p.token ? "×" : "…"}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Mic
          listening={voice.listening}
          onPress={() => (voice.listening ? voice.stop() : voice.listen(send))}
          label={settings.handsFree ? "Hands-free: I'll keep listening after each reply" : undefined}
        />
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Pressable
            onPress={choosePhoto}
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
            style={({ pressed }) => ({
              width: 46, height: 46, borderRadius: look.id === "male" ? 6 : 23, borderWidth: 1, borderColor: C.line,
              alignItems: "center", justifyContent: "center", backgroundColor: C.card, opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ fontSize: 22 }}>📷</Text>
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={agentId === "designer" ? "Ask for a picture, a video, or send a photo…" : "Or type…"}
            placeholderTextColor={C.dim}
            style={{ flex: 1, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10 }}
            onSubmitEditing={() => send(text)}
          />
          <Btn title="Send" kind="primary" onPress={() => send(text)} busy={thinking} />
        </View>
      </View>
    </View>
  );
}

function Thumbs({ uris }: { uris: string[] }) {
  return (
    <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
      {uris.map((u) => <Image key={u} source={{ uri: u }} style={{ width: 120, height: 120, borderRadius: 10 }} />)}
    </View>
  );
}

/** A picture or video the agent made: tap a picture to open it full size; videos play in place on the laptop. */
function MediaView({ m, url }: { m: MediaItem; url: string }) {
  if (m.kind === "video") {
    if (Platform.OS === "web") {
      return React.createElement("video", { src: url, controls: true, playsInline: true, style: { width: "100%", maxWidth: 640, borderRadius: 12 } });
    }
    return (
      <View style={{ gap: 6 }}>
        <Btn title="▶ Play the video" kind="primary" onPress={() => Linking.openURL(url)} />
        {m.caption ? <Text style={T.dim}>{m.caption}</Text> : null}
      </View>
    );
  }
  return (
    <Pressable onPress={() => Linking.openURL(url)} accessibilityRole="imagebutton" accessibilityLabel={m.caption || "Picture"} style={{ gap: 4 }}>
      <Image source={{ uri: url }} resizeMode="contain" style={{ width: "100%", aspectRatio: 1, maxWidth: 640, borderRadius: 12, backgroundColor: C.card }} />
      <Text style={T.dim}>{m.caption ? `${m.caption.slice(0, 120)} · ` : ""}tap to open full size</Text>
    </Pressable>
  );
}

function WorkBlock({ work }: { work: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Btn small title={open ? "Hide the work" : "Show the work"} onPress={() => setOpen(!open)} />
      {open && <Text style={[T.body, { fontFamily: "monospace", fontSize: 13 }]}>{work}</Text>}
    </View>
  );
}
