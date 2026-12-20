// One real run of the LangGraph agent (task mode, so the self-check step can run). Prints the steps it took.
// Run: node --env-file=.env.local --import tsx scripts/graph-check.ts
import { runAgent } from "../lib/agents";

async function main() {
  const t0 = Date.now();
  const r = await runAgent(
    "growth",
    [{ role: "user", content: "Task: A dental clinic in Lahore emailed asking whether we can build a WhatsApp chatbot that books appointments, and what it would involve. Draft a short reply email from Saad (no prices) and list 3 questions to ask them. Use only what we really offer." }],
    { kind: "task", maxTokens: 1500 },
  );
  console.log("steps:", r.steps.join(" -> "));
  console.log("knowledge chunks used:", r.knowledgeUsed, "| truncated:", r.truncated, "| seconds:", Math.round((Date.now() - t0) / 1000));
  console.log("say:", r.out.say);
  console.log("work (start):", (r.out.work || "").slice(0, 900));
}

main().then(() => process.exit(0), (e) => { console.error("FAILED:", e?.message || e); process.exit(1); });
