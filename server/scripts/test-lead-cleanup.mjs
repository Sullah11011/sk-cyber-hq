// Shows what the website test enquiry created in MongoDB, then removes those test records.
// Run: node --env-file=.env.local scripts/test-lead-cleanup.mjs [--delete]
import { MongoClient } from "mongodb";
const client = await new MongoClient(process.env.MONGODB_URI).connect();
const d = client.db(process.env.MONGODB_DB || "sk_cyber_hq");
const lead = await d.collection("leads").findOne({ email: "website-test@example.com" });
const task = await d.collection("tasks").findOne({ createdBy: "website", title: /Claude test/ });
const inbox = await d.collection("inbox").findOne({ text: /website-test@example\.com/ });
console.log("lead:", lead ? { need: lead.need, status: lead.status, message: lead.message.slice(0, 40) } : null);
console.log("task:", task ? { title: task.title, assignedTo: task.assignedTo, status: task.status, result: (task.result || "").slice(0, 300) } : null);
console.log("inbox:", inbox ? inbox.text.slice(0, 90) : null);
if (process.argv.includes("--delete")) {
  const r = await Promise.all([
    d.collection("leads").deleteMany({ email: "website-test@example.com" }),
    d.collection("tasks").deleteMany({ createdBy: "website", title: /Claude test/ }),
    d.collection("inbox").deleteMany({ text: /website-test@example\.com/ }),
    d.collection("lead_limits").deleteMany({}),
  ]);
  console.log("deleted:", r.map((x) => x.deletedCount));
}
await client.close();
