// The company website's content. Defaults live here; the owner can override any list
// through PUT /api/site, which stores it in MongoDB ("site" collection, _id "content").
import { z } from "zod";
import { db, type Task } from "./db";
import { AGENTS } from "./org";

export const SITE = {
  name: "SK Cyber Technology",
  legal: "SK Cyber Technologies (Pvt) Ltd",
  city: "Lahore, Pakistan",
  email: "sullah11011@gmail.com",
  founder: "Saad Ullah",
  url: process.env.SITE_URL || "https://sk-cyber-hq.vercel.app",
  links: {
    github: "https://github.com/Sullah11011",
    huggingface: "https://huggingface.co/Saadullah11011",
    linkedin: "https://www.linkedin.com/in/saadullah-/",
    fiverr: "https://www.fiverr.com/saadullah635",
  },
};

const Link = z.object({ label: z.string().min(1).max(40), url: z.string().url().max(300) });

export const Service = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,30}$/),
  name: z.string().min(2).max(60),
  summary: z.string().min(10).max(300),
  includes: z.array(z.string().max(120)).max(6),
  stack: z.string().max(160),
});
export const Work = z.object({
  name: z.string().min(2).max(60),
  kind: z.enum(["product", "automation", "ai", "game"]),
  summary: z.string().min(10).max(300),
  stack: z.string().max(160),
  image: z.string().url().max(300).optional(),
  links: z.array(Link).max(4),
  featured: z.boolean().optional(),
});
export const Course = z.object({
  name: z.string().min(2).max(70),
  audience: z.string().max(80),
  covers: z.string().min(10).max(300),
  aligns: z.string().max(80).optional(),
});
export const SiteContent = z.object({
  services: z.array(Service).min(1).max(12),
  work: z.array(Work).min(1).max(30),
  courses: z.array(Course).min(1).max(12),
});
export type SiteContentT = z.infer<typeof SiteContent>;
export type ServiceT = z.infer<typeof Service>;
export type WorkT = z.infer<typeof Work>;
export type CourseT = z.infer<typeof Course>;

const gh = (repo: string) => `https://github.com/Sullah11011/${repo}`;
const hf = (space: string) => `https://huggingface.co/spaces/Saadullah11011/${space}`;
const shot = (repo: string) => `https://raw.githubusercontent.com/Sullah11011/${repo}/main/docs/screenshot.png`;

