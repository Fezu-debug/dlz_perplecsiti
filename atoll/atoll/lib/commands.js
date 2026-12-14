'use strict';
// Бэкенд поисковой строки: считает, переводит единицы и валюты, находит программы.
const fs = require('fs');
const path = require('path');

let apps = [];
let rates = null;
let ratesAt = 0;

// ---------- калькулятор ----------
function calc(q) {
  const s = String(q).replace(/,/g, '.').replace(/\^/g, '**').replace(/×/g, '*').replace(/÷/g, '/');
  if (!/^[\d\s+\-*/().%]+$/.test(s)) return null;
  if (!/[+\-*/%]/.test(s.replace(/^\s*-/, ''))) return null;
  try {
    const v = Function('"use strict"; return (' + s + ')')();
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  } catch (_) { return null; }
}

const fmt = (v) => {
  const n = Number(v.toPrecision(12));
  return Math.abs(n) >= 1e15 || (Math.abs(n) < 1e-6 && n !== 0) ? n.toExponential(6) : n.toLocaleString('ru-RU', { maximumFractionDigits: 8 });
};

// ---------- единицы ----------
const DIMS = {
  len: { мм: 0.001, миллиметр: 0.001, mm: 0.001, см: 0.01, сантиметр: 0.01, cm: 0.01, км: 1000, километр: 1000, km: 1000, метр: 1, м: 1, m: 1, дюйм: 0.0254, inch: 0.0254, in: 0.0254, фут: 0.3048, ft: 0.3048, feet: 0.3048, ярд: 0.9144, yd: 0.9144, мил: 1609.344, mi: 1609.344, mile: 1609.344 },
  mass: { мг: 1e-6, mg: 1e-6, грамм: 0.001, гр: 0.001, г: 0.001, g: 0.001, кг: 1, килограмм: 1, kg: 1, тонн: 1000, т: 1000, унци: 0.0283495, oz: 0.0283495, фунт: 0.45359237, lbs: 0.45359237, lb: 0.45359237 },
  vol: { мл: 0.001, миллилитр: 0.001, ml: 0.001, литр: 1, л: 1, l: 1, галлон: 3.78541, gal: 3.78541, пинт: 0.473176, pt: 0.473176, чашк: 0.2366, cup: 0.2366 },
};
const TEMP = { c: 'c', с: 'c', '°c': 'c', '°с': 'c', цельсий: 'c', f: 'f', '°f': 'f', фаренгейт: 'f', k: 'k', кельвин: 'k' };

function findUnit(word) {
  const w = word.toLowerCase();
  for (const [dim, table] of Object.entries(DIMS)) {
    if (table[w] !== undefined) return { dim, f: table[w] };
  }
  // склонения: «километров», «килограммах» — совпадение по началу слова
  let best = null;
  for (const [dim, table] of Object.entries(DIMS)) {
    for (const [k, f] of Object.entries(table)) {
      if (k.length > 2 && w.startsWith(k) && (!best || k.length > best.len)) best = { dim, f, len: k.length };
    }
  }
  return best;
}

const PARSE = /^(-?\d+(?:[.,]\d+)?)\s*([^\d\s]+)\s*(?:в|to|in|->|=|into)\s*([^\d\s]+)$/i;

function convertUnits(q) {
  const m = String(q).trim().match(PARSE);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  const a = m[2].toLowerCase(), b = m[3].toLowerCase();
  if (TEMP[a] && TEMP[b]) {
    const from = TEMP[a], to = TEMP[b];
    const c = from === 'c' ? n : from === 'f' ? (n - 32) * 5 / 9 : n - 273.15;
    const v = to === 'c' ? c : to === 'f' ? c * 9 / 5 + 32 : c + 273.15;
    return { value: v, text: fmt(v) + ' °' + to.toUpperCase() };
  }
  const ua = findUnit(a), ub = findUnit(b);
  if (!ua || !ub || ua.dim !== ub.dim) return null;
  const v = n * ua.f / ub.f;
  return { value: v, text: fmt(v) + ' ' + m[3] };
}

