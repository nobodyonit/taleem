// API tests — run with:  npm test
// No network: Supabase Auth, the database and the three AI providers are all faked here.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.SUPABASE_ANON_KEY = 'sb_publishable_test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.KEY_ENCRYPTION_SECRET = 'x'.repeat(40);

const { default: configHandler } = await import('../api/config.js');
const { default: keysHandler } = await import('../api/keys.js');
const { default: modelsHandler } = await import('../api/models.js');
const { default: chatHandler } = await import('../api/ai/chat.js');
const { encryptKey, decryptKey } = await import('../api/_lib/crypto.js');
const { pickDefaultModel, normalizeMessages, detectProvider, cleanBaseUrl, _net } = await import('../api/_lib/providers.js');
_net.lookup = async (host) => (host === 'evil.example.com' ? [{ address: '169.254.169.254', family: 4 }] : [{ address: '93.184.216.34', family: 4 }]);
const { resetRateLimits } = await import('../api/_lib/http.js');

const GEM = 'AIzaSyA_gemini_key_0123456789abcdefghijk';
const GEM2 = 'AQ.Ab8RN6I_newStyle_gemini_key-0123456789';
const OAI = 'sk-proj-openai_key_0123456789abcdefghijklmn';
const GRQ = 'gsk_groq_key_0123456789abcdefghijklmnopqrstu';
const ANT = 'sk-ant-api03-anthropic_key_0123456789abcdefg';
const USERS = {
  'token-a': { id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'a@x.com' },
  'token-b': { id: 'bbbbbbbb-0000-4000-8000-000000000002', email: 'b@x.com' },
};

let rows, calls, mode;
beforeEach(() => { rows = []; calls = []; mode = {}; resetRateLimits(); });

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// ---- tiny PostgREST fake for user_ai_keys
function rest(u, opts) {
  const sp = u.searchParams;
  const filters = [...sp.entries()].filter(([k]) => !['select', 'order'].includes(k)).map(([k, v]) => [k, v.replace(/^eq\./, '')]);
  const match = (r) => filters.every(([k, v]) => String(r[k]) === v);
  const method = opts.method || 'GET';
  if (method === 'GET') {
    let out = rows.filter(match);
    if (sp.get('order')) out = out.slice().sort((a, b) => (b.is_default - a.is_default) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    const cols = sp.get('select').split(',');
    return json(200, out.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null]))));
  }
  if (method === 'POST') {
    const row = JSON.parse(opts.body);
    if (row.is_default && rows.some((r) => r.user_id === row.user_id && r.is_default)) return json(409, { code: '23505', message: 'one default' });
    if (rows.some((r) => r.user_id === row.user_id && r.fingerprint === row.fingerprint)) return json(409, { code: '23505', message: 'fp' });
    rows.push({ last_used_at: null, last_error: null, ...row });
    return json(201);
  }
  if (method === 'PATCH') {
    const patch = JSON.parse(opts.body);
    const hit = rows.filter(match);
    if (patch.is_default && rows.some((r) => r.is_default && !hit.includes(r) && hit.some((h) => h.user_id === r.user_id))) return json(409, { code: '23505' });
    hit.forEach((r) => Object.assign(r, patch));
    return json(204);
  }
  if (method === 'DELETE') { rows = rows.filter((r) => !match(r)); return json(204); }
  return json(405, {});
}

