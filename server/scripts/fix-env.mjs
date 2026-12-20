// Re-add settings that are missing on Vercel (production), with retries for a flaky connection. Prints no values.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const keys = process.argv.slice(2);
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const vercel = (args, input) =>
  spawnSync("npx", ["vercel", ...args], { input, encoding: "utf8", shell: true, stdio: input === undefined ? ["ignore", "pipe", "pipe"] : ["pipe", "pipe", "pipe"] });

const listed = () => vercel(["env", "ls", "production"]).stdout || "";
for (const key of keys) {
  if (!env[key]) { console.log(`${key}: not in .env.local`); continue; }
  let ok = new RegExp(`\\b${key}\\b`).test(listed());
  for (let attempt = 1; !ok && attempt <= 5; attempt++) {
    const r = vercel(["env", "add", key, "production"], env[key]);
    ok = r.status === 0 || /already exists/i.test(`${r.stdout}${r.stderr}`);
    console.log(`${key}: attempt ${attempt} ${ok ? "ok" : "failed (" + `${r.stderr}${r.stdout}`.trim().split("\n").pop().slice(0, 80) + ")"}`);
  }
  console.log(`${key}: ${ok ? "present" : "STILL MISSING"}`);
}