// ---------- валюты (курсы Банка России) ----------
const ALIAS = [
  [/^дол+ар/, 'USD'], [/^usd|^\$/, 'USD'], [/^евро|^eur|^€/, 'EUR'], [/^руб|^rub|^₽/, 'RUB'],
  [/^фунт.*стерл|^gbp|^£/, 'GBP'], [/^юан|^cny/, 'CNY'], [/^иен|^йен|^jpy/, 'JPY'], [/^тенге|^kzt/, 'KZT'],
  [/^злот|^pln/, 'PLN'], [/^лир|^try/, 'TRY'], [/^франк|^chf/, 'CHF'], [/^гривн|^uah/, 'UAH'], [/^драм|^amd/, 'AMD'],
];

function currencyCode(word) {
  const w = word.toLowerCase();
  for (const [re, code] of ALIAS) if (re.test(w)) return code;
  return /^[a-z]{3}$/.test(w) ? w.toUpperCase() : null;
}

async function loadRates() {
  if (rates && Date.now() - ratesAt < 3600e3) return rates;
  const res = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', { signal: AbortSignal.timeout(8000) });
  const j = await res.json();
  rates = { RUB: 1 };
  for (const [code, v] of Object.entries(j.Valute)) rates[code] = v.Value / v.Nominal;
  ratesAt = Date.now();
  return rates;
}

async function convertCurrency(q) {
  const m = String(q).trim().match(PARSE);
  if (!m) return null;
  const from = currencyCode(m[2]), to = currencyCode(m[3]);
  if (!from || !to) return null;
  const r = await loadRates();
  if (!r[from] || !r[to]) return null;
  const v = parseFloat(m[1].replace(',', '.')) * r[from] / r[to];
  return { value: v, text: fmt(v) + ' ' + to };
}

// ---------- программы из меню «Пуск» ----------
async function scanApps() {
  const roots = [process.env.ProgramData || 'C:\\ProgramData', process.env.APPDATA]
    .filter(Boolean)
    .map((base) => path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  const out = [];
  async function walk(dir, depth) {
    if (depth > 3) return;
    let items;
    try { items = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of items) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p, depth + 1);
      else if (/\.lnk$/i.test(e.name) && !/uninstall|удал|readme|справк|help/i.test(e.name)) out.push({ name: e.name.replace(/\.lnk$/i, ''), path: p });
    }
  }
  for (const r of roots) await walk(r, 0);
  apps = out;
}

function findApps(q) {
  const t = q.toLowerCase();
  return apps
    .map((a) => {
      const n = a.name.toLowerCase();
      const score = n === t ? 4 : n.startsWith(t) ? 3 : n.split(/[\s\-_.]+/).some((w) => w.startsWith(t)) ? 2 : n.includes(t) ? 1 : 0;
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.a.name.length - y.a.name.length)
    .slice(0, 4)
    .map((x) => x.a);
}

const ENGINES = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  yandex: 'https://yandex.ru/search/?text=',
  bing: 'https://www.bing.com/search?q=',
};

async function query(q, engine) {
  q = String(q || '').trim();
  if (!q) return [];
  const res = [];
  const c = calc(q);
  if (c !== null) res.push({ kind: 'copy', icon: '=', title: fmt(c), sub: 'Результат. Enter копирует', value: String(Number(c.toPrecision(12))) });
  const u = convertUnits(q);
  if (u) res.push({ kind: 'copy', icon: '⇄', title: u.text, sub: 'Перевод единиц. Enter копирует', value: u.text });
  try {
    const cur = await convertCurrency(q);
    if (cur) res.push({ kind: 'copy', icon: '₽', title: cur.text, sub: 'Курс Банка России. Enter копирует', value: cur.text });
  } catch (_) { /* нет сети: просто пропускаем */ }
  for (const a of findApps(q)) res.push({ kind: 'app', icon: '▣', title: a.name, sub: 'Приложение', path: a.path });
  res.push({ kind: 'web', icon: '⌕', title: 'Искать «' + q + '»', sub: 'В браузере', url: (ENGINES[engine] || ENGINES.google) + encodeURIComponent(q) });
  res.push({ kind: 'ai', icon: '✦', title: 'Спросить ИИ', sub: 'Tab открывает чат', text: q });
  return res.slice(0, 8);
}

const knownApp = (p) => apps.some((a) => a.path === p);

module.exports = { scanApps, query, knownApp, calc, convertUnits, convertCurrency, fmt };
