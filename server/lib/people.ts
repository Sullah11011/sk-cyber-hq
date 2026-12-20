import { OWNER } from "./org";

/** Who is using the app right now. The phone sends this with every request, so each person is called by their own name. */
export type Who = { name: string; gender: "male" | "female" | "" };

export const OWNER_FIRST = OWNER.split(" ")[0];
export const DEFAULT_WHO: Who = { name: OWNER_FIRST, gender: "male" };

/** Read the name and gender headers safely (names may be in Urdu script, so the app URL-encodes them). */
export function whoFrom(req: Request): Who {
  let name = req.headers.get("x-user-name") || "";
  try {
    name = decodeURIComponent(name);
  } catch {
    /* keep it as sent */
  }
  name = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/["`<>{}]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  const g = (req.headers.get("x-user-gender") || "").toLowerCase();
  const gender: Who["gender"] = g === "female" ? "female" : g === "male" ? "male" : "";
  return { name: name || DEFAULT_WHO.name, gender: name ? gender : gender || DEFAULT_WHO.gender };
}

/** him / her / them, for prompts. */
export const obj = (w: Who) => (w.gender === "female" ? "her" : w.gender === "male" ? "him" : "them");

/** The line every agent gets about the person in front of it. */
export function whoLine(w: Who) {
  const g = w.gender ? ` (${w.gender === "female" ? "a woman" : "a man"})` : "";
  return `The person talking with you right now is ${w.name}${g}. Speak to ${obj(w)} directly as "you" and call ${obj(w)} by name, "${w.name}", naturally (not in every sentence).`;
}
