import { ObjectId } from "mongodb";
import { db, logActivity, type Approval, type MemoryNote, type Task } from "./db";
import { retainNotes } from "./hindsight";
import { fireActionWebhook } from "./notify";

/**
 * The owner's decision. Approving: the action goes to the action webhook (which
 * carries it out) and back to the agent as a task to finish and report.
 */
export async function decide(id: string, decision: "approve" | "reject", note?: string) {
  if (!ObjectId.isValid(id)) return null;
  const d = await db();
  const a = await d.collection<Approval>("approvals").findOneAndUpdate(
    { _id: new ObjectId(id), status: "pending" },
    { $set: { status: decision === "approve" ? "approved" : "rejected", ownerNote: note, decidedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!a) return null;

  const now = new Date();
  let webhook: Awaited<ReturnType<typeof fireActionWebhook>> | null = null;
  if (decision === "approve") {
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
  const memo = `Owner ${decision === "approve" ? "approved" : "rejected"} ${a.kind} "${a.title}"${note ? `: ${note}` : ""}`;
  await d.collection<MemoryNote>("memory").insertOne({ text: memo, source: "owner", createdAt: now });
  await retainNotes("owner", [memo]);
  await logActivity("owner", `${decision === "approve" ? "Approved" : "Rejected"}: ${a.title}`);
  return { approval: a, webhook };
}
