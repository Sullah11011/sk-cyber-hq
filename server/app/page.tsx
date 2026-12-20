import { siteContent, teamBoard, SITE } from "@/lib/site";
import { Board, Courses, Games, Projects, Services, Steps } from "./_site/blocks";
import ContactForm from "./_site/ContactForm";

// Rebuilt at most every 2 minutes so the team board stays current without hitting the database on every visit.
export const revalidate = 120;

export default async function Home() {
  const [content, team] = await Promise.all([siteContent(), teamBoard()]);
  const games = content.work.filter((w) => w.kind === "game").slice(0, 4);
  const picks = content.work.filter((w) => w.kind !== "game" && w.featured).slice(0, 3);
  return (
    <>
      <section className="band-navy hero">
        <div className="wrap hero-grid">
          <div>
            <h1>AI agents, apps and training, built in Lahore.</h1>
            <p className="lede">
              We build chatbots, automations, apps, private VPNs and games for businesses, and teach AI and cybersecurity to students and teams.
              Saad Ullah leads every project with a team of AI agents doing the legwork.
            </p>
            <div className="hero-actions">
              <a className="btn btn-sky" href="/contact">Start a project</a>
              <a className="btn btn-line" href="/academy">See the courses</a>
            </div>
            <ul className="facts">
              <li><b>7 years</b> in AI and security</li>
              <li><b>50+</b> client projects delivered</li>
              <li><b>100+</b> learners trained</li>
            </ul>
          </div>
          <Board team={team} />
        </div>
      </section>

      <section className="band" id="services" aria-labelledby="services-title">
        <div className="wrap split">
          <div className="split-head">
            <h2 id="services-title">What we build</h2>
            <p>Eight kinds of work, all done in-house. Each project gets a written scope and a fixed quote before anything starts.</p>
            <a className="btn btn-ink" href="/contact">Ask for a quote</a>
          </div>
          <Services items={content.services} />
        </div>
      </section>

      <section className="band band-white" aria-labelledby="work-title">
        <div className="wrap">
          <div className="split">
            <div className="split-head">
              <h2 id="work-title">Recent work</h2>
              <p>Products, automations and games we've shipped. Most of the code is public, so you can look for yourself.</p>
              <a className="more" href="/work">All work</a>
            </div>
            <Projects items={picks} />
          </div>
          <Games items={games} />
        </div>
      </section>

      <section className="band band-navy" aria-labelledby="process-title">
        <div className="wrap">
          <h2 id="process-title">How a project runs</h2>
          <Steps />
        </div>
      </section>

      <section className="band" aria-labelledby="academy-title">
        <div className="wrap">
          <div className="section-top">
            <div>
              <h2 id="academy-title">The academy</h2>
              <p>Hands-on courses in AI and cybersecurity, taught in Lahore, online, or at your school or office.</p>
            </div>
            <a className="btn btn-ink" href="/academy">All courses</a>
          </div>
          <Courses items={content.courses.slice(0, 4)} />
        </div>
      </section>

      <section className="band band-white" id="contact" aria-labelledby="contact-title">
        <div className="wrap contact">
          <div className="split-head">
            <h2 id="contact-title">Tell us what you need</h2>
            <p>Describe the idea in a few lines. Saad reads every message and replies by email.</p>
            <p>Prefer email? Write to <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.</p>
          </div>
          <ContactForm />
        </div>
      </section>
    </>
  );
}
