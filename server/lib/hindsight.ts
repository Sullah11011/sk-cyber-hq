// Hindsight: long-term memory for the bots (https://hindsight.vectorize.io).
// MongoDB stays the source of truth and the backup: every note is written there first, then copied to Hindsight.
// When Hindsight is missing, slow, or out of free credits, the bots carry on with MongoDB alone.
import { HindsightClient } from "@vectorize-io/hindsight-client";

const BANK = process.env.HINDSIGHT_BANK || "sk-cyber-hq";
const RECALL_MS = 5_000;
const RETAIN_MS = 8_000;

let client: HindsightClient | null = null;
let offUntil = 0; // after a failure, skip Hindsight for a few minutes instead of slowing every reply

export const hindsightReady = () => Boolean(process.env.HINDSIGHT_API_KEY || process.env.HINDSIGHT_URL);

function get(): HindsightClient | null {
  if (!hindsightReady() || Date.now() < offUntil) return null;
  client ??= new HindsightClient({
    baseUrl: (process.env.HINDSIGHT_URL || "https://api.hindsight.vectorize.io").replace(/\/$/, ""),
    apiKey: process.env.HINDSIGHT_API_KEY || undefined,
    userAgent: "sk-cyber-hq",
    maxAttempts: 1,
  });
  return client;
}

function rest(err: unknown) {
  offUntil = Date.now() + 5 * 60_000;
  console.warn("hindsight unavailable, using MongoDB memory:", (err as Error)?.message?.slice(0, 120));
}

/** Copy notes into Hindsight. Never throws. */
export async function retainNotes(source: string, texts: string[]) {
  const c = get();
  if (!c || !texts.length) return 0;
  let saved = 0;
  for (const text of texts) {
    try {
      await c.retain(BANK, text, { context: `noted by ${source}`, tags: [source], timestamp: new Date(), async: true, signal: AbortSignal.timeout(RETAIN_MS) });
      saved++;
    } catch (err) {
      rest(err);
      break;
    }
  }
  return saved;
}

/** What the company remembers that is relevant to this query, or null to fall back to MongoDB. Never throws. */
export async function recallFor(query: string, maxItems = 12): Promise<string[] | null> {
  const c = get();
  const q = query.trim().slice(0, 800);
  if (!c || !q) return null;
  try {
    const r = await c.recall(BANK, q, { budget: "low", maxTokens: 1200, signal: AbortSignal.timeout(RECALL_MS) } as Parameters<HindsightClient["recall"]>[2]);
    return (r.results ?? []).map((x) => x.text.trim()).filter(Boolean).slice(0, maxItems);
  } catch (err) {
    rest(err);
    return null;
  }
}