// ---- fake providers. mode[key] = 'quota' | 'nocredit' | 'invalid' | 'down' | 'nojsonmode' | 'retired:<model>'
const keyMode = (k) => mode[k] || 'ok';
function answer(provider, model, lastUser) {
  return JSON.stringify({ reply: `${provider}/${model} answers: ${lastUser}`, follow_ups: ['a?', 'b?', 'c?', 'd?'], citations: [{ page: 2, excerpt: 'p2' }, { page: 99, excerpt: 'invented' }] });
}
const AI_OFF = new Set();
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  const h = opts.headers || {};
  if (u.host === 'fake.supabase.co' && u.pathname === '/auth/v1/user') {
    assert.equal(h.apikey, 'sb_publishable_test');
    const user = USERS[(h.Authorization || '').replace('Bearer ', '')];
    return user ? json(200, user) : json(401, { msg: 'bad jwt' });
  }
  if (u.host === 'fake.supabase.co' && u.pathname === '/rest/v1/rpc/student_ai_allowed') {
    assert.equal(h.apikey, 'sb_secret_test', 'the AI rule is checked with the server key');
    const b = JSON.parse(opts.body || '{}');
    return json(200, !AI_OFF.has(b.p_user));
  }
  if (u.host === 'fake.supabase.co' && u.pathname === '/rest/v1/user_ai_keys') {
    assert.equal(h.apikey, 'sb_secret_test', 'server uses the secret key');
    assert.equal(h.Authorization, undefined, 'non-JWT secret keys are not sent as Bearer');
    if ((opts.method || 'GET') !== 'POST') assert.match(u.search, /user_id=eq\./, 'every key query is filtered by user');
    return rest(u, opts);
  }
  if (u.host === 'generativelanguage.googleapis.com') {
    const key = h['x-goog-api-key'];
    const m = keyMode(key);
    if (m === 'invalid') return json(400, { error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } });
    if (u.pathname === '/v1beta/models') return json(200, { models: [
      { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3-flash', displayName: 'Gemini 3 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3-flash-preview', displayName: 'preview', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
    ] });
    const model = decodeURIComponent(u.pathname.split('/models/')[1].split(':')[0]);
    const body = JSON.parse(opts.body);
    calls.push({ provider: 'gemini', key, model, body });
    if (m === 'quota') return json(429, { error: { status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } });
    if (m === 'down') return json(503, { error: { status: 'UNAVAILABLE' } });
    if (m.startsWith('retired:') && model === m.slice(8)) return json(404, { error: { status: 'NOT_FOUND', message: `models/${model} is not found` } });
    if (m === 'cutoff') return json(200, { candidates: [{ content: { parts: [{ text: '{"reply":"half an ans' }] }, finishReason: 'MAX_TOKENS' }] });
    const last = body.contents.at(-1).parts[0].text;
    return json(200, { candidates: [{ content: { parts: [{ text: answer('gemini', model, last) }] }, finishReason: 'STOP' }] });
  }
  if (u.host === 'api.openai.com') {
    const key = (h.Authorization || '').replace('Bearer ', '');
    const m = keyMode(key);
    if (m === 'invalid') return json(401, { error: { message: 'Incorrect API key provided: sk-proj-****.', type: 'invalid_request_error', code: 'invalid_api_key' } });
    if (u.pathname === '/v1/models') return json(200, { data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-5-mini' }, { id: 'gpt-5' }, { id: 'gpt-4o-realtime-preview' }, { id: 'text-embedding-3-small' }, { id: 'whisper-1' }] });
    const body = JSON.parse(opts.body);
    calls.push({ provider: 'openai', key, model: body.model, body });
    if (m === 'nocredit') return json(429, { error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } });
    if (m === 'nojsonmode' && body.response_format) return json(400, { error: { message: "Invalid parameter: 'response_format' of type 'json_object' is not supported with this model.", param: 'response_format' } });
    if (m.startsWith('retired:') && body.model === m.slice(8)) return json(404, { error: { message: `The model \`${body.model}\` does not exist or you do not have access to it.`, code: 'model_not_found' } });
    const last = body.messages.at(-1).content;
    return json(200, { choices: [{ message: { role: 'assistant', content: m === 'nojsonmode' ? 'plain text answer, no json' : answer('openai', body.model, last) }, finish_reason: 'stop' }] });
  }
  if (u.host === 'api.mistral.ai') {
    const key = (h.Authorization || '').replace('Bearer ', '');
    assert.ok(u.pathname.startsWith('/v1/'));
    if (keyMode(key) === 'invalid') return json(401, { message: 'Unauthorized' });
    if (u.pathname === '/v1/models') return json(mode.__nomodels ? 404 : 200, mode.__nomodels ? { message: 'Not found' } : { data: [{ id: 'mistral-small-latest' }, { id: 'mistral-embed' }] });
    const body = JSON.parse(opts.body);
    calls.push({ provider: 'custom', key, model: body.model, body, url: String(url) });
    return json(200, { choices: [{ message: { role: 'assistant', content: answer('custom', body.model, body.messages.at(-1).content) }, finish_reason: 'stop' }] });
  }
  if (u.host === 'api.groq.com') {
    const key = (h.Authorization || '').replace('Bearer ', '');
    assert.ok(u.pathname.startsWith('/openai/v1/'));
    const m = keyMode(key);
    if (m === 'invalid') return json(401, { error: { message: 'Invalid API Key', type: 'invalid_request_error', code: 'invalid_api_key' } });
    if (u.pathname === '/openai/v1/models') return json(200, { data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'llama-3.1-8b-instant' }, { id: 'whisper-large-v3' }, { id: 'meta-llama/llama-guard-4-12b' }] });
    const body = JSON.parse(opts.body);
    calls.push({ provider: 'groq', key, model: body.model, body });
    const last = body.messages.at(-1).content;
    return json(200, { choices: [{ message: { role: 'assistant', content: answer('groq', body.model, last) }, finish_reason: 'stop' }] });
  }
  if (u.host === 'api.anthropic.com') {
    const key = h['x-api-key'];
    assert.equal(h['anthropic-version'], '2023-06-01');
    const m = keyMode(key);
    if (m === 'invalid') return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (u.pathname === '/v1/models') return json(200, { data: [{ id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' }, { id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5' }, { id: 'claude-haiku-4-5', display_name: 'Claude Haiku 4.5' }] });
    const body = JSON.parse(opts.body);
    calls.push({ provider: 'anthropic', key, model: body.model, body });
    if (m === 'nocredit') return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } });
    if (m === 'down') return json(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
    const last = body.messages.at(-1).content;
    return json(200, { content: [{ type: 'text', text: 'Here you go:\n```json\n' + answer('anthropic', body.model, last) + '\n```' }], stop_reason: 'end_turn' });
  }
  throw new Error('unexpected fetch ' + url);
};

