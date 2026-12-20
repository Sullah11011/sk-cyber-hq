#!/usr/bin/env node
// One command to put SK Cyber HQ live on Vercel from your computer:
//   npm run deploy                     first time, Vercel opens your browser to log in
//   npm run deploy -- --allow-missing  deploy even before the database / Claude keys are filled in
//   npm run deploy -- --dry-run        show what it would do
// It links the project, copies every filled-in value from .env.local into Vercel
// (production), deploys, then checks /api/health.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dry = process.argv.includes("--dry-run");
const allowMissing = process.argv.includes("--allow-missing");
const SKIP = new Set(["APP_URL", "VERCEL_OIDC_TOKEN"]); // Vercel provides these itself
const PLACEHOLDER = /USER:PASSWORD|your-username|xxxxx/;

// Use the project's own Vercel CLI if installed (fast), else npx.
const localBin = join("node_modules", ".bin", process.platform === "win32" ? "vercel.cmd" : "vercel");
const [cmd, pre] = existsSync(localBin) ? [localBin, []] : ["npx", ["--yes", "vercel@latest"]];

function run(args, input) {
  if (dry) {
    console.log(`[dry-run] vercel ${args.join(" ")}${input !== undefined ? "  (value from .env.local)" : ""}`);
    return { status: 0, stdout: "", stderr: "" };
  }
  return spawnSync(cmd, [...pre, ...args], {
    input, encoding: "utf8",
    stdio: input !== undefined ? ["pipe", "pipe", "pipe"] : ["inherit", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
}

if (!existsSync(".env.local")) {
  console.error("No .env.local here. Copy .env.example to .env.local and fill it in first.");
  process.exit(1);
}
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()])
    .filter(([k, v]) => v && !SKIP.has(k) && !PLACEHOLDER.test(v)),
);

const missing = ["MONGODB_URI", "OWNER_TOKEN", "CRON_SECRET", "ANTHROPIC_API_KEY"].filter((k) => !env[k]);
if (missing.length) {
  console.error(`Not filled in yet: ${missing.join(", ")}.`);
  if (!allowMissing && !dry) process.exit(1);
  console.error("Deploying anyway; the agents start once these are added and you run this again.");
}

console.log("1/3 Linking the Vercel project sk-cyber-hq…");
const link = run(["link", "--yes", "--project", "sk-cyber-hq"]);
if (link.status !== 0) {
  console.error(link.stderr || link.stdout);
  process.exit(1);
}

console.log(`2/3 Sending ${Object.keys(env).length} settings to Vercel…`);
for (const [key, value] of Object.entries(env)) {
  let r = run(["env", "add", key, "production"], value);
  if (r.status !== 0 && /already exists/i.test(`${r.stderr}${r.stdout}`)) {
    run(["env", "rm", key, "production", "--yes"]);
    r = run(["env", "add", key, "production"], value);
  }
  console.log(r.status === 0 ? `   ${key} ✓` : `   ${key} ✗ ${(r.stderr || r.stdout).trim().split("\n").pop()}`);
}

console.log("3/3 Deploying to production…");
const d = run(["deploy", "--prod", "--yes"]);
if (dry) process.exit(0);
const out = `${d.stdout}\n${d.stderr}`;
if (d.status !== 0) {
  console.error(out);
  process.exit(d.status ?? 1);
}
const urls = out.match(/https:\/\/[^\s]+\.vercel\.app/g) || [];
const url = urls.find((u) => u.includes("sk-cyber-hq.vercel.app")) || urls.pop();
console.log(`Deployed: ${url}`);
if (url) {
  const h = await fetch(`${url}/api/health`).then((r) => r.json()).catch(() => null);
  console.log("Health check:", JSON.stringify(h));
  console.log(`\nIn the phone app: Settings → server ${url} → paste OWNER_TOKEN from .env.local.`);
}
