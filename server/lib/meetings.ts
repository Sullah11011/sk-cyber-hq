import { ObjectId } from "mongodb";
import { runAgent } from "./agents";
import { AGENTS, agentById } from "./org";
import { db, type MemoryNote, type Meeting, type Turn } from "./db";
import { retainNotes } from "./hindsight";
import { DEFAULT_WHO, obj, type Who } from "./people";

const MAX_IN_ROOM = 8;
const nameOf = (id: string, who: Who) => (id === "owner" ? `${who.name} (owner)` : agentById(id)?.name ?? id);

function transcript(m: Meeting, who: Who) {
  return m.turns.map((t) => `${nameOf(t.speaker, who)}: ${t.text}`).join("\n");
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Who did the owner speak to? Matches agent names, ids ("ethical-hacker" as
 * "ethical hacker") and aliases ("hacker", "SOC"). Longer names win, so
 * "design critic" means the Design critic, not the Critic.
 */
export function addressedAgents(text: string): string[] {
  const terms = AGENTS.flatMap((a) =>
    [a.name, a.id.replace(/-/g, " "), ...(a.aliases ?? [])].map((t) => ({ id: a.id, t: t.toLowerCase() })),
  ).sort((x, y) => y.t.length - x.t.length);
  let rest = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}&/ ]+/gu, " ")} `;
  const found: string[] = [];
  for (const { id, t } of terms) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(t)}(?![\\p{L}\\p{N}])`, "giu");
    if (re.test(rest)) {
      if (!found.includes(id)) found.push(id);
      rest = rest.replace(re, " ");
    }
  }
  return found;
}

const EVERYONE = /\b(everyone|everybody|all of you|each of you|sab|sabhi)\b/i;

async function speak(m: Meeting, agentId: string, instruction: string, who: Who): Promise<Turn> {
  // One agent's brain being busy must not break the whole meeting.
  try {
    return await speakNow(m, agentId, instruction, who);
  } catch (err) {
    console.warn(`[meeting] ${agentId} couldn't answer: ${String((err as Error)?.message || err).slice(0, 200)}`);
    return { speaker: agentId, text: `I can't answer right this second, ${who.name}; my brain is busy. Ask me again in a minute.`, at: new Date() };
  }
}

async function speakNow(m: Meeting, agentId: string, instruction: string, who: Who): Promise<Turn> {
  const run = await runAgent(
    agentId,
    [
      {
        role: "user",
        content:
          `You are in a live voice meeting with ${who.name}, chaired by the chief agent.\n` +
          `Topic: ${m.topic}\nIn the room: ${m.participants.map((p) => nameOf(p, who)).join(", ")}, ${who.name}\n\n` +
          `Transcript so far:\n${transcript(m, who) || "(meeting just started)"}\n\n${instruction}\n` +
          `Speak in "say" only, as you would out loud: 1-3 short sentences, addressed to ${who.name} ("you"). Don't repeat others.`,
      },
    ],
    { maxTokens: 900, who },
  );
  return { speaker: agentId, text: run.out.say || "(no comment)", at: new Date() };
}

export async function startMeeting(topic: string, agentIds: string[], who: Who = DEFAULT_WHO) {
  const d = await db();
  const participants = Array.from(new Set(["chief", ...agentIds.map((id) => agentById(id)?.id).filter((id): id is string => Boolean(id))])).slice(0, MAX_IN_ROOM);
  const m: Meeting = { topic, participants, status: "open", turns: [], createdAt: new Date() };
  const r = await d.collection<Meeting>("meetings").insertOne(m);
  m._id = r.insertedId;

  m.turns.push(await speak(m, "chief", `Open the meeting: tell ${who.name} why you're all here and who will give updates.`, who));
  // Everyone else gives their update at the same time.
  const others = participants.filter((p) => p !== "chief");
  m.turns.push(...(await Promise.all(others.map((id) => speak(m, id, `Give ${who.name} your update or view on the topic.`, who)))));
  await d.collection<Meeting>("meetings").updateOne({ _id: m._id }, { $set: { turns: m.turns } });
  return m;
}

/**
 * The owner speaks. Whoever they name answers them directly, and only them; an
 * agent they name who isn't in the room is brought in. "Everyone" gets every
 * agent's answer. If they name nobody, the chief answers as chair.
 */
export async function ownerSays(id: string, text: string, who: Who = DEFAULT_WHO) {
  const d = await db();
  const col = d.collection<Meeting>("meetings");
  const m = await col.findOne({ _id: new ObjectId(id) });
  if (!m) throw new Error("Meeting not found");
  if (m.status !== "open") throw new Error("Meeting has ended");
  m.turns.push({ speaker: "owner", text, at: new Date() });

  const named = addressedAgents(text);
  for (const a of named) {
    if (!m.participants.includes(a) && m.participants.length < MAX_IN_ROOM) m.participants.push(a);
  }

  let responders: string[];
  let instruction: string;
  if (named.length) {
    responders = named.filter((a) => m.participants.includes(a));
    instruction = `${who.name} has just spoken to you by name. Answer ${obj(who)} directly, yourself.`;
  } else if (EVERYONE.test(text)) {
    responders = [...m.participants.filter((p) => p !== "chief"), "chief"];
    instruction = `${who.name} asked everyone. Give ${obj(who)} your own answer directly.`;
  } else {
    responders = ["chief"];
    instruction = `As chair, answer ${who.name} directly and say what happens next.`;
  }

  // Everyone asked answers at the same time; the chief, when asked too, speaks last with their answers in view.
  const first = responders.filter((r) => r !== "chief" || responders.length === 1);
  m.turns.push(...(await Promise.all(first.map((r) => speak(m, r, instruction, who)))));
  if (responders.length > 1 && responders.includes("chief")) m.turns.push(await speak(m, "chief", instruction, who));
  await col.updateOne({ _id: m._id }, { $set: { turns: m.turns, participants: m.participants } });
  return m;
}

export async function endMeeting(id: string, who: Who = DEFAULT_WHO) {
  const d = await db();
  const col = d.collection<Meeting>("meetings");
  const m = await col.findOne({ _id: new ObjectId(id) });
  if (!m) throw new Error("Meeting not found");
  if (m.status === "ended") return { say: "This meeting already ended.", minutes: m.minutes ?? "", tasksCreated: 0 };
  const run = await runAgent(
    "chief",
    [
      {
        role: "user",
        content:
          `The meeting "${m.topic}" is over. Transcript:\n${transcript(m, who)}\n\n` +
          `Write the minutes in "work" (decisions, who does what, open questions). Assign the follow-up tasks in "tasks". ` +
          `Put the key decisions in "remember". In "say", give ${who.name} a one-sentence wrap-up, speaking to ${obj(who)}.`,
      },
    ],
    { who },
  );
  const minutes = run.out.work || run.out.say;
  await col.updateOne({ _id: m._id }, { $set: { status: "ended", minutes, endedAt: new Date() } });
  const note = `Meeting "${m.topic}" ended: ${run.out.say}`;
  await d.collection<MemoryNote>("memory").insertOne({ text: note, source: "meeting", createdAt: new Date() });
  await retainNotes("meeting", [note]);
  return { say: run.out.say, minutes, tasksCreated: run.tasksCreated };
}