async function call(handler, { method = 'GET', token, body, query, headers = {} } = {}) {
  const req = { method, url: '/test' + (query ? '?' + new URLSearchParams(query) : ''), query: query || {}, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body };
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.raw = s; } };
  await handler(req, res);
  return { status: res.statusCode, body: res.raw ? JSON.parse(res.raw) : null, headers: res.headers };
}
const addKey = (token, apiKey, extra = {}) => call(keysHandler, { method: 'POST', token, body: { apiKey, ...extra } });
const chat = (token, text, extra = {}) => call(chatHandler, { method: 'POST', token, body: { messages: [{ role: 'user', content: text }], level: 'Beginner', ...extra } });
const myRows = (token) => rows.filter((r) => r.user_id === USERS[token].id);

test('config returns only public values and the provider list', async () => {
  const r = await call(configHandler);
  assert.equal(r.status, 200);
  assert.equal(r.body.supabaseUrl, 'https://fake.supabase.co');
  assert.equal(r.body.supabaseAnonKey, 'sb_publishable_test');
  assert.deepEqual(Object.keys(r.body.providers), ['gemini', 'openai', 'groq', 'custom', 'anthropic']);
  assert.ok(!JSON.stringify(r.body).includes('sb_secret_test'));
  assert.ok(!JSON.stringify(r.body).includes('x'.repeat(40)));
});

test('config reports missing env vars', async () => {
  const keep = process.env.KEY_ENCRYPTION_SECRET; delete process.env.KEY_ENCRYPTION_SECRET;
  const r = await call(configHandler);
  process.env.KEY_ENCRYPTION_SECRET = keep;
  assert.equal(r.status, 503); assert.deepEqual(r.body.missing, ['KEY_ENCRYPTION_SECRET']);
});

