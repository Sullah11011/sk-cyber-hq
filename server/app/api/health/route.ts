import { db } from "@/lib/db";
import { githubReady } from "@/lib/github";
import { telegramReady } from "@/lib/notify";
import { summary } from "@/lib/budget";
import { imageProviders } from "@/lib/media";
import { hindsightReady } from "@/lib/hindsight";
import { vpnReady } from "@/lib/vpn";

export const dynamic = "force-dynamic";

// Public: says which parts are set up, never the values.
export async function GET() {
  let database = false;
  try {
    await (await db()).command({ ping: 1 });
    database = true;
  } catch {
    database = false;
  }
  const e = process.env;
  const configured = {
    database,
    claude: Boolean(e.ANTHROPIC_API_KEY),
    ownerToken: Boolean(e.OWNER_TOKEN),
    cronSecret: Boolean(e.CRON_SECRET),
    gpt: Boolean(e.OPENAI_API_KEY),
    gemini: Boolean(e.GEMINI_API_KEY),
    groq: Boolean(e.GROQ_API_KEY),
    brainChain: e.BRAIN_CHAIN || null,
    github: githubReady(),
    telegram: telegramReady(),
    actionWebhook: Boolean(e.ACTION_WEBHOOK_URL),
    imageSources: imageProviders().join(",") || null,
    hfToken: Boolean(e.HF_TOKEN),
    agentEngine: "langgraph",
    rag: Boolean(e.GEMINI_API_KEY) && database,
    hindsight: hindsightReady(),
    vpn: vpnReady(),
  };
  const ready = configured.database && (configured.claude || configured.gemini || configured.groq || configured.gpt) && configured.ownerToken && configured.cronSecret;
  let tokens: { day: string; budget: number; used: number; left: number; tier: string } | null = null;
  if (database) {
    try {
      const s = await summary();
      tokens = { day: s.day, budget: s.budget, used: s.used, left: s.left, tier: s.tier };
    } catch {
      tokens = null;
    }
  }
  return Response.json({ ok: ready, configured, tokens }, { status: ready ? 200 : 503 });
}
