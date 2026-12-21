// POST /api/ai/chat — answers with one of the *caller's own* saved keys.
// Body: {
//   messages:[{role:'user'|'assistant', content}], level, context_chunks:[{page, content}],
//   keyId?   — which saved key to use (default: the user's default key)
//   model?   — which model to use with that key (default: the key's default model)
//   fallback? — true (default): if that key fails (bad key, quota, outage) try the user's other keys
// }
// Reply: { reply, follow_ups, citations, provider, model, keyId, keyLabel, fallbackFrom:[{keyLabel, provider, error}] }
import { route, send, readJson, bearer, httpError, rateLimit } from '../_lib/http.js';
import { adminRest, getUser } from '../_lib/supabase.js';
import { PROVIDERS, ADAPTERS, RETRYABLE, normalizeMessages, parseJsonLoose, validModelId, pickDefaultModel } from '../_lib/providers.js';
import { listKeysWithSecrets, patchKey, secretOf } from '../_lib/keystore.js';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const MAX_CHUNKS = 14;
const MAX_CHUNK_CHARS = 2200;

function cleanChunks(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 400)
    .filter((c) => c && typeof c.content === 'string')
    .map((c) => ({ page: Number.isFinite(+c.page) ? Math.trunc(+c.page) : 0, content: c.content.slice(0, MAX_CHUNK_CHARS) }));
}

