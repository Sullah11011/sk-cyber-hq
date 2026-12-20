import { complete, AllBrainsBusyError } from "@/lib/llm";
import { kick } from "@/lib/kick";
import { siteContent } from "@/lib/site";
import { allowChat, recordUsage, saveChatLead, splitLead, systemPrompt, tidy, visitorKey } from "@/lib/site-chat";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUSY = "I'm getting a lot of questions right now. Please try again in a minute, or use the contact page and Saad will reply by email.";

// Public: the website's chat assistant. Body: { messages: [{ role: "user" | "assistant", content }] }.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { messages?: unknown } | null;
  const turns = tidy(body?.messages);
  if (!turns.length || turns[turns.length - 1].role !== "user") {
    return Response.json({ error: "Type a question first." }, { status: 400 });
  }
  try {
    const gate = await allowChat(visitorKey(req));
    if (gate === "visitor") return Response.json({ reply: "You've sent a lot of messages in the last hour. Please use the contact page and Saad will reply by email." }, { status: 429 });
    if (gate !== "ok") return Response.json({ reply: "The assistant is resting for today. Please use the contact page or email sullah11011@gmail.com, and Saad will reply." }, { status: 429 });

    const content = await siteContent();
    const answer = await complete({
      brain: "gemini",
      system: systemPrompt(content),
      messages: turns,
      temperature: 0.4,
      maxTokens: 450,
      deadline: Date.now() + 40_000,
      onUsage: (u) => recordUsage(u.input, u.output),
    });
    const { reply, lead } = splitLead(answer);
    let saved = false;
    if (lead) {
      saved = await saveChatLead(lead, req, turns).catch(() => false);
      if (saved) kick("work");
    }
    return Response.json({ reply: reply || "Could you say a little more about what you need?", lead: saved });
  } catch (err) {
    if (err instanceof AllBrainsBusyError) return Response.json({ reply: BUSY }, { status: 503 });
    console.error("site chat failed", (err as Error).message);
    return Response.json({ reply: BUSY }, { status: 503 });
  }
}
