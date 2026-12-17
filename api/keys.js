// /api/keys — the signed-in user's own AI provider keys (Gemini, OpenAI, Anthropic).
//   GET                       -> { keys:[…], providers:{…} }          (never returns a key itself)
//   POST   { apiKey, provider?, label?, defaultModel?, makeDefault? }
//                             -> checks the key with the provider, encrypts it, saves it
//   PATCH  { id, label?, defaultModel?, makeDefault? }   -> rename / change model / make default
//   DELETE ?id=<uuid>         -> removes one key
import { randomUUID } from 'node:crypto';
import { route, send, readJson, bearer, httpError, rateLimit, query } from './_lib/http.js';
import { getUser, adminRest } from './_lib/supabase.js';
import { encryptKey, keyHint, fingerprint } from './_lib/crypto.js';
import { PROVIDERS, PROVIDER_IDS, ADAPTERS, cleanBaseUrl, detectProvider, looksLikeKey, validModelId, pickDefaultModel } from './_lib/providers.js';
import { MAX_KEYS, listKeys, getKey, patchKey, clearDefault, toPublic } from './_lib/keystore.js';

const enc = encodeURIComponent;
const publicProviders = () => Object.fromEntries(PROVIDER_IDS.map((p) => [p, { label: PROVIDERS[p].label, keyUrl: PROVIDERS[p].keyUrl, hintPrefix: PROVIDERS[p].hintPrefix }]));
const cleanLabel = (s) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 60) : '');

export default route(['GET', 'POST', 'PATCH', 'DELETE'], async (req, res) => {
  const user = await getUser(bearer(req));

  if (req.method === 'GET') {
    rateLimit('keys-get:' + user.id, 60);
    const rows = await listKeys(user.id);
    return send(res, 200, { keys: rows.map(toPublic), providers: publicProviders() });
  }

  if (req.method === 'DELETE') {
    rateLimit('keys-write:' + user.id, 20);
    const row = await getKey(user.id, query(req, 'id'));
    await adminRest(`user_ai_keys?user_id=eq.${enc(user.id)}&id=eq.${enc(row.id)}`, { method: 'DELETE' });
    let rows = await listKeys(user.id);
    if (row.is_default && rows.length && !rows.some((r) => r.is_default)) {
      await patchKey(user.id, rows[0].id, { is_default: true });
      rows = await listKeys(user.id);
    }
    return send(res, 200, { keys: rows.map(toPublic) });
  }

  if (req.method === 'PATCH') {
    const body = await readJson(req, 4_000);
    rateLimit('keys-write:' + user.id, 20);
    const row = await getKey(user.id, body.id);
    const patch = { updated_at: new Date().toISOString() };
    if (body.label !== undefined) {
      const label = cleanLabel(body.label);
      if (!label) throw httpError(400, 'bad-label', { detail: 'Give the key a name.' });
      patch.label = label;
    }
    if (body.defaultModel !== undefined) {
      if (!validModelId(body.defaultModel)) throw httpError(400, 'bad-model', { detail: 'That model name is not valid.' });
      patch.default_model = body.defaultModel;
    }
    if (body.makeDefault === true && !row.is_default) {
      await clearDefault(user.id);
      patch.is_default = true;
    }
    await patchKey(user.id, row.id, patch);
    const rows = await listKeys(user.id);
    return send(res, 200, { key: toPublic(rows.find((r) => r.id === row.id) || { ...row, ...patch }), keys: rows.map(toPublic) });
  }

  // POST — add a key
  const body = await readJson(req, 4_000);
  rateLimit('keys-write:' + user.id, 10);
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!looksLikeKey(apiKey)) throw httpError(400, 'key-format', { detail: 'That does not look like an API key. Copy the whole key (no spaces).' });

  const detected = detectProvider(apiKey);
  const provider = PROVIDER_IDS.includes(body.provider) ? body.provider : detected;
  if (!provider) throw httpError(400, 'provider-unknown', { detail: 'Choose which provider this key is for.' });
  if (detected && detected !== provider && provider !== 'custom') {
    throw httpError(400, 'provider-mismatch', { detail: `This looks like a ${PROVIDERS[detected].label} key, not ${PROVIDERS[provider].label}. Pick ${PROVIDERS[detected].label}.` });
  }

  const existing = await listKeys(user.id);
  if (existing.length >= MAX_KEYS) throw httpError(400, 'too-many-keys', { detail: `You can save up to ${MAX_KEYS} keys. Remove one first.` });
  const baseUrl = provider === 'custom' ? cleanBaseUrl(body.baseUrl) : null;
  const fp = fingerprint(baseUrl ? `custom|${baseUrl}` : provider, apiKey);
  const dup = await adminRest(`user_ai_keys?select=id,label&user_id=eq.${enc(user.id)}&fingerprint=eq.${enc(fp)}`);
  if (dup && dup[0]) throw httpError(409, 'duplicate-key', { detail: `You already saved this key as "${dup[0].label}".` });

  // Listing models is free and proves the key works.
  let models = [];
  try {
    models = await ADAPTERS[provider].listModels(apiKey, Date.now() + 15_000, { base_url: baseUrl });
  } catch (e) {
    if (e.code === 'key-invalid') throw httpError(400, 'key-invalid', { detail: `${PROVIDERS[provider].label} rejected this key.` + (PROVIDERS[provider].keyUrl ? ` Copy it again from ${PROVIDERS[provider].keyUrl.replace('https://', '')}.` : ' Check the key and the address.') });
    if (provider === 'custom' && e.code === 'bad-base-url') throw e;
    // A rate-limited key is still a real key; a custom service may simply have no model list.
    if (e.code !== 'quota' && provider !== 'custom') throw e;
  }

  let defaultModel = pickDefaultModel(provider, models);
  if (provider === 'custom') {
    // We cannot know which models a custom service offers, so the user must say which one to use.
    if (!validModelId(body.defaultModel)) throw httpError(400, 'model-required', { detail: 'Type the model name this key should use, for example mistral-small-latest.' });
    defaultModel = body.defaultModel;
  } else if (body.defaultModel !== undefined && validModelId(body.defaultModel) && (!models.length || models.some((m) => m.id === body.defaultModel))) defaultModel = body.defaultModel;

  const sameProvider = existing.filter((r) => r.provider === provider).length;
  const label = cleanLabel(body.label) || (baseUrl ? new URL(baseUrl).hostname : PROVIDERS[provider].label) + (sameProvider ? ` ${sameProvider + 1}` : '');
  const makeDefault = body.makeDefault === true || existing.length === 0;
  if (makeDefault && existing.length) await clearDefault(user.id);

  const id = randomUUID();
  const now = new Date().toISOString();
  const row = {
    id, user_id: user.id, provider, base_url: baseUrl, label, ...encryptKey(apiKey, user.id, id), key_hint: keyHint(apiKey), fingerprint: fp,
    default_model: defaultModel, is_default: makeDefault, created_at: now, updated_at: now,
  };
  try {
    await adminRest('user_ai_keys', { method: 'POST', body: row, prefer: 'return=minimal' });
  } catch (e) {
    // Put the previous default back so the user is never left without one.
    const prev = existing.find((r) => r.is_default);
    if (makeDefault && prev) await patchKey(user.id, prev.id, { is_default: true }).catch(() => {});
    throw e;
  }
  send(res, 201, { key: toPublic(row), models });
});
