import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./site.css";
import { SITE } from "@/lib/site";
import Header from "./_site/Header";
import Footer from "./_site/Footer";
import ChatWidget from "./_site/ChatWidget";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

const description =
  "SK Cyber Technology builds AI agents, chatbots, business automation, apps, private VPNs and games, and teaches AI and cybersecurity, from Lahore, Pakistan.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: "SK Cyber Technology: AI agents, apps and training in Lahore", template: "%s | SK Cyber Technology" },
  description,
  applicationName: SITE.name,
  openGraph: { type: "website", siteName: SITE.name, title: SITE.name, description, images: [{ url: "/brand/og.jpg", width: 1200, height: 630, alt: "SK Cyber Technology logo" }] },
  twitter: { card: "summary_large_image", title: SITE.name, description, images: ["/brand/og.jpg"] },
};

export const viewport: Viewport = { themeColor: "#1a2543", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <ChatWidget />
      </body>
    </html>
  );
}
