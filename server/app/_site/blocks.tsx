import type { CourseT, ServiceT, TeamBoard, WorkT } from "@/lib/site";
import { SITE } from "@/lib/site";

export function Board({ team }: { team: TeamBoard }) {
  const working = team.members.filter((m) => m.working).length;
  return (
    <section className="board" aria-labelledby="board-title">
      <div className="board-head">
        <h2 id="board-title">The team behind your project</h2>
        <p>{working ? `${working} of ${team.members.length} AI agents are working right now.` : "AI agents that research, design and build, led by Saad."}</p>
      </div>
      <ul>
        <li className="owner">
          <b>{SITE.founder}</b>
          <small>Founder. Talks to every client and checks every piece of work before it reaches you.</small>
          <span className="state on">Lead</span>
        </li>
        {team.members.map((m) => (
          <li key={m.id}>
            <b>{m.name}</b>
            <small>{m.role}</small>
            <span className={m.working ? "state on" : "state"}>{m.working ? "Working" : "Free"}</span>
          </li>
        ))}
      </ul>
      <p className="board-foot">
        {team.doneThisWeek !== null ? `${team.doneThisWeek} tasks finished in the last 7 days. ` : ""}
        Live from our own HQ app, updated every few minutes.
      </p>
    </section>
  );
}

export function Services({ items }: { items: ServiceT[] }) {
  return (
    <ul className="svc">
      {items.map((s) => (
        <li key={s.id} id={s.id}>
          <h3>{s.name}</h3>
          <div>
            <p>{s.summary}</p>
            {s.includes.length > 0 && (
              <ul>{s.includes.map((x) => <li key={x}>{x}</li>)}</ul>
            )}
            <p className="stack">{s.stack}</p>
            {s.id === "training" && <p className="stack"><a href="/academy">See the courses</a></p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Links({ links }: { links: WorkT["links"] }) {
  if (!links.length) return null;
  return (
    <p className="links">
      {links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}<span className="hp"> (opens in a new tab)</span></a>)}
    </p>
  );
}

export function Games({ items }: { items: WorkT[] }) {
  return (
    <div className="games">
      {items.map((g) => (
        <article className="game" key={g.name}>
          {g.image ? <img className="shot" src={g.image} alt={`Screenshot of ${g.name}`} loading="lazy" width={640} height={400} /> : <div className="shot" />}
          <div>
            <h3>{g.name}</h3>
            <p>{g.summary}</p>
            <Links links={g.links} />
          </div>
        </article>
      ))}
    </div>
  );
}

const KIND: Record<WorkT["kind"], string> = { product: "Product", automation: "Automation", ai: "AI", game: "Game" };

export function Projects({ items }: { items: WorkT[] }) {
  return (
    <ul className="projects">
      {items.map((p) => (
        <li key={p.name}>
          <div>
            <h3>{p.name}</h3>
            <p className="kind">{KIND[p.kind]}</p>
          </div>
          <div>
            <p>{p.summary}</p>
            <Links links={p.links} />
          </div>
          <p className="stack">{p.stack}</p>
        </li>
      ))}
    </ul>
  );
}

export function Courses({ items }: { items: CourseT[] }) {
  return (
    <table className="courses">
      <thead>
        <tr><th scope="col">Course</th><th scope="col">For</th><th scope="col">What you'll learn</th><th scope="col">Prepares you for</th></tr>
      </thead>
      <tbody>
        {items.map((c) => (
          <tr key={c.name}>
            <th scope="row">{c.name}</th>
            <td>{c.audience}</td>
            <td>{c.covers}</td>
            <td>{c.aligns || ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Steps() {
  const steps = [
    ["Tell us what you need", "Send the form or an email. A rough idea is enough to start."],
    ["Get a written scope", "You receive what we'll build, what it costs and when, before any work starts."],
    ["See it every week", "Short demos as it takes shape, so you can steer early."],
    ["Launch and handover", "We put it live, show your team how it works, and stay on for fixes."],
  ];
  return (
    <ol className="steps">
      {steps.map(([t, d]) => (
        <li key={t}><h3>{t}</h3><p>{d}</p></li>
      ))}
    </ol>
  );
}

export function PageHead({ title, lede }: { title: string; lede?: string }) {
  return (
    <section className="band-navy page-head">
      <div className="wrap">
        <h1>{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
    </section>
  );
}
