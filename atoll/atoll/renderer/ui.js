// Общие помощники интерфейса: сборка DOM, иконки, форматирование.
(function () {
  'use strict';

  const A = window.A = {
    S: null,            // состояние, присланное главным процессом
    tab: 'home',
    open: false,
    pinned: false,
    media: { title: '', artist: '', playing: false, app: '' },
    timer: { total: 0, left: 0, running: false, end: 0 },
    wx: [],             // прогноз по городам
    wxErr: [],
    alerts: [],
    factories: {},      // создаётся в views.js
    views: {},
  };

  const $ = (s, el = document) => el.querySelector(s);

  // h('div', {class: 'x', onclick: fn}, дети...). Значения идут через textContent и setAttribute, так что данные пользователя безопасны.
  // Свойство html принимает только статичные строки из кода (иконки).
  const h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') el.value = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  };

  const ico = (d, cls = '') => '<svg class="ico ' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');

  // Минимальный безопасный Markdown: блоки кода, `код`, **жирный**.
  function md(text) {
    return String(text).split('```').map((part, i) => {
      if (i % 2) return '<pre><code>' + esc(part.replace(/^[^\n]*\n/, '')) + '</code></pre>';
      return esc(part).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
    }).join('');
  }

  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 45) return 'сейчас';
    if (s < 3600) return Math.round(s / 60) + ' мин';
    if (s < 86400) return Math.round(s / 3600) + ' ч';
    if (s < 86400 * 7) return Math.round(s / 86400) + ' дн';
    return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  }

  const mmss = (sec) => pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  const isInput = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');

  // Окно острова не берёт фокус, пока вы не начнёте печатать.
  A.focusInput = (el) => {
    api.send('island:focusable', true);
    setTimeout(() => el && el.focus(), 70);
  };

  Object.assign(A, { $, h, ico, esc, pad, md, ago, mmss, isInput });
})();
