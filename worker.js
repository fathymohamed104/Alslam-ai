// Cloudflare Worker: وسيط بين الموقع وGemini. المفتاح بيتخزن كـ Secret اسمه GEMINI_KEY
const MODEL = "gemini-3.8-flash"; // موديلك الأصلي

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

    const base = "https://generativelanguage.googleapis.com/v1beta/";
    const hdr = { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_KEY };
    let e1 = "", e2 = "";
    try {
      const r = await fetch(base + "interactions", {
        method: "POST",
        headers: { ...hdr, "Api-Revision": "2026-05-20" },
        body: JSON.stringify({ model: MODEL, system_instruction: sys, input: text, generation_config: { max_output_tokens: 500 } }),
      });
      const d = await r.json();
      for (let i = (d.steps || []).length - 1; i >= 0; i--) {
        const c = d.steps[i] && d.steps[i].content;
        let t = "";
        if (c) for (const x of c) if (x && x.text) t += x.text;
        if (t) return new Response(JSON.stringify({ text: t }), { headers: h });
      }
      e1 = JSON.stringify(d).slice(0, 300);
    } catch (e) { e1 = String(e); }
    try {
      const r = await fetch(base + "models/" + MODEL + ":generateContent", {
        method: "POST",
        headers: hdr,
        body: JSON.stringify({ system_instruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text }] }], generationConfig: { maxOutputTokens: 500 } }),
      });
      const d = await r.json();
      const parts = d && d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts;
      if (parts && parts.length) return new Response(JSON.stringify({ text: parts.map((p) => p.text || "").join("") }), { headers: h });
      e2 = JSON.stringify(d).slice(0, 300);
    } catch (e) { e2 = String(e); }
    return new Response(JSON.stringify({ error: "interactions: " + e1 + " || generate: " + e2 }), { status: 502, headers: h });
  },
};
