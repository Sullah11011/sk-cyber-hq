import { MongoClient, type Db } from "mongodb";

const globalForMongo = globalThis as unknown as { _mongo?: Promise<MongoClient> };

export async function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!globalForMongo._mongo) {
    globalForMongo._mongo = new MongoClient(uri).connect();
  }
  const client = await globalForMongo._mongo;
  return client.db(process.env.MONGODB_DB || "sk_cyber_hq");
}

// Collections
export type Goal = { _id?: any; text: string; status: "active" | "done"; createdAt: Date };
export type Task = {
  _id?: any;
  title: string;
  details: string;
  assignedTo: string;
  createdBy: string;
  status: "open" | "working" | "done" | "failed";
  result?: string;
  createdAt: Date;
  updatedAt: Date;
};
export type Approval = {
  _id?: any;
  kind: "spend" | "deploy" | "publish" | "email";
  title: string;
  details: string;
  amountPKR?: number;
  email?: { to: string; subject: string; body: string }; // kind "email": exactly what goes out if approved
  sentAt?: Date;
  sendError?: string;
  requestedBy: string;
  status: "pending" | "approved" | "rejected";
  ownerNote?: string;
  createdAt: Date;
  decidedAt?: Date;
};
export type Turn = { speaker: string; text: string; at: Date };
export type Meeting = {
  _id?: any;
  topic: string;
  participants: string[];
  status: "open" | "ended";
  turns: Turn[];
  minutes?: string;
  createdAt: Date;
  endedAt?: Date;
};
export type MemoryNote = { _id?: any; text: string; source: string; createdAt: Date };
export type OwnerMessage = { _id?: any; agent: string; text: string; heard: boolean; createdAt: Date };
export type Activity = { _id?: any; agent: string; text: string; createdAt: Date };

export async function logActivity(agent: string, text: string) {
  const d = await db();
  await d.collection<Activity>("activity").insertOne({ agent, text, createdAt: new Date() });
}
