// GET /api/models?keyId=<uuid> — the models one of the user's saved keys can use.
//   -> { models:[{ id, label }], defaultModel, provider }
import { route, send, bearer, rateLimit, query } from './_lib/http.js';
import { getUser } from './_lib/supabase.js';
import { ADAPTERS, pickDefaultModel } from './_lib/providers.js';
import { getKey, secretOf } from './_lib/keystore.js';

const cache = new Map(); // `${userId}:${keyId}` -> { at, models }
const TTL = 10 * 60_000;

export default route(['GET'], async (req, res) => {
  const user = await getUser(bearer(req));
  rateLimit('models:' + user.id, 30);
  const row = await getKey(user.id, query(req, 'keyId'));
  const ck = `${user.id}:${row.id}`;
  let hit = cache.get(ck);
  if (!hit || Date.now() - hit.at > TTL || query(req, 'refresh') === '1') {
    let models;
    try {
      models = await ADAPTERS[row.provider].listModels(secretOf(row, user.id), Date.now() + 15_000, row);
    } catch (e) {
      // Some OpenAI-compatible services have no model list: the typed model name still works.
      if (row.provider === 'custom' && e.code !== 'key-invalid') models = [];
      else throw e;
    }
    hit = { at: Date.now(), models };
    cache.set(ck, hit);
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
  }
  send(res, 200, { models: hit.models, defaultModel: row.default_model || pickDefaultModel(row.provider, hit.models), provider: row.provider });
});
