import { BudgetWaitError, runAgent } from "./agents";
import { firstToday, status as budgetStatus, summary as budgetSummary, waitingAgents } from "./budget";
import { db, logActivity, type Approval, type Task } from "./db";
import { kick } from "./kick";
import { AllBrainsBusyError, OutOfTimeError } from "./llm";
import { notifyOwner } from "./notify";

const MAX_CHAIN = 25; // how many back-to-back ticks one wake-up may start
// Vercel stops the function at 300 s. Stop starting tasks at 170 s and stop AI calls at 270 s,
// so a round always ends cleanly instead of timing out.
const START_NEW_UNTIL_MS = 170_000;
const HARD_STOP_MS = 270_000;

/** Tasks worked today, a second safety cap next to the token budget. */
async function workedToday() {
  const d = await db();
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  return d.collection<Task>("tasks").countDocuments({ status: { $in: ["done", "failed"] }, updatedAt: { $gte: since } });
}

/**
 * One heartbeat of the company.
 *  - "plan": the chief reviews goals and open work and assigns tasks, then agents work.
 *  - "work": agents just work the queue.
 * Agents claim tasks atomically, so overlapping ticks never do the same task twice.
 * If work is left over, the tick wakes the next one itself, until the queue is empty or the day's budget is used.
 */
