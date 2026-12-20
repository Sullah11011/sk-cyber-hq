"use client";
import { useEffect, useRef, useState } from "react";

type Turn = { role: "user" | "assistant"; content: string };

const HELLO: Turn = {
  role: "assistant",
  content: "Hi! I'm the SK Cyber assistant. Ask me about our services, courses or past work, or tell me what you'd like built.",
};
const IDEAS = ["What do you build?", "Can you add a chatbot to my website?", "Which courses do you teach?"];
const KEY = "skc-chat";

function load(): Turn[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Turn[]) : null;
    return Array.isArray(v) && v.length ? v.slice(-20) : [HELLO];
  } catch {
    return [HELLO];
  }
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([HELLO]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setTurns(load()), []);
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-20)));
    } catch {
      /* private mode: keep it in memory only */
    }
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, open]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  async function send(q: string) {
    const question = q.trim().slice(0, 800);
    if (!question || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: question }];
    setTurns(next);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/site-chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.filter((t) => t !== HELLO).slice(-10) }),
      });
      const out = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      setTurns([...next, { role: "assistant", content: out.reply || out.error || "Sorry, I couldn't answer that. Please try again." }]);
    } catch {
      setTurns([...next, { role: "assistant", content: "I couldn't connect. Check your internet and try again, or use the contact page." }]);
    }
    setBusy(false);
  }

  return (
    <div className="chat">
      {open && (
        <section className="chat-panel" role="dialog" aria-label="Chat with the SK Cyber assistant">
          <header className="chat-head">
            <div>
              <b>SK Cyber assistant</b>
              <span>AI · answers about our services and courses</span>
            </div>
            <button type="button" className="chat-x" onClick={() => setOpen(false)} aria-label="Close chat">×</button>
          </header>
          <div className="chat-list" ref={list} aria-live="polite">
            {turns.map((t, i) => (
              <p key={i} className={t.role === "user" ? "chat-me" : "chat-bot"}>{t.content}</p>
            ))}
            {busy && <p className="chat-bot chat-typing" aria-label="The assistant is typing">…</p>}
            {turns.length === 1 && !busy && (
              <div className="chat-ideas">
                {IDEAS.map((q) => (
                  <button key={q} type="button" onClick={() => send(q)}>{q}</button>
                ))}
              </div>
            )}
          </div>
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <label className="sr" htmlFor="chat-q">Your question</label>
            <input id="chat-q" ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={800} placeholder="Ask a question…" autoComplete="off" />
            <button className="btn btn-ink" type="submit" disabled={busy || !text.trim()}>Send</button>
          </form>
          <p className="chat-note">An AI assistant. It can make mistakes; Saad confirms every quote by email.</p>
        </section>
      )}
      <button type="button" className="chat-open" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "Close chat" : "Chat with us"}
      </button>
    </div>
  );
}