// Keep the chunks that share the most words with the question, in page order.
function selectChunks(chunks, question) {
  if (chunks.length <= MAX_CHUNKS) return chunks;
  const words = new Set(question.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  return chunks
    .map((c, i) => ({ c, i, s: (c.content.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => words.has(w)).length }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, MAX_CHUNKS)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.c);
}

function quizPrompt(level, chunks, count) {
  return (
    `You write quiz questions for Taleem Nest, a study app for school, college and university students. ` +
    `Write exactly ${count} multiple-choice questions at ${level} level that test understanding of the lesson below, using ONLY what the lesson says. ` +
    `Each question has 3 or 4 short options and exactly one correct option. Vary the position of the correct option. ` +
    `Answer with a single JSON object and nothing else: {"questions":[{"question": string, "options": [string, ...], "answer": index of the correct option starting at 0, "explanation": one short sentence}]}.\n\n` +
    chunks.map((c) => `[lesson part ${c.page}]\n${c.content}`).join('\n\n')
  );
}

function shapeQuiz(text, finish, chunks, providerLabel) {
  const parsed = parseJsonLoose(text);
  if (!parsed && finish === 'length') throw httpError(502, 'truncated', { detail: 'The quiz was too long and got cut off. Try again.' });
  const raw = parsed && Array.isArray(parsed.questions) ? parsed.questions : [];
  const questions = raw
    .map((q) => ({
      question: String((q && q.question) || '').trim().slice(0, 500),
      options: (Array.isArray(q && q.options) ? q.options : []).map((o) => String(o).trim().slice(0, 200)).filter(Boolean).slice(0, 5),
      answer: Math.trunc(+(q && q.answer)),
      explanation: String((q && q.explanation) || '').trim().slice(0, 500),
    }))
    .filter((q) => q.question && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length)
    .slice(0, 10);
  if (!questions.length) throw httpError(502, 'empty-answer', { detail: `${providerLabel} did not return a usable quiz. Try again.` });
  return { questions };
}

const DETECT_LANGS = { python: 'Python', js: 'JavaScript', cpp: 'C++', java: 'Java', sql: 'SQL', c: 'C', other: 'the language you recognise' };

function detectPrompt(level, lang, goal, ruleTitles) {
  return (
    `You are the bug detective inside Taleem Nest, a study app. A student pasted ${DETECT_LANGS[lang] || DETECT_LANGS.other} code. ` +
    `Simple rule checks already ran${ruleTitles.length ? ' and found: ' + ruleTitles.join('; ') : ' and found nothing'}. Do NOT repeat those. ` +
    `Find LOGIC errors and real bugs those checks cannot see: wrong conditions, wrong results, loops that never end or run too often, wrong variable used, missing cases, wrong order of steps, edge cases (empty input, zero, negative), wrong SQL joins or filters. ` +
    (goal ? `What the student wants the code to do: ${goal}. Check the code against that goal. ` : '') +
    `Explain for a ${level} student. Point to the exact line number (counting from 1) and say WHY it is wrong, but give a hint or a one-line fix, never a full rewritten program. ` +
    `Only report problems you are fairly sure about; if the code looks correct say so. At most 6 findings. ` +
    `Answer with a single JSON object and nothing else: {"verdict": one short sentence, "findings":[{"line": integer, "sev": "error" or "warn", "title": short, "why": string, "concept": short topic name, "fix": string, "practice": one short practice task}]}.`
  );
}

function shapeDetect(text, finish, providerLabel, lineCount) {
  const parsed = parseJsonLoose(text);
  if (!parsed && finish === 'length') throw httpError(502, 'truncated', { detail: 'The answer was cut off. Try again with less code.' });
  if (!parsed || typeof parsed !== 'object') throw httpError(502, 'empty-answer', { detail: `${providerLabel} did not return a usable answer. Try again.` });
  const findings = (Array.isArray(parsed.findings) ? parsed.findings : [])
    .map((f) => ({
      line: Math.min(Math.max(Math.trunc(+(f && f.line)) || 1, 1), Math.max(lineCount, 1)),
      sev: f && f.sev === 'error' ? 'error' : 'warn',
      title: String((f && f.title) || '').trim().slice(0, 120),
      why: String((f && f.why) || '').trim().slice(0, 700),
      concept: String((f && f.concept) || 'Logic').trim().slice(0, 60),
      fix: String((f && f.fix) || '').trim().slice(0, 500),
      practice: String((f && f.practice) || '').trim().slice(0, 300),
    }))
    .filter((f) => f.title && f.why)
    .slice(0, 6);
  return { findings, verdict: String(parsed.verdict || '').trim().slice(0, 300) };
}

function systemPrompt(level, chunks) {
  let s =
    `You are the study helper inside Taleem Nest, a friendly assistant for school, college and university students. ` +
    `Explain at ${level} level: clear, accurate, with a short example when it helps. ` +
    `Keep answers focused (usually under 250 words) and use plain text with simple bullet points ("• "), no markdown headings. ` +
    `Always answer with a single JSON object: {"reply": string, "follow_ups": [up to 3 short follow-up questions the student might ask next], "citations": [{"page": int, "excerpt": short quote}]}.`;
  if (chunks.length) {
    s +=
      `\n\nThe student attached a document. Answer ONLY from the excerpts below and cite the page numbers you used in "citations". ` +
      `If the excerpts do not cover the question, say so honestly in "reply" and return an empty "citations" list. Never invent page numbers.\n\n` +
      chunks.map((c) => `[page ${c.page}]\n${c.content}`).join('\n\n');
  } else {
    s += ` Leave "citations" empty.`;
  }
  return s;
}

function shapeAnswer(text, finish, chunks, providerLabel) {
  const parsed = parseJsonLoose(text);
  if (!parsed && finish === 'length') throw httpError(502, 'truncated', { detail: 'The answer was too long and got cut off. Ask for a shorter explanation.' });
  if (!parsed && finish === 'blocked') throw httpError(422, 'blocked', { detail: `${providerLabel} declined to answer this.` });
  const reply = parsed && typeof parsed.reply === 'string' ? parsed.reply.trim() : (text || '').trim();
  if (!reply) throw httpError(502, 'empty-answer', { detail: `${providerLabel} returned an empty answer. Try again.` });
  const pages = new Set(chunks.map((c) => c.page));
  const citations = (parsed && Array.isArray(parsed.citations) ? parsed.citations : [])
    .filter((c) => c && pages.has(Math.trunc(+c.page)))
    .slice(0, 5)
    .map((c) => ({ page: Math.trunc(+c.page), excerpt: String(c.excerpt || '').slice(0, 200) }));
  const follow_ups = (parsed && Array.isArray(parsed.follow_ups) ? parsed.follow_ups : [])
    .filter((f) => typeof f === 'string' && f.trim())
    .slice(0, 3)
    .map((f) => f.trim().slice(0, 140));
  return { reply: reply.slice(0, 20000), follow_ups, citations };
}

export default route(['POST'], async (req, res) => {
  const user = await getUser(bearer(req));
  const body = await readJson(req);
  rateLimit('chat:' + user.id, 20);
  // A school can turn the AI helper off for its students. The browser cannot skip this check.
  const allowed = await adminRest('rpc/student_ai_allowed', { method: 'POST', body: { p_user: user.id } });
  if (allowed === false) throw httpError(403, 'ai-off-by-school', { detail: 'Your school has turned off the AI helper for students.' });

  const messages = normalizeMessages(body.messages);
  const level = LEVELS.includes(body.level) ? body.level : 'Intermediate';
  const question = messages[messages.length - 1].content;
  const detect = body.mode === 'detect';
  const chunks = detect ? [] : selectChunks(cleanChunks(body.context_chunks), question);
  const quiz = body.mode === 'quiz';
  const dLang = Object.prototype.hasOwnProperty.call(DETECT_LANGS, body.lang) ? body.lang : 'other';
  const dGoal = typeof body.goal === 'string' ? body.goal.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  const dRules = (Array.isArray(body.rules) ? body.rules : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 80)).slice(0, 12);
  const dLines = detect ? question.split('\n').length : 0;
  const count = Math.max(3, Math.min(10, Math.trunc(+body.count) || 5));
  if (quiz && !chunks.length) throw httpError(400, 'no-lesson', { detail: 'This topic has no lesson text to make a quiz from.' });
  const request = { system: detect ? detectPrompt(level, dLang, dGoal, dRules) : quiz ? quizPrompt(level, chunks, count) : systemPrompt(level, chunks), messages };

  const keys = await listKeysWithSecrets(user.id);
  let first = keys[0];
  if (body.keyId) {
    first = keys.find((k) => k.id === body.keyId);
    if (!first) throw httpError(404, 'key-not-found', { detail: 'The key chosen for this chat was deleted. Pick another key.' });
  }
  if (!first) throw httpError(412, 'no-key', { detail: 'Add an AI key (Gemini, OpenAI or Anthropic) in Settings to get AI answers.' });
  const order = [first, ...(body.fallback === false ? [] : keys.filter((k) => k !== first))];
  const wantedModel = validModelId(body.model) ? body.model : null;

  const deadline = Date.now() + 55_000;
  const fallbackFrom = [];
  let lastErr = null;
  for (const k of order) {
    const label = k.provider === 'custom' ? k.label : PROVIDERS[k.provider]?.label || k.provider;
    const models = k === first && wantedModel ? [wantedModel] : [];
    const keyDefault = k.default_model || pickDefaultModel(k.provider, []);
    if (!models.includes(keyDefault)) models.push(keyDefault);
    for (const model of models) {
      if (deadline - Date.now() < 4000) break;
      try {
        const secret = secretOf(k, user.id);
        const out = await ADAPTERS[k.provider].chat(secret, model, request, deadline, k);
        const answer = detect ? shapeDetect(out.text, out.finish, label, dLines) : quiz ? shapeQuiz(out.text, out.finish, chunks, label) : shapeAnswer(out.text, out.finish, chunks, label);
        await patchKey(user.id, k.id, { last_used_at: new Date().toISOString(), last_error: null }).catch(() => {});
        return send(res, 200, { ...answer, provider: k.provider, model, keyId: k.id, keyLabel: k.label, fallbackFrom });
      } catch (e) {
        lastErr = e;
        if (e.code === 'model-not-found' && model !== keyDefault) continue; // try this key's own default model
        if (!RETRYABLE.has(e.code) && e.code !== 'key-unreadable') throw e;
        fallbackFrom.push({ keyId: k.id, keyLabel: k.label, provider: k.provider, model, error: e.code, detail: e.detail || '' });
        await patchKey(user.id, k.id, { last_error: (e.detail || e.code).slice(0, 200) }).catch(() => {});
        break;
      }
    }
  }
  if (!lastErr) throw httpError(504, 'provider-timeout', { detail: 'The AI took too long to answer. Try again.' });
  const tried = fallbackFrom.map((f) => `${f.keyLabel}: ${f.detail || f.error}`).join(' · ');
  throw httpError(lastErr.status || 502, lastErr.code || 'provider-error', {
    detail: fallbackFrom.length > 1 ? `None of your keys could answer. ${tried}` : (lastErr.detail || 'The AI could not answer. Try again.'),
    attempts: fallbackFrom,
  });
});
