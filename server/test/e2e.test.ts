/**
 * End-to-end test of the real production server (next build + next start) against a real
 * MongoDB, with stand-ins for Claude, GitHub, Telegram and the action webhook.
 * It checks that the company runs itself: a goal in, then planning, work, code commits,
 * approval requests, Telegram buttons, the signed action webhook, meetings and events,
 * with nothing triggered by hand except what the owner would do.
 *
 * Needs a mongod binary: set MONGOD_BIN (default: `mongod` on PATH).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MOCK = 39021;
const APP = 39022;
const MONGO = 39023;
const OWNER_TOKEN = "owner-test-token-0123456789";
const CRON_SECRET = "cron-test-secret-0123456789";
const TG_SECRET = "tg-webhook-secret-0123456789";
const OWNER_CHAT = "424242";
const base = `http://127.0.0.1:${APP}`;

// ---------------------------------------------------------------- stand-ins
type LlmCall = { agent: string; content: string; tools: unknown };
const llmCalls: LlmCall[] = [];
const ghPuts: { path: string; branch: string; content: string }[] = [];
const ghBranches = new Set<string>();
const tgSent: { method: string; body: any }[] = [];
const hooks: { body: string; signature: string }[] = [];
let chiefPlanned = false;
let mockDelayMs = 0;

const body = (req: IncomingMessage) =>
  new Promise<string>((res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => res(b));
  });

function agentReply(agent: string, content: string): Record<string, unknown> {
  if (content.includes("live voice meeting")) return { say: `${agent} here, speaking to you, Saad.` };
  if (content.includes("is over. Transcript")) {
    return {
      say: "Saad, we agreed the next steps.",
      work: "## Minutes\n- Decision: ship the landing page",
      remember: ["Meeting decided to ship the landing page"],
      tasks: [{ assignTo: "architect", title: "Plan landing page hosting", details: "" }],
    };
  }
  if (content.includes("Scheduled check-in") && agent === "Chief") {
    if (chiefPlanned) return { say: "Nothing new to assign." };
    chiefPlanned = true;
    return {
      say: "I've assigned three tasks.",
      tasks: [
        { assignTo: "web-dev", title: "Build landing page", details: "Static page" },
        { assignTo: "content-creator", title: "Launch post", details: "LinkedIn" },
        { assignTo: "scout", title: "Market scan", details: "Competitors" },
      ],
    };
  }
  if (content.includes("Your task")) {
    if (agent === "Web developer")
      return { say: "Landing page saved.", files: [{ path: "landing/index.html", content: "<h1>SK Cyber</h1>" }, { path: "../escape.txt", content: "x" }] };
    if (agent === "Content creator" && !content.includes("Approved:"))
      return { say: "Post drafted.", work: "Post text", actions: [{ kind: "publish", title: "Post launch announcement", details: "LinkedIn post" }] };
    if (agent === "Scout") return { say: "Scan done.", work: "Sources", tellOwner: "Saad, a competitor just launched Urdu voice shopping." };
    return { say: `${agent} finished.`, work: "Result" };
  }
  if (content.includes("The owner said this to you directly")) return { say: `Hello Saad, ${agent} here.` };
  return { say: `${agent} ok.` };
}

let mock: Server;
function startMock() {
  mock = createServer(async (req, res) => {
    const url = req.url || "";
    const raw = await body(req);
    const json = (code: number, data: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };

    if (url === "/v1/messages") {
      if (req.headers["x-api-key"] !== "test-anthropic-key") return json(401, { error: "bad key" });
      const b = JSON.parse(raw);
      const agent = /You are "([^"]+)"/.exec(b.system)?.[1] ?? "?";
      const content = b.messages[b.messages.length - 1].content as string;
      llmCalls.push({ agent, content, tools: b.tools });
      if (mockDelayMs) await new Promise((r) => setTimeout(r, mockDelayMs));
      // Answer like a web-searching model does: prose first, then the JSON.
      const text = (b.tools ? "Searched the web. " : "") + JSON.stringify(agentReply(agent, content));
      return json(200, { content: [{ type: "text", text }] });
    }

    if (url.startsWith("/gh/repos/sk/hq")) {
      const p = url.slice("/gh/repos/sk/hq".length);
      if (p === "") return json(200, { default_branch: "main" });
      if (p === "/git/ref/heads/main") return json(200, { object: { sha: "abc123" } });
      if (p.startsWith("/git/ref/heads/")) return ghBranches.has(p.slice(15)) ? json(200, {}) : json(404, {});
      if (p === "/git/refs" && req.method === "POST") {
        ghBranches.add(JSON.parse(raw).ref.replace("refs/heads/", ""));
        return json(201, {});
      }
      if (p.startsWith("/contents/") && req.method === "GET") return json(404, {});
      if (p.startsWith("/contents/") && req.method === "PUT") {
        const b = JSON.parse(raw);
        ghPuts.push({ path: decodeURI(p.slice(10)), branch: b.branch, content: Buffer.from(b.content, "base64").toString() });
        return json(201, {});
      }
      return json(404, {});
    }

    if (url.startsWith("/tg/bottest-bot/")) {
      tgSent.push({ method: url.split("/").pop()!, body: JSON.parse(raw || "{}") });
      return json(200, { ok: true, result: {} });
    }

    if (url === "/hook") {
      hooks.push({ body: raw, signature: String(req.headers["x-skcyber-signature"]) });
      return json(200, { ok: true });
    }
    json(404, {});
  });
  return new Promise<void>((r) => mock.listen(MOCK, "127.0.0.1", () => r()));
}

// ---------------------------------------------------------------- processes
let mongod: ChildProcess;
let app: ChildProcess;
let dbPath: string;

async function waitFor<T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 90_000): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v as T;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${what}${last ? `: ${last}` : ""}`);
}

async function call(path: string, init: { method?: string; body?: unknown; token?: string | null; headers?: Record<string, string> } = {}) {
  const res = await fetch(base + path, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers: {
      "content-type": "application/json",
      ...(init.token === null ? {} : { authorization: `Bearer ${init.token ?? OWNER_TOKEN}` }),
      ...init.headers,
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  return { status: res.status, data: (await res.json().catch(() => null)) as any };
}

before(async () => {
  await startMock();
  dbPath = mkdtempSync(join(tmpdir(), "skhq-mongo-"));
  mongod = spawn(process.env.MONGOD_BIN || "mongod", ["--dbpath", dbPath, "--port", String(MONGO), "--bind_ip", "127.0.0.1", "--quiet"], { stdio: "ignore" });
  // Refuse to run against a server left over from another run: it would be testing old code.
  const stale = await fetch(`${base}/api/health`).then(() => true).catch(() => false);
  if (stale) throw new Error(`Port ${APP} is already in use by another server; stop it first.`);
  app = spawn(process.execPath, [join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(APP), "-H", "127.0.0.1"], {
    detached: true, // its own process group, so after() can stop it and everything it started
    stdio: process.env.DEBUG_APP ? "inherit" : "ignore",
    env: {
      ...process.env,
      NODE_ENV: "production",
      MONGODB_URI: `mongodb://127.0.0.1:${MONGO}`,
      MONGODB_DB: "skhq_test",
      OWNER_TOKEN,
      CRON_SECRET,
      ANTHROPIC_API_KEY: "test-anthropic-key",
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${MOCK}`,
      OPENAI_API_KEY: "", GEMINI_API_KEY: "", OLLAMA_BASE_URL: "", // every brain falls back to Claude
      GITHUB_TOKEN: "test-gh",
      GITHUB_REPO: "sk/hq",
      GITHUB_API_URL: `http://127.0.0.1:${MOCK}/gh`,
      TELEGRAM_BOT_TOKEN: "test-bot",
      TELEGRAM_OWNER_CHAT_ID: OWNER_CHAT,
      TELEGRAM_WEBHOOK_SECRET: TG_SECRET,
      TELEGRAM_API_URL: `http://127.0.0.1:${MOCK}/tg`,
      ACTION_WEBHOOK_URL: `http://127.0.0.1:${MOCK}/hook`,
      ACTION_WEBHOOK_SECRET: "hook-secret",
      APP_URL: base, // lets the server wake itself, as on Vercel
      TASKS_PER_TICK: "2", // small rounds, so chaining is exercised
      MAX_TASKS_PER_DAY: "200",
    },
  });
  await waitFor("server health", async () => (await call("/api/health", { token: null })).status === 200);
});

after(async () => {
  if (app?.pid) {
    try {
      process.kill(-app.pid, "SIGTERM");
    } catch {
      app.kill("SIGTERM");
    }
  }
  mongod?.kill("SIGTERM");
  mock?.close();
  await new Promise((r) => setTimeout(r, 500));
  rmSync(dbPath, { recursive: true, force: true });
});

// ---------------------------------------------------------------- tests

test("health reports every part configured, no secrets", async () => {
  const r = await call("/api/health", { token: null });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.configured, {
    database: true, claude: true, ownerToken: true, cronSecret: true, gpt: false, gemini: false,
    github: true, telegram: true, actionWebhook: true,
  });
  assert.ok(!JSON.stringify(r.data).includes(OWNER_TOKEN));
});

test("only the owner gets in", async () => {
  for (const path of ["/api/org", "/api/approvals", "/api/feed", "/api/goals", "/api/meetings", "/api/tasks", "/api/inbox"]) {
    assert.equal((await call(path, { token: null })).status, 401, path);
    assert.equal((await call(path, { token: "wrong" })).status, 401, path);
  }
  assert.equal((await call("/api/cron/tick", { token: "wrong" })).status, 401);
  assert.equal((await call("/api/telegram", { body: {}, token: null })).status, 401);
});

test("org lists 8 departments and 25 agents", async () => {
  const r = await call("/api/org");
  assert.equal(r.status, 200);
  assert.equal(r.data.departments.length, 8);
  assert.equal(r.data.departments.flatMap((d: any) => d.agents).length, 25);
});

test("self-driven: a goal alone gets planned, worked, coded and sent for approval", async () => {
  const g = await call("/api/goals", { body: { text: "Launch the SK Cyber landing page" } });
  assert.equal(g.status, 200);

  // Nobody calls the tick: the goal wakes the chief, and rounds chain until the queue is empty.
  const tasks = await waitFor("all three tasks done", async () => {
    const t = (await call("/api/tasks")).data as any[];
    const planned = t.filter((x) => ["Build landing page", "Launch post", "Market scan"].includes(x.title));
    return planned.length === 3 && planned.every((x) => x.status === "done") ? t : null;
  });
  assert.ok(tasks.every((t: any) => t.status !== "working"));

  // Each task was worked exactly once.
  for (const title of ["Build landing page", "Launch post", "Market scan"]) {
    assert.equal(llmCalls.filter((c) => c.content.includes(`: ${title}\n`)).length, 1, title);
  }

  // Code went to a branch, and the unsafe path was refused.
  assert.equal(ghPuts.length, 1);
  assert.equal(ghPuts[0].path, "landing/index.html");
  assert.match(ghPuts[0].branch, /^agents\/web-dev-/);
  assert.equal(ghPuts[0].content, "<h1>SK Cyber</h1>");
  const web = tasks.find((t: any) => t.title === "Build landing page");
  assert.match(web.result, /github\.com\/sk\/hq\/tree\/agents\/web-dev-/);

  // Only web-enabled agents got the web search tool.
  assert.ok(llmCalls.find((c) => c.agent === "Scout")?.tools);
  assert.equal(llmCalls.find((c) => c.agent === "Content creator")?.tools, undefined);

  // The publish request is waiting, and Telegram got approve/reject buttons.
  const pending = (await call("/api/approvals")).data as any[];
  assert.equal(pending.length, 1);
  assert.equal(pending[0].kind, "publish");
  const tg = tgSent.find((m) => m.method === "sendMessage" && m.body.reply_markup);
  assert.ok(tg, "approval sent to Telegram");
  assert.equal(String(tg!.body.chat_id), OWNER_CHAT);
  assert.equal(tg!.body.reply_markup.inline_keyboard[0][0].callback_data, `approve:${pending[0]._id}`);
});

test("Telegram: strangers are refused; the owner's tap approves and fires the signed webhook", async () => {
  const pending = (await call("/api/approvals")).data as any[];
  const id = pending[0]._id;
  const tap = (from: string, secret = TG_SECRET) =>
    fetch(`${base}/api/telegram`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify({
        callback_query: { id: "cb1", data: `approve:${id}`, from: { id: Number(from) }, message: { chat: { id: Number(from) }, message_id: 7, text: "x" } },
      }),
    });

  assert.equal((await tap(OWNER_CHAT, "wrong-secret")).status, 401);
  await tap("999");
  assert.equal(((await call("/api/approvals")).data as any[]).length, 1, "a stranger's tap changed nothing");

  await tap(OWNER_CHAT);
  assert.equal(((await call("/api/approvals")).data as any[]).length, 0);
  const all = (await call("/api/approvals?status=all")).data as any[];
  assert.equal(all[0].status, "approved");

  assert.equal(hooks.length, 1);
  const expected = "sha256=" + createHmac("sha256", "hook-secret").update(hooks[0].body).digest("hex");
  assert.equal(hooks[0].signature, expected);
  assert.equal(JSON.parse(hooks[0].body).kind, "publish");

  // The approval goes back to the content creator as a task, and gets done without anyone asking.
  await waitFor("approved task done", async () => {
    const t = (await call("/api/tasks?agentId=content-creator")).data as any[];
    return t.find((x) => x.title === "Approved: Post launch announcement" && x.status === "done");
  });

  // Deciding twice is refused.
  assert.equal((await call(`/api/approvals/${id}`, { body: { decision: "reject" } })).status, 404);
});

test("meetings: whoever Saad names answers him directly, and only them", async () => {
  const start = await call("/api/meetings", { body: { topic: "Weekly security review", agentIds: ["scout", "ethical-hacker"] } });
  assert.equal(start.status, 200);
  const m = start.data;
  assert.deepEqual(m.turns.map((t: any) => t.speaker), ["chief", "scout", "ethical-hacker"]);

  const says = async (text: string) => {
    const before = (await call(`/api/meetings/${m._id}`)).data.turns.length;
    const r = await call(`/api/meetings/${m._id}`, { body: { text } });
    assert.equal(r.status, 200);
    return { m: r.data, said: r.data.turns.slice(before + 1).map((t: any) => t.speaker) as string[] };
  };

  assert.deepEqual((await says("Ethical hacker, what did you find?")).said, ["ethical-hacker"]);

  const joined = await says("Design critic, come in and tell me if the page is generic.");
  assert.deepEqual(joined.said, ["design-critic"]);
  assert.ok(joined.m.participants.includes("design-critic"));

  assert.deepEqual((await says("Okay, what happens next?")).said, ["chief"]);
  assert.deepEqual((await says("Everyone, one line each.")).said, ["scout", "ethical-hacker", "design-critic", "chief"]);

  // Every meeting prompt tells the agent to speak to Saad.
  const meetingCalls = llmCalls.filter((c) => c.content.includes("live voice meeting"));
  assert.ok(meetingCalls.length >= 9);
  assert.ok(meetingCalls.every((c) => c.content.includes('addressed to Saad ("you")')));

  const end = await call(`/api/meetings/${m._id}/end`, { method: "POST" });
  assert.equal(end.status, 200);
  assert.match(end.data.minutes, /Minutes/);
  assert.equal(end.data.tasksCreated, 1);
  assert.equal((await call(`/api/meetings/${m._id}`, { body: { text: "hello?" } })).status, 400);

  // The follow-up task assigned in the minutes gets done on its own.
  await waitFor("meeting follow-up done", async () => {
    const t = (await call("/api/tasks?agentId=architect")).data as any[];
    return t.find((x) => x.title === "Plan landing page hosting" && x.status === "done");
  });
});

test("events wake the right agent", async () => {
  const r = await call("/api/events", { body: { type: "security_alert", summary: "5 failed SSH logins from one IP" } });
  assert.equal(r.data.assignedTo, "soc-analyst");
  await waitFor("alert handled", async () => {
    const t = (await call("/api/tasks?agentId=soc-analyst")).data as any[];
    return t.find((x) => x.title === "Event: security_alert" && x.status === "done");
  });
});

test("overlapping ticks never work the same task twice", async () => {
  await waitFor("queue empty", async () => ((await call("/api/tasks")).data as any[]).every((t) => t.status !== "open" && t.status !== "working"));
  const titles = Array.from({ length: 6 }, (_, i) => `Parallel job ${i}`);
  // Insert straight away; the inserts also wake the agents, so up to three runs race for these.
  await Promise.all(titles.map((title) => call("/api/tasks", { body: { assignTo: "critic", title, details: "" } })));
  await Promise.all([
    call("/api/cron/tick?mode=work", { method: "POST", token: CRON_SECRET }),
    call("/api/cron/tick?mode=work", { method: "POST", token: CRON_SECRET }),
  ]);
  await waitFor("parallel jobs done", async () => {
    const t = (await call("/api/tasks?agentId=critic")).data as any[];
    return titles.every((title) => t.find((x) => x.title === title)?.status === "done");
  });
  for (const title of titles) {
    assert.equal(llmCalls.filter((c) => c.content.includes(`: ${title}\n`)).length, 1, title);
  }
});

test("talk: one-to-one chat answers and keeps history", async () => {
  const r = await call("/api/chat", { body: { agentId: "ethical-hacker", message: "Status?" } });
  assert.equal(r.status, 200);
  assert.equal(r.data.say, "Hello Saad, Ethical hacker here.");
  const h = await call("/api/chat?agentId=ethical-hacker");
  assert.deepEqual(h.data.map((x: any) => x.role), ["user", "assistant"]);
  assert.equal((await call("/api/chat", { body: { agentId: "nobody", message: "x" } })).status, 404);
});

test("Telegram text from the owner reaches the chief, and he replies there", async () => {
  const before = tgSent.length;
  await fetch(`${base}/api/telegram`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": TG_SECRET },
    body: JSON.stringify({ message: { chat: { id: Number(OWNER_CHAT) }, from: { id: Number(OWNER_CHAT) }, text: "How are we doing?" } }),
  });
  const reply = tgSent.slice(before).find((m) => m.method === "sendMessage");
  assert.ok(reply);
  assert.equal(String(reply!.body.chat_id), OWNER_CHAT);
});

test("the daily cron runs a planning round", async () => {
  const r = await call("/api/cron/tick", { token: CRON_SECRET });
  assert.equal(r.status, 200);
  assert.match(r.data.report[0], /chief planned/);
});

test("any agent can speak up to Saad on its own: inbox, Telegram, mark heard", async () => {
  const inbox = (await call("/api/inbox")).data as any[];
  const scout = inbox.find((m) => m.agent === "scout");
  assert.ok(scout, "Scout's message is waiting");
  assert.match(scout.text, /Urdu voice shopping/);
  assert.ok(tgSent.some((m) => m.method === "sendMessage" && String(m.body.text).startsWith("🗣 Scout:")));
  const r = await call("/api/inbox", { body: { ids: [scout._id] } });
  assert.equal(r.data.marked, 1);
  assert.ok(!((await call("/api/inbox")).data as any[]).some((m) => m._id === scout._id));
  assert.ok(((await call("/api/inbox?all=1")).data as any[]).some((m) => m._id === scout._id));
});

test("several agents answer at the same time, not one after another", async () => {
  const m = (await call("/api/meetings", { body: { topic: "Speed check", agentIds: ["scout", "critic", "wildcard"] } })).data;
  const t0 = Date.now();
  mockDelayMs = 1500;
  const r = await call(`/api/meetings/${m._id}`, { body: { text: "Scout, Critic and Wildcard, go." } });
  const took = Date.now() - t0;
  mockDelayMs = 0;
  assert.deepEqual(r.data.turns.slice(-3).map((t: any) => t.speaker).sort(), ["critic", "scout", "wildcard"]);
  assert.ok(took < 1500 * 2, `three answers took ${took}ms; one after another would take 4500ms+`);
});
