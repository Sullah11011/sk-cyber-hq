// What the agents should know about the company from day one: the same facts the website shows.
import { ensureIndex, ingest } from "./knowledge";
import { SITE, siteContent } from "./site";

export async function seedCompanyKnowledge() {
  const index = await ensureIndex();
  const c = await siteContent();
  const docs: { title: string; text: string }[] = [
    {
      title: "Company profile",
      text:
        `${SITE.name} (${SITE.legal}) is an AI and cybersecurity company in ${SITE.city}, founded by ${SITE.founder}. ` +
        `It builds AI agents and chatbots, business automation, machine learning apps, web and mobile apps, private VPNs and games, ` +
        `and teaches AI and cybersecurity. Contact: ${SITE.email}. Website: ${SITE.url}. ` +
        `The company runs on SK Cyber HQ, its own app where AI agents plan, research, design and build; Saad scopes every project, ` +
        `reviews every result and approves anything that goes live, costs money or reaches a client. ` +
        `Penetration testing is not offered as a service (no licence). Each project gets a written scope and a fixed quote before work starts.`,
    },
    {
      title: "Founder: Saad Ullah",
      text:
        "Saad Ullah has about seven years of experience building AI and security systems. He is Senior Lecturer in AI and Cybersecurity " +
        "at Arfa Karim Technology Incubator (since 2025) and an MS Artificial Intelligence student at Superior University, researching " +
        "hybrid quantum-classical deep learning for IoT intrusion detection, with four papers under review. Certifications include " +
        "Anthropic's Building with the Claude API and Model Context Protocol. He has delivered 50+ client projects and trained 100+ learners. " +
        "Public profiles: GitHub Sullah11011, Hugging Face Saadullah11011, Fiverr saadullah635.",
    },
    ...c.services.map((s) => ({
      title: `Service: ${s.name}`,
      text: `${s.summary}\nIncludes: ${s.includes.join("; ")}.\nTools: ${s.stack}.`,
    })),
    ...c.work.map((w) => ({
      title: `Portfolio: ${w.name}`,
      text: `${w.summary}\nType: ${w.kind}. Built with: ${w.stack}.${w.links.length ? `\nLinks: ${w.links.map((l) => `${l.label} ${l.url}`).join(", ")}` : ""}`,
    })),
    ...c.courses.map((k) => ({
      title: `Course: ${k.name}`,
      text: `For ${k.audience}. ${k.covers}${k.aligns ? ` Prepares for ${k.aligns}.` : ""} Taught in Lahore, online or at the client's school or office.`,
    })),
  ];
  let chunks = 0;
  let skipped = 0;
  for (const doc of docs) {
    const r = await ingest("website", doc.title, doc.text);
    chunks += r.chunks;
    if (r.skipped) skipped++;
  }
  return { index, documents: docs.length, chunks, unchanged: skipped };
}
