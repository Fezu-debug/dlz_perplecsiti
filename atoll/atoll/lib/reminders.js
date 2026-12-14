'use strict';
// Разбирает фразы вроде «через 30 минут позвонить», «завтра в 9:00 созвон», «31.12 23:59 тост».
const END = '(?=\\s|[,.!?]|$)';

const clean = (s) => String(s)
  .replace(/\s+/g, ' ')
  .replace(/^[\s,.:;\-–—]+|[\s,.:;\-–—]+$/g, '')
  .replace(/^(напомни(ть)?( мне)?|remind( me)?)\s+/i, '')
  .trim();

function parseWhen(input, now = new Date()) {
  const s = ' ' + String(input || '').trim() + ' ';

  // 1) Относительное время: «через 30 минут», «через час», «через полчаса».
  const rel = s.toLowerCase().match(new RegExp('\\s(?:через|in)\\s+(?:(\\d+(?:[.,]\\d+)?)\\s*)?(полчаса|секунд\\w*|сек|минут\\w*|мин|часов|часа|час|ч|дней|дня|день|дн|сут\\w*)' + END));
  if (rel) {
    const n = rel[1] ? parseFloat(rel[1].replace(',', '.')) : 1;
    const u = rel[2];
    let ms = 3600e3;
    if (u.startsWith('полчаса')) ms = 1800e3;
    else if (u.startsWith('сек')) ms = 1e3;
    else if (u.startsWith('мин')) ms = 60e3;
    else if (u.startsWith('дн') || u.startsWith('ден') || u.startsWith('дня') || u.startsWith('сут')) ms = 864e5;
    const rest = s.slice(0, rel.index) + ' ' + s.slice(rel.index + rel[0].length);
    return { ts: now.getTime() + n * ms, text: clean(rest) };
  }

  // 2) Дата, слово «завтра» и время суток.
  let rest = s;
  let day = null, month = null, year = null, word = null, hh = null, mm = 0, ap = null;
  const take = (re, fn) => { rest = rest.replace(re, (...a) => { fn(a); return ' '; }); };

  take(new RegExp('\\s(\\d{1,2})[./](\\d{1,2})(?:[./](\\d{2,4}))?' + END, 'i'), (a) => { day = +a[1]; month = +a[2]; if (a[3]) year = +a[3]; });
  take(new RegExp('\\s(послезавтра|завтра|сегодня)' + END, 'i'), (a) => { word = a[1].toLowerCase(); });
  take(new RegExp('\\s(?:в|к|at)?\\s*(\\d{1,2}):(\\d{2})(?:\\s*(утра|вечера|дня|ночи))?' + END, 'i'), (a) => { hh = +a[1]; mm = +a[2]; ap = a[3] || null; });
  if (hh === null) {
    take(new RegExp('\\s(?:в|к)\\s+(\\d{1,2})(?:\\s*(?:час\\w*|ч))?(?:\\s*(утра|вечера|дня|ночи))?' + END, 'i'), (a) => { hh = +a[1]; ap = a[2] || null; });
  }
  if (day === null && word === null && hh === null) return null;
  if (day !== null && (month < 1 || month > 12 || day < 1 || day > 31)) return null;
  if (hh !== null && (hh > 23 || mm > 59)) return null;

  if (ap) {
    const w = ap.toLowerCase();
    if ((w === 'вечера' || w === 'дня') && hh < 12) hh += 12;
    if (w === 'ночи' && hh === 12) hh = 0;
  }
  if (hh === null) { hh = 9; mm = 0; }

  const d = new Date(now);
  d.setSeconds(0, 0);
  if (day !== null) {
    d.setMonth(month - 1, day);
    if (year !== null) d.setFullYear(year < 100 ? 2000 + year : year);
  } else if (word === 'завтра') d.setDate(d.getDate() + 1);
  else if (word === 'послезавтра') d.setDate(d.getDate() + 2);
  d.setHours(hh, mm, 0, 0);

  if (day !== null && year === null && d <= now) d.setFullYear(d.getFullYear() + 1);
  else if (day === null && word === null && d <= now) d.setDate(d.getDate() + 1);

  return { ts: d.getTime(), text: clean(rest) };
}

const pad = (n) => String(n).padStart(2, '0');

function formatWhen(ts, now = new Date()) {
  const d = new Date(ts);
  const time = pad(d.getHours()) + ':' + pad(d.getMinutes());
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(d) - startOf(now)) / 864e5);
  if (diff === 0) return 'сегодня в ' + time;
  if (diff === 1) return 'завтра в ' + time;
  if (diff === 2) return 'послезавтра в ' + time;
  return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + (d.getFullYear() !== now.getFullYear() ? '.' + d.getFullYear() : '') + ' в ' + time;
}

module.exports = { parseWhen, formatWhen };
