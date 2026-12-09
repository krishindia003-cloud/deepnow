const hits = new Map();
const SYSTEM = "You are DeepNow, a smart, fast and friendly AI assistant. Be clear and concise. Reply in plain text without markdown.";

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // simple limit: 30 messages per hour per visitor (resets when the server restarts)
  const ip = context.ip || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  if (recent.length >= 30) return json({ error: "You’ve reached the hourly limit. Try again later." }, 429);
  recent.push(now);
  hits.set(ip, recent);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return json({ error: "Bad request" }, 400);
  }

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ model: "claude-haiku-5-5", max_tokens: 1000, system: SYSTEM, messages }),
  });

  if (!r.ok) return json({ error: "DeepNow is busy. Try again in a moment." }, 502);
  const data = await r.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return json({ text });
};

export const config = { path: "/api/chat" };
