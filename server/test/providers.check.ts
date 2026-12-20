// Manual check: does each free provider/model answer a realistic agent-sized request right now?
import { readFileSync } from "node:fs";

const env: Record<string, string> = {};
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const big = "You are an agent at SK Cyber Technologies. ".repeat(150); // ~1.5k tokens of system prompt
const targets = [
  { name: "gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: env.GEMINI_API_KEY, models: ["gemini-3.5-flash", "gemini-3.5-flash-lite"] },
  { name: "groq", base: "https://api.groq.com/openai/v1", key: env.GROQ_API_KEY, models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"] },
];
(async () => {
  for (const t of targets)
    for (const model of t.models) {
      const t0 = Date.now();
      const r = await fetch(`${t.base}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${t.key}`, "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: "system", content: big }, { role: "user", content: 'Reply with JSON {"ok":true}' }] }),
      });
      const body = await r.text();
      const hdr = ["retry-after", "x-ratelimit-limit-requests", "x-ratelimit-limit-tokens", "x-ratelimit-remaining-tokens"].map((h) => `${h}=${r.headers.get(h)}`).join(" ");
      console.log(`${t.name} ${model} -> ${r.status} in ${Date.now() - t0}ms ${hdr}\n   ${body.replace(/\s+/g, " ").slice(0, 220)}`);
    }
})();
