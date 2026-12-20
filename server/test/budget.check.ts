// Live check: one short real turn, then confirm the tokens were counted. Prints no secrets.
import { readFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}

(async () => {
  const { runAgent } = await import("../lib/agents");
  const { summary, status } = await import("../lib/budget");
  const before = await status("assistant");
  const t0 = Date.now();
  const run = await runAgent("assistant", [
    { role: "user", content: "Quick check from Saad: in one sentence, what is your token budget mode today and how many tokens is this reply allowed? Don't create tasks." },
  ]);
  const after = await status("assistant");
  console.log("say:", run.out.say);
  console.log("cap:", run.cap, "| truncated:", run.truncated, "| tasks created:", run.tasksCreated, "| secs:", ((Date.now() - t0) / 1000).toFixed(1));
  console.log("assistant tokens before → after:", before.agentUsed, "→", after.agentUsed, "(+" + (after.agentUsed - before.agentUsed) + ")");
  const s = await summary();
  console.log("company today:", s.used, "/", s.budget, "tier", s.tier);
  process.exit(after.agentUsed > before.agentUsed ? 0 : 1);
})().catch((e) => {
  console.error("CHECK ERR", String(e).replace(/(sk-ant|AIza|gsk_)[\w-]+/g, "[key]").slice(0, 500));
  process.exit(1);
});
