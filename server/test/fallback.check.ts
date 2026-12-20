// Manual check: a broken first brain must hand over to the next one.
import { readFileSync } from "node:fs";
import { complete, brainLabel } from "../lib/llm";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}

const ask = () => complete({ brain: "claude", system: "Be brief.", messages: [{ role: "user", content: "Reply with just OK" }] });

(async () => {
  console.log("chain:", brainLabel("claude"));
  console.log("normal:", (await ask()).trim());
  process.env.GEMINI_API_KEY = "AIza-broken-on-purpose";
  console.log("gemini broken:", (await ask()).trim());
})();
