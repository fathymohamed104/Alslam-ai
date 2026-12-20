// Cloudflare Worker: وسيط بين الموقع وGemini. المفتاح بيتخزن كـ Secret اسمه GEMINI_KEY
const MODEL = "gemini-2.5-flash"; // غيّره لو في موديل تاني متاح عندك

function cors(origin) {
  const ok = /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin || "");
  return {
    "Access-Control-Allow-Origin": ok ? origin : "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const h = { ...cors(origin), "Content-Type": "application/json" };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (req.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers: h });
    if (h["Access-Control-Allow-Origin"] === "null")
      return new Response(JSON.stringify({ error: "origin not allowed" }), { status: 403, headers: h });

    let body;
    try { body = await req.json(); } catch { return new Response(JSON.stringify({ error: "bad json" }), { status: 400, headers: h }); }
    const text = String(body.text || "").slice(0, 4000);
    const sys = String(body.sys || "").slice(0, 4000);
    if (!text) return new Response(JSON.stringify({ error: "empty" }), { status: 400, headers: h });

    try {
      const r = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_KEY },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: sys }] },
            contents: [{ role: "user", parts: [{ text }] }],
            generationConfig: { maxOutputTokens: 500 },
          }),
        }
      );
      const d = await r.json();
      const parts = d?.candidates?.[0]?.content?.parts;
      if (parts?.length)
        return new Response(JSON.stringify({ text: parts.map((p) => p.text || "").join("") }), { headers: h });
      return new Response(JSON.stringify({ error: d?.error?.message || "no answer" }), { status: 502, headers: h });
    } catch (e) {
      return new Response(JSON.stringify({ error: "server error" }), { status: 500, headers: h });
    }
  },
};
