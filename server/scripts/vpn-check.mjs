// Asks the local server (port 3100) for the VPN status, as the app does. Prints no secrets.
const r = await fetch("http://localhost:3100/api/vpn", { headers: { authorization: `Bearer ${process.env.OWNER_TOKEN}` } });
const j = await r.json();
console.log("status:", r.status, "| configured:", j.configured, "| server:", j.server ? `${j.server.name} online=${j.server.online} exitNode=${j.server.exitNode}` : null, "| devices:", (j.devices || []).map((d) => `${d.name}(${d.online ? "on" : "off"})`).join(", "), j.error ? `| error: ${j.error}` : "");
const h = await (await fetch("http://localhost:3100/api/health")).json();
console.log("health vpn:", h.configured.vpn, "| engine:", h.configured.agentEngine, "| rag:", h.configured.rag);
const noAuth = await fetch("http://localhost:3100/api/vpn");
console.log("without the owner token:", noAuth.status);
