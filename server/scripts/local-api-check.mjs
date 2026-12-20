// Checks the locally running server (port 3100): health, then one chat with the Assistant. Prints no secrets.
const base = "http://localhost:3100";
const h = await (await fetch(`${base}/api/health`)).json();
console.log("health ok:", h.ok, "| engine:", h.configured.agentEngine, "| rag:", h.configured.rag, "| hindsight:", h.configured.hindsight, "| tokens left:", h.tokens?.left);
const t0 = Date.now();
const res = await fetch(`${base}/api/chat`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OWNER_TOKEN}`, "x-user-name": "Saad", "x-user-gender": "male" },
  body: JSON.stringify({ agentId: "growth", message: "Quick check: in one sentence, which of our services fits a school that wants its own secure VPN for teachers?" }),
});
const j = await res.json();
console.log("chat status:", res.status, "| seconds:", Math.round((Date.now() - t0) / 1000));
console.log("reply:", j.reply ?? j.say ?? j.error ?? JSON.stringify(j).slice(0, 300));
