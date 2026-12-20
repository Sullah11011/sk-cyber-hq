import type { Settings } from "./settings";

export type AgentInfo = { id: string; name: string; role: string; brain: string; openTasks: number };
export type Dept = { id: string; name: string; purpose: string; agents: AgentInfo[] };
export type Org = { company: string; pendingApprovals: number; departments: Dept[] };
export type MediaItem = { token: string; url: string; kind: "photo" | "image" | "video"; mime: string; caption?: string };
export type ChatLine = {
  role: "user" | "assistant"; text: string; work?: string | null; codeUrl?: string | null; media?: MediaItem[]; localPhotos?: string[];
};
export type ChatReply = {
  say: string; work: string | null; tasksCreated: number; approvalsCreated: number;
  code: { branch: string; url: string; written: number } | null;
  media?: MediaItem[]; notes?: string[]; videosQueued?: number;
};
export type Health = { ok: boolean; configured: Record<string, boolean> };
export type Turn = { speaker: string; text: string; at: string };
export type Meeting = {
  _id: string; topic: string; participants: string[]; status: "open" | "ended";
  turns: Turn[]; minutes?: string; createdAt: string;
};
export type Approval = {
  _id: string; kind: "spend" | "deploy" | "publish" | "email"; title: string; details: string;
  amountPKR?: number; requestedBy: string; status: string; createdAt: string;
};
export type Goal = { _id: string; text: string; status: "active" | "done" };
export type OwnerMessage = { _id: string; agent: string; text: string; heard: boolean; createdAt: string };
export type Activity = { _id: string; agent: string; text: string; createdAt: string };

export function api(s: Settings) {
  async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
    if (!s.serverUrl || !s.token) throw new Error("Add your server URL and owner token in Settings.");
    const res = await fetch(s.serverUrl.replace(/\/$/, "") + path, {
      method: init?.method ?? (init?.body ? "POST" : "GET"),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${s.token}`,
        // So the bots know who they're talking to and call them by name (encoded: names may be in Urdu).
        ...(s.name ? { "x-user-name": encodeURIComponent(s.name) } : {}),
        ...(s.gender ? { "x-user-gender": s.gender } : {}),
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as { error?: string }).error || `Server error ${res.status}`);
    return data as T;
  }
  return {
    // Health answers 503 while something is missing, and still says what, so read it either way.
    health: async (): Promise<Health> => {
      const res = await fetch(s.serverUrl.replace(/\/$/, "") + "/api/health");
      return (await res.json()) as Health;
    },
    setupTelegram: () => call<{ ok: boolean; description?: string }>("/api/telegram/setup", { method: "POST" }),
    org: () => call<Org>("/api/org"),
    inbox: () => call<OwnerMessage[]>("/api/inbox"),
    markHeard: (ids: string[]) => call<{ marked: number }>("/api/inbox", { body: { ids } }),
    feed: () => call<Activity[]>("/api/feed"),
    goals: () => call<Goal[]>("/api/goals"),
    addGoal: (text: string) => call<{ id: string }>("/api/goals", { body: { text } }),
    finishGoal: (id: string) => call("/api/goals", { method: "PATCH", body: { id, status: "done" } }),
    runNow: () => call<{ report: string[] }>("/api/cron/tick", { method: "POST" }),
    chatHistory: (agentId: string) => call<ChatLine[]>(`/api/chat?agentId=${encodeURIComponent(agentId)}`),
    chat: (agentId: string, message: string, photos: string[] = []) => call<ChatReply>("/api/chat", { body: { agentId, message, photos } }),
    uploadPhoto: (base64: string, mime = "image/jpeg") => call<MediaItem>("/api/media", { body: { data: base64, mime } }),
    /** Media links from the server are relative; this makes them full addresses for images, videos and sharing. */
    mediaUrl: (url: string) => (/^https?:/.test(url) ? url : s.serverUrl.replace(/\/$/, "") + url),
    meetings: () => call<Meeting[]>("/api/meetings"),
    meeting: (id: string) => call<Meeting>(`/api/meetings/${id}`),
    startMeeting: (topic: string, agentIds: string[]) => call<Meeting>("/api/meetings", { body: { topic, agentIds } }),
    speakInMeeting: (id: string, text: string) => call<Meeting>(`/api/meetings/${id}`, { body: { text } }),
    endMeeting: (id: string) => call<{ say: string; minutes: string }>(`/api/meetings/${id}/end`, { method: "POST" }),
    approvals: () => call<Approval[]>("/api/approvals"),
    vpn: () => call<VpnStatus>("/api/vpn"),
    decide: (id: string, decision: "approve" | "reject", note?: string) =>
      call<Approval>(`/api/approvals/${id}`, { body: { decision, note } }),
  };
}
export type Api = ReturnType<typeof api>;

export type VpnDevice = {
  name: string;
  os: string;
  online: boolean;
  lastSeen: string | null;
  address: string | null;
  exitNode: "approved" | "waiting" | "no";
};
export type VpnStatus = { configured: boolean; server: VpnDevice | null; devices: VpnDevice[]; error?: string };
