import type { Metadata } from "next";
import { siteContent } from "@/lib/site";
import { Games, PageHead, Projects } from "../_site/blocks";

export const revalidate = 600;
export const metadata: Metadata = { title: "Work", description: "Products, automations, AI apps and games built by SK Cyber Technology." };

export default async function WorkPage() {
  const { work } = await siteContent();
  const software = work.filter((w) => w.kind !== "game");
  const games = work.filter((w) => w.kind === "game");
  return (
    <>
      <PageHead title="Work we've shipped" lede="Most of it is open source. Open the apps, read the code, or play the games in your browser." />
      <section className="band" aria-labelledby="software-title">
        <div className="wrap split">
          <div className="split-head">
            <h2 id="software-title">Software and AI</h2>
            <p>Products, office automation and AI tools.</p>
          </div>
          <Projects items={software} />
        </div>
      </section>
      <section className="band band-white" aria-labelledby="games-title">
        <div className="wrap">
          <div className="split-head">
            <h2 id="games-title">Games</h2>
            <p>Built in Unity. Each one plays in the browser and installs on Android.</p>
          </div>
          <Games items={games} />
        </div>
      </section>
      <section className="band band-navy">
        <div className="wrap split">
          <h2>Want something like this?</h2>
          <div>
            <p className="lede">Tell us what you have in mind and we'll send a written scope and a fixed quote.</p>
            <p style={{ marginTop: 24 }}><a className="btn btn-sky" href="/contact">Start a project</a></p>
          </div>
        </div>
      </section>
    </>
  );
}