export const DEFAULT_CONTENT: SiteContentT = {
  services: [
    {
      id: "ai-agents",
      name: "AI agents and chatbots",
      summary: "Assistants that answer from your own documents, qualify leads, take bookings and pass the conversation to a person when they should.",
      includes: ["Assistants that answer from your files and website", "Chatbots for your website, Telegram and WhatsApp", "Agents that use your tools, with a person approving key steps"],
      stack: "Python, FastAPI, Claude, Gemini, Groq, vector search",
    },
    {
      id: "web-chatbots",
      name: "Websites with your own AI chatbot",
      summary: "Business websites and web apps with an AI assistant built in, linked to your phone app, Telegram and dashboard, all sharing one database so enquiries and chats stay in sync.",
      includes: ["Company websites and web apps on Next.js", "Your own AI assistant on the site, answering from your services", "Linked to a phone app, Telegram alerts and an owner dashboard"],
      stack: "Next.js, React, Expo, MongoDB, Gemini, Groq, Telegram, Vercel",
    },
    {
      id: "automation",
      name: "Business automation",
      summary: "Repetitive office work moved into workflows: forms into sheets, invoices, follow-ups, reports and approvals.",
      includes: ["n8n workflows connected to the tools you already use", "Telegram bots for attendance, leave, stock and visitors", "Daily and weekly reports sent automatically"],
      stack: "n8n, Python, Google Workspace, Telegram, email",
    },
    {
      id: "ml-apps",
      name: "Machine learning and computer vision",
      summary: "Models trained on your data and served in a simple app your team can open in a browser.",
      includes: ["Prediction and classification models", "Image detection, counting and reading text from images", "Demo apps on Hugging Face for testing with real users"],
      stack: "PyTorch, TensorFlow, scikit-learn, YOLOv8, Hugging Face, Gradio",
    },
    {
      id: "apps",
      name: "Web and mobile apps",
      summary: "Complete products from the first screen to launch: dashboards, small-business software, and Android and iOS apps.",
      includes: ["Web apps and dashboards", "Android and iOS apps from one codebase", "Hosting, database and sign-in set up for you"],
      stack: "Next.js, Expo, React Native, Node.js, FastAPI, MongoDB, Vercel",
    },
    {
      id: "vpn",
      name: "Private VPNs",
      summary: "Your company's own secure VPN: your team connects from anywhere through a server you control, in an app with one Connect button.",
      includes: ["WireGuard VPN server set up on your own cloud server", "Phone and laptop app for your team, with your logo", "Add or remove devices from one dashboard"],
      stack: "WireGuard, Linux, Android, Next.js, MongoDB",
    },
    {
      id: "games",
      name: "Game development",
      summary: "2D and 3D games built in Unity that play in the browser and install on Android.",
      includes: ["Gameplay, levels, enemy behaviour and menus", "Browser versions for instant play", "Signed Android builds"],
      stack: "Unity 6, C#, WebGL, Android",
    },
    {
      id: "training",
      name: "AI and cybersecurity training",
      summary: "Courses, workshops and bootcamps for students, teams and schools, in Lahore or online.",
      includes: ["Courses from beginner to advanced", "Workshops for your team on AI tools and security awareness", "Hackathons and capture-the-flag events"],
      stack: "Taught by Saad Ullah, Senior Lecturer in AI and Cybersecurity",
    },
  ],
  work: [
    {
      name: "SK Cyber HQ", kind: "product", featured: true,
      summary: "A company run with AI agents. Seven agents plan, research, design and build on a phone and laptop app, inside a daily token budget, and nothing goes live without the owner's approval. This website and its chat assistant run on it.",
      stack: "Next.js, Expo, MongoDB, LangGraph, Gemini, Groq", links: [{ label: "Code", url: gh("sk-cyber-hq") }],
    },
    {
      name: "DayPilot", kind: "product", featured: true,
      summary: "A productivity and decision app for phone and laptop that plans the day and helps weigh choices.",
      stack: "Expo, Node.js, MongoDB",
      links: [{ label: "Open the app", url: "https://daypilot-theta.vercel.app" }, { label: "Code", url: gh("daypilot") }],
    },
    {
      name: "BizSuite", kind: "product",
      summary: "Software for small businesses: customers, invoices, appointments, stock, staff roles and plans, with separate data for each business.",
      stack: "FastAPI, Python", links: [{ label: "Code", url: gh("bizsuite") }, { label: "Project page", url: hf("bizsuite") }],
    },
    {
      name: "Office management bots", kind: "automation", featured: true,
      summary: "Six Telegram bots that run attendance, leave approvals, room booking, tasks, visitors and inventory for an office.",
      stack: "Python, SQLite, Telegram", links: [{ label: "Code", url: gh("office-management-bots") }],
    },
    {
      name: "n8n workflow library", kind: "automation",
      summary: "Twenty ready-made automation workflows for everyday business jobs.",
      stack: "n8n", links: [{ label: "Workflows", url: gh("n8n-Projects-2026") }],
    },
    {
      name: "AI Suite", kind: "ai",
      summary: "A set of AI tools in one app: text, images and analysis in the browser.",
      stack: "Python, Gradio, Hugging Face", links: [{ label: "Try it", url: hf("AI_Suite") }],
    },
    {
      name: "30 AI apps", kind: "ai",
      summary: "Thirty ready-to-run apps for language, vision, audio, data and security tasks.",
      stack: "Python, Gradio, Transformers", links: [{ label: "Code", url: gh("Huggingface-Models") }],
    },
    {
      name: "Iron Frontier", kind: "game", featured: true, image: shot("iron-frontier"),
      summary: "A 2D run-and-gun shooter with three weapons, grenades, five enemy types and a mini-boss.",
      stack: "Unity 6, C#", links: [{ label: "Play", url: hf("iron-frontier") }, { label: "Code", url: gh("iron-frontier") }],
    },
    {
      name: "Crystal Rush 3D", kind: "game", image: shot("crystal-rush-3d"),
      summary: "A 3D platformer on a floating island: double jumps, launch pads, drones and crystals to collect.",
      stack: "Unity 6, URP, C#", links: [{ label: "Play", url: hf("crystal-rush-3d") }, { label: "Code", url: gh("crystal-rush-3d") }],
    },
    {
      name: "Marty Platformer", kind: "game", image: shot("marty-platformer"),
      summary: "A classic 2D platformer with stompable enemies, question blocks, a power-up and a 150-tile level.",
      stack: "Unity 6, C#", links: [{ label: "Play", url: hf("marty-platformer") }, { label: "Code", url: gh("marty-platformer") }],
    },
    {
      name: "Coin Catcher", kind: "game", image: shot("coin-catcher"),
      summary: "An arcade game: catch the coins, dodge the bombs, and keep up as it speeds up.",
      stack: "Unity 6, C#", links: [{ label: "Play", url: hf("coin-catcher") }, { label: "Code", url: gh("coin-catcher") }],
    },
  ],
  courses: [
    { name: "AI and machine learning with Python", audience: "Beginners and students", covers: "Python, working with data, classic machine learning and neural networks, with a project you build yourself.", aligns: "Microsoft AI-900" },
    { name: "Generative and agentic AI", audience: "Developers and professionals", covers: "How large language models work, prompting, assistants that answer from documents, and agents that use tools.", },
    { name: "Ethical hacking foundations", audience: "Students and IT staff", covers: "Network and web security, the OWASP Top 10 and hands-on labs on practice systems built for learning.", aligns: "CEH, CompTIA Security+" },
    { name: "Digital forensics and incident response", audience: "IT and security teams", covers: "Collecting and handling evidence, reading logs, SIEM basics and simulated security incidents.", },
    { name: "Workflow automation with n8n", audience: "Business owners and office teams", covers: "Connecting forms, sheets, email and chat so routine work runs by itself, without heavy coding.", },
    { name: "AI for young learners", audience: "Ages 6 to 16", covers: "Python, games and simple AI projects that teach how computers see, listen and decide.", },
  ],
};

