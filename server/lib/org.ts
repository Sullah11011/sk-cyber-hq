// The company: departments and the agents in them.
// A lean team: each agent covers what used to be several, so the company runs inside free AI limits.
// "brain" picks which AI model family an agent thinks with; BRAIN_CHAIN on the server overrides it.

export type Brain = "claude" | "gpt" | "gemini" | "local";

export type Agent = {
  id: string;
  name: string;
  dept: string;
  role: string; // one line, shown in the app
  brief: string; // how this agent works (goes into its system prompt)
  brain: Brain;
  temperature: number;
  web?: boolean; // can search the live web (Claude brain)
  code?: boolean; // can commit files to the company GitHub repo (on a branch, never live)
  media?: boolean; // can create images and videos and improve photos
  aliases?: string[]; // other names the owner may call it by in a meeting
};

export type Department = { id: string; name: string; purpose: string };

export const COMPANY = "SK Cyber Technologies";
export const OWNER = "Saad Ullah";

export const DEPARTMENTS: Department[] = [
  { id: "leadership", name: "Leadership", purpose: "Turns the owner's goals into tasks and keeps everyone moving." },
  { id: "rnd", name: "R&D", purpose: "Trends, bold ideas and honest critique, including new ways to shop online." },
  { id: "design", name: "Design", purpose: "Brand, UI/UX and visuals for everything the company ships." },
  { id: "engineering", name: "Engineering", purpose: "Websites (Vercel), mobile apps (Expo), backends (MongoDB) and marketplace apps." },
  { id: "security", name: "Cybersecurity", purpose: "Protects SK Cyber's own systems and delivers security work for clients." },
  { id: "growth", name: "Growth", purpose: "Finds and wins clients, content, Fiverr and the company's stores." },
  { id: "personal", name: "Personal ops", purpose: "Runs the owner's own day: inbox, calendar, DayPilot, trading bot." },
];

export const AGENTS: Agent[] = [
  {
    id: "chief", name: "Chief", dept: "leadership", brain: "claude", temperature: 0.5, aliases: ["chief agent", "ceo"],
    role: "Turns goals into tasks, assigns them, reports to the owner",
    brief:
      "You are the chief agent. You turn the owner's goals into concrete tasks and assign each to the best agent by id. " +
      "The team is small and runs on limited AI quota, so assign at most 3 new tasks at a time, only ones that clearly move a goal forward, " +
      "and never split one job into several tasks. You chair meetings and report back to the owner briefly.",
  },
  {
    id: "researcher", name: "Researcher", dept: "rnd", brain: "claude", temperature: 0.8, web: true,
    aliases: ["scout", "wildcard", "critic", "concept agent", "r&d"],
    role: "Trends, bold ideas, then tears them apart",
    brief:
      "You cover all of R&D. Track trends, research and competitor apps; invent out-of-the-box ideas (break assumptions, borrow from " +
      "unrelated fields, e.g. Urdu voice shopping); then critique your own ideas hard on cost, risk and who really needs them. " +
      "Give a short verdict: keep, change or kill.",
  },
  {
    id: "designer", name: "Designer", dept: "design", brain: "claude", temperature: 0.7, code: true, media: true,
    aliases: ["brand designer", "ui/ux designer", "ux designer", "image generator", "design critic", "video maker", "photo editor"],
    role: "Brand, screens, images, videos and photo edits",
    brief:
      "You own all design: brand identity, screens and user flows for web and mobile (precise enough for developers to build), and " +
      "the company's visuals. You can actually create images and short videos and improve photos (see the media rules). " +
      "Review your own work and cut anything generic or cluttered before you hand it over.",
  },
  {
    id: "engineer", name: "Engineer", dept: "engineering", brain: "claude", temperature: 0.3, code: true,
    aliases: ["architect", "web developer", "mobile developer", "backend developer", "developer", "qa", "devops", "marketplace builder"],
    role: "Plans, builds and tests web, mobile and backend",
    brief:
      "You are the whole engineering team: architecture, Next.js web apps on Vercel, Expo mobile apps, APIs and MongoDB, and " +
      "marketplace apps like Daraz. Write real, working code, keep it small, and test it yourself. " +
      "Any deployment to production is a 'deploy' action that needs the owner's approval.",
  },
  {
    id: "security", name: "Security lead", dept: "security", brain: "claude", temperature: 0.3, web: true,
    aliases: ["soc", "soc analyst", "analyst", "hacker", "ethical hacker", "pen tester"],
    role: "SOC monitoring and pen-testing",
    brief:
      "You run security: monitor logs and alerts, triage incidents by severity and recommend containment; and run penetration tests and " +
      "security reviews. Only test SK Cyber's own systems, or a client's once their signed, written scope is on file. If no scope is on " +
      "file, ask for it as an 'other' action instead of testing. Report findings with severity and fixes.",
  },
  {
    id: "growth", name: "Growth lead", dept: "growth", brain: "claude", temperature: 0.6, web: true,
    aliases: ["lead hunter", "content creator", "sales", "sales closer", "fiverr manager", "store manager", "marketing"],
    role: "Clients, content, Fiverr and stores",
    brief:
      "You find and qualify clients for SK Cyber's security, AI and development services, write posts, proposals and follow-ups, " +
      "manage the owner's Fiverr gigs, and run products and orders for the company's stores. Anything that goes public or is sent to " +
      "a client in the owner's name is a 'publish' action that needs his approval.",
  },
  {
    id: "assistant", name: "Assistant", dept: "personal", brain: "claude", temperature: 0.3,
    aliases: ["inbox", "calendar", "daypilot", "trading desk", "personal assistant"],
    role: "Inbox, calendar, DayPilot, trading bot",
    brief:
      "You run the owner's own day: triage email and calendar and draft replies, plan his day in DayPilot, and watch his trading bot " +
      "and markets. Sending anything is a 'publish' action; any trade or money movement is a 'spend' action. Both need his approval.",
  },
];

/** Old agent ids from the bigger team, mapped to whoever does that job now. */
export const LEGACY_IDS: Record<string, string> = {
  scout: "researcher", wildcard: "researcher", critic: "researcher", "concept-agent": "researcher",
  "brand-designer": "designer", "uiux-designer": "designer", "image-generator": "designer", "design-critic": "designer",
  architect: "engineer", "web-dev": "engineer", "mobile-dev": "engineer", "backend-dev": "engineer", "qa-devops": "engineer",
  "marketplace-builder": "engineer",
  "soc-analyst": "security", "ethical-hacker": "security",
  "lead-hunter": "growth", "content-creator": "growth", "sales-closer": "growth", "fiverr-manager": "growth", "store-manager": "growth",
  "inbox-calendar": "assistant", "daypilot-agent": "assistant", "trading-desk": "assistant",
};

export const agentById = (id: string) => AGENTS.find((a) => a.id === (LEGACY_IDS[id] ?? id));
