import { requireOwner } from "@/lib/auth";
import { AGENTS, DEPARTMENTS, COMPANY } from "@/lib/org";
import { brainLabel } from "@/lib/llm";
import { db, type Approval, type Task } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;
  const d = await db();
  const [openByAgent, pendingApprovals] = await Promise.all([
    d.collection<Task>("tasks")
      .aggregate<{ _id: string; n: number }>([
        { $match: { status: { $in: ["open", "working"] } } },
        { $group: { _id: "$assignedTo", n: { $sum: 1 } } },
      ])
      .toArray(),
    d.collection<Approval>("approvals").countDocuments({ status: "pending" }),
  ]);
  const load = Object.fromEntries(openByAgent.map((x) => [x._id, x.n]));
  return Response.json({
    company: COMPANY,
    pendingApprovals,
    departments: DEPARTMENTS.map((dep) => ({
      ...dep,
      agents: AGENTS.filter((a) => a.dept === dep.id).map((a) => ({
        id: a.id, name: a.name, role: a.role, brain: brainLabel(a.brain), openTasks: load[a.id] || 0,
      })),
    })),
  });
}
