// The agents' brain as a LangGraph state machine.
//
//   START -> recall -> think -> (check?) -> act -> END
//                        ^         |
//                        +-- redo -+   (at most one redo, only when the self-check finds real problems)
//
// recall: memory (Hindsight + MongoDB) and company knowledge (RAG) for this request, in parallel
// think:  the agent's model call (free model chain, inside the daily token budget)
// check:  a short self-review of task work; skipped for chats, low budget or little time left
// act:    apply what the agent decided (tasks, approvals, memory, media, code) with the existing safety rules
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { applyOutput, budgetBlock, context, parseOutput, systemPrompt, type AgentOutput } from "./agents";
import { complete, type ChatMessage } from "./llm";
import { record, type BudgetStatus, type Kind } from "./budget";
import { formatHits, search, type Hit } from "./knowledge";
import type { Agent } from "./org";
import type { Who } from "./people";

const REVIEW_TOKENS = 350;
const MIN_MS_FOR_REVIEW = 45_000;

const State = Annotation.Root({
  agent: Annotation<Agent>(),
  messages: Annotation<ChatMessage[]>(),
  kind: Annotation<Kind>(),
  who: Annotation<Who | undefined>(),
  branch: Annotation<string | undefined>(),
  budget: Annotation<BudgetStatus>(),
  cap: Annotation<number>(),
  deadline: Annotation<number>(),
  memory: Annotation<string>(),
  goals: Annotation<string>(),
  hits: Annotation<Hit[]>(),
  raw: Annotation<string>(),
  out: Annotation<AgentOutput>(),
  truncated: Annotation<boolean>(),
  attempts: Annotation<number>(),
  review: Annotation<string>(),
  steps: Annotation<string[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
  applied: Annotation<Awaited<ReturnType<typeof applyOutput>> | null>(),
});
type S = typeof State.State;

const lastText = (m: ChatMessage[]) => (m.length ? String(m[m.length - 1].content || "") : "");

async function recall(s: S): Promise<Partial<S>> {
  const q = lastText(s.messages);
  const [ctx, hits] = await Promise.all([context(q), search(q, 5)]);
  return { memory: ctx.memory, goals: ctx.goals, hits, steps: [`recall: ${hits.length} knowledge match(es)`] };
}

async function think(s: S): Promise<Partial<S>> {
  let truncated = false;
  const messages: ChatMessage[] = s.review
    ? [
        ...s.messages,
        { role: "assistant", content: s.raw },
        { role: "user", content: `A reviewer checked your answer and found: ${s.review}\nFix these problems and reply again with the full JSON object.` },
      ]
    : s.messages;
  const raw = await complete({
    brain: s.agent.brain,
    system: systemPrompt(s.agent, s.memory, s.goals, budgetBlock(s.budget, s.cap, s.kind), s.who, formatHits(s.hits ?? [])),
    messages,
    temperature: s.agent.temperature,
    maxTokens: s.cap,
    web: s.agent.web,
    deadline: s.deadline,
    onUsage: async (u) => {
      truncated = u.truncated;
      await record(s.agent.id, u.input, u.output);
    },
  });
  const out = parseOutput(raw);
  if (Object.keys(out).length === 1 && raw.includes("{")) {
    console.warn(`[agent] ${s.agent.id}: reply wasn't readable JSON, kept the words only. Start: ${raw.slice(0, 300).replace(/\s+/g, " ")}`);
  }
  return { raw, out, truncated, attempts: (s.attempts ?? 0) + 1, steps: [s.review ? "think: redo after review" : "think"] };
}

/** Self-review only where it pays: real task work, enough budget and time, first attempt, complete reply. */
function shouldCheck(s: S): "check" | "act" {
  const worthIt =
    s.kind === "task" &&
    (s.budget.tier === "full" || s.budget.tier === "steady") &&
    (s.attempts ?? 0) < 2 &&
    !s.review &&
    !s.truncated &&
    Boolean(s.out?.work) &&
    s.deadline - Date.now() > MIN_MS_FOR_REVIEW;
  return worthIt ? "check" : "act";
}

async function check(s: S): Promise<Partial<S>> {
  const task = lastText(s.messages).slice(0, 2500);
  const draft = (s.out.work || s.out.say || "").slice(0, 6000);
  try {
    const verdict = await complete({
      brain: s.agent.brain,
      system:
        "You are a strict senior reviewer at a software house. Judge whether the draft fully and correctly does the task. " +
        'Reply with ONE JSON object: {"ok": true} if it is good enough to hand over, or {"ok": false, "problems": "the specific gaps or errors, one short paragraph"}. ' +
        "Only fail it for real problems: missing parts, wrong facts, claims of actions that weren't done, or unusable output.",
      messages: [{ role: "user", content: `Task:\n${task}\n\nDraft:\n${draft}` }],
      temperature: 0,
      maxTokens: REVIEW_TOKENS,
      deadline: s.deadline,
      onUsage: async (u) => {
        await record(s.agent.id, u.input, u.output);
      },
    });
    const m = verdict.match(/\{[\s\S]*\}/);
    const v = m ? (JSON.parse(m[0]) as { ok?: boolean; problems?: string }) : { ok: true };
    if (v.ok === false && v.problems?.trim()) return { review: v.problems.trim().slice(0, 1200), steps: ["check: needs fixes"] };
    return { steps: ["check: passed"] };
  } catch {
    return { steps: ["check: skipped (reviewer unavailable)"] };
  }
}

const afterCheck = (s: S): "think" | "act" => (s.review && (s.attempts ?? 0) < 2 ? "think" : "act");

async function act(s: S): Promise<Partial<S>> {
  const applied = await applyOutput(s.agent, s.out, s.branch);
  return { applied, steps: ["act"] };
}

let compiled: ReturnType<typeof build> | null = null;
function build() {
  return new StateGraph(State)
    .addNode("recall", recall)
    .addNode("think", think)
    .addNode("check", check)
    .addNode("act", act)
    .addEdge(START, "recall")
    .addEdge("recall", "think")
    .addConditionalEdges("think", shouldCheck, ["check", "act"])
    .addConditionalEdges("check", afterCheck, ["think", "act"])
    .addEdge("act", END)
    .compile();
}

export async function runGraph(input: {
  agent: Agent;
  messages: ChatMessage[];
  kind: Kind;
  who?: Who;
  branch?: string;
  budget: BudgetStatus;
  cap: number;
  deadline: number;
}) {
  compiled ??= build();
  const s = (await compiled.invoke({ ...input, attempts: 0, review: "", raw: "", truncated: false, hits: [], applied: null })) as S;
  return { out: s.out, truncated: s.truncated, steps: s.steps, knowledgeUsed: s.hits.length, applied: s.applied! };
}
