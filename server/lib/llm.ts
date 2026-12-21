import type { Brain } from "./org";

/** A message; user messages may carry photos (base64 JPEG/PNG) for the brain to look at. */
export type ChatMessage = { role: "user" | "assistant"; content: string; images?: { mime: string; data: string }[] };

function anthropicMessages(ms: ChatMessage[]) {
  return ms.map((m) =>
    m.images?.length
      ? {
          role: m.role,
          content: [
            ...m.images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.data } })),
            { type: "text", text: m.content },
          ],
        }
      : { role: m.role, content: m.content },
  );
}

function openaiMessages(ms: ChatMessage[]) {
  return ms.map((m) =>
    m.images?.length
      ? {
          role: m.role,
          content: [
            { type: "text", text: m.content },
            ...m.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.data}` } })),
          ],
        }
      : { role: m.role, content: m.content },
  );
}

type Provider = "claude" | "gpt" | "gemini" | "groq" | "local";
type Resolved = {
  id: string; // provider:model, the unit that gets rate-limited
  provider: Provider;
  kind: "anthropic" | "openai";
  key: string;
  model: string;
  baseUrl: string;
  label: string;
};

const trim = (u: string) => u.replace(/\/$/, "");
const PROVIDERS: Provider[] = ["claude", "gpt", "gemini", "groq", "local"];
const list = (v: string | undefined, fallback: string) =>
  (v || fallback).split(",").map((s) => s.trim()).filter(Boolean);

/**
 * Every model a provider may use, best first. Free tiers limit each model separately,
 * so when one model hits its per-minute limit the next one of the same provider can still answer.
 */
function provider(p: Provider): Resolved[] {
  const e = process.env;
  const make = (kind: Resolved["kind"], key: string, baseUrl: string, label: string, models: string[]) =>
    models.map((model) => ({ id: `${p}:${model}`, provider: p, kind, key, model, baseUrl, label: `${label} (${model})` }));
  switch (p) {
    case "gpt":
      return e.OPENAI_API_KEY
        ? make("openai", e.OPENAI_API_KEY, trim(e.OPENAI_BASE_URL || "https://api.openai.com/v1"), "GPT", list(e.OPENAI_MODELS || e.OPENAI_MODEL, "gpt-5"))
        : [];
    case "gemini":
      return e.GEMINI_API_KEY
        ? make("openai", e.GEMINI_API_KEY, "https://generativelanguage.googleapis.com/v1beta/openai", "Gemini",
            list(e.GEMINI_MODELS, "gemini-3.5-flash-lite,gemini-3.5-flash"))
        : [];
    case "groq":
      return e.GROQ_API_KEY
        ? make("openai", e.GROQ_API_KEY, "https://api.groq.com/openai/v1", "Groq",
            list(e.GROQ_MODELS, "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b"))
        : [];
    case "local":
      return e.OLLAMA_BASE_URL
        ? make("openai", "ollama", trim(e.OLLAMA_BASE_URL) + "/v1", "Local", list(e.OLLAMA_MODEL, "llama3.1"))
        : [];
    case "claude":
      return e.ANTHROPIC_API_KEY
        ? make("anthropic", e.ANTHROPIC_API_KEY, trim(e.ANTHROPIC_BASE_URL || "https://api.anthropic.com"), "Claude", list(e.ANTHROPIC_MODEL, "claude-sonnet-5-5"))
        : [];
  }
}

/**
 * BRAIN_CHAIN (e.g. "gemini,groq,claude") runs every agent down that list: if one model is out of
 * free quota, out of credit or down, the next one answers. Without it, FORCE_BRAIN picks one brain for
 * everyone, else each agent uses its own brain, and any brain without a key falls back to Claude.
 */
function chain(brain: Brain): Resolved[] {
  const e = process.env;
  const names = list(e.BRAIN_CHAIN, "")
    .map((s) => s.toLowerCase())
    .filter((s): s is Provider => (PROVIDERS as string[]).includes(s));
  const fromChain = names.flatMap(provider);
  if (fromChain.length) return fromChain;
  const forced = e.FORCE_BRAIN;
  const b = (forced && (PROVIDERS as string[]).includes(forced) ? forced : brain) as Provider;
  const own = provider(b);
  if (own.length) return own;
  const claude = provider("claude");
  if (!claude.length) throw new Error("No AI key is set (ANTHROPIC_API_KEY, GEMINI_API_KEY or GROQ_API_KEY)");
  return claude;
}

/** Brains that can search the live web themselves. */
const browses = (r: Resolved) => r.provider === "groq" && r.model.startsWith("openai/gpt-oss");
export const canSearch = (r: Resolved) => r.kind === "anthropic" || browses(r);

// Models that just hit a limit rest until this time (per server instance).
const restingUntil = new Map<string, number>();

export function brainLabel(brain: Brain): string {
  try {
    const providers = [...new Set(chain(brain).map((r) => r.label.split(" (")[0]))];
    return providers.join(" → ");
  } catch {
    return "not configured";
  }
}

/** Every brain in the chain is resting (rate limit, quota or no credit). The task should wait, not fail. */
export class AllBrainsBusyError extends Error {
  constructor(message: string, readonly retryInMs: number) {
    super(message);
    this.name = "AllBrainsBusyError";
  }
}

/** This round ran out of time before a brain could answer. Not a failure: the work waits for the next round. */
export class OutOfTimeError extends Error {
  constructor(message = "Out of time this round") {
    super(message);
    this.name = "OutOfTimeError";
  }
}

export type CallUsage = { input: number; output: number; truncated: boolean; label: string };
type CallResult = CallUsage & { text: string };
const estimate = (s: string) => Math.ceil(s.length / 4);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class ProviderError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterMs: number) {
    super(message);
  }
}

/** POST JSON with a timeout, retrying rate limits and server errors with backoff. */
async function postJson(url: string, headers: Record<string, string>, body: unknown, label: string, attempts: number, timeoutMs: number) {
  let lastErr = "";
  let lastStatus = 0;
  let retryAfterMs = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return res.json();
      lastStatus = res.status;
      const ra = Number(res.headers.get("retry-after"));
      retryAfterMs = ra > 0 ? ra * 1000 : 0;
      lastErr = `${label} error ${res.status}: ${(await res.text()).slice(0, 500)}`;
      if (res.status !== 429 && res.status < 500) break; // a bad request won't fix itself
      if (attempt === attempts - 1) break;
      await sleep(retryAfterMs > 0 ? Math.min(retryAfterMs, 20_000) : 1000 * 2 ** attempt);
    } catch (err) {
      lastStatus = 0;
      lastErr = `${label} unreachable: ${(err as Error).message}`;
      if (attempt < attempts - 1) await sleep(1000 * 2 ** attempt);
    }
  }
  throw new ProviderError(lastErr, lastStatus, retryAfterMs);
}

/** How long a model should rest after this failure; 0 means it's a plain error, not a limit. */
function restFor(err: unknown): number {
  if (!(err instanceof ProviderError)) return 60_000;
  const m = err.message;
  if (/credit balance|billing|purchase credits|insufficient_quota/i.test(m)) return 6 * 3600_000; // no money: hours
  if (/per.?day|daily|RPD|TPD/i.test(m)) return 3 * 3600_000; // daily free quota used up
  if (err.status === 429 || /rate.?limit|quota|exhausted|too many/i.test(m)) return Math.max(err.retryAfterMs, 60_000);
  if (err.status === 0 || err.status >= 500) return 60_000; // timeout or outage
  if (err.status === 401 || err.status === 403) return 3600_000; // bad or blocked key
  return 0;
}

type CallOpts = { system: string; messages: ChatMessage[]; temperature?: number; maxTokens: number; web?: boolean; deadline?: number };

async function callOne(r: Resolved, opts: CallOpts, attempts: number): Promise<CallResult> {
  // Free tiers count max_tokens against the per-minute budget, so keep requests modest there.
  const maxTokens = r.provider === "groq" ? Math.min(opts.maxTokens, 1500) : opts.maxTokens;
  let timeoutMs = r.provider === "claude" ? 110_000 : 60_000;
  if (opts.deadline) {
    const room = opts.deadline - Date.now() - 2_000;
    if (room < 15_000) throw new OutOfTimeError();
    timeoutMs = Math.min(timeoutMs, room);
    if (timeoutMs < 40_000) attempts = 1; // no time for retries
  }
  const inputGuess = estimate(opts.system) + opts.messages.reduce((a, m) => a + estimate(m.content) + (m.images?.length ?? 0) * 1500, 0);
  if (r.kind === "anthropic") {
    const useWeb = opts.web && process.env.WEB_SEARCH !== "off";
    const data = (await postJson(
      `${r.baseUrl}/v1/messages`,
      { "x-api-key": r.key, "anthropic-version": "2023-06-01" },
      {
        model: r.model,
        max_tokens: maxTokens,
        temperature: opts.temperature,
        system: opts.system,
        messages: anthropicMessages(opts.messages),
        ...(useWeb ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }] } : {}),
      },
      r.label,
      attempts,
      timeoutMs,
    )) as {
      content: { type: string; text?: string }[];
      stop_reason?: string;
      usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
    };
    // With web search the reply comes in several text blocks around the searches; the JSON is in the last ones.
    const text = data.content.filter((c) => c.type === "text").map((c) => c.text).join("");
    const u = data.usage;
    return {
      text,
      input: u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : inputGuess,
      output: u?.output_tokens ?? estimate(text),
      truncated: data.stop_reason === "max_tokens",
      label: r.label,
    };
  }

  const data = (await postJson(
    `${r.baseUrl}/chat/completions`,
    { authorization: `Bearer ${r.key}` },
    {
      model: r.model,
      temperature: opts.temperature,
      max_tokens: maxTokens,
      messages: [{ role: "system", content: opts.system }, ...openaiMessages(opts.messages)],
      ...(opts.web && process.env.WEB_SEARCH !== "off" && canSearch(r) ? { tools: [{ type: "browser_search" }], tool_choice: "auto" } : {}),
    },
    r.label,
    attempts,
    timeoutMs,
  )) as {
    choices: { message: { content: string }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  // Groq's browser_search leaves citation markers like 【3†L59-L62】 in the text: drop them.
  const text = (data.choices[0]?.message?.content ?? "").replace(/\u3010[^\u3011]{0,40}\u3011/g, "");
  if (!text.trim()) throw new ProviderError(`${r.label} returned an empty answer`, 502, 0);
  return {
    text,
    input: data.usage?.prompt_tokens ?? inputGuess,
    output: data.usage?.completion_tokens ?? estimate(text),
    truncated: data.choices[0]?.finish_reason === "length",
    label: r.label,
  };
}

export async function complete(opts: {
  brain: Brain;
  system: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  web?: boolean; // let the model search the live web (Claude, or Groq's gpt-oss models)
  deadline?: number; // epoch ms: give up (OutOfTimeError) rather than run past it
  onUsage?: (u: CallUsage) => void | Promise<void>;
}): Promise<string> {
  // Groq's models here are text-only: when a photo is attached, go straight to brains that can see.
  const sees = (r: Resolved) => r.provider !== "groq";
  const vision = opts.messages.some((m) => m.images?.length);
  const all = chain(opts.brain).filter((r) => !vision || sees(r));
  if (!all.length) throw new Error("No AI brain that can look at photos is set up (Gemini or Claude)");
  const now = Date.now();
  // A call that wants the live web goes first to Groq's gpt-oss models (built-in browser_search, free).
  // Claude searches too, but stays where BRAIN_CHAIN puts it. Gemini here answers from memory only.
  const ready = all
    .filter((r) => (restingUntil.get(r.id) ?? 0) <= now)
    .sort((a, b) => (opts.web ? Number(browses(b)) - Number(browses(a)) : 0));
  if (!ready.length) {
    const soonest = Math.min(...all.map((r) => restingUntil.get(r.id) ?? now)) - now;
    throw new AllBrainsBusyError(`Every AI brain is resting after hitting its free limit; next one is ready in ${Math.ceil(soonest / 1000)}s`, soonest);
  }
  const p: CallOpts = { ...opts, maxTokens: opts.maxTokens ?? 2000 };

  const errors: string[] = [];
  let onlyLimits = true;
  for (let i = 0; i < ready.length; i++) {
    const r = ready[i];
    const last = i === ready.length - 1;
    try {
      // With a backup waiting, don't sit retrying a model that's out of quota.
      const res = await callOne(r, p, last ? 3 : 1);
      try {
        await opts.onUsage?.({ input: res.input, output: res.output, truncated: res.truncated, label: res.label });
      } catch (e) {
        console.warn(`[llm] couldn't record usage: ${(e as Error).message}`);
      }
      return res.text;
    } catch (err) {
      if (err instanceof OutOfTimeError) throw err;
      errors.push((err as Error).message.slice(0, 300));
      const rest = restFor(err);
      if (rest > 0) restingUntil.set(r.id, Date.now() + rest);
      else onlyLimits = false;
      console.warn(`[llm] ${r.label} failed, trying the next brain: ${(err as Error).message.slice(0, 200)}`);
    }
  }
  if (onlyLimits) {
    const soonest = Math.min(...all.map((r) => restingUntil.get(r.id) ?? Date.now())) - Date.now();
    throw new AllBrainsBusyError(`Every AI brain is at its limit right now: ${errors.join(" | ")}`, Math.max(soonest, 0));
  }
  throw new Error(errors.join(" | ") || "No AI provider answered");
}
