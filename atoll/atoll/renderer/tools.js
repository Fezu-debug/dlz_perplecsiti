(function (root) {
  'use strict';

  // Раскладка ЙЦУКЕН <-> QWERTY. Пары символов стоят в одинаковых позициях.
  const EN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,./" + '~QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>?' + '@#$^&|';
  const RU = 'ёйцукенгшщзхъфывапролджэячсмитьбю.' + 'ЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,' + '"№;:?/';
  const TO_RU = new Map([...EN].map((c, i) => [c, RU[i]]));
  const TO_EN = new Map([...RU].map((c, i) => [c, EN[i]]));

  function fixLayout(s) {
    const lat = (s.match(/[A-Za-z]/g) || []).length;
    const cyr = (s.match(/[А-Яа-яЁё]/g) || []).length;
    const map = lat >= cyr ? TO_RU : TO_EN;
    return [...s].map((c) => (map.has(c) ? map.get(c) : c)).join('');
  }

  const words = (s) => s.replace(/([a-zа-яё0-9])([A-ZА-ЯЁ])/g, '$1 $2').split(/[^A-Za-zА-Яа-яЁё0-9]+/).filter(Boolean);
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

  const cases = {
    upper: (s) => s.toUpperCase(),
    lower: (s) => s.toLowerCase(),
    sentence: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)([a-zа-яё])/g, (_m, a, b) => a + b.toUpperCase()),
    title: (s) => s.toLowerCase().replace(/(^|[\s\-_])([a-zа-яё])/g, (_m, a, b) => a + b.toUpperCase()),
    camel: (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join(''),
    snake: (s) => words(s).map((w) => w.toLowerCase()).join('_'),
    kebab: (s) => words(s).map((w) => w.toLowerCase()).join('-'),
  };

  const TR = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
    н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  function translit(s) {
    return [...s].map((c) => {
      const low = c.toLowerCase();
      if (!(low in TR)) return c;
      const t = TR[low];
      return c === low ? t : t.charAt(0).toUpperCase() + t.slice(1);
    }).join('');
  }

  function json(s, pretty) {
    try { return { text: JSON.stringify(JSON.parse(s), null, pretty ? 2 : 0) }; } catch (e) { return { error: 'Это не корректный JSON: ' + e.message }; }
  }

  function b64enc(s) {
    const bytes = new TextEncoder().encode(s);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }
  function b64dec(s) {
    try { return { text: new TextDecoder().decode(Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0))) }; } catch (_) { return { error: 'Это не корректный Base64' }; }
  }
  function urlDec(s) { try { return { text: decodeURIComponent(s) }; } catch (_) { return { error: 'Некорректная URL-строка' }; } }

  const lines = {
    sort: (s) => s.split('\n').sort((a, b) => a.localeCompare(b, 'ru')).join('\n'),
    uniq: (s) => [...new Set(s.split('\n'))].join('\n'),
    dropEmpty: (s) => s.split('\n').filter((l) => l.trim()).join('\n'),
    trim: (s) => s.split('\n').map((l) => l.trim()).join('\n'),
  };

  const stats = (s) => ({
    chars: s.length,
    words: (s.match(/\S+/g) || []).length,
    lines: s ? s.split('\n').length : 0,
  });

  root.Tools = { fixLayout, cases, translit, json, b64enc, b64dec, urlEnc: encodeURIComponent, urlDec, lines, stats };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Tools;
})(typeof window !== 'undefined' ? window : globalThis);