test('every endpoint rejects missing or bad tokens', async () => {
  for (const [h, method] of [[keysHandler, 'GET'], [keysHandler, 'POST'], [modelsHandler, 'GET'], [chatHandler, 'POST']]) {
    assert.equal((await call(h, { method })).status, 401);
    assert.equal((await call(h, { method, token: 'nope' })).status, 401);
  }
});

test('adding a key checks it with the provider, stores only ciphertext, picks a working model', async () => {
  const r = await addKey('token-a', GEM);
  assert.equal(r.status, 201);
  assert.equal(r.body.key.provider, 'gemini');
  assert.equal(r.body.key.isDefault, true, 'first key becomes the default');
  assert.equal(r.body.key.defaultModel, 'gemini-3-flash', 'newest stable flash model the key can use');
  assert.equal(r.body.key.hint, '••••hijk');
  assert.ok(r.body.models.some((m) => m.id === 'gemini-2.5-flash'));
  assert.ok(!r.body.models.some((m) => /embedding/.test(m.id)));
  const row = myRows('token-a')[0];
  assert.ok(!JSON.stringify(row).includes(GEM), 'plain key never stored');
  assert.equal(decryptKey(row, USERS['token-a'].id), GEM);
  const g = await call(keysHandler, { token: 'token-a' });
  assert.equal(g.body.keys.length, 1);
  assert.ok(!JSON.stringify(g.body).includes(GEM) && !JSON.stringify(g.body).includes(row.ciphertext), 'GET never returns key material');
});

test('provider is detected from the key, mismatches and unknown keys are explained', async () => {
  assert.equal(detectProvider(OAI), 'openai'); assert.equal(detectProvider(ANT), 'anthropic'); assert.equal(detectProvider(GEM2), 'gemini');
  let r = await addKey('token-a', ANT, { provider: 'openai' });
  assert.equal(r.status, 400); assert.equal(r.body.error, 'provider-mismatch'); assert.match(r.body.detail, /Anthropic/);
  r = await addKey('token-a', 'zz-unknown-format-key-1234567890abcdef');
  assert.equal(r.status, 400); assert.equal(r.body.error, 'provider-unknown');
  r = await addKey('token-a', 'has spaces so it is not a key at all');
  assert.equal(r.body.error, 'key-format');
  r = await addKey('token-a', GEM2);
  assert.equal(r.status, 201); assert.equal(r.body.key.provider, 'gemini', 'new AQ. style Gemini keys work');
});

test('rejected keys and duplicates are not saved', async () => {
  mode[OAI] = 'invalid';
  let r = await addKey('token-a', OAI);
  assert.equal(r.status, 400); assert.equal(r.body.error, 'key-invalid');
  assert.equal(rows.length, 0);
  delete mode[OAI];
  assert.equal((await addKey('token-a', OAI)).status, 201);
  r = await addKey('token-a', OAI, { label: 'again' });
  assert.equal(r.status, 409); assert.equal(r.body.error, 'duplicate-key');
  assert.equal((await addKey('token-b', OAI)).status, 201, 'another user may save the same key');
});

test('a rate-limited key is still accepted', async () => {
  mode[GEM] = 'quota';
  const r = await addKey('token-a', GEM);
  assert.equal(r.status, 201);
});

