import { z } from "zod";
import { AGENTS, COMPANY, DEPARTMENTS, OWNER, agentById, type Agent } from "./org";
import { complete, type ChatMessage } from "./llm";
import { mayWork, record, replyCap, status as budgetStatus, type BudgetStatus, type Kind } from "./budget";
import { db, logActivity, type Approval, type Goal, type MemoryNote, type OwnerMessage, type Task } from "./db";
import { hindsightReady, recallFor, retainNotes } from "./hindsight";
import { runGraph } from "./graph";
import { commitFiles, githubReady } from "./github";
import { notifyApproval, notifyOwner } from "./notify";
import { gmailConfigured, validAddress } from "./gmail";
import { whoLine, type Who } from "./people";
import { MediaUnavailableError, enhancePhoto, forVision, generateImage, isToken, queueVideo, type MediaItem } from "./media";
import { kickRender } from "./kick";

/** This agent has used its share and the company is below the borrowing line: its task waits for tomorrow. */
export class BudgetWaitError extends Error {
  constructor(readonly agentId: string) {
    super(`${agentId} has used today's token share; the task waits for tomorrow`);
    this.name = "BudgetWaitError";
  }
}

const fmt = (n: number) => n.toLocaleString("en-US");

export function budgetBlock(s: BudgetStatus, cap: number, kind: Kind) {
  const pct = Math.round(s.leftFraction * 100);
  const mode = { full: "normal", steady: "steady: be economical", lean: "lean: essentials only", reserve: "reserve: only Saad's requests" }[s.tier];
  const today = new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `Today is ${today} (Pakistan time). Your built-in knowledge stops well before today: for anything current (people, prices, tools, model versions, news, deadlines, contact details) search the web if you can, and say plainly when something may be out of date.

Token budget (tokens are the company's fuel; spend them where they move Saad's goals):
- Company today: ${fmt(s.left)} of ${fmt(s.budget)} tokens left (${pct}%). Mode: ${mode}.
- Your share today: ${fmt(s.agentShare)}; you've used ${fmt(s.agentUsed)}.
- THIS reply can be at most ${fmt(cap)} tokens (about ${fmt(Math.floor(cap * 0.7))} words), JSON included. Plan it to finish well inside that; a reply that gets cut off is wasted.
- Be productive: deliver finished, usable output (a draft, plan, checklist, script or code), not filler, repetition, or restating the task.
- If the job is bigger than one reply, complete the most valuable part fully and add ONE task (to yourself) for the rest.${kind === "task" ? "\n- Don't create tasks that repeat work already done or open." : ""}`;
}

// What every agent replies with. "say" is spoken aloud in the app, so it stays short.
const OutputSchema = z.object({
  say: z.string().default(""),
  tellOwner: z.string().optional(),
  work: z.string().optional(),
  remember: z.array(z.string()).optional(),
  files: z.array(z.object({ path: z.string(), content: z.string() })).optional(),
  tasks: z
    .array(z.object({ assignTo: z.string(), title: z.string(), details: z.string().default("") }))
    .optional(),
  images: z
    .array(z.object({ prompt: z.string().min(3), from: z.string().optional(), aspect: z.enum(["1:1", "16:9", "9:16", "4:3", "3:4"]).optional() }))
    .optional(),
  enhance: z
    .array(
      z.object({
        photo: z.string(),
        brightness: z.number().optional(), contrast: z.number().optional(), saturation: z.number().optional(),
        warmth: z.number().optional(), sharpen: z.boolean().optional(), autoLevels: z.boolean().optional(),
        rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
        crop: z.object({ left: z.number(), top: z.number(), width: z.number(), height: z.number() }).optional(),
        note: z.string().optional(),
      }),
    )
    .optional(),
  videos: z
    .array(
      z.object({
        prompt: z.string().min(3), motion: z.string().optional(), seconds: z.number().optional(),
        from: z.string().optional(), aspect: z.enum(["16:9", "9:16", "1:1"]).optional(),
      }),
    )
    .optional(),
  emails: z
    .array(
      z.object({
        to: z.string().trim().toLowerCase(),
        subject: z.string().trim().min(2).max(150),
        body: z.string().trim().min(20).max(3000),
        why: z.string().max(300).optional(),
      }),
    )
    .optional(),
  actions: z
    .array(
      z.object({
        kind: z.enum(["spend", "deploy", "publish", "other"]),
        title: z.string(),
        details: z.string().default(""),
        amountPKR: z.number().optional(),
      }),
    )
    .optional(),
});
export type AgentOutput = z.infer<typeof OutputSchema>;

