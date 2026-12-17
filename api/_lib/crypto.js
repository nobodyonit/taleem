import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { httpError } from './http.js';

// AES-256-GCM. The 256-bit key is derived from KEY_ENCRYPTION_SECRET (a long
// random string you set in Vercel). The owner's user id and the key's own row
// id are bound in as additional authenticated data, so a ciphertext copied onto
// another row (or another user) will not decrypt.
function secret() {
  const s = process.env.KEY_ENCRYPTION_SECRET || '';
  if (s.length < 32) throw httpError(503, 'not-configured', { detail: 'KEY_ENCRYPTION_SECRET must be at least 32 characters.' });
  return s;
}
function masterKey() {
  return createHash('sha256').update(secret(), 'utf8').digest();
}
const aad = (userId, keyId) => Buffer.from(`${userId}:${keyId}`, 'utf8');

export function encryptKey(plain, userId, keyId) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', masterKey(), iv, { authTagLength: 16 });
  c.setAAD(aad(userId, keyId));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return { ciphertext: ct.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64') };
}

export function decryptKey(row, userId) {
  try {
    const d = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(row.iv, 'base64'), { authTagLength: 16 });
    d.setAAD(aad(userId, row.id));
    const tag = Buffer.from(row.tag, 'base64');
    if (tag.length !== 16) throw new Error('bad tag');
    d.setAuthTag(tag);
    return Buffer.concat([d.update(Buffer.from(row.ciphertext, 'base64')), d.final()]).toString('utf8');
  } catch (e) {
    if (e.status) throw e;
    // Happens if KEY_ENCRYPTION_SECRET was changed after keys were saved.
    throw httpError(409, 'key-unreadable', { detail: 'This saved key could not be decrypted. Delete it and add it again in Settings.' });
  }
}

// Keyed hash so the same key can't be saved twice, without storing anything reversible.
export function fingerprint(provider, plain) {
  return createHmac('sha256', secret()).update(`${provider}:${plain}`, 'utf8').digest('base64url');
}

export function keyHint(plain) {
  return '••••' + plain.slice(-4);
}
