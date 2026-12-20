import React, { useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { saveSettings, type Settings } from "../settings";
import { lookFor, type Gender } from "../theme";
import { Btn, C, Card, T, currentLook } from "../ui";

// First screen: who's using the app? The name is what the bots call them; the choice sets the whole look.
export function Welcome(props: { settings: Settings; onPreview: (g: Gender, name: string) => void; onDone: (s: Settings) => void }) {
  const [name, setName] = useState(props.settings.name);
  const [gender, setGender] = useState<Gender>(props.settings.gender);
  const [err, setErr] = useState<string | null>(null);
  const look = currentLook();

  const pick = (g: Gender) => {
    setGender(g);
    Haptics.selectionAsync().catch(() => {});
    props.onPreview(g, name); // the app re-themes right away so they see it
  };

  const done = async () => {
    const n = name.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!n) return setErr("Please tell us your name, so your bots can call you by it.");
    if (!gender) return setErr("Please pick one, so the app can match your style.");
    const s = { ...props.settings, name: n, gender };
    await saveSettings(s);
    props.onDone(s);
  };

  const option = (g: "male" | "female", title: string, emoji: string, sample: string) => {
    const on = gender === g;
    const L = lookFor(g);
    return (
      <Pressable
        onPress={() => pick(g)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={({ pressed }) => ({
          flex: 1, alignItems: "center", gap: 6, paddingVertical: 18, paddingHorizontal: 8,
          borderRadius: L.radius, backgroundColor: L.palette.card,
          borderWidth: on ? 3 : 1, borderColor: on ? L.palette.accent : L.palette.line, opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ fontSize: 40 }}>{emoji}</Text>
        <Text style={{ color: L.palette.text, fontSize: 18, fontWeight: L.heading.weight, textTransform: L.heading.upper ? "uppercase" : "none" }}>
          {title}
        </Text>
        <Text style={{ color: L.palette.dim, fontSize: 12, textAlign: "center" }}>{sample}</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 18, paddingTop: 40 }} keyboardShouldPersistTaps="handled">
      {look.id === "female" ? (
        <Text style={{ fontSize: 44, textAlign: "center" }}>🧸</Text>
      ) : (
        <Image source={require("../../assets/logo-full.png")} style={{ width: 130, height: 146, alignSelf: "center" }} resizeMode="contain" accessibilityLabel="SK Cyber Technology" />
      )}
      <Text style={[T.h1, { textAlign: "center" }]}>{look.id === "neutral" ? "Welcome to SK Cyber HQ" : look.greet(name.trim())}</Text>
      <Text style={[T.dim, { textAlign: "center" }]}>Two quick questions so your AI team knows you.</Text>

      <Card>
        <Text style={T.h2}>What's your name?</Text>
        <TextInput
          value={name}
          onChangeText={(v) => { setName(v); setErr(null); }}
          placeholder="Your name"
          placeholderTextColor={C.dim}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          style={{ color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: Math.min(look.radius, 14), padding: 12, fontSize: 17 }}
        />
        <Text style={T.dim}>Your bots will call you by this name.</Text>
      </Card>

      <Card>
        <Text style={T.h2}>Are you male or female?</Text>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {option("male", "Male", "👨", "Dark, bold, strong")}
          {option("female", "Female", "👩", "Pink with teddies 🧸")}
        </View>
      </Card>

      {err && <Text style={T.error}>{err}</Text>}
      <Btn title={gender === "female" ? "Let's go 💕" : gender === "male" ? "Let's go" : "Continue"} kind="primary" onPress={done} />
      <Text style={[T.dim, { textAlign: "center" }]}>You can change these anytime in Settings.</Text>
    </ScrollView>
  );
}
