// Reads and writes the user_ai_keys table with the service role. Every query is
// filtered by the user id that Supabase Auth verified for this request.
import { adminRest } from './supabase.js';
import { httpError } from './http.js';
import { decryptKey } from './crypto.js';

export const MAX_KEYS = 12;
const PUBLIC_COLS = 'id,provider,base_url,label,key_hint,default_model,is_default,created_at,updated_at,last_used_at,last_error';
const enc = encodeURIComponent;

export function toPublic(r) {
  return {
    id: r.id, provider: r.provider, baseUrl: r.base_url || null, label: r.label, hint: r.key_hint, defaultModel: r.default_model,
    isDefault: !!r.is_default, createdAt: r.created_at, updatedAt: r.updated_at, lastUsedAt: r.last_used_at || null, lastError: r.last_error || null,
  };
}

// Default key first, then oldest first.
const ORDER = 'order=is_default.desc,created_at.asc';

export async function listKeys(userId) {
  return (await adminRest(`user_ai_keys?select=${PUBLIC_COLS}&user_id=eq.${enc(userId)}&${ORDER}`)) || [];
}

export async function listKeysWithSecrets(userId) {
  return (await adminRest(`user_ai_keys?select=${PUBLIC_COLS},ciphertext,iv,tag&user_id=eq.${enc(userId)}&${ORDER}`)) || [];
}

export async function getKey(userId, keyId) {
  if (!isUuid(keyId)) throw httpError(400, 'bad-key-id');
  const rows = await adminRest(`user_ai_keys?select=${PUBLIC_COLS},ciphertext,iv,tag&user_id=eq.${enc(userId)}&id=eq.${enc(keyId)}`);
  if (!rows || !rows[0]) throw httpError(404, 'key-not-found', { detail: 'That API key no longer exists. Pick another one.' });
  return rows[0];
}

export function secretOf(row, userId) {
  return decryptKey(row, userId);
}

export async function patchKey(userId, keyId, patch) {
  await adminRest(`user_ai_keys?user_id=eq.${enc(userId)}&id=eq.${enc(keyId)}`, { method: 'PATCH', body: patch, prefer: 'return=minimal' });
}

export async function clearDefault(userId) {
  await adminRest(`user_ai_keys?user_id=eq.${enc(userId)}&is_default=eq.true`, { method: 'PATCH', body: { is_default: false }, prefer: 'return=minimal' });
}

export function isUuid(s) {
  return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