test('several keys per user: labels, models, and exactly one default', async () => {
  await addKey('token-a', GEM);
  const o = await addKey('token-a', OAI, { label: 'My OpenAI' });
  const a = await addKey('token-a', ANT, { makeDefault: true });
  assert.equal(o.body.key.label, 'My OpenAI');
  assert.equal(o.body.key.defaultModel, 'gpt-4o-mini', 'fast non-reasoning mini preferred');
  assert.equal(a.body.key.defaultModel, 'claude-haiku-5-5');
  assert.equal(a.body.key.label, 'Anthropic Claude');
  const g = await call(keysHandler, { token: 'token-a' });
  assert.equal(g.body.keys.length, 3);
  assert.equal(g.body.keys.filter((k) => k.isDefault).length, 1);
  assert.equal(g.body.keys[0].provider, 'anthropic', 'default key listed first');
  const p = await call(keysHandler, { method: 'PATCH', token: 'token-a', body: { id: o.body.key.id, label: 'Work key', defaultModel: 'gpt-5', makeDefault: true } });
  assert.equal(p.status, 200);
  assert.equal(p.body.key.label, 'Work key'); assert.equal(p.body.key.defaultModel, 'gpt-5'); assert.equal(p.body.key.isDefault, true);
  assert.equal(p.body.keys.filter((k) => k.isDefault).length, 1);
  assert.equal((await call(keysHandler, { method: 'PATCH', token: 'token-a', body: { id: o.body.key.id, label: '   ' } })).body.error, 'bad-label');
  assert.equal((await call(keysHandler, { method: 'PATCH', token: 'token-b', body: { id: o.body.key.id, label: 'stolen' } })).status, 404, 'cannot edit another user\'s key');
});

test('deleting the default key promotes another; users cannot delete each other\'s keys', async () => {
  const g = await addKey('token-a', GEM);
  const o = await addKey('token-a', OAI);
  assert.equal((await call(keysHandler, { method: 'DELETE', token: 'token-b', query: { id: g.body.key.id } })).status, 404);
  const d = await call(keysHandler, { method: 'DELETE', token: 'token-a', query: { id: g.body.key.id } });
  assert.equal(d.status, 200);
  assert.equal(d.body.keys.length, 1);
  assert.equal(d.body.keys[0].id, o.body.key.id); assert.equal(d.body.keys[0].isDefault, true);
});

