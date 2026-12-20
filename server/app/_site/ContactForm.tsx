"use client";
import { useState } from "react";
import { BUDGETS, NEEDS, type Need } from "@/lib/site-options";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string; field?: string | null };

export default function ContactForm({ need = "ai-agents" }: { need?: Need }) {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setState({ kind: "sending" });
    try {
      const res = await fetch("/api/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
      const out = await res.json().catch(() => ({}));
      if (res.ok) {
        form.reset();
        setState({ kind: "sent" });
      } else {
        setState({ kind: "error", message: out.error || "Your message couldn't be sent. Please try again.", field: out.field });
      }
    } catch {
      setState({ kind: "error", message: "Your message couldn't be sent. Check your connection and try again." });
    }
  }

  const bad = (f: string) => (state.kind === "error" && state.field === f ? true : undefined);

  if (state.kind === "sent") {
    return (
      <div className="form" role="status">
        <p className="alert alert-ok">Message sent. Saad will reply to the email address you gave.</p>
        <button className="btn btn-ink" type="button" onClick={() => setState({ kind: "idle" })}>Send another message</button>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={send} noValidate>
      <div className="row2">
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" name="name" autoComplete="name" required minLength={2} maxLength={80} aria-invalid={bad("name")} />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required maxLength={120} aria-invalid={bad("email")} />
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label htmlFor="need">What do you need?</label>
          <select id="need" name="need" defaultValue={need}>
            {Object.entries(NEEDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="budget">Budget</label>
          <select id="budget" name="budget" defaultValue="">
            {Object.entries(BUDGETS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="message">Tell us about it</label>
        <textarea id="message" name="message" required minLength={10} maxLength={3000} aria-invalid={bad("message")}
          placeholder="What should it do, who will use it, and is there a date you're aiming for?" />
      </div>
      <div className="hp" aria-hidden="true">
        <label htmlFor="website">Leave this empty</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {state.kind === "error" && <p className="alert alert-err" role="alert">{state.message}</p>}
      <div>
        <button className="btn btn-ink" type="submit" disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Sending…" : "Send message"}
        </button>
      </div>
      <p className="note">We use your details only to reply to you.</p>
    </form>
  );
}
