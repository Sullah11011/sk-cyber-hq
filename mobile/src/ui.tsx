import React from "react";
import { ActivityIndicator, Pressable, Text, View, type TextStyle, type ViewStyle } from "react-native";
import { LOOKS, lookFor, type Gender, type Look } from "./theme";

// C and T are shared by every screen. applyLook() rewrites them in place and the app re-mounts,
// so the whole interface switches theme at once.
export const C = { ...LOOKS.neutral.palette };
let look: Look = LOOKS.neutral;
export const currentLook = () => look;

type Txt = { color: string; fontSize: number; fontWeight?: TextStyle["fontWeight"]; lineHeight?: number; textTransform?: TextStyle["textTransform"]; letterSpacing?: number };
export const T: { h1: Txt; h2: Txt; body: Txt; dim: Txt; error: Txt } = {
  h1: { color: C.text, fontSize: 24, fontWeight: "700" },
  h2: { color: C.text, fontSize: 17, fontWeight: "700" },
  body: { color: C.text, fontSize: 15, lineHeight: 21 },
  dim: { color: C.dim, fontSize: 13 },
  error: { color: C.red, fontSize: 14 },
};

export function applyLook(g: Gender) {
  look = lookFor(g);
  Object.assign(C, look.palette);
  const h = look.heading;
  T.h1 = { color: C.text, fontSize: h.upper ? 22 : 24, fontWeight: h.weight, textTransform: h.upper ? "uppercase" : "none", letterSpacing: h.spacing };
  T.h2 = { color: C.text, fontSize: 17, fontWeight: h.weight, textTransform: h.upper ? "uppercase" : "none", letterSpacing: h.spacing * 0.6 };
  T.body = { color: C.text, fontSize: 15, lineHeight: 21 };
  T.dim = { color: C.dim, fontSize: 13 };
  T.error = { color: C.red, fontSize: 14 };
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const card: ViewStyle = {
    backgroundColor: C.card, borderRadius: look.radius, padding: 14, borderWidth: look.id === "male" ? 1.5 : 1,
    borderColor: C.line, gap: 8,
    ...(look.id === "male" ? { borderLeftWidth: 4, borderLeftColor: C.accent } : {}),
  };
  return <View style={[card, style]}>{children}</View>;
}

export function Btn(props: {
  title: string; onPress: () => void; kind?: "primary" | "plain" | "danger" | "good"; busy?: boolean; disabled?: boolean; small?: boolean;
}) {
  const bg =
    props.kind === "primary" ? C.blue : props.kind === "danger" ? C.red : props.kind === "good" ? C.green : C.line;
  const plainText = props.kind === undefined || props.kind === "plain" ? C.text : C.onPrimary;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled || props.busy}
      style={({ pressed }) => [
        {
          paddingVertical: props.small ? 8 : 12, paddingHorizontal: props.small ? 12 : 16,
          borderRadius: look.id === "female" ? 22 : look.id === "male" ? 4 : 10,
          alignItems: "center", justifyContent: "center",
        },
        { backgroundColor: bg, opacity: props.disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}
    >
      {props.busy ? (
        <ActivityIndicator color={plainText} />
      ) : (
        <Text
          style={{
            color: plainText, fontWeight: look.id === "male" ? "800" : "600", fontSize: 15,
            textTransform: look.id === "male" ? "uppercase" : "none", letterSpacing: look.id === "male" ? 0.8 : 0,
          }}
        >
          {props.title}
        </Text>
      )}
    </Pressable>
  );
}

export function Mic({ listening, onPress, label }: { listening: boolean; onPress: () => void; label?: string }) {
  return (
    <View style={{ alignItems: "center", gap: 6 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={listening ? "Stop listening" : "Start talking"}
        style={({ pressed }) => [
          {
            width: 84, height: 84, borderRadius: look.id === "male" ? 18 : 42, backgroundColor: listening ? C.accent : C.card,
            borderWidth: look.id === "male" ? 3 : 2, borderColor: C.accent, alignItems: "center", justifyContent: "center",
          },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Text style={{ fontSize: 30 }}>{listening ? look.icons.micOn : look.icons.mic}</Text>
      </Pressable>
      <Text style={{ color: C.dim, fontSize: 13 }}>{label ?? (listening ? "Listening… tap to stop" : "Tap and talk")}</Text>
    </View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        { borderWidth: 1, borderColor: C.line, borderRadius: look.id === "male" ? 4 : 16, paddingVertical: 6, paddingHorizontal: 10 },
        on && { backgroundColor: C.blue, borderColor: C.blue },
      ]}
    >
      <Text style={{ color: on ? C.onPrimary : C.text, fontSize: 13, fontWeight: look.id === "male" ? "700" : "400" }}>{label}</Text>
    </Pressable>
  );
}

/** Teddies and bows floating faintly behind everything (female look only). */
export function Decor({ spots }: { spots: { top: string; left: string; size: number; turn: string }[] }) {
  if (!look.decor.length) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }}>
      {spots.map((p, i) => (
        <Text
          key={i}
          style={{
            position: "absolute", top: p.top as `${number}%`, left: p.left as `${number}%`, fontSize: p.size, opacity: 0.13,
            transform: [{ rotate: p.turn }],
          }}
        >
          {look.decor[i % look.decor.length]}
        </Text>
      ))}
    </View>
  );
}