test('models endpoint lists what a saved key can use', async () => {
  const o = await addKey('token-a', OAI);
  const r = await call(modelsHandler, { token: 'token-a', query: { keyId: o.body.key.id } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.models.map((m) => m.id).sort(), ['gpt-4o-mini', 'gpt-5', 'gpt-5-mini']);
  assert.equal(r.body.defaultModel, 'gpt-4o-mini');
  assert.equal((await call(modelsHandler, { token: 'token-b', query: { keyId: o.body.key.id } })).status, 404);
});

test('chat without any key asks the user to add one', async () => {
  const r = await chat('token-a', 'hi');
  assert.equal(r.status, 412); assert.equal(r.body.error, 'no-key');
});

test('chat uses the default key, or the key and model picked for the conversation', async () => {
  await addKey('token-a', GEM);
  const o = await addKey('token-a', OAI);
  const a = await addKey('token-a', ANT);
  let r = await chat('token-a', 'q1');
  assert.equal(r.status, 200);
  assert.equal(r.body.provider, 'gemini'); assert.equal(r.body.model, 'gemini-3-flash');
  assert.equal(r.body.reply, 'gemini/gemini-3-flash answers: q1');
  r = await chat('token-a', 'q2', { keyId: o.body.key.id, model: 'gpt-5' });
  assert.equal(r.body.provider, 'openai'); assert.equal(r.body.model, 'gpt-5'); assert.equal(r.body.keyLabel, 'OpenAI');
  r = await chat('token-a', 'q3', { keyId: a.body.key.id });
  assert.equal(r.body.reply, 'anthropic/claude-haiku-5-5 answers: q3', 'JSON inside code fences is parsed');
  assert.deepEqual(r.body.follow_ups, ['a?', 'b?', 'c?']);
  assert.deepEqual(r.body.fallbackFrom, []);
  const row = rows.find((x) => x.id === a.body.key.id);
  assert.ok(row.last_used_at, 'last use is recorded');
});

test('each user is answered with their OWN keys only', async () => {
  const a = await addKey('token-a', GEM);
  await addKey('token-b', OAI);
  const r = await chat('token-b', 'mine?');
  assert.equal(r.body.provider, 'openai');
  assert.equal(calls.at(-1).key, OAI);
  const stolen = await chat('token-b', 'use A key', { keyId: a.body.key.id });
  assert.equal(stolen.status, 404); assert.equal(stolen.body.error, 'key-not-found');
  assert.ok(!calls.some((c) => c.key === GEM), 'A\'s key was never used for B');
});

test('when a key fails, the next key answers (fallback), unless fallback is off', async () => {
  await addKey('token-a', GEM);
  const o = await addKey('token-a', OAI);
  mode[GEM] = 'quota';
  let r = await chat('token-a', 'help');
  assert.equal(r.status, 200);
  assert.equal(r.body.provider, 'openai'); assert.equal(r.body.keyId, o.body.key.id);
  assert.equal(r.body.fallbackFrom.length, 1);
  assert.equal(r.body.fallbackFrom[0].error, 'quota');
  assert.ok(rows.find((x) => x.provider === 'gemini').last_error, 'failure is remembered on the key');
  r = await chat('token-a', 'help', { fallback: false });
  assert.equal(r.status, 429); assert.equal(r.body.error, 'quota');
});

test('if every key fails the error lists what happened to each', async () => {
  await addKey('token-a', OAI);
  await addKey('token-a', ANT);
  mode[OAI] = 'nocredit'; mode[ANT] = 'nocredit';
  const r = await chat('token-a', 'help');
  assert.equal(r.status, 402); assert.equal(r.body.error, 'no-credit');
  assert.equal(r.body.attempts.length, 2);
  assert.match(r.body.detail, /None of your keys/);
  assert.ok(!JSON.stringify(r.body).includes(OAI) && !JSON.stringify(r.body).includes(ANT), 'keys never leak into errors');
});

test('a retired model falls back to the key\'s own default model', async () => {
  const o = await addKey('token-a', OAI);
  mode[OAI] = 'retired:gpt-4-old';
  const r = await chat('token-a', 'q', { keyId: o.body.key.id, model: 'gpt-4-old' });
  assert.equal(r.status, 200); assert.equal(r.body.model, 'gpt-4o-mini');
});

test('OpenAI models without JSON mode are retried without it; plain text still works', async () => {
  const o = await addKey('token-a', OAI);
  mode[OAI] = 'nojsonmode';
  const r = await chat('token-a', 'q', { keyId: o.body.key.id });
  assert.equal(r.status, 200); assert.equal(r.body.reply, 'plain text answer, no json');
  assert.equal(calls.filter((c) => c.provider === 'openai').length, 2);
});

test('history is sent as alternating turns in each provider\'s format', async () => {
  const a = await addKey('token-a', ANT);
  const o = await addKey('token-a', OAI);
  const g = await addKey('token-a', GEM);
  const messages = [{ role: 'assistant', content: 'orphan' }, { role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1' }, { role: 'user', content: 'q2' }, { role: 'user', content: 'q2b' }];
  for (const k of [a, o, g]) assert.equal((await call(chatHandler, { method: 'POST', token: 'token-a', body: { messages, keyId: k.body.key.id } })).status, 200);
  const [ca, co, cg] = calls;
  assert.deepEqual(ca.body.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(ca.body.messages[2].content, 'q2\n\nq2b'); assert.match(ca.body.system, /Taleem Nest/);
  assert.deepEqual(co.body.messages.map((m) => m.role), ['system', 'user', 'assistant', 'user']);
  assert.ok(co.body.max_completion_tokens && co.body.temperature === undefined && co.body.reasoning_effort === undefined, 'no params that non-reasoning models reject');
  assert.deepEqual(cg.body.contents.map((c) => c.role), ['user', 'model', 'user']);
  const bad = await call(chatHandler, { method: 'POST', token: 'token-a', body: { messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }] } });
  assert.equal(bad.status, 400);
});

test('document answers keep only citations for pages that were sent', async () => {
  await addKey('token-a', GEM);
  const r = await chat('token-a', 'what is on page 2?', { context_chunks: [{ page: 1, content: 'one' }, { page: 2, content: 'two' }] });
  assert.deepEqual(r.body.citations.map((c) => c.page), [2]);
  assert.match(calls[0].body.systemInstruction.parts[0].text, /\[page 2\]\ntwo/);
});

test('cut-off and provider outages give clear messages', async () => {
  await addKey('token-a', GEM);
  mode[GEM] = 'cutoff';
  let r = await chat('token-a', 'long');
  assert.equal(r.body.error, 'truncated');
  mode[GEM] = 'down';
  r = await chat('token-a', 'x', { fallback: false });
  assert.equal(r.status, 502); assert.equal(r.body.error, 'provider-error');
});

test('ciphertext is bound to its user and its key id', () => {
  const uid = USERS['token-a'].id;
  const row = { id: '11111111-1111-4111-8111-111111111111', ...encryptKey('secret-key-value-123456', uid, '11111111-1111-4111-8111-111111111111') };
  assert.equal(decryptKey(row, uid), 'secret-key-value-123456');
  assert.throws(() => decryptKey(row, USERS['token-b'].id), (e) => e.code === 'key-unreadable');
  assert.throws(() => decryptKey({ ...row, id: '22222222-2222-4222-8222-222222222222' }, uid), (e) => e.code === 'key-unreadable');
  assert.throws(() => decryptKey({ ...row, tag: Buffer.alloc(8).toString('base64') }, uid), (e) => e.code === 'key-unreadable');
});

test('oversized bodies are refused before parsing', async () => {
  const r = await call(chatHandler, { method: 'POST', token: 'token-a', headers: { 'content-length': '999999' }, body: {} });
  assert.equal(r.status, 413);
});

test('default model choice and message clean-up helpers', () => {
  assert.equal(pickDefaultModel('gemini', []), 'gemini-2.5-flash');
  assert.equal(pickDefaultModel('openai', [{ id: 'gpt-4o-mini' }, { id: 'gpt-4.1-mini' }]), 'gpt-4.1-mini');
  assert.equal(pickDefaultModel('anthropic', [{ id: 'claude-opus-5-5' }, { id: 'claude-sonnet-5-5' }]), 'claude-sonnet-5-5');
  assert.throws(() => normalizeMessages([]), (e) => e.code === 'no-messages');
});

test('key changes are rate limited per user', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await addKey('token-a', 'zz-unknown-format-key-1234567890abcdef');
  assert.equal(last.status, 429); assert.equal(last.body.error, 'rate-limited');
  assert.equal((await addKey('token-b', GEM)).status, 201, 'other users are not affected');
});

test('reasoning models get low effort and room to answer', async () => {
  const o = await addKey('token-a', OAI);
  await chat('token-a', 'q', { keyId: o.body.key.id, model: 'gpt-5' });
  const c = calls.at(-1);
  assert.equal(c.body.reasoning_effort, 'low'); assert.equal(c.body.max_completion_tokens, 16000);
});

test('a cut-off answer falls back to the next key', async () => {
  await addKey('token-a', GEM);
  await addKey('token-a', OAI);
  mode[GEM] = 'cutoff';
  const r = await chat('token-a', 'long');
  assert.equal(r.status, 200); assert.equal(r.body.provider, 'openai');
  assert.equal(r.body.fallbackFrom[0].error, 'truncated');
});

test('a failed insert puts the previous default key back', async () => {
  const g = await addKey('token-a', GEM);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => (String(url).includes('/rest/v1/user_ai_keys') && opts.method === 'POST')
    ? json(409, { code: '23505', message: 'duplicate' }) : realFetch(url, opts);
  const r = await addKey('token-a', OAI, { makeDefault: true });
  globalThis.fetch = realFetch;
  assert.equal(r.status, 409); assert.equal(r.body.error, 'conflict');
  assert.equal(rows.find((x) => x.id === g.body.key.id).is_default, true);
});

test('too-large requests explain themselves', async () => {
  const r = await call(chatHandler, { method: 'POST', token: 'token-a', headers: { 'content-length': '999999' }, body: {} });
  assert.match(r.body.detail, /too large/);
});

test('Groq keys are detected, checked, and answer through the Groq endpoint', async () => {
  assert.equal(detectProvider(GRQ), 'groq');
  let r = await addKey('token-a', GRQ);
  assert.equal(r.status, 201); assert.equal(r.body.key.provider, 'groq'); assert.equal(r.body.key.defaultModel, 'llama-3.3-70b-versatile');
  assert.ok(!JSON.stringify(rows).includes(GRQ));
  r = await chat('token-a', 'hello');
  assert.equal(r.status, 200); assert.equal(r.body.provider, 'groq'); assert.equal(r.body.model, 'llama-3.3-70b-versatile');
  mode[GRQ] = 'invalid';
  r = await addKey('token-b', GRQ);
  assert.equal(r.status, 400); assert.equal(r.body.error, 'key-invalid');
});

test('custom OpenAI-compatible keys: user names the provider address and model', async () => {
  const KEY = 'mist_custom_key_0123456789abcdefghijklmnop';
  // the user must say which model
  let r = await addKey('token-a', KEY, { provider: 'custom', baseUrl: 'https://api.mistral.ai/v1' });
  assert.equal(r.status, 400); assert.equal(r.body.error, 'model-required');
  r = await addKey('token-a', KEY, { provider: 'custom', baseUrl: 'https://api.mistral.ai/v1/chat/completions', defaultModel: 'mistral-small-latest' });
  assert.equal(r.status, 201); assert.equal(r.body.key.provider, 'custom'); assert.equal(r.body.key.baseUrl, 'https://api.mistral.ai/v1');
  assert.equal(r.body.key.defaultModel, 'mistral-small-latest'); assert.equal(r.body.key.label, 'api.mistral.ai');
  assert.ok(!JSON.stringify(rows).includes(KEY));
  r = await chat('token-a', 'hello');
  assert.equal(r.status, 200); assert.equal(r.body.provider, 'custom'); assert.equal(calls.at(-1).url, 'https://api.mistral.ai/v1/chat/completions');
  // a service with no /models list still works when the model is typed
  mode.__nomodels = true;
  r = await addKey('token-b', KEY + 'x', { provider: 'custom', baseUrl: 'https://api.mistral.ai/v1', defaultModel: 'my-model' });
  assert.equal(r.status, 201); assert.equal(r.body.key.defaultModel, 'my-model');
  // wrong key is refused
  mode[KEY + 'y'] = 'invalid';
  r = await addKey('token-b', KEY + 'y', { provider: 'custom', baseUrl: 'https://api.mistral.ai/v1', defaultModel: 'm' });
  assert.equal(r.status, 400); assert.equal(r.body.error, 'key-invalid');
});

test('custom addresses cannot reach private networks', async () => {
  for (const bad of ['http://api.mistral.ai/v1', 'https://localhost/v1', 'https://127.0.0.1/v1', 'https://10.0.0.5/v1', 'https://[::1]/v1', 'https://user:pw@api.mistral.ai/v1', 'https://api.mistral.ai:8443/v1', 'https://metadata.internal/v1', 'not a url', '']) {
    assert.throws(() => cleanBaseUrl(bad), (e) => e.code === 'bad-base-url', bad);
  }
  const r = await addKey('token-a', 'evil_key_0123456789abcdefghijklmnopqr', { provider: 'custom', baseUrl: 'https://evil.example.com/v1', defaultModel: 'm' });
  assert.equal(r.status, 400); assert.equal(r.body.error, 'bad-base-url');
  assert.equal(calls.length, 0, 'nothing was sent to the private address');
});

test('a school can turn the AI helper off for its students (checked on the server)', async () => {
  const before = await chat('token-b', 'hi');
  assert.notEqual(before.status, 403);
  AI_OFF.add(USERS['token-b'].id);
  try {
    const r = await chat('token-b', 'hi');
    assert.equal(r.status, 403);
    assert.equal(r.body.error, 'ai-off-by-school');
    assert.match(r.body.detail, /school/);
  } finally { AI_OFF.delete(USERS['token-b'].id); }
});
