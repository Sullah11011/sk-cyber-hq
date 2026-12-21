import { db } from "./db";
import { AGENTS, agentById } from "./org";

/**
 * The company's daily token budget.
 * DAILY_TOKEN_BUDGET (default 600,000), less the website chat's own SITE_CHAT_TOKENS (default 90,000), is shared by the agents. Each agent has a fair share, weighted by
 * how heavy its work is. 10% is held back so Saad can always talk to his agents.
 * An agent past its share may keep borrowing while the company still has 40% left, so unused tokens
 * don't go to waste; below that, it waits for tomorrow (UTC midnight) and others keep working.
 */
export const WEIGHTS: Record<string, number> = {
  chief: 1.5, researcher: 1.25, designer: 1, engineer: 2, security: 1, growth: 1.25, assistant: 1,
};
export const OWNER_RESERVE = 0.1;
export const BORROW_WHILE_ABOVE = 0.4;
const MIN_REPLY = 400;

export type Usage = { day: string; agent: string; input: number; output: number; calls: number };
export type Tier = "full" | "steady" | "lean" | "reserve";
export type Kind = "task" | "owner";

/** Everything the company may spend in a day: the agents' budget plus the website chat's allowance. */
export const totalBudget = () => Math.max(50_000, Number(process.env.DAILY_TOKEN_BUDGET || 600_000));
/** The website chat's own daily tokens, set aside so the agents can't use them up. Never over half the total. */
export function chatBudget() {
  const n = Number(process.env.SITE_CHAT_TOKENS || 90_000);
  return Math.min(Math.max(0, Number.isFinite(n) ? n : 90_000), Math.floor(totalBudget() / 2));
}
/** What the agents share. */
export const dailyBudget = () => totalBudget() - chatBudget();
/** The chat's usage row. The "_" keeps it out of the agents' totals (see usageToday). */
export const CHAT_ROW = "_site-chat";
export const today = (d = new Date()) => d.toISOString().slice(0, 10);

export function shareOf(agentId: string, budget = dailyBudget()) {
  const total = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  const w = WEIGHTS[agentById(agentId)?.id ?? agentId] ?? 1;
  return Math.floor((budget * (1 - OWNER_RESERVE) * w) / total);
}

export function tierFor(leftFraction: number): Tier {
  if (leftFraction > 0.5) return "full";
  if (leftFraction > 0.2) return "steady";
  if (leftFraction > OWNER_RESERVE) return "lean";
  return "reserve";
}

/** The most tokens one reply may use, given what's left. Pure, so it's tested. */
export function replyCap(requested: number, tier: Tier, left: number, kind: Kind) {
  const byTier = { full: requested, steady: 1500, lean: 900, reserve: 600 }[tier];
  let cap = Math.min(requested, byTier);
  if (kind === "task") cap = Math.min(cap, Math.max(left, 0));
  return Math.max(MIN_REPLY, Math.floor(cap));
}

export type BudgetStatus = {
  day: string; budget: number; used: number; left: number; leftFraction: number; tier: Tier;
  agent: string; agentUsed: number; agentShare: number;
};

/** May this agent start a queued task now? Owner conversations are never blocked. */
export function mayWork(s: Pick<BudgetStatus, "leftFraction" | "agentUsed" | "agentShare">) {
  if (s.leftFraction <= OWNER_RESERVE) return false;
  if (s.agentUsed < s.agentShare) return true;
  return s.leftFraction > BORROW_WHILE_ABOVE;
}

async function usageToday() {
  const d = await db();
  // Rows whose name starts with "_" are bookkeeping (notices, media counters), not token use.
  const rows = await d.collection<Usage>("usage").find({ day: today(), agent: { $not: /^_/ } }).toArray();
  return rows.map((r) => ({ ...r, input: Number(r.input) || 0, output: Number(r.output) || 0 }));
}

export async function status(agentId: string): Promise<BudgetStatus> {
  const rows = await usageToday();
  const id = agentById(agentId)?.id ?? agentId;
  const budget = dailyBudget();
  const used = rows.reduce((a, r) => a + r.input + r.output, 0);
  const mine = rows.find((r) => r.agent === id);
  const left = budget - used;
  const leftFraction = Math.max(0, left / budget);
  return {
    day: today(), budget, used, left, leftFraction, tier: tierFor(leftFraction),
    agent: id, agentUsed: mine ? mine.input + mine.output : 0, agentShare: shareOf(id, budget),
  };
}

/** Tokens the website chat has left today, whatever the agents have used. */
export async function chatTokensLeft() {
  const d = await db();
  const r = await d.collection<Usage>("usage").findOne({ day: today(), agent: CHAT_ROW });
  return chatBudget() - (Number(r?.input) || 0) - (Number(r?.output) || 0);
}

/** Agents whose queued tasks should wait for now. */
export async function waitingAgents(): Promise<string[]> {
  const rows = await usageToday();
  const budget = dailyBudget();
  const used = rows.reduce((a, r) => a + r.input + r.output, 0);
  const leftFraction = Math.max(0, (budget - used) / budget);
  return AGENTS.filter((a) => {
    const r = rows.find((x) => x.agent === a.id);
    return !mayWork({ leftFraction, agentUsed: r ? r.input + r.output : 0, agentShare: shareOf(a.id, budget) });
  }).map((a) => a.id);
}

export async function record(agentId: string, input: number, output: number) {
  const d = await db();
  const id = agentById(agentId)?.id ?? agentId;
  await d.collection<Usage>("usage").updateOne(
    { day: today(), agent: id },
    { $inc: { input: Math.max(0, Math.round(input)), output: Math.max(0, Math.round(output)), calls: 1 } },
    { upsert: true },
  );
}

/** True the first time it's called on a given day for this key (used to send one notice a day, not many). */
export async function firstToday(key: string) {
  const d = await db();
  const before = await d.collection<{ day: string; agent: string; flags?: string[] }>("usage").findOneAndUpdate(
    { day: today(), agent: "_meta" },
    { $addToSet: { flags: key } },
    { upsert: true, returnDocument: "before" },
  );
  return !before?.flags?.includes(key);
}

/** Plain summary for the health check and the app. */
export async function summary() {
  const rows = await usageToday();
  const budget = dailyBudget();
  const used = rows.reduce((a, r) => a + r.input + r.output, 0);
  return {
    day: today(), budget, used, left: Math.max(0, budget - used),
    tier: tierFor(Math.max(0, (budget - used) / budget)),
    byAgent: Object.fromEntries(rows.map((r) => [r.agent, { used: r.input + r.output, share: shareOf(r.agent, budget) }])),
  };
}
