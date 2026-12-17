// One small adapter per AI provider. Every adapter can:
//   listModels(apiKey)                      -> [{ id, label }]   (also used to check a key)
//   chat(apiKey, model, req, deadline)      -> { text, finish }
// and every failure is turned into the same small set of error codes, so the
// rest of the app never has to know which provider it is talking to.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { httpError } from './http.js';

export const PROVIDERS = {
  gemini: { label: 'Google Gemini', keyUrl: 'https://aistudio.google.com/apikey', hintPrefix: 'AIza… or AQ.…', fallbackModel: 'gemini-2.5-flash' },
  openai: { label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', hintPrefix: 'sk-…', fallbackModel: 'gpt-4o-mini' },
  groq: { label: 'Groq', keyUrl: 'https://console.groq.com/keys', hintPrefix: 'gsk_…', fallbackModel: 'llama-3.3-70b-versatile' },
  custom: { label: 'Other (OpenAI-compatible)', keyUrl: '', hintPrefix: 'any key', fallbackModel: '' },
  anthropic: { label: 'Anthropic Claude', keyUrl: 'https://console.anthropic.com/settings/keys', hintPrefix: 'sk-ant-…', fallbackModel: 'claude-haiku-4-5' },
};
export const PROVIDER_IDS = Object.keys(PROVIDERS);

// Errors that mean "this key/model can't answer right now" — worth trying the user's next key.
export const RETRYABLE = new Set(['key-invalid', 'quota', 'no-credit', 'model-not-found', 'provider-timeout', 'provider-unreachable', 'provider-error', 'truncated', 'empty-answer']);

export function detectProvider(key) {
  const k = String(key || '').trim();
  if (/^gsk_/.test(k)) return 'groq';
  if (/^sk-ant-/.test(k)) return 'anthropic';
  if (/^sk-/.test(k)) return 'openai';
  if (/^(AIza|AQ\.)/.test(k)) return 'gemini';
  return null;
}

// Printable ASCII, no spaces, sensible length. The provider does the real check.
export function looksLikeKey(k) {
  return typeof k === 'string' && /^[\x21-\x7e]{20,400}$/.test(k.trim());
}

export function validModelId(m) {
  return typeof m === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:\/@-]{0,119}$/.test(m);
}

const name = (p) => PROVIDERS[p].label;

async function call(provider, url, init, deadline) {
  const remaining = deadline - Date.now();
  if (remaining < 2500) throw httpError(504, 'provider-timeout', { detail: `${name(provider)} took too long to answer. Try a shorter question.` });
  try {
    return await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(remaining) });
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw httpError(504, 'provider-timeout', { detail: `${name(provider)} took too long to answer. Try a shorter question.` });
    throw httpError(502, 'provider-unreachable', { detail: `Could not reach ${name(provider)}. Try again.` });
  }
}

async function errorInfo(r) {
  const text = await r.text().catch(() => '');
  let msg = '';
  let code = '';
  let type = '';
  try {
    const j = JSON.parse(text);
    const e = j.error || j;
    msg = String(e.message || '');
    code = String(e.code || e.status || '');
    type = String(e.type || '');
  } catch {}
  return { text, msg: msg.slice(0, 300), code, type };
}

// Maps an HTTP error from any provider to our shared codes. Messages never contain the key.
function mapError(provider, status, info, what = 'request') {
  const p = name(provider);
  const all = `${info.msg} ${info.code} ${info.type} ${info.text}`;
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|invalid[_ ]api[_ ]key|invalid x-api-key|authentication_error|incorrect api key/i.test(all)) {
    if (status === 403 && /permission|not allowed|does not have access|PERMISSION_DENIED/i.test(all) && !/API_KEY_INVALID|invalid/i.test(all)) {
      return httpError(403, 'key-invalid', { detail: `${p} says this key is not allowed to use that model.` });
    }
    return httpError(401, 'key-invalid', { detail: `${p} rejected this API key. Check it in Settings.` });
  }
  if (/credit balance is too low|insufficient_quota/i.test(all)) {
    return httpError(402, 'no-credit', { detail: `This ${p} key has no credit or quota left. Add billing or use another key.` });
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate_limit/i.test(all)) {
    return httpError(429, 'quota', { detail: `This ${p} key hit its rate limit. Wait a minute or switch keys.` });
  }
  if (status === 404 || /model_not_found|not_found_error|is not found|does not exist/i.test(all)) {
    return httpError(404, 'model-not-found', { detail: `That ${p} model is not available for this key.` });
  }
  if (status === 529 || status >= 500) {
    return httpError(502, 'provider-error', { detail: `${p} had a problem with this ${what}. Try again.` });
  }
  return httpError(400, 'provider-rejected', { detail: `${p}: ${info.msg || 'the request was rejected.'}` });
}

