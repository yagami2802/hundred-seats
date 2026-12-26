// Vercel serverless function. Keeps your API key off the page.
// The prompts are built here, so visitors can't use your key for anything else.
import { buildPrompt } from '../prompts.js';

const seen = new Map(); // best-effort limit per server instance; also set a spend limit in the Claude Console
function tooMany(ip) {
  const now = Date.now(), list = (seen.get(ip) || []).filter(t => now - t < 60000);
  list.push(now); seen.set(ip, list);
  if (seen.size > 5000) seen.clear();
  return list.length > 8;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: 'Claude is not set up on this site' });
  if (tooMany(String(req.headers['x-forwarded-for'] || '').split(',')[0])) return res.status(429).json({ error: 'Too many requests. Wait a minute.' });
  let prompt;
  try { prompt = buildPrompt(req.body?.task, req.body?.data || {}); }
  catch { return res.status(400).json({ error: 'Bad request' }); }
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-6', max_tokens: 2000, messages: [{ role: 'user', content: prompt }] })
    });
    if (!r.ok) { console.error('Claude API', r.status, await r.text()); return res.status(502).json({ error: 'Claude could not answer' }); }
    const body = await r.json();
    return res.status(200).json({ text: body.content.filter(b => b.type === 'text').map(b => b.text).join('') });
  } catch (e) { console.error(e); return res.status(502).json({ error: 'Claude could not answer' }); }
}
