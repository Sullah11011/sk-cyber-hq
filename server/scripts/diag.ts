// Read-only look at recent failures and activity. Prints no secrets.
import { readFileSync } from "node:fs";
import { MongoClient } from "mongodb";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}
const scrub = (s: string) => s.replace(/(sk-ant|AIza|gsk_)[\w-]+/g, "[key]").replace(/mongodb\+srv:\/\/\S+/g, "[uri]");

(async () => {
  const c = await new MongoClient(process.env.MONGODB_URI!).connect();
  const d = c.db(process.env.MONGODB_DB || "sk_cyber_hq");
  const tasks = d.collection("tasks");
  const counts = await tasks.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
  console.log("TASK COUNTS", JSON.stringify(counts));
  console.log("BRAIN_CHAIN", process.env.BRAIN_CHAIN || "(unset)", "| FORCE_BRAIN", process.env.FORCE_BRAIN || "(unset)",
    "| keys:", ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "OPENAI_API_KEY"].filter((k) => process.env[k]).join(","));
  const failed = await tasks.find({ status: "failed" }).sort({ updatedAt: -1 }).limit(8).toArray();
  console.log("RECENT FAILED:");
  for (const t of failed) console.log(`- ${t.updatedAt?.toISOString()} [${t.assignedTo}] ${t.title} :: ${scrub(String(t.result || "")).slice(0, 300)}`);
  const done = await tasks.find({ status: "done" }).sort({ updatedAt: -1 }).limit(6).toArray();
  console.log("RECENT DONE:");
  for (const t of done) console.log(`- ${t.updatedAt?.toISOString()} [${t.assignedTo}] ${t.title} (${String(t.result || "").length} chars) ends: ${scrub(String(t.result || "")).slice(-100).replace(/\s+/g, " ")}`);
  const act = await d.collection("activity").find({ text: /fail|error|couldn|resting|limit|cap/i }).sort({ createdAt: -1 }).limit(10).toArray();
  console.log("PROBLEM ACTIVITY:");
  for (const a of act) console.log(`- ${a.createdAt?.toISOString()} [${a.agent}] ${scrub(a.text).slice(0, 200)}`);
  await c.close();
})().catch((e) => { console.error("DIAG ERR", scrub(String(e))); process.exit(1); });
