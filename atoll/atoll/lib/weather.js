'use strict';
// Погода без ключей: прогноз MET Norway, поиск города через OpenStreetMap Nominatim.
const UA = 'Atoll/1.0 (personal desktop app)';
const cache = new Map();
const TTL = 10 * 60 * 1000;

const TEXT = [
  ['thunder', 'Гроза'], ['heavyrain', 'Ливень'], ['lightrain', 'Небольшой дождь'], ['rain', 'Дождь'],
  ['sleet', 'Мокрый снег'], ['snow', 'Снег'], ['fog', 'Туман'], ['clearsky', 'Ясно'],
  ['fair', 'Малооблачно'], ['partlycloudy', 'Переменная облачность'], ['cloudy', 'Облачно'],
];

function describe(code) {
  const night = /_night$/.test(code || '');
  const base = String(code || '').replace(/_(day|night|polartwilight)$/, '');
  const hit = TEXT.find(([k]) => base.includes(k));
  const text = hit ? hit[1] : '—';
  let emoji = '☁️';
  if (base.includes('thunder')) emoji = '⛈️';
  else if (base.includes('snow')) emoji = '❄️';
  else if (base.includes('sleet')) emoji = '🌨️';
  else if (base.includes('heavyrain')) emoji = '🌧️';
  else if (base.includes('rain')) emoji = night ? '🌧️' : '🌦️';
  else if (base.includes('fog')) emoji = '🌫️';
  else if (base.includes('clearsky')) emoji = night ? '🌙' : '☀️';
  else if (base.includes('fair')) emoji = night ? '🌙' : '🌤️';
  else if (base.includes('partlycloudy')) emoji = night ? '☁️' : '⛅';
  return { text, emoji };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function search(q) {
  const list = await getJson('https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=ru&q=' + encodeURIComponent(q));
  return list.map((x) => ({
    name: String(x.display_name).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 2).join(', '),
    full: x.display_name,
    lat: +x.lat,
    lon: +x.lon,
  }));
}

const sym = (d) => (d.next_1_hours || d.next_6_hours || d.next_12_hours || { summary: {} }).summary.symbol_code || '';
const day = (t) => new Date(t).toLocaleDateString('sv');

function build(j) {
  const ts = j.properties.timeseries;
  const first = ts[0];
  const inst = first.data.instant.details;
  const code = sym(first.data);
  const now = { temp: Math.round(inst.air_temperature), wind: Math.round(inst.wind_speed || 0), humidity: Math.round(inst.relative_humidity || 0), code, ...describe(code) };
  now.precip = (first.data.next_1_hours && first.data.next_1_hours.details.precipitation_amount) || 0;

  const hours = ts.slice(0, 24).map((e) => ({
    t: e.time,
    temp: Math.round(e.data.instant.details.air_temperature),
    precip: (e.data.next_1_hours && e.data.next_1_hours.details.precipitation_amount) || 0,
    emoji: describe(sym(e.data)).emoji,
  }));

  const byDay = new Map();
  for (const e of ts) {
    const k = day(e.time);
    const temp = e.data.instant.details.air_temperature;
    const noon = Math.abs(new Date(e.time).getHours() - 13);
    const g = byDay.get(k) || { date: k, min: temp, max: temp, best: 99, code: '' };
    g.min = Math.min(g.min, temp);
    g.max = Math.max(g.max, temp);
    if (noon < g.best && sym(e.data)) { g.best = noon; g.code = sym(e.data); }
    byDay.set(k, g);
  }
  const days = [...byDay.values()].slice(0, 7).map((g) => ({ date: g.date, min: Math.round(g.min), max: Math.round(g.max), emoji: describe(g.code).emoji }));

  // Предупреждение: осадки в ближайшие ~3 часа, если сейчас сухо.
  let warn = null;
  if (now.precip < 0.1) {
    for (let i = 1; i < Math.min(4, ts.length); i++) {
      const p = (ts[i].data.next_1_hours && ts[i].data.next_1_hours.details.precipitation_amount) || 0;
      if (p >= 0.2) {
        const snow = /snow|sleet/.test(sym(ts[i].data));
        warn = { kind: snow ? 'snow' : 'rain', inMin: Math.max(10, Math.round((new Date(ts[i].time) - Date.now()) / 60000)) };
        break;
      }
    }
  }
  return { now, hours, days, warn, updated: Date.now() };
}

async function forecast(lat, lon) {
  const key = lat.toFixed(2) + ',' + lon.toFixed(2);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const j = await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`);
  const data = build(j);
  cache.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { search, forecast, describe, build };
