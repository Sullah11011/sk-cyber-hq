import { ObjectId } from "mongodb";
import { db, logActivity, type Approval, type MemoryNote, type Task } from "./db";
import { retainNotes } from "./hindsight";
import { fireActionWebhook, notifyOwner } from "./notify";
import { dailyEmailCap, sendApproved, sentToday } from "./gmail";

export type EmailResult = { sent: boolean; error?: string; id?: string };

/**
 * The owner's decision. Approving: the action goes to the action webhook (which
 * carries it out) and back to the agent as a task to finish and report.
 * An approved "email" is sent from Saad's Gmail by the server itself, exactly as he saw it.
 */
export async function decide(id: string, decision: "approve" | "reject", note?: string) {
  if (!ObjectId.isValid(id)) return null;
  const d = await db();
  const col = d.collection<Approval>("approvals");

  // Over today's email limit: keep it waiting rather than approve something that can't go out.
  if (decision === "approve") {
    const pending = await col.findOne({ _id: new ObjectId(id), status: "pending" });
    if (!pending) return null;
    if (pending.kind === "email" && (await sentToday()) >= dailyEmailCap()) {
      const email: EmailResult = { sent: false, error: `Today's limit of ${dailyEmailCap()} emails is reached. It's still waiting; approve it tomorrow.` };
      return { approval: pending, webhook: null, email };
    }
  }

  const a = await col.findOneAndUpdate(
    { _id: new ObjectId(id), status: "pending" },
    { $set: { status: decision === "approve" ? "approved" : "rejected", ownerNote: note, decidedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!a) return null;

  const now = new Date();
  let webhook: Awaited<ReturnType<typeof fireActionWebhook>> | null = null;
  let email: EmailResult | null = null;
  if (decision === "approve" && a.kind === "email") {
    email = await sendEmail(a);
    await d.collection<Task>("tasks").insertOne({
      title: `${email.sent ? "Sent" : "Not sent"}: ${a.title}`,
      details: email.sent
        ? `Saad approved your email and it was sent from his Gmail to ${a.email?.to}. ${note ? `His note: ${note}. ` : ""}` +
          `Record who it went to and when to follow up, and report in one line. Don't send it again.`
        : `Saad approved your email to ${a.email?.to}, but it couldn't be sent: ${email.error}. Tell him in one line what's needed; don't resend on your own.`,
      assignedTo: a.requestedBy, createdBy: "owner", status: "open", createdAt: now, updatedAt: now,
    });
  } else if (decision === "approve") {
    webhook = await fireActionWebhook(a);
    await d.collection<Task>("tasks").insertOne({
      title: `Approved: ${a.title}`,
      details:
        `Saad approved this ${a.kind}. ${note ? `His note: ${note}. ` : ""}` +
        (webhook.sent ? "It has been sent to the automation that carries it out. " : "") +
        `Finish whatever is still yours to do and report exactly what was done.\n\n${a.details}`,
      assignedTo: a.requestedBy, createdBy: "owner", status: "open", createdAt: now, updatedAt: now,
    });
  }
  const memo =
    a.kind === "email" && decision === "approve"
      ? `Owner approved email "${a.title}"${email?.sent ? " and it was sent" : ` but it failed: ${email?.error}`}`
      : `Owner ${decision === "approve" ? "approved" : "rejected"} ${a.kind} "${a.title}"${note ? `: ${note}` : ""}`;
  await d.collection<MemoryNote>("memory").insertOne({ text: memo, source: "owner", createdAt: now });
  await retainNotes("owner", [memo]);
  await logActivity("owner", `${decision === "approve" ? "Approved" : "Rejected"}: ${a.title}`);
  return { approval: a, webhook, email };
}

async function sendEmail(a: Approval & { _id: ObjectId }): Promise<EmailResult> {
  const d = await db();
  if (!a.email) return { sent: false, error: "the email text is missing" };
  try {
    const r = await sendApproved({ ...a.email, approvalId: String(a._id), requestedBy: a.requestedBy });
    await d.collection<Approval>("approvals").updateOne({ _id: a._id }, { $set: { sentAt: new Date() }, $unset: { sendError: "" } });
    await logActivity(a.requestedBy, `Email sent to ${a.email.to}: ${a.email.subject}`);
    return { sent: true, id: r.id };
  } catch (err) {
    const error = (err as Error).message.slice(0, 300);
    await d.collection<Approval>("approvals").updateOne({ _id: a._id }, { $set: { sendError: error } });
    await notifyOwner(`⚠️ Your approved email to ${a.email.to} wasn't sent: ${error}`);
    return { sent: false, error };
  }
}
