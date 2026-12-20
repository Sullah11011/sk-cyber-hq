import { SITE } from "@/lib/site";

export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-grid">
          <div>
            <img src="/brand/logo-full.png" alt="SK Cyber Technology Institute" width={150} height={168} />
          </div>
          <div>
            <h2>Company</h2>
            <ul>
              <li><a href="/#services">Services</a></li>
              <li><a href="/work">Work</a></li>
              <li><a href="/academy">Academy</a></li>
              <li><a href="/about">About</a></li>
            </ul>
          </div>
          <div>
            <h2>Elsewhere</h2>
            <ul>
              <li><a href={SITE.links.github}>GitHub</a></li>
              <li><a href={SITE.links.huggingface}>Hugging Face</a></li>
              <li><a href={SITE.links.linkedin}>LinkedIn</a></li>
              <li><a href={SITE.links.fiverr}>Fiverr</a></li>
            </ul>
          </div>
          <div>
            <h2>Get in touch</h2>
            <ul>
              <li><a href={`mailto:${SITE.email}`}>{SITE.email}</a></li>
              <li>{SITE.city}</li>
              <li><a href="/contact">Send us a message</a></li>
            </ul>
          </div>
        </div>
        <div className="legal">
          <span>© {year} {SITE.legal}</span>
          <a href="/app">Team sign-in</a>
        </div>
      </div>
    </footer>
  );
}