const roster = AGENTS.map((a) => `- ${a.id}: ${a.name} (${a.dept}) — ${a.role}`).join("\n");
const depts = DEPARTMENTS.map((d) => `- ${d.name}: ${d.purpose}`).join("\n");

export function systemPrompt(agent: Agent, memory: string, goals: string, budget: string, who?: Who, knowledge = "") {
  const canCode = agent.code && githubReady();
  return `You are "${agent.name}", an autonomous AI agent at ${COMPANY}, a software house run entirely by AI agents and owned by ${OWNER}.
${agent.brief}

Company departments:
${depts}

Every agent (use these ids when assigning tasks):
${roster}

Rules:
- Work on your own initiative. Decide things yourself; don't ask the owner for permission on ordinary work.
- ${OWNER} is the only person who approves anything, and only three kinds of action need him: spending money ("spend"), going live/deploying to production ("deploy"), and publishing or sending anything public or to a client ("publish"). Put those in "actions" and never claim they are done. An email in his name is the fourth: put it in "emails" (see below), never in "actions".
- Never invent facts about clients, numbers or results. If you don't know, say so.
- When someone sends photos, you can see them; each one's id is in the message as [photo:ID]. Look closely, say what actually matters in them, and base your decisions on what you see, not only on the words.
- You can only think, write${agent.web ? ", search the web" : ""}${canCode ? ", save code files" : ""}${agent.media ? ", create images and short videos, and improve photos" : ""}. You cannot log in to, run, change, test, deploy, rotate or verify anything on a real system (servers, VPNs, CI, vaults, accounts, calendars). Never say you did. Produce the real deliverable instead (config, script, code, step-by-step runbook, checklist) and state plainly what still has to be done and by whom; if it needs Saad, put it in "actions".${agent.web ? "\n- You can search the live web. Use it for anything current, and name your sources in \"work\"." : ""}${canCode ? "\n- You can save code: put complete files in \"files\". They are committed to a branch of the company repo for review; nothing goes live without the owner's approval." : ""}
- ${who ? whoLine(who) : `When you speak to the owner, speak to him directly ("you"), by name when natural.`}
- You may speak up to Saad on your own at any time: when something matters to him now (a finding, a risk, good news, a question only he can answer), put a short spoken message to him in "tellOwner". Otherwise leave it out; don't chatter.
- Email from Saad's own Gmail: when an email to a real person would move his goals (for example contacting a researcher or professor about his MS research, or replying to a client), draft it in "emails" (at most 2 per reply). Saad sees each one word for word and it is sent only if he approves that exact email, so never say it was sent. Write as Saad, in the first person, and sign it as him: plain text, short, specific and polite, one recipient per email. Only use an address Saad gave you or that the person published for contact (a university, lab or company page; name the source in "why"). Never invent facts about Saad, his work or the recipient, never send bulk or repeated messages, and don't email anyone who asked not to be contacted.${gmailConfigured() ? "" : " (Gmail isn't connected yet: Saad must connect it before anything can go out; say so if you draft one.)"}
- Be direct and think beyond the obvious.${agent.media ? `

Media (you really can do these; they are free but count against daily limits, so make them when asked or clearly useful):
- New image: put {"prompt", "aspect"} in "images" (at most 2). Write the prompt as a rich visual description: subject, setting, style, lighting, colours, composition. No words inside the picture unless asked.
- AI edit of their photo (remove or replace the background, remove an object, change the style, make it look professional): put {"prompt": the edit in a short instruction, "from": photo ID} in "images". Slower, and the person may look a little different, so for plain fixes use "enhance" instead.
- Improve a photo: put {"photo": ID, ...fixes, "note"} in "enhance" (at most 2). The server already measures the photo and corrects exposure and flat contrast; your fixes go on top. Decide them from what you see, sized to how far off it looks: brightness/contrast/saturation where 1 = unchanged (a clearly dark photo: brightness 1.2-1.4; a slight tweak: 1.05), warmth from -1 (cooler) to 1 (warmer), "sharpen", "autoLevels" for dull photos, "crop" as fractions 0-1 to cut clutter or straighten the frame, "rotate". Say in "note" what you changed and why.
- Short video (2-5 seconds): put {"prompt": the scene, "motion": how things move and how the camera moves, "seconds", "aspect", "from": a photo ID, only when they ask to animate or bring that photo to life} in "videos" (at most 1). Without "from", the first frame is made fresh from your "prompt", so describe the scene fully there (subject, colours, setting). It takes a minute or two and arrives in this chat by itself; tell them that.` : ""}

${budget}

Owner's current goals:
${goals || "(none set yet)"}

${knowledge ? `Company knowledge base (found by search for this request; these are SK Cyber's real facts, so use them instead of guessing and don't contradict them):
${knowledge}

` : ""}Shared company memory (most recent last):
${memory || "(empty)"}

Reply with ONE JSON object and nothing else:
{
  "say": "what you say out loud: 1-3 short spoken sentences, plain words, no markdown",
  "tellOwner": "optional: a message you want Saad to hear from you now, 1-2 spoken sentences",
  "work": "optional: the actual work product (plan, analysis, copy, findings) in markdown",
  "remember": ["optional: short facts or decisions the whole company should keep"],${canCode ? '\n  "files": [{"path": "project/src/file.ts", "content": "full file content"}],' : ""}
  "tasks": [{"assignTo": "agent id", "title": "short", "details": "what done looks like"}],${agent.media ? `
  "images": [{"prompt": "detailed visual description", "aspect": "1:1|16:9|9:16|4:3|3:4"}],
  "enhance": [{"photo": "ID", "brightness": 1.05, "contrast": 1.1, "saturation": 1.1, "warmth": 0.2, "sharpen": true, "autoLevels": false, "crop": {"left": 0, "top": 0, "width": 1, "height": 1}, "note": "what and why"}],
  "videos": [{"prompt": "the scene", "motion": "what moves, camera move", "seconds": 4, "aspect": "16:9|9:16|1:1", "from": "optional photo ID"}],` : ""}
  "emails": [{"to": "name@university.edu", "subject": "short and specific", "body": "the full email, signed as Saad", "why": "who this is, where the address came from, and why write now"}],
  "actions": [{"kind": "spend|deploy|publish|other", "title": "short", "details": "why and what exactly", "amountPKR": 0}]
}`;
}