/* ------------------------------------------------------------------ Gemini */
const G = 'https://generativelanguage.googleapis.com/v1beta';
const gemini = {
  async listModels(apiKey, deadline) {
    const r = await call('gemini', `${G}/models?pageSize=1000`, { headers: { 'x-goog-api-key': apiKey } }, deadline);
    if (!r.ok) throw mapError('gemini', r.status, await errorInfo(r), 'key check');
    const j = await r.json().catch(() => ({}));
    return (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => ({ id: String(m.name || '').replace(/^models\//, ''), label: m.displayName || '' }))
      .filter((m) => /^gemini/.test(m.id) && !/embedding|tts|image|audio|live|native|robotics|computer-use|aqa/i.test(m.id));
  },
  async chat(apiKey, model, req, deadline) {
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: req.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 8192, responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA },
    };
    const r = await call('gemini', `${G}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }, deadline);
    if (!r.ok) throw mapError('gemini', r.status, await errorInfo(r));
    const data = await r.json();
    const cand = data.candidates && data.candidates[0];
    if (!cand) {
      const reason = data.promptFeedback && data.promptFeedback.blockReason;
      throw httpError(422, 'blocked', { detail: reason ? `Gemini declined this prompt (${reason}).` : 'Gemini returned no answer.' });
    }
    const text = ((cand.content && cand.content.parts) || []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    const finish = cand.finishReason === 'MAX_TOKENS' ? 'length' : cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT' ? 'blocked' : 'stop';
    return { text, finish };
  },
};
const GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    follow_ups: { type: 'ARRAY', items: { type: 'STRING' } },
    citations: { type: 'ARRAY', items: { type: 'OBJECT', properties: { page: { type: 'INTEGER' }, excerpt: { type: 'STRING' } }, required: ['page'] } },
  },
  required: ['reply'],
};

/* ------------------------------------------------------------------ OpenAI */
function makeOpenAICompat(prov, O, modelFilter) {
return {
  async listModels(apiKey, deadline) {
    const r = await call(prov, `${O}/models`, { headers: { Authorization: `Bearer ${apiKey}` } }, deadline);
    if (!r.ok) throw mapError(prov, r.status, await errorInfo(r), 'key check');
    const j = await r.json().catch(() => ({}));
    return (j.data || [])
      .map((m) => ({ id: String(m.id || ''), label: '' }))
      .filter(modelFilter);
  },
  async chat(apiKey, model, req, deadline) {
    const body = {
      model,
      messages: [{ role: 'system', content: req.system }, ...req.messages.map((m) => ({ role: m.role, content: m.content }))],
      max_completion_tokens: 6000,
      response_format: { type: 'json_object' },
    };
    // Reasoning models spend tokens thinking: keep effort low and leave room for the answer.
    if (/^(gpt-[5-9]|o\d)/.test(model)) { body.reasoning_effort = 'low'; body.max_completion_tokens = 16000; }
    // Older/newer models disagree on a couple of parameters; adapt once and retry.
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await call(prov, `${O}/chat/completions`, {
        method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }, deadline);
      if (r.ok) {
        const data = await r.json();
        const ch = data.choices && data.choices[0];
        if (!ch) throw httpError(502, 'provider-error', { detail: `${name(prov)} returned no answer.` });
        const text = typeof ch.message?.content === 'string' ? ch.message.content : '';
        if (!text && ch.message?.refusal) throw httpError(422, 'blocked', { detail: `${name(prov)} declined to answer this.` });
        return { text, finish: ch.finish_reason === 'length' ? 'length' : ch.finish_reason === 'content_filter' ? 'blocked' : 'stop' };
      }
      const info = await errorInfo(r);
      if (r.status === 400 && /response_format/i.test(info.text) && body.response_format) { delete body.response_format; continue; }
      if (r.status === 400 && /reasoning_effort/i.test(info.text) && body.reasoning_effort) { delete body.reasoning_effort; continue; }
      if (r.status === 400 && /max_completion_tokens/i.test(info.text) && body.max_completion_tokens) { body.max_tokens = Math.min(body.max_completion_tokens, 6000); delete body.max_completion_tokens; continue; }
      throw mapError(prov, r.status, info);
    }
    throw httpError(400, 'provider-rejected', { detail: `${name(prov)} rejected the request for this model.` });
  },
};
}
const openai = makeOpenAICompat('openai', 'https://api.openai.com/v1', (m) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/audio|realtime|transcribe|tts|image|search|embedding|instruct|moderation|codex|computer|deep-research|dall-e|whisper|-pro\b/i.test(m.id));
const groq = makeOpenAICompat('groq', 'https://api.groq.com/openai/v1', (m) => m.id && !/whisper|tts|guard|distil-whisper|embed|orpheus|playai|safeguard|compound/i.test(m.id));


/* -------------------------------------------------- custom (OpenAI-compatible) */
// The user types the base URL, so it must never be allowed to reach our own network.
function privateIp(ip) {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || a >= 224;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === '::' || x === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return privateIp(mapped[1]);
    return /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x);
  }
  return true;
}

// Returns the cleaned base URL (https only, no path tricks) or throws a friendly 400.
export function cleanBaseUrl(raw) {
  const bad = (detail) => httpError(400, 'bad-base-url', { detail });
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw bad('Enter the full address, like https://api.mistral.ai/v1'); }
  if (u.protocol !== 'https:') throw bad('The address must start with https://');
  if (u.username || u.password) throw bad('Do not put a username or password in the address.');
  if (u.port && u.port !== '443') throw bad('Only the normal https port is allowed.');
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host === 'localhost' || /\.(local|localhost|internal|lan|home|corp)$/.test(host) || isIP(host.replace(/^\[|\]$/g, ''))) {
    throw bad('Use the provider’s public web address (not localhost or an IP address).');
  }
  let path = u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/, '');
  if (!/^[A-Za-z0-9\/._~-]*$/.test(path)) throw bad('That address has characters that are not allowed.');
  return `https://${host}${path}`;
}

// Tests swap the resolver so no real network is needed.
export const _net = { lookup };

async function assertPublicHost(base) {
  const host = new URL(base).hostname;
  let addrs;
  try { addrs = await _net.lookup(host, { all: true }); } catch { throw httpError(400, 'bad-base-url', { detail: 'Could not find that address. Check the spelling.' }); }
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw httpError(400, 'bad-base-url', { detail: 'That address points to a private network, so it is not allowed.' });
}

const customAdapter = {
  async listModels(apiKey, deadline, row) {
    const base = cleanBaseUrl(row && row.base_url);
    await assertPublicHost(base);
    return makeOpenAICompat('custom', base, (m) => m.id && !/embed|whisper|tts|moderation|rerank|dall-e|image/i.test(m.id)).listModels(apiKey, deadline);
  },
  async chat(apiKey, model, req, deadline, row) {
    const base = cleanBaseUrl(row && row.base_url);
    await assertPublicHost(base);
    return makeOpenAICompat('custom', base, () => true).chat(apiKey, model, req, deadline);
  },
};

/* --------------------------------------------------------------- Anthropic */
const A = 'https://api.anthropic.com/v1';
const aHeaders = (apiKey) => ({ 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' });
const anthropic = {
  async listModels(apiKey, deadline) {
    const r = await call('anthropic', `${A}/models?limit=100`, { headers: aHeaders(apiKey) }, deadline);
    if (!r.ok) throw mapError('anthropic', r.status, await errorInfo(r), 'key check');
    const j = await r.json().catch(() => ({}));
    return (j.data || []).map((m) => ({ id: String(m.id || ''), label: m.display_name || '' })).filter((m) => /^claude/.test(m.id));
  },
  async chat(apiKey, model, req, deadline) {
    const body = { model, max_tokens: 4096, system: req.system, messages: req.messages.map((m) => ({ role: m.role, content: m.content })) };
    const r = await call('anthropic', `${A}/messages`, { method: 'POST', headers: aHeaders(apiKey), body: JSON.stringify(body) }, deadline);
    if (!r.ok) throw mapError('anthropic', r.status, await errorInfo(r));
    const data = await r.json();
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!text && data.stop_reason === 'refusal') throw httpError(422, 'blocked', { detail: 'Claude declined to answer this.' });
    return { text, finish: data.stop_reason === 'max_tokens' ? 'length' : data.stop_reason === 'refusal' ? 'blocked' : 'stop' };
  },
};

export const ADAPTERS = { gemini, openai, groq, custom: customAdapter, anthropic };

/* ------------------------------------------------- default model choice */
const ver = (id) => { const m = /(\d+(?:\.\d+)?)/.exec(id); return m ? parseFloat(m[1]) : 0; };
const newest = (list) => list.slice().sort((a, b) => ver(b.id) - ver(a.id) || a.id.length - b.id.length)[0];
const stable = (m) => !/preview|exp|latest|\d{4}-\d{2}-\d{2}|\d{8}/.test(m.id);

// Picks a fast, low-cost model that the key can actually use.
export function pickDefaultModel(provider, models) {
  const list = (models || []).filter((m) => m && m.id);
  if (!list.length) return PROVIDERS[provider].fallbackModel;
  let pick;
  if (provider === 'gemini') {
    pick = newest(list.filter((m) => /^gemini-[\d.]+-flash$/.test(m.id) && stable(m)))
      || list.find((m) => m.id === 'gemini-flash-latest')
      || newest(list.filter((m) => /flash/.test(m.id) && !/lite/.test(m.id)));
  } else if (provider === 'openai') {
    // Prefer fast non-reasoning minis; otherwise the newest mini (sent with low reasoning effort).
    pick = list.find((m) => m.id === 'gpt-4.1-mini') || list.find((m) => m.id === 'gpt-4o-mini')
      || newest(list.filter((m) => /^gpt-[\d.]+-mini$/.test(m.id)))
      || newest(list.filter((m) => /^gpt-[\d.]+$/.test(m.id)));
  } else if (provider === 'custom') {
    pick = list[0];
  } else if (provider === 'groq') {
    pick = list.find((m) => m.id === 'llama-3.3-70b-versatile') || list.find((m) => m.id === 'llama-3.1-8b-instant') || list.find((m) => /llama/.test(m.id));
  } else {
    // Anthropic lists newest first.
    pick = list.find((m) => /haiku/.test(m.id)) || list.find((m) => /sonnet/.test(m.id));
  }
  return (pick || list[0]).id;
}

// Turns any chat history into strictly alternating user/assistant turns that start
// and end with the user — the shape all three providers accept.
export function normalizeMessages(raw, { maxMsgs = 20, maxChars = 6000 } = {}) {
  if (!Array.isArray(raw) || !raw.length) throw httpError(400, 'no-messages');
  const msgs = raw
    .slice(-maxMsgs)
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content.slice(0, maxChars) }));
  const merged = [];
  for (const m of msgs) {
    if (!merged.length && m.role === 'assistant') continue;
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content += '\n\n' + m.content;
    else merged.push({ ...m });
  }
  if (!merged.length || merged[merged.length - 1].role !== 'user') throw httpError(400, 'last-message-must-be-user');
  return merged;
}

// Models are asked for JSON; this tolerates code fences or stray prose around it.
export function parseJsonLoose(text) {
  if (!text) return null;
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(cleaned); } catch {}
  const s = cleaned.indexOf('{');
  const e = cleaned.lastIndexOf('}');
  if (s !== -1 && e > s) {
    try { return JSON.parse(cleaned.slice(s, e + 1)); } catch {}
  }
  return null;
}