/** The 'Who's working' board: public names and roles only (no internal details). */
const PUBLIC_ROLE: Record<string, string> = {
  chief: "Plans the work and keeps projects on schedule",
  researcher: "Looks into your market, tools and options",
  designer: "Brand, screens, images and video",
  engineer: "Builds and tests web, mobile and backend",
  security: "Checks what we build for security problems",
  growth: "Answers enquiries and drafts proposals",
};

export type TeamBoard = {
  members: { id: string; name: string; role: string; working: boolean }[];
  doneThisWeek: number | null;
  updatedAt: string;
};

export async function teamBoard(): Promise<TeamBoard> {
  const members = AGENTS.filter((a) => PUBLIC_ROLE[a.id]).map((a) => ({ id: a.id, name: a.name, role: PUBLIC_ROLE[a.id], working: false }));
  try {
    const d = await db();
    const tasks = d.collection<Task>("tasks");
    const [busy, done] = await Promise.all([
      tasks.distinct("assignedTo", { status: "working" }),
      tasks.countDocuments({ status: "done", updatedAt: { $gte: new Date(Date.now() - 7 * 864e5) } }),
    ]);
    const set = new Set(busy.map(String));
    return { members: members.map((m) => ({ ...m, working: set.has(m.id) })), doneThisWeek: done, updatedAt: new Date().toISOString() };
  } catch {
    return { members, doneThisWeek: null, updatedAt: new Date().toISOString() };
  }
}

/** Website content: what the owner saved in MongoDB, else the defaults. Never throws. */
export async function siteContent(): Promise<SiteContentT> {
  try {
    const d = await db();
    const doc = await d.collection<{ _id: string } & Partial<SiteContentT>>("site").findOne({ _id: "content" });
    if (!doc) return DEFAULT_CONTENT;
    return {
      services: doc.services?.length ? doc.services : DEFAULT_CONTENT.services,
      work: doc.work?.length ? doc.work : DEFAULT_CONTENT.work,
      courses: doc.courses?.length ? doc.courses : DEFAULT_CONTENT.courses,
    };
  } catch {
    return DEFAULT_CONTENT;
  }
}

export * from "./site-options";
