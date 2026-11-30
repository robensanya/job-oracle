const deck = require('../deck.js');
const { spreads, systemPrompt } = require('../readings.js');
const cardNames = new Set(deck.map(card => card.name));

module.exports = async function reading(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const origin = req.headers.origin;
  const allowed = new Set(['https://robensanya.github.io','https://job-oracle-omega.vercel.app','https://job-oracle-alexxgulyaev-3166.vercel.app']);
  res.setHeader('Vary', 'Origin');
  if (origin && !allowed.has(origin) && origin !== 'https://' + req.headers.host) return res.status(403).end();
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).end();
  if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
  const { spread, question, cards } = req.body || {};
  const layout = spreads.find(item => item.name === spread);
  if (!layout || typeof question !== 'string' || question.length > 1000 ||
      !Array.isArray(cards) || cards.length !== layout.roles.length ||
      new Set(cards).size !== cards.length || !cards.every(name => cardNames.has(name))) {
    return res.status(400).json({error:'invalid_spread'});
  }
  if (!process.env.OPENROUTER_API_KEY && !process.env.GEMINI_API_KEY) return res.status(503).json({error:'not_configured'});
  const data = {spread, theme:layout.hint, question, positions:cards.map((card,i) => ({position:layout.roles[i],card}))};
  if (process.env.OPENROUTER_API_KEY) {
    try {
      const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+process.env.OPENROUTER_API_KEY},
        body:JSON.stringify({model:'openrouter/free',messages:[{role:'system',content:systemPrompt},{role:'user',content:JSON.stringify(data)}],max_tokens:1600}),
        signal:AbortSignal.timeout(22000)
      });
      if (upstream.ok) {
        const choice=(await upstream.json()).choices?.[0];
        const text=typeof choice?.message?.content==='string'?choice.message.content.trim():'';
        if(text && choice.finish_reason==='stop') return res.status(200).json({text});
      }
    } catch { /* Fall back without exposing credentials or upstream details. */ }
  }
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({error:'provider_unavailable'});
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent', {
      method:'POST',
      headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
      body:JSON.stringify({systemInstruction:{parts:[{text:systemPrompt}]}, contents:[{role:'user',parts:[{text:JSON.stringify(data)}]}], generationConfig:{maxOutputTokens:1600}}),
      signal:AbortSignal.timeout(32000)
    });
    if (!upstream.ok) return res.status(upstream.status === 429 ? 429 : 502).json({error:'provider_unavailable'});
    const candidate = (await upstream.json()).candidates?.[0];
    const text = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('').trim();
    if (!text || candidate.finishReason !== 'STOP') return res.status(502).json({error:'incomplete'});
    return res.status(200).json({text});
  } catch {
    return res.status(502).json({error:'provider_unavailable'});
  }
};
