// The app's look follows who is using it. Female: soft pink with teddies. Male: dark steel, bold and tough.
// Neutral is the original look, used until someone picks.
export type Gender = "female" | "male" | "";

export type Palette = {
  bg: string; card: string; line: string; text: string; dim: string;
  accent: string; blue: string; green: string; red: string; onPrimary: string;
};

export type Look = {
  id: "female" | "male" | "neutral";
  palette: Palette;
  statusBar: "light" | "dark";
  radius: number; // card corners
  heading: { weight: "700" | "800" | "900"; upper: boolean; spacing: number };
  icons: { hq: string; talk: string; meet: string; approve: string; vpn: string; settings: string; mic: string; micOn: string };
  decor: string[]; // little things floating in the background
  greet: (name: string) => string;
};

export const LOOKS: Record<Look["id"], Look> = {
  neutral: {
    id: "neutral",
    palette: {
      // SK Cyber Technology brand: the logo's navy, sky blue and silver (same as the website).
      bg: "#111a33", card: "#1a2543", line: "#2c3c63", text: "#eef3f8", dim: "#9fb0c3",
      accent: "#4aa3ce", blue: "#4aa3ce", green: "#3fb950", red: "#f85149", onPrimary: "#111a33",
    },
    statusBar: "light",
    radius: 14,
    heading: { weight: "700", upper: false, spacing: 0 },
    icons: { vpn: "🛡️", hq: "🏢", talk: "🎙", meet: "👥", approve: "✅", settings: "⚙️", mic: "🎙", micOn: "■" },
    decor: [],
    greet: (n) => (n ? `Welcome, ${n}` : "Welcome"),
  },
  female: {
    id: "female",
    palette: {
      bg: "#fff0f6", card: "#ffe1ee", line: "#f9b8d4", text: "#5b1a42", dim: "#a65a85",
      accent: "#ff4fa3", blue: "#ff69b4", green: "#2fae7d", red: "#e23a62", onPrimary: "#ffffff",
    },
    statusBar: "dark",
    radius: 24,
    heading: { weight: "800", upper: false, spacing: 0.2 },
    icons: { vpn: "🔐", hq: "🏰", talk: "🧸", meet: "💞", approve: "💖", settings: "🎀", mic: "🎙", micOn: "💗" },
    decor: ["🧸", "🎀", "💕", "🧸", "🌸", "🧸", "💗", "🎀", "🧸"],
    greet: (n) => `🧸 Hi ${n || "lovely"}! 💕`,
  },
  male: {
    id: "male",
    palette: {
      // Same colours as the website (deep navy, sky blue, silver), kept bold and sharp for the manly look.
      bg: "#0d1428", card: "#17213d", line: "#2c3c63", text: "#f1f5f9", dim: "#9fb0c3",
      accent: "#4aa3ce", blue: "#4aa3ce", green: "#45a049", red: "#d63c3c", onPrimary: "#0d1428",
    },
    statusBar: "light",
    radius: 6,
    heading: { weight: "900", upper: true, spacing: 1.2 },
    icons: { vpn: "🛡️", hq: "🏛️", talk: "🎙️", meet: "🤝", approve: "✔️", settings: "🔧", mic: "🎙️", micOn: "■" },
    decor: [],
    greet: (n) => `⚡ ${(n || "Boss").toUpperCase()}: COMMAND CENTER`,
  },
};

export const lookFor = (g: Gender): Look => (g === "female" ? LOOKS.female : g === "male" ? LOOKS.male : LOOKS.neutral);

/** Spread the background decorations over the screen, the same spots every time. */
export function decorSpots(count: number) {
  const spots: { top: string; left: string; size: number; turn: string }[] = [];
  for (let i = 0; i < count; i++) {
    const r = (n: number) => ((i * 9301 + n * 49297) % 233280) / 233280;
    spots.push({
      top: `${Math.round(6 + r(1) * 84)}%`,
      left: `${Math.round(4 + r(2) * 84)}%`,
      size: 26 + Math.round(r(3) * 26),
      turn: `${Math.round(r(4) * 50 - 25)}deg`,
    });
  }
  return spots;
}
