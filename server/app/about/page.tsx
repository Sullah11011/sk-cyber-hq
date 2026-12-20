import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { PageHead } from "../_site/blocks";

export const metadata: Metadata = { title: "About", description: "SK Cyber Technology is an AI and cybersecurity company in Lahore founded by Saad Ullah." };

export default function AboutPage() {
  return (
    <>
      <PageHead title="About SK Cyber Technology" lede="An AI and cybersecurity company in Lahore that builds software and trains the people who use it." />
      <section className="band">
        <div className="wrap split">
          <div className="prose">
            <h2 style={{ marginTop: 0 }}>Founded by Saad Ullah</h2>
            <p>
              Saad has spent seven years building AI and security systems: intrusion detection models, security chatbots,
              language-model tools and automation for clients in Pakistan, the UK, the US, Europe and the Middle East.
            </p>
            <p>
              He is a Senior Lecturer in AI and Cybersecurity at Arfa Karim Technology Incubator and is studying for an MS in
              Artificial Intelligence at Superior University, researching hybrid quantum-classical deep learning for detecting
              attacks on IoT networks. Four of his research papers are under review.
            </p>
            <h2>How we work with AI</h2>
            <p>
              The company runs on SK Cyber HQ, an app we built where AI agents plan tasks, research, design and write code.
              They make us fast. Saad makes the decisions: he scopes every project, reviews every result, and nothing reaches
              a client or goes live without his approval.
            </p>
            <h2>What we won't do</h2>
            <p>
              We don't sell services we aren't qualified for, and we don't promise results we can't measure. If something
              isn't a good fit, we'll say so and point you to someone who can help.
            </p>
          </div>
          <div>
            <ul className="facts-list">
              <li><b>Senior Lecturer, AI and Cybersecurity</b><small>Arfa Karim Technology Incubator, since 2025</small></li>
              <li><b>MS Artificial Intelligence</b><small>Superior University, Lahore</small></li>
              <li><b>Anthropic certifications</b><small>Building with the Claude API, Model Context Protocol</small></li>
              <li><b>50+ client projects</b><small>AI, automation and security work for clients worldwide</small></li>
              <li><b>100+ learners trained</b><small>Students, professionals and young learners</small></li>
            </ul>
            <p style={{ marginTop: 24 }}>
              <a href={SITE.links.github}>GitHub</a>{" "}
              <span className="muted">and</span>{" "}
              <a href={SITE.links.huggingface}>Hugging Face</a>{" "}
              <span className="muted">show the code behind our work.</span>
            </p>
          </div>
        </div>
      </section>
      <section className="band band-navy">
        <div className="wrap split">
          <h2>Work with us</h2>
          <div>
            <p className="lede">Have a project or a team to train? Send a few lines and Saad will reply by email.</p>
            <p style={{ marginTop: 24 }}><a className="btn btn-sky" href="/contact">Get in touch</a></p>
          </div>
        </div>
      </section>
    </>
  );
}
