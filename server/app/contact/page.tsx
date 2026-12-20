import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { NEEDS, type Need } from "@/lib/site-options";
import { PageHead } from "../_site/blocks";
import ContactForm from "../_site/ContactForm";

export const metadata: Metadata = { title: "Contact", description: "Start a project or ask about a course with SK Cyber Technology." };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ need?: string }> }) {
  const { need } = await searchParams;
  const preset: Need = need && need in NEEDS ? (need as Need) : "ai-agents";
  return (
    <>
      <PageHead title="Start a project" lede="Tell us what you need. Saad reads every message and replies by email." />
      <section className="band">
        <div className="wrap contact">
          <div className="split-head">
            <h2>What happens next</h2>
            <p>We reply with questions or a short call time. Then you get a written scope with the price and dates before any work starts.</p>
            <ul className="facts-list" style={{ marginTop: 28 }}>
              <li><b>Email</b><small><a href={`mailto:${SITE.email}`}>{SITE.email}</a></small></li>
              <li><b>Based in</b><small>{SITE.city}. We work with clients anywhere.</small></li>
              <li><b>Fiverr</b><small><a href={SITE.links.fiverr}>Order a fixed package</a></small></li>
            </ul>
          </div>
          <ContactForm need={preset} />
        </div>
      </section>
    </>
  );
}