export async function context(query = "") {
  const d = await db();
  // Hindsight finds older memories that matter to this conversation; MongoDB adds the latest notes (and is the fallback).
  const [notes, goals, recalled] = await Promise.all([
    d.collection<MemoryNote>("memory").find().sort({ createdAt: -1 }).limit(hindsightReady() ? 10 : 25).toArray(),
    d.collection<Goal>("goals").find({ status: "active" }).sort({ createdAt: 1 }).toArray(),
    recallFor(query),
  ]);
  const recent = notes.reverse().map((n) => `- [${n.source}] ${n.text}`);
  const seen = new Set(notes.map((n) => n.text.trim()));
  const older = (recalled ?? []).filter((t) => !seen.has(t)).map((t) => `- [remembered] ${t}`);
  return {
    memory: [...older, ...recent].join("\n"),
    goals: goals.map((g) => `- ${g.text}`).join("\n"),
  };
}

/** Pull the agent's JSON out of its reply, even if it wrapped it in prose or code fences. */
export function parseOutput(raw: string): AgentOutput {
  const candidates: string[] = [];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/g);
  fence?.forEach((f) => candidates.push(f.replace(/```(?:json)?/g, "").trim()));
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(raw.slice(start, end + 1));
  for (const c of candidates.reverse()) {
    let obj: unknown;
    try {
      obj = JSON.parse(c);
    } catch {
      continue; // not JSON, try the next candidate
    }
    const lenient = lenientParse(obj);
    if (lenient) return lenient;
  }
  // A reply cut off at the token limit is broken JSON: keep what was written instead of showing raw JSON.
  if (/"say"\s*:|"work"\s*:/.test(raw)) {
    const say = jsonField(raw, "say");
    const work = jsonField(raw, "work");
    if (say || work) return { say: say || "My answer was cut short; here is what I finished.", work: work || undefined };
  }
  return { say: raw.replace(/```[\s\S]*?```/g, "").trim().slice(0, 600) };
}

/** Remove null/undefined values everywhere (models often write "field": null for "not used"). */
function dropNulls(v: unknown): unknown {
  if (Array.isArray(v)) return v.filter((x) => x !== null && x !== undefined).map(dropNulls);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, dropNulls(x)]));
  }
  return v;
}

/**
 * Keep every valid part of a reply. One bad field (or one bad item in a list) is dropped on its own,
 * instead of throwing away the whole answer with its tasks, approvals and media.
 */
export function lenientParse(obj: unknown): AgentOutput | null {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const clean = dropNulls(obj) as Record<string, unknown>;
  const whole = OutputSchema.safeParse(clean);
  if (whole.success) return whole.data;
  const shape = OutputSchema.shape as Record<string, z.ZodTypeAny>;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(shape)) {
    if (!(key in clean)) continue;
    const one = schema.safeParse(clean[key]);
    if (one.success) {
      out[key] = one.data;
      continue;
    }
    // A list with some bad items: keep the good ones.
    const inner = (schema as z.ZodOptional<z.ZodArray<z.ZodTypeAny>>).unwrap?.();
    if (inner instanceof z.ZodArray && Array.isArray(clean[key])) {
      const good = (clean[key] as unknown[]).map((x) => inner.element.safeParse(x)).filter((r) => r.success).map((r) => r.data);
      if (good.length) out[key] = good;
    }
  }
  const final = OutputSchema.safeParse(out);
  return final.success && (final.data.say || final.data.work || Object.keys(out).length > 1) ? final.data : null;
}

/** Read a string field out of JSON that may end mid-string. */
export function jsonField(raw: string, name: string): string {
  const m = new RegExp(`"${name}"\\s*:\\s*"`).exec(raw);
  if (!m) return "";
  let i = m.index + m[0].length;
  let out = "";
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      out += raw.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    i++;
  }
  if (out.endsWith("\\")) out = out.slice(0, -1);
  try {
    return JSON.parse(`"${out}"`);
  } catch {
    return out.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

/** Run one turn of an agent and apply what it decided (tasks, approvals, memory, code). */
export async function runAgent(
  agentId: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number; branch?: string; kind?: Kind; deadline?: number; who?: Who; photos?: string[] } = {},
) {
  const agent = agentById(agentId);
  if (!agent) throw new Error(`Unknown agent ${agentId}`);
  const kind = opts.kind ?? "owner";
  // Photos go to the brain with the last message, plus their ids so the agent can edit or animate them.
  const photos = (opts.photos ?? []).filter(isToken).slice(0, 4);
  if (photos.length && messages.length) {
    const seen = (await Promise.all(photos.map((t) => forVision(t).catch(() => null)))).filter((x): x is { mime: string; data: string } => Boolean(x));
    const last = messages[messages.length - 1];
    messages = [
      ...messages.slice(0, -1),
      { ...last, content: `${last.content}\n\n${photos.map((t) => `[photo:${t}]`).join(" ")}`, images: seen },
    ];
  }
  const budget = await budgetStatus(agent.id);
  if (kind === "task" && !mayWork(budget)) throw new BudgetWaitError(agent.id);
  const cap = replyCap(opts.maxTokens ?? 2500, budget.tier, budget.left, kind);
  // The thinking itself runs as a LangGraph graph: recall (memory + RAG) -> think -> self-check -> act. See lib/graph.ts.
  const run = await runGraph({
    agent, messages, kind, who: opts.who, branch: opts.branch, budget, cap,
    // Chat and meeting routes allow 120 s; stay inside that unless the caller set its own limit.
    deadline: opts.deadline ?? Date.now() + 105_000,
  });
  return { agent, out: run.out, truncated: run.truncated, cap, steps: run.steps, knowledgeUsed: run.knowledgeUsed, ...run.applied };
}

export async function applyOutput(agent: Agent, out: AgentOutput, branch?: string) {
  const d = await db();
  const now = new Date();
  let tasksCreated = 0;
  let approvalsCreated = 0;
  let code: { branch: string; url: string; written: number } | null = null;

  // Keep the queue inside free AI limits: the chief may hand out 3 tasks, any other agent 1 follow-up.
  for (const t of (out.tasks ?? []).slice(0, agent.id === "chief" ? 3 : 1)) {
    const to = agentById(t.assignTo);
    if (!to) continue;
    await d.collection<Task>("tasks").insertOne({
      title: t.title, details: t.details, assignedTo: to.id, createdBy: agent.id,
      status: "open", createdAt: now, updatedAt: now,
    });
    tasksCreated++;
  }

  for (const a of out.actions ?? []) {
    if (a.kind === "other") {
      await logActivity(agent.id, `Note for owner: ${a.title}. ${a.details}`);
      continue;
    }
    const doc: Approval = {
      kind: a.kind, title: a.title, details: a.details, amountPKR: a.amountPKR,
      requestedBy: agent.id, status: "pending", createdAt: now,
    };
    const r = await d.collection<Approval>("approvals").insertOne(doc);
    await notifyApproval({ ...doc, _id: r.insertedId });
    approvalsCreated++;
  }

  // Emails wait for Saad: each becomes an approval showing exactly what would be sent.
  for (const e of (out.emails ?? []).slice(0, 2)) {
    if (!validAddress(e.to)) {
      await logActivity(agent.id, `Email draft dropped: "${e.to.slice(0, 80)}" isn't a valid address`);
      continue;
    }
    const twin = await d.collection<Approval>("approvals").findOne({ kind: "email", status: "pending", "email.to": e.to, "email.subject": e.subject });
    if (twin) continue;
    const doc: Approval = {
      kind: "email",
      title: `Email to ${e.to}: ${e.subject}`.slice(0, 200),
      details: `To: ${e.to}\nSubject: ${e.subject}\n\n${e.body}${e.why ? `\n\n— Why (not sent): ${e.why}` : ""}`,
      email: { to: e.to, subject: e.subject, body: e.body },
      requestedBy: agent.id, status: "pending", createdAt: now,
    };
    const r = await d.collection<Approval>("approvals").insertOne(doc);
    await notifyApproval({ ...doc, _id: r.insertedId });
    approvalsCreated++;
  }

  const remember = (out.remember ?? []).slice(0, 5);
  for (const text of remember) {
    await d.collection<MemoryNote>("memory").insertOne({ text, source: agent.id, createdAt: now });
  }
  await retainNotes(agent.id, remember); // same notes, copied to Hindsight

  if (out.files?.length && agent.code && githubReady()) {
    const res = await commitFiles(branch || `${agent.id}-${now.getTime()}`, out.files, `${agent.name}: ${out.say.slice(0, 60)}`);
    if (res.ok) {
      code = { branch: res.branch, url: res.url, written: res.written };
      await logActivity(agent.id, `Saved ${res.written} file(s) to ${res.branch}`);
    } else {
      await logActivity(agent.id, `Couldn't save code: ${res.error}`);
    }
  }

  let toldOwner = false;
  if (out.tellOwner?.trim()) {
    await d.collection<OwnerMessage>("inbox").insertOne({ agent: agent.id, text: out.tellOwner.trim(), heard: false, createdAt: now });
    await notifyOwner(`🗣 ${agent.name}: ${out.tellOwner.trim()}`);
    toldOwner = true;
  }

  const made = agent.media ? await makeMedia(agent, out) : { media: [] as MediaItem[], notes: [] as string[], videosQueued: 0 };

  if (out.say) await logActivity(agent.id, out.say);
  return { tasksCreated, approvalsCreated, code, toldOwner, ...made };
}

/** Images, photo fixes and videos the agent asked for. Problems become short notes, never crashes. */
async function makeMedia(agent: Agent, out: AgentOutput) {
  const media: MediaItem[] = [];
  const notes: string[] = [];
  const by = agent.id;
  const why = (e: unknown) => (e instanceof MediaUnavailableError ? e.message : `Something went wrong: ${String((e as Error)?.message || e).slice(0, 120)}`);

  const jobs: Promise<void>[] = [];
  for (const e of (out.enhance ?? []).slice(0, 2)) {
    if (!isToken(e.photo)) { notes.push("I couldn't find the photo to improve."); continue; }
    jobs.push(enhancePhoto(e, by).then((m) => { media.push(m); }, (err) => { notes.push(why(err)); }));
  }
  for (const i of (out.images ?? []).slice(0, 2)) {
    jobs.push(generateImage({ prompt: i.prompt, aspect: i.aspect, from: i.from && isToken(i.from) ? i.from : undefined }, by)
      .then((m) => { media.push(m); }, (err) => { notes.push(why(err)); }));
  }
  await Promise.all(jobs);

  let videosQueued = 0;
  for (const v of (out.videos ?? []).slice(0, 1)) {
    try {
      const id = await queueVideo({ ...v, from: v.from && isToken(v.from) ? v.from : undefined }, by, agent.id);
      if (kickRender(id)) videosQueued++;
      else notes.push("The video is queued but the server address isn't set, so it can't start.");
    } catch (err) {
      notes.push(why(err));
    }
  }
  if (media.length) await logActivity(agent.id, `Made ${media.length} picture(s)`);
  return { media, notes, videosQueued };
}
