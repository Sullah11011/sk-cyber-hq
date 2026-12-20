// Fill the RAG knowledge base with the company's facts and test a few searches.
// Run: node --env-file=.env.local --import tsx scripts/seed-knowledge.ts
import { seedCompanyKnowledge } from "../lib/knowledge-seed";
import { search } from "../lib/knowledge";

const QUESTIONS = ["Do you make WhatsApp chatbots for a clinic?", "Which games has Saad made?", "Is there a cybersecurity course for beginners?", "Can you build a VPN for my office?"];

async function main() {
  const r = await seedCompanyKnowledge();
  console.log("seed:", JSON.stringify(r));
  // A new vector index takes up to a minute to build before searches return anything.
  for (let i = 0; i < 12; i++) {
    if ((await search(QUESTIONS[0], 3, 0)).length) {
      for (const q of QUESTIONS) {
        console.log(`\nQ: ${q}`);
        for (const x of await search(q, 2, 0)) console.log(`  ${x.score.toFixed(3)}  ${x.title}`);
      }
      return;
    }
    console.log("index still building, waiting 10 s...");
    await new Promise((res) => setTimeout(res, 10_000));
  }
  console.log("index not ready yet; searches will start working once Atlas finishes building it.");
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