export async function tick(mode: "plan" | "work" = "plan", depth = 0) {
  const started = Date.now();
  const deadline = started + HARD_STOP_MS;
  const d = await db();
  const tasks = d.collection<Task>("tasks");
  const report: string[] = [];
  const cap = Number(process.env.MAX_TASKS_PER_DAY || 60);

  // Tasks stuck in "working" (a crashed run) go back to the queue.
  await tasks.updateMany(
    { status: "working", updatedAt: { $lt: new Date(Date.now() - 15 * 60_000) } },
    { $set: { status: "open", updatedAt: new Date() } },
  );

  const company = await budgetStatus("chief");
  if (company.tier === "reserve") {
    report.push(`token budget for today is nearly used (${company.left} left): queued work waits for tomorrow`);
    if (await firstToday("budget-reserve")) {
      const open = await tasks.countDocuments({ status: "open" });
      await notifyOwner(`🔋 Today's token budget is nearly used. ${open} task(s) wait for tomorrow; you can still talk to your agents.`);
    }
    return report;
  }

  if (mode === "plan") {
    const [open, recentDone, pending] = await Promise.all([
      tasks.find({ status: { $in: ["open", "working"] } }).limit(30).toArray(),
      tasks.find({ status: "done" }).sort({ updatedAt: -1 }).limit(10).toArray(),
      d.collection<Approval>("approvals").countDocuments({ status: "pending" }),
    ]);
    const b = await budgetSummary();
    const plan = await runAgent(
      "chief",
      [
        {
          role: "user",
          content:
            `Scheduled check-in. Open tasks (${open.length}):\n` +
            open.map((t) => `- [${t.assignedTo}] ${t.title}`).join("\n") +
            `\n\nRecently finished:\n` +
            recentDone.map((t) => `- [${t.assignedTo}] ${t.title}: ${(t.result || "").slice(0, 200)}`).join("\n") +
            `\n\nApprovals waiting for the owner: ${pending}.\n` +
            `Token use today by agent: ${Object.entries(b.byAgent).map(([a, u]) => `${a} ${u.used}/${u.share}`).join(", ") || "none yet"}.\n` +
            `Assign new tasks only where they move the owner's goals forward and aren't already open. ` +
            `Give work to agents with budget left, and size each task to fit one reply. If nothing is needed, assign nothing.`,
        },
      ],
      { maxTokens: 1500, kind: "task", deadline },
    ).catch((err) => {
      if (err instanceof AllBrainsBusyError || err instanceof OutOfTimeError || err instanceof BudgetWaitError) return null;
      throw err;
    });
    if (!plan) {
      report.push("chief couldn't plan this round (brains resting, out of time or budget); agents still work the queue");
    } else {
      report.push(`chief planned: ${plan.tasksCreated} new task(s)`);
    }
  }

  const perTick = Number(process.env.TASKS_PER_TICK || 4);
  const limit = company.tier === "lean" ? Math.min(2, perTick) : perTick;
  let worked = 0;
  let stop: "" | "busy" | "time" = "";
  for (let i = 0; i < limit; i++) {
    if (Date.now() - started > START_NEW_UNTIL_MS) {
      stop = "time";
      break;
    }
    if ((await workedToday()) >= cap) {
      report.push(`daily cap of ${cap} tasks reached`);
      break;
    }
    // Agents past their share (when the company can't lend) sit this round out; others keep working.
    const waiting = await waitingAgents();
    const t = await tasks.findOneAndUpdate(
      { status: "open", ...(waiting.length ? { assignedTo: { $nin: waiting } } : {}) },
      { $set: { status: "working", updatedAt: new Date() } },
      { sort: { createdAt: 1 }, returnDocument: "after" },
    );
    if (!t) {
      if (waiting.length) report.push(`waiting for tomorrow's budget: ${waiting.join(", ")}`);
      break;
    }
    worked++;
    try {
      const run = await runAgent(
        t.assignedTo,
        [
          {
            role: "user",
            content: `Your task from ${t.createdBy}: ${t.title}\n\n${t.details}\n\nDo the work now. Put the full result in "work".`,
          },
        ],
        { branch: `${t.assignedTo}-${String(t._id).slice(-6)}`, kind: "task", deadline },
      );
      let result = [run.out.say, run.out.work, run.code ? `Code: ${run.code.url}` : ""].filter(Boolean).join("\n\n");
      if (run.truncated) {
        // Cut off at the token limit: keep what was done and queue the rest, so nothing is lost.
        result += "\n\n(Cut off at the token limit; the rest continues as a follow-up task.)";
        if (!/^Continue: /.test(t.title)) {
          await tasks.insertOne({
            title: `Continue: ${t.title}`.slice(0, 200),
            details: `${t.details}\n\nYou started this but ran out of room. The end of what you wrote:\n${(run.out.work || run.out.say).slice(-1500)}\n\nFinish the rest only; don't repeat what's done. Keep it shorter this time.`,
            assignedTo: run.agent.id, createdBy: run.agent.id, status: "open", createdAt: new Date(), updatedAt: new Date(),
          });
        }
      }
      await tasks.updateOne({ _id: t._id }, { $set: { status: "done", result, updatedAt: new Date() } });
      report.push(`${t.assignedTo} finished "${t.title}"${run.truncated ? " (continues)" : ""}`);
    } catch (err) {
      const back = () => tasks.updateOne({ _id: t._id }, { $set: { status: "open", updatedAt: new Date() } });
      if (err instanceof AllBrainsBusyError) {
        // Free limits, not a real failure: put the task back and stop until a brain is ready again.
        await back();
        report.push(`all brains resting, "${t.title}" waits for the next round`);
        stop = "busy";
        break;
      }
      if (err instanceof OutOfTimeError) {
        await back();
        stop = "time";
        break;
      }
      if (err instanceof BudgetWaitError) {
        await back();
        continue; // another agent may still have budget
      }
      await tasks.updateOne({ _id: t._id }, { $set: { status: "failed", result: String(err).slice(0, 2000), updatedAt: new Date() } });
      await logActivity(t.assignedTo, `Task failed: ${t.title}`);
      await notifyOwner(`⚠️ ${t.assignedTo} couldn't finish "${t.title}": ${String(err).slice(0, 300)}`);
      report.push(`${t.assignedTo} failed "${t.title}"`);
    }
  }

  const remaining = await tasks.countDocuments({ status: "open" });
  if (remaining > 0 && (worked > 0 || stop === "time") && stop !== "busy" && depth < MAX_CHAIN) {
    kick("work", depth + 1);
    report.push(`${remaining} task(s) left: next round started`);
  }
  return report;
}
