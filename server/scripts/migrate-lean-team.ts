// One-off: move work from the old 25-agent team to the lean 7-agent team.
// Run: npx tsx scripts/migrate-lean-team.ts   (reads .env.local)
import { readFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { LEGACY_IDS } from "../lib/org";

const env: Record<string, string> = {};
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}

(async () => {
  const c = new MongoClient(env.MONGODB_URI);
  await c.connect();
  const d = c.db(env.MONGODB_DB || undefined);
  let tasks = 0;
  let approvals = 0;
  for (const [old, now] of Object.entries(LEGACY_IDS)) {
    tasks += (await d.collection("tasks").updateMany({ assignedTo: old, status: { $in: ["open", "working", "failed"] } }, { $set: { assignedTo: now } })).modifiedCount;
    approvals += (await d.collection("approvals").updateMany({ requestedBy: old, status: "pending" }, { $set: { requestedBy: now } })).modifiedCount;
  }
  const open = await d.collection("tasks").countDocuments({ status: "open" });
  console.log(`moved ${tasks} task(s) and ${approvals} pending approval(s) to the lean team; ${open} task(s) open`);
  await c.close();
})();
