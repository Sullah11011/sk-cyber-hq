// Form options shared by the website (browser) and the server. No server-only imports here.
export const NEEDS = {
  "ai-agents": "An AI agent or chatbot",
  "web-chatbots": "A website with an AI chatbot",
  automation: "Business automation",
  "ml-apps": "A machine learning or vision app",
  apps: "A web or mobile app",
  vpn: "A private VPN",
  games: "A game",
  training: "Training or a course",
  other: "Something else",
} as const;
export type Need = keyof typeof NEEDS;

export const BUDGETS = {
  "": "Not sure yet",
  small: "Under $500",
  medium: "$500 to $2,000",
  large: "$2,000 to $10,000",
  xl: "Over $10,000",
} as const;
