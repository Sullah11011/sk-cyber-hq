import type { Metadata } from "next";
import { siteContent } from "@/lib/site";
import { Courses, PageHead } from "../_site/blocks";

export const revalidate = 600;
export const metadata: Metadata = { title: "Academy", description: "Hands-on AI, machine learning, cybersecurity and automation courses in Lahore and online." };

export default async function AcademyPage() {
  const { courses } = await siteContent();
  return (
    <>
      <PageHead
        title="Learn AI and cybersecurity by building"
        lede="Courses for students, professionals, teams and young learners. Every course is project-based: you leave with work you made yourself."
      />
      <section className="band" aria-labelledby="courses-title">
        <div className="wrap">
          <h2 id="courses-title" style={{ marginBottom: 28 }}>Courses</h2>
          <Courses items={courses} />
          <div className="teacher">
            <span className="mono" aria-hidden="true">SU</span>
            <p>
              Taught by <b>Saad Ullah</b>, Senior Lecturer in AI and Cybersecurity at Arfa Karim Technology Incubator,
              with over 100 learners trained and an MS in Artificial Intelligence under way at Superior University.
            </p>
          </div>
        </div>
      </section>
      <section className="band band-white" aria-labelledby="formats-title">
        <div className="wrap split">
          <div className="split-head">
            <h2 id="formats-title">Ways to learn</h2>
          </div>
          <ul className="facts-list">
            <li><b>In person in Lahore</b><small>Small classes with lab time.</small></li>
            <li><b>Online</b><small>Live sessions with recordings and assignments.</small></li>
            <li><b>At your school or office</b><small>Workshops and bootcamps planned around your team.</small></li>
            <li><b>Events</b><small>Hackathons and capture-the-flag competitions.</small></li>
          </ul>
        </div>
      </section>
      <section className="band band-navy">
        <div className="wrap split">
          <h2>Ask about dates and fees</h2>
          <div>
            <p className="lede">Tell us which course and how many learners, and we'll send the next dates and the fee.</p>
            <p style={{ marginTop: 24 }}><a className="btn btn-sky" href="/contact?need=training">Ask about a course</a></p>
          </div>
        </div>
      </section>
    </>
  );
}
