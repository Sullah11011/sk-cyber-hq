# SK Cyber HQ

**Designed and built by [Saad Ullah](https://www.linkedin.com/in/saadullah-/), founder of [SK Cyber Technology](https://sk-cyber-hq.vercel.app), Lahore, Pakistan.**

SK Cyber HQ is a software company run by a team of AI agents. One codebase runs three connected products:

| | Live | What it is |
|---|---|---|
| **Company website** | [sk-cyber-hq.vercel.app](https://sk-cyber-hq.vercel.app) | Services, portfolio, academy, contact form and a live AI chat assistant for visitors |
| **Owner app (laptop)** | [sk-cyber-hq.vercel.app/app](https://sk-cyber-hq.vercel.app/app) | The same app as the phone, in the browser (owner sign-in) |
| **Owner app (phone)** | Android build via Expo EAS | Talk to the agents by voice, hold meetings, approve work, VPN status |

The website, the apps, the Telegram bot and the AI agents all share one server and one MongoDB database, so everything stays in sync: an enquiry on the website becomes a task for the Growth agent, shows up in the app and pings the owner on Telegram.

## What it does

- **Seven AI agents**: Chief, Researcher, Designer, Engineer, Security lead, Growth lead and Assistant. They plan, research, design and build, inside a daily token budget.
- **Free AI brains, chained**: Gemini first, then Groq, with automatic fallback and rate-limit handling, so the company runs on free tiers.
- **LangGraph + RAG**: agents run as a LangGraph workflow over a knowledge base of the company's own services and work.
- **Owner approves only what matters**: spending, going live and publishing come to the app and to Telegram with Approve/Reject buttons.
- **Website chat assistant**: visitors can ask about services, courses and pricing, and leave an enquiry. It cannot command the agents.
- **Images and video** from free sources (Hugging Face Spaces, Pollinations), and photo understanding.
- **Private VPN**: a free Tailscale network with a spare Android phone as the exit node; the app shows whether the VPN server is online.
- **Voice-first phone app** in English and Urdu.

```
sk-cyber-hq/
├── server/   Next.js on Vercel + MongoDB: website, API, agents, memory, meetings, approvals, Telegram, VPN status
└── mobile/   Expo app (Android, iOS, web): HQ, Talk, Meet, Approve, VPN, Settings
```

**Stack:** Next.js, React, TypeScript, Expo / React Native, MongoDB Atlas, Vercel, LangChain / LangGraph, Gemini, Groq, Claude, Telegram Bot API, Tailscale.

## About the developer

Saad Ullah is an AI, cybersecurity and ethical hacking trainer and the founder of SK Cyber Technology. He builds AI agents, chatbots, business automation, web and mobile apps, private VPNs and games, and teaches AI and cybersecurity.

- Website: https://sk-cyber-hq.vercel.app
- GitHub: https://github.com/Sullah11011
- Hugging Face: https://huggingface.co/Saadullah11011
- LinkedIn: https://www.linkedin.com/in/saadullah-/
- Fiverr: https://www.fiverr.com/saadullah635
- Email: sullah11011@gmail.com

Want something like this for your business? [Start a project](https://sk-cyber-hq.vercel.app/contact).

> The setup notes below are from the first version (25 agents, Claude only). The current team and brains are described above.

## Tested

| Suite | What it proves | Result |
|---|---|---|
| `server: npm run test:unit` | Org structure, agent-reply parsing, who-was-addressed in meetings | 8/8 pass |
| `server: npm run test:e2e` | The **built production server** against a **real MongoDB 8**, with stand-ins for Claude, GitHub, Telegram and the webhook: a goal alone gets planned, worked, committed and sent for approval; Telegram refuses strangers and approves for the owner; signed webhook; named agents answer and only them; events; no task done twice under parallel runs; chat; daily cron | 11/11 pass, 3 runs in a row |
| `mobile: npm test` | Voice approve/reject parsing (English, Roman Urdu, Urdu), voice pitch | 4/4 pass |
| `mobile` | TypeScript strict; Android and iOS bundles compile | ✓ |

Not yet tested: real Claude/GPT/Gemini calls, a real phone's microphone, and Vercel
itself. Those need your keys and your phone.

## Go live: 4 steps

### 1. MongoDB Atlas (free)
cloud.mongodb.com → create a cluster → **Database Access**: add a user → **Network Access**: allow `0.0.0.0/0` → **Connect → Drivers**: copy the `mongodb+srv://` string.

### 2. Fill in `server/.env.local`
It's already there, with `OWNER_TOKEN`, `CRON_SECRET` and the webhook secrets **generated for you**. Add:
- `MONGODB_URI` (step 1)
- `ANTHROPIC_API_KEY` (console.anthropic.com)
- Optional: `GITHUB_TOKEN` + `GITHUB_REPO`, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_OWNER_CHAT_ID`, `ACTION_WEBHOOK_URL`, `OPENAI_API_KEY`, `GEMINI_API_KEY`

Keep this file private. It's in `.gitignore` and `.vercelignore`.

### 3. Deploy the server: one command
```bash
cd server
npm install
npm run deploy      # first time: Vercel opens your browser to log in
```
It creates the Vercel project, copies your settings, deploys, and prints a health check.
Then, if you use Telegram, tap **Settings → Connect Telegram approvals** in the app.

### 4. Install the phone app
Voice needs a development build; plain Expo Go won't do.
```bash
cd mobile
npm install
npx expo run:android                  # phone on USB debugging, or an emulator
# or in the cloud, no Android Studio:
npm i -g eas-cli && eas login && eas build --profile development --platform android
```
Open the app → **Settings** → your Vercel address + `OWNER_TOKEN` → **Save and connect**. It shows a checklist of what's set up.

## Wake agents from anywhere (n8n etc.)
```
POST https://<your-app>.vercel.app/api/events
Authorization: Bearer <OWNER_TOKEN>
{ "type": "lead", "summary": "Ali from XYZ wants a pen test" }
```
`email` → Inbox & calendar · `lead` → Lead hunter · `security_alert` → SOC analyst · `fiverr_order` → Fiverr manager · `order` → Store manager · `trade` → Trading desk · anything else → Chief

## Carrying out approved actions (n8n)
When you approve, HQ POSTs to `ACTION_WEBHOOK_URL`:
```json
{ "id": "...", "kind": "publish", "title": "...", "details": "...", "amountPKR": null, "requestedBy": "content-creator", "approvedAt": "..." }
```
with header `x-skcyber-signature: sha256=<HMAC-SHA256 of the body with ACTION_WEBHOOK_SECRET>`.
Check the signature in n8n, then switch on `kind`: post to LinkedIn, send the email, call a Vercel deploy hook…

## API (all need `Authorization: Bearer <OWNER_TOKEN>` except health and Telegram)
| | |
|---|---|
| `GET /api/health` | What's set up (no secrets) |
| `GET /api/org` | Departments, agents, open tasks, pending approvals |
| `GET/POST/PATCH /api/goals` | Your goals (adding one wakes the chief) |
| `GET/POST /api/chat` | Talk to one agent `{ agentId, message }` |
| `GET/POST /api/meetings` · `GET/POST /api/meetings/:id` · `POST /api/meetings/:id/end` | Meetings |
| `GET /api/approvals?status=pending\|all` · `POST /api/approvals/:id` | `{ decision: "approve" \| "reject", note? }` |
| `GET/POST /api/tasks` | See work, or hand a task to an agent |
| `GET /api/feed` | What the agents did |
| `POST /api/events` | Wake an agent |
| `GET/POST /api/cron/tick?mode=plan\|work` | One round (cron secret or owner token) |
| `POST /api/telegram/setup` | Point your bot at this server |
| `POST /api/telegram` | Telegram's webhook (checked by secret and owner chat id) |

## Security
- One owner token, stored in the phone's encrypted storage. Every route checks it in constant time.
- Telegram: the webhook secret is checked, and only your chat id can approve or give orders.
- The action webhook is HMAC-signed. Agents can't write outside their branch, into `..`, or into `.github/`.
- The ethical hacker tests only SK Cyber's systems, or a client's with signed, written scope on file.


## License

Copyright © 2026 Saad Ullah, SK Cyber Technologies (Pvt) Ltd. All rights reserved.
The code is public so you can read it and learn from it. To use it in your own product, contact sullah11011@gmail.com.
