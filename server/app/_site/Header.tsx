"use client";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/#services", label: "Services", match: "/#services" },
  { href: "/work", label: "Work", match: "/work" },
  { href: "/academy", label: "Academy", match: "/academy" },
  { href: "/about", label: "About", match: "/about" },
];

export default function Header() {
  const path = usePathname();
  const current = (m: string) => (path === m ? "page" : undefined);
  return (
    <header className="top">
      <div className="wrap top-in">
        <a className="brand" href="/">
          <img src="/brand/logo-mark.png" alt="" width={46} height={40} />
          <span>SK Cyber Technology</span>
        </a>
        <nav className="nav" aria-label="Main">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} aria-current={current(l.match)}>{l.label}</a>
          ))}
        </nav>
        <a className="btn btn-sky top-cta" href="/contact" aria-current={current("/contact")}>Start a project</a>
        <details className="menu">
          <summary>Menu</summary>
          <nav aria-label="Main">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href}>{l.label}</a>
            ))}
            <a href="/contact">Start a project</a>
          </nav>
        </details>
      </div>
    </header>
  );
}
