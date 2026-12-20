// RAG: the company's knowledge base, so agents answer from SK Cyber's real information instead of guessing.
// Documents are split into chunks (LangChain text splitter), turned into vectors with Google's free
// gemini-embedding-001 model, stored in MongoDB ("knowledge" collection) and searched with Atlas Vector Search.
import { createHash } from "node:crypto";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { db } from "./db";

export const DIMS = 768;
const MODEL = "gemini-embedding-001";
const INDEX = "knowledge_vector";
const EMBED_MS = 15_000;

export type KnowledgeChunk = {
  _id?: any;
  source: string; // where it came from: "website", "upload", "agent-work", ...
  title: string;
  text: string;
  part: number;
  hash: string;
  embedding: number[];
  createdAt: Date;
};
export type Hit = { title: string; source: string; text: string; score: number };

export const knowledgeReady = () => Boolean(process.env.GEMINI_API_KEY);

/** Text -> vectors with Gemini (free tier). Documents and questions are embedded differently for better search. */
export async function embed(texts: string[], kind: "document" | "query"): Promise<number[][]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:batchEmbedContents`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        requests: batch.map((text) => ({
          model: `models/${MODEL}`,
          content: { parts: [{ text: text.slice(0, 8000) }] },
          taskType: kind === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
          outputDimensionality: DIMS,
        })),
      }),
      signal: AbortSignal.timeout(EMBED_MS),
    });
    if (!res.ok) throw new Error(`embedding failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const j = (await res.json()) as { embeddings: { values: number[] }[] };
    // Reduced-size Gemini vectors must be re-normalised before cosine search.
    for (const e of j.embeddings) {
      const n = Math.hypot(...e.values) || 1;
      out.push(e.values.map((v) => v / n));
    }
  }
  return out;
}

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1200, chunkOverlap: 150 });

/** Create the Atlas Vector Search index once (free clusters allow up to 3 search indexes). */
export async function ensureIndex() {
  const d = await db();
  const col = d.collection<KnowledgeChunk>("knowledge");
  const existing = await col.listSearchIndexes(INDEX).toArray().catch(() => []);
  if (existing.length) return { created: false, status: (existing[0] as { status?: string }).status ?? "unknown" };
  await d.createCollection("knowledge").catch(() => undefined); // the index needs the collection to exist
  await col.createSearchIndex({
    name: INDEX,
    type: "vectorSearch",
    definition: {
      fields: [
        { type: "vector", path: "embedding", numDimensions: DIMS, similarity: "cosine" },
        { type: "filter", path: "source" },
      ],
    },
  });
  return { created: true, status: "building" };
}

/** Add or replace one document. Unchanged documents are skipped, so re-running is cheap. */
export async function ingest(source: string, title: string, text: string) {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return { chunks: 0, skipped: true };
  const hash = createHash("sha256").update(`${source}\n${title}\n${clean}`).digest("hex").slice(0, 32);
  const d = await db();
  const col = d.collection<KnowledgeChunk>("knowledge");
  if (await col.findOne({ source, title, hash }, { projection: { _id: 1 } })) return { chunks: 0, skipped: true };
  const parts = await splitter.splitText(clean);
  const vectors = await embed(parts.map((p) => `${title}\n${p}`), "document");
  const now = new Date();
  await col.deleteMany({ source, title });
  await col.insertMany(parts.map((p, i) => ({ source, title, text: p, part: i, hash, embedding: vectors[i], createdAt: now })));
  return { chunks: parts.length, skipped: false };
}

/** The most relevant chunks for a question. Never throws: no key, no index yet or an error all return []. */
export async function search(query: string, k = 5, minScore = 0.62): Promise<Hit[]> {
  const q = query.trim().slice(0, 2000);
  if (!q || !knowledgeReady()) return [];
  try {
    const [vector] = await embed([q], "query");
    const d = await db();
    const rows = await d
      .collection<KnowledgeChunk>("knowledge")
      .aggregate<Hit>([
        { $vectorSearch: { index: INDEX, path: "embedding", queryVector: vector, numCandidates: Math.max(50, k * 10), limit: k } },
        { $project: { _id: 0, title: 1, source: 1, text: 1, score: { $meta: "vectorSearchScore" } } },
      ])
      .toArray();
    return rows.filter((r) => r.score >= minScore);
  } catch (err) {
    console.warn("knowledge search unavailable:", (err as Error).message.slice(0, 160));
    return [];
  }
}

export const formatHits = (hits: Hit[]) =>
  hits.map((h, i) => `[${i + 1}] ${h.title} (${h.source}, match ${h.score.toFixed(2)})\n${h.text}`).join("\n\n");

/** The same search as a LangChain tool, for agents and graphs that call tools. */
export const knowledgeTool = tool(async ({ query }) => formatHits(await search(query)) || "Nothing relevant in the knowledge base.", {
  name: "company_knowledge",
  description: "Search SK Cyber Technology's own knowledge base: services, portfolio, courses, past work and uploaded documents.",
  schema: z.object({ query: z.string().describe("what to look up, in plain words") }),
});
