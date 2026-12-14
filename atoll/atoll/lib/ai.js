'use strict';
// ИИ с вашим собственным ключом. Работает с любым OpenAI-совместимым адресом.
const { safeStorage } = require('electron');
const store = require('./store');

const PROVIDERS = {
  groq: { base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free' },
  custom: { base: '', model: '' },
};

const SYSTEM = 'Ты встроенный помощник в маленьком приложении на рабочем столе. Отвечай коротко и по делу на языке пользователя. Не используй длинные вступления.';
const jobs = new Map();

function setKey(key) {
  const s = store.get().settings;
  const k = String(key || '').trim();
  if (!k) { s.aiKeyEnc = ''; store.save(); return; }
  s.aiKeyEnc = safeStorage.isEncryptionAvailable()
    ? 'e:' + safeStorage.encryptString(k).toString('base64')
    : 'p:' + Buffer.from(k, 'utf8').toString('base64');
  store.save();
}

function getKey() {
  const v = store.get().settings.aiKeyEnc || '';
  try {
    if (v.startsWith('e:')) return safeStorage.decryptString(Buffer.from(v.slice(2), 'base64'));
    if (v.startsWith('p:')) return Buffer.from(v.slice(2), 'base64').toString('utf8');
  } catch (_) { /* ключ от другого пользователя Windows */ }
  return '';
}

const hasKey = () => !!getKey();

function config() {
  const s = store.get().settings;
  const p = PROVIDERS[s.aiProvider] || PROVIDERS.custom;
  return { base: (s.aiBase || p.base).replace(/\/+$/, ''), model: s.aiModel || p.model, key: getKey() };
}

function ready(c) {
  if (!c.key) return 'Добавьте ключ в настройках, раздел «ИИ».';
  if (!c.base || !c.model) return 'Укажите адрес и модель в настройках.';
  return '';
}

function request(c, messages, stream, signal) {
  return fetch(c.base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.key },
    body: JSON.stringify({ model: c.model, messages: [{ role: 'system', content: SYSTEM }, ...messages], stream }),
    signal,
  });
}

async function explain(res) {
  let msg = 'Ошибка ' + res.status;
  try {
    const j = await res.json();
    const m = (j.error && (j.error.message || j.error)) || j.message;
    if (m) msg += ': ' + String(m).slice(0, 200);
  } catch (_) { /* тело не JSON */ }
  if (res.status === 401 || res.status === 403) msg += '. Проверьте ключ.';
  return msg;
}

// Потоковый ответ: onChunk(текст) по мере поступления, затем onDone() или onError(текст).
async function chat(id, messages, { onChunk, onDone, onError }) {
  const c = config();
  const problem = ready(c);
  if (problem) return onError(problem);
  const ctl = new AbortController();
  jobs.set(id, ctl);
  try {
    const res = await request(c, messages, true, ctl.signal);
    if (!res.ok) return onError(await explain(res));
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const delta = JSON.parse(payload).choices[0].delta;
          if (delta && delta.content) onChunk(delta.content);
        } catch (_) { /* служебная строка */ }
      }
    }
    onDone();
  } catch (e) {
    if (e.name === 'AbortError') onDone();
    else onError('Нет связи с сервисом ИИ. Для Groq, Gemini и OpenRouter из России нужен VPN.');
  } finally {
    jobs.delete(id);
  }
}

function stop(id) { const c = jobs.get(id); if (c) c.abort(); }

// Один ответ целиком: для кнопок «перевести», «исправить» и т.п.
async function once(messages) {
  const c = config();
  const problem = ready(c);
  if (problem) return { error: problem };
  try {
    const res = await request(c, messages, false, AbortSignal.timeout(60000));
    if (!res.ok) return { error: await explain(res) };
    const j = await res.json();
    return { text: (j.choices[0].message.content || '').trim() };
  } catch (_) {
    return { error: 'Нет связи с сервисом ИИ. Для Groq, Gemini и OpenRouter из России нужен VPN.' };
  }
}

module.exports = { PROVIDERS, setKey, hasKey, chat, stop, once };
