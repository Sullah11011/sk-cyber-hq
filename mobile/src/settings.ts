import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

export type Settings = {
  serverUrl: string; // your Vercel URL, e.g. https://sk-cyber-hq.vercel.app
  token: string; // OWNER_TOKEN from the server
  lang: "en-US" | "ur-PK";
  handsFree: boolean; // keep listening after an agent finishes speaking
  name: string; // what the bots call the person using this phone
  gender: "female" | "male" | ""; // picks the app's look
};

// On the laptop web version the app is served by the server itself, so its address is the page's own.
const webOrigin = () => (Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : "");

export const DEFAULTS: Settings = {
  serverUrl: webOrigin() || "https://sk-cyber-hq.vercel.app", token: "", lang: "en-US", handsFree: true, name: "", gender: "",
};
const KEY = "sk-cyber-hq-settings";

// Phones keep settings in the encrypted store; the browser keeps them in this browser only.
const store = {
  get: async () => (Platform.OS === "web" ? globalThis.localStorage?.getItem(KEY) ?? null : SecureStore.getItemAsync(KEY)),
  set: async (v: string) => (Platform.OS === "web" ? globalThis.localStorage?.setItem(KEY, v) : SecureStore.setItemAsync(KEY, v)),
};

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await store.get();
    const s = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
    if (Platform.OS === "web" && !s.serverUrl) s.serverUrl = webOrigin();
    return s;
  } catch {
    return DEFAULTS;
  }
}

export async function saveSettings(s: Settings) {
  await store.set(JSON.stringify(s));
}
