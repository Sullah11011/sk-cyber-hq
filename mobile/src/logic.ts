// Pure logic, kept apart from React Native so it can be tested on its own.

/** What did the owner say to an approval? English and Urdu (Roman and script). */
export function parseDecision(spoken: string): "approve" | "reject" | null {
  const w = ` ${spoken.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ")} `;
  const reject = /\s(reject|rejected|decline|no|nope|don t|dont|cancel|stop|nahi|nahin|na|mat|نہیں|منع)\s/u;
  const approve = /\s(approve|approved|yes|yeah|yep|ok|okay|go ahead|do it|sure|haan|han|ji|theek|kar do|ہاں|جی|ٹھیک)\s/u;
  if (reject.test(w)) return "reject"; // "no, don't approve" must not count as approve
  if (approve.test(w)) return "approve";
  return null;
}

/** Each agent gets its own voice pitch, the same every time. */
export function pitchFor(speaker: string) {
  let h = 0;
  for (const c of speaker) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 0.8 + (h % 45) / 100; // 0.80 – 1.24
}
