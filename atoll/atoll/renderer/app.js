// Ядро интерфейса: раскрытие острова, живая пилюля, оповещения, таймер, музыка, события из главного процесса.
(async function () {
  'use strict';
  const { $, h, ico, pad, mmss, isInput } = A;

  const OPEN_W = 600, OPEN_H = 442, SMALL_W = 400, SMALL_H = 72;
  const isl = $('#island'), pill = $('#pill'), banner = $('#banner'), tabsEl = $('#tabs'), viewsEl = $('#views');

  A.S = await api.invoke('state:get');

  // ---------- акцент и «живой» цвет ----------
  function hue(s) { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x % 360; }
  function setLive() {
    const live = A.media.playing && A.media.title ? 'hsl(' + hue(A.media.title + A.media.artist) + ' 78% 66%)' : A.S.settings.accent;
    document.documentElement.style.setProperty('--live', live);
    Liquid.accent = live;
  }
  A.applyAccent = (c) => { document.documentElement.style.setProperty('--accent', c); setLive(); };

  // ---------- вкладки ----------
  const TABS = [
    ['home', 'Главная', 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
    ['clip', 'Буфер', 'M9 3h6v3H9z M7 5H5v16h14V5h-2'],
    ['shelf', 'Полка', 'M3 13l3-8h12l3 8v6H3z M3 13h5l1 3h6l1-3h5'],
    ['text', 'Текст', 'M4 7V4h16v3 M9 20h6 M12 4v16'],
    ['notes', 'Заметки', 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4'],
    ['weather', 'Погода', 'M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6 1.4A3.3 3.3 0 0 1 16.5 18z'],
    ['chat', 'Чат', 'M4 5h16v11H9l-5 4z'],
    ['search', 'Поиск', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l5 5'],
    ['settings', 'Настройки', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2'],
  ];
  for (const [id, label, d] of TABS) {
    tabsEl.append(h('button', { class: 'tab', 'data-tab': id, title: label, onclick: () => A.showTab(id), html: ico(d) + '<span>' + label + '</span>' }));
  }
  const pinBtn = h('button', { class: 'tab pin', title: 'Закрепить остров', html: ico(A.ICON.pin), onclick: () => { A.pinned = !A.pinned; pinBtn.classList.toggle('on', A.pinned); } });
  tabsEl.append(h('i', { class: 'sp' }), pinBtn);

  A.showTab = (id) => {
    if (!A.factories[id]) return;
    A.tab = id;
    if (!A.views[id]) {
      const v = A.factories[id]();
      v.el.classList.add('view');
      A.views[id] = v;
      viewsEl.append(v.el);
    }
    for (const [k, v] of Object.entries(A.views)) v.el.classList.toggle('on', k === id);
    for (const b of tabsEl.querySelectorAll('.tab[data-tab]')) b.classList.toggle('on', b.dataset.tab === id);
    if (A.views[id].show) A.views[id].show();
  };

  // ---------- раскрытие и сворачивание ----------
  let enterTimer = 0, leaveTimer = 0, shrinkTimer = 0, inside = false, bannerKey = '';
  let winSize = { w: SMALL_W, h: SMALL_H };
  const PILL_W = { clock: 150, timer: 150, music: 284, toast: 340, alert: 384 };

  // Окно подгоняется под пилюлю: вокруг неё нет «мёртвой зоны», которая перехватывала бы клики.
  const wantSize = () => (A.open ? { w: OPEN_W, h: OPEN_H } : { w: (PILL_W[isl.dataset.pill] || 150) + 40, h: SMALL_H });
  A.fitWindow = () => {
    const t = wantSize();
    clearTimeout(shrinkTimer);
    if (t.w === winSize.w && t.h === winSize.h) return;
    const apply = () => { winSize = wantSize(); api.send('island:resize', winSize); };
    // растём сразу, сжимаемся после анимации, чтобы пилюля не обрезалась
    if (t.w >= winSize.w && t.h >= winSize.h) apply(); else shrinkTimer = setTimeout(apply, 640);
  };

  A.setOpen = (v, tab) => {
    if (tab) A.showTab(tab);
    if (v === A.open) return;
    A.open = v;
    bannerKey = '';
    if (v) {
      A.fitWindow();
      requestAnimationFrame(() => requestAnimationFrame(() => { if (A.open) isl.classList.add('open'); }));
      if (A.views[A.tab] && A.views[A.tab].show && !tab) A.views[A.tab].show();
    } else {
      isl.classList.remove('open');
      if (isInput(document.activeElement)) document.activeElement.blur();
      api.send('island:focusable', false);
    }
    A.drawPill();
    A.fitWindow();
  };

  const canClose = () => !(A.pinned || A.S.settings.keepOpen || isInput(document.activeElement));
  function onEnter() {
    inside = true;
    clearTimeout(leaveTimer);
    if (!A.open) { clearTimeout(enterTimer); enterTimer = setTimeout(() => { if (inside) A.setOpen(true); }, 90); }
  }
  function onLeave() {
    inside = false;
    clearTimeout(enterTimer);
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => { if (!inside && A.open && canClose()) A.setOpen(false); }, 450);
  }
  // «Рядом с островом» считается по его реальным краям, а не по границам окна.
  document.addEventListener('mousemove', (e) => {
    const r = isl.getBoundingClientRect(), m = A.open ? 14 : 10;
    const near = e.clientX >= r.left - m && e.clientX <= r.right + m && e.clientY <= r.bottom + m;
    if (near) { if (!inside) onEnter(); } else if (inside) onLeave();
  });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) onLeave(); });
  // если окно потеряло фокус после ввода (клик в другую программу), остров убирается
  window.addEventListener('blur', () => setTimeout(() => { if (A.open && !inside && !A.pinned && !A.S.settings.keepOpen) A.setOpen(false); }, 250));

  // файлы, которые тащат на остров: раскрываемся и показываем полку
  document.addEventListener('dragenter', (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { onEnter(); A.setOpen(true, 'shelf'); }
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());

  // фокус нужен окну только пока вы печатаете
  document.addEventListener('focusin', (e) => { if (isInput(e.target)) api.send('island:focusable', true); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!isInput(document.activeElement)) api.send('island:focusable', false); }, 120));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isInput(document.activeElement)) { document.activeElement.blur(); return; }
    if (A.open) { A.pinned = false; pinBtn.classList.remove('on'); A.setOpen(false); }
  });

  // ---------- тосты и оповещения ----------
  let seq = 0;
  A.toastData = null;
  const actionButtons = (ctx, kind) => (ctx.actions || []).map((a) => h('button', {
    class: 'pbtn' + (a.main ? ' main' : ''), text: a.label,
    onclick: (e) => {
      e.stopPropagation();
      if (kind === 'alert') A.dismissAlert(ctx.id); else { A.toastData = null; A.drawPill(); }
      if (a.fn) a.fn();
    },
  }));

  A.toast = (text, o = {}) => {
    const id = ++seq, ms = o.ms || (o.actions ? 6500 : 3200);
    A.toastData = { id, text, kind: o.kind, actions: o.actions, swatch: /^#[0-9a-f]{6}$/i.test(o.swatch || '') ? o.swatch : null, until: Date.now() + ms };
    A.drawPill();
    setTimeout(() => { if (A.toastData && A.toastData.id === id) { A.toastData = null; A.drawPill(); } }, ms + 30);
  };
  A.alert = (a) => {
    if (a.id && A.alerts.some((x) => x.id === a.id)) return;
    a.id = a.id || 'a' + (++seq);
    A.alerts.push(a);
    A.drawPill();
  };
  A.dismissAlert = (id) => { A.alerts = A.alerts.filter((a) => a.id !== id); A.drawPill(); };

  // ---------- пилюля ----------
  let pillKey = '';
  function pillState() {
    if (A.alerts.length) return 'alert';
    if (A.toastData && Date.now() < A.toastData.until) return 'toast';
    if (A.timer.running) return 'timer';
    if (A.media.playing && A.media.title) return 'music';
    return 'clock';
  }

  function buildPill(st) {
    if (st === 'timer') return [h('span', { class: 'dotc' }), h('span', { class: 't', 'data-t': '' })];
    if (st === 'music') {
      return [h('div', { class: 'eq' }, h('i'), h('i'), h('i'), h('i')),
        h('div', { class: 'marq' }, h('b', { text: A.media.title }), A.media.artist ? h('span', { text: '  ' + A.media.artist }) : null)];
    }
    if (st === 'toast') {
      const t = A.toastData;
      return [t.swatch ? h('span', { class: 'dotc', style: 'background:' + t.swatch }) : null,
        h('span', { class: 'grow' + (t.kind === 'error' ? ' msg-err' : ''), text: t.text }), ...actionButtons(t, 'toast')];
    }
    if (st === 'alert') { const a = A.alerts[0]; return [h('span', { class: 'grow', text: a.text }), ...actionButtons(a, 'alert')]; }
    return [h('span', { class: 't', 'data-t': '' }), h('span', { class: 'sub', 'data-w': '' })];
  }

  function tickPill() {
    const t = pill.querySelector('[data-t]');
    if (t) {
      if (isl.dataset.pill === 'timer') t.textContent = mmss(A.timer.left);
      else { const d = new Date(); t.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    }
    const w = pill.querySelector('[data-w]');
    if (w) { const d = A.wx[0]; w.textContent = d ? d.now.emoji + ' ' + d.now.temp + '°' : ''; }
  }

  function refreshBanner() {
    const a = A.alerts[0];
    const t = A.toastData && Date.now() < A.toastData.until ? A.toastData : null;
    const src = a || t;
    banner.classList.toggle('on', !!(A.open && src));
    if (!(A.open && src)) { bannerKey = ''; return; }
    const key = (a ? 'a' + a.id + A.alerts.length : 't' + t.id);
    if (key === bannerKey) return;
    bannerKey = key;
    banner.replaceChildren(h('span', { class: 'grow', text: src.text }), ...actionButtons(src, a ? 'alert' : 'toast'));
  }

  A.drawPill = () => {
    const st = pillState();
    isl.dataset.pill = st;
    let key = st;
    if (st === 'alert') key += A.alerts[0].id + A.alerts.length;
    if (st === 'toast') key += A.toastData.id;
    if (st === 'music') key += A.media.title + '|' + A.media.artist;
    if (key !== pillKey) { pillKey = key; pill.replaceChildren(...buildPill(st).filter(Boolean)); }
    pill.classList.toggle('playing', !!A.media.playing);
    tickPill();
    refreshBanner();
    A.fitWindow();
  };

  // ---------- таймер ----------
  A.tickViews = () => { for (const v of Object.values(A.views)) if (v.tick) v.tick(); };
  A.timerStart = (sec) => { A.timer = { total: sec, left: sec, running: true, end: Date.now() + sec * 1000 }; A.drawPill(); A.tickViews(); };
  A.timerToggle = () => {
    const t = A.timer;
    if (t.running) { t.left = Math.max(0, Math.round((t.end - Date.now()) / 1000)); t.running = false; }
    else if (t.left > 0) { t.end = Date.now() + t.left * 1000; t.running = true; }
    A.drawPill(); A.tickViews();
  };
  A.timerReset = () => { A.timer = { total: 0, left: 0, running: false, end: 0 }; A.drawPill(); A.tickViews(); };

  function timerTick() {
    const t = A.timer;
    if (!t.running) return;
    t.left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
    if (t.left <= 0) {
      t.running = false;
      api.send('app:beep');
      A.alert({ id: 'timer', text: 'Таймер закончился', actions: [{ label: 'Ещё 5 минут', fn: () => A.timerStart(300) }, { label: 'Готово', main: true }] });
    }
  }

  // ---------- погода ----------
  let lastWarn = '';
  A.onWeather = () => {
    const d = A.wx[0];
    Liquid.rain = !!(d && d.now.precip >= 0.1);
    if (d && d.warn) {
      const key = d.warn.kind + Math.round(d.warn.inMin / 30);
      if (key !== lastWarn) {
        lastWarn = key;
        const city = A.S.settings.cities[0] ? A.S.settings.cities[0].name.split(',')[0] : '';
        A.toast('Через ~' + d.warn.inMin + ' мин ' + (d.warn.kind === 'snow' ? 'пойдёт снег' : 'пойдёт дождь') + (city ? ', ' + city : ''), { ms: 6500 });
      }
    }
    if (A.views.home) A.views.home.weather();
    A.drawPill();
  };
  A.loadWeather = async (i) => {
    const c = A.S.settings.cities[i];
    if (!c) return;
    const r = await api.invoke('weather:get', { lat: c.lat, lon: c.lon });
    if (r.data) { A.wx[i] = r.data; A.wxErr[i] = ''; } else A.wxErr[i] = r.error;
    if (i === 0) A.onWeather();
  };

  // ---------- музыка и спектр ----------
  const BANDS = 24;
  const bands = new Float32Array(BANDS);
  Liquid.bands = bands;
  let analyser = null, freq = null;

  async function startSpectrum() {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks().forEach((t) => t.stop());
      if (!stream.getAudioTracks().length) return false;
      const ac = new AudioContext();
      analyser = ac.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      ac.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser);
      freq = new Uint8Array(analyser.frequencyBinCount);
      return true;
    } catch (_) { analyser = null; return false; }
  }

  function bandLoop(now) {
    let sum = 0;
    for (let i = 0; i < BANDS; i++) {
      let target = 0;
      if (A.media.playing) {
        if (analyser) {
          if (i === 0) analyser.getByteFrequencyData(freq);
          const a = Math.floor(Math.pow(i / BANDS, 1.6) * 70) + 1, b = Math.floor(Math.pow((i + 1) / BANDS, 1.6) * 70) + 2;
          let m = 0;
          for (let k = a; k < b; k++) m = Math.max(m, freq[k]);
          target = m / 255;
        } else {
          target = Math.max(0, 0.38 + 0.3 * Math.sin(now / 240 + i * 0.7) * Math.sin(now / 410 + i * 1.3) + 0.12 * Math.sin(now / 130 + i * 2.1));
        }
      }
      bands[i] += (target - bands[i]) * (target > bands[i] ? 0.55 : 0.18);
      sum += bands[i];
    }
    Liquid.level = sum / BANDS;
    requestAnimationFrame(bandLoop);
  }
  requestAnimationFrame(bandLoop);

  // ---------- пипетка ----------
  A.pickColor = async () => {
    try {
      api.send('island:focusable', true);
      await new Promise((r) => setTimeout(r, 150));
      const r = await new EyeDropper().open();
      await api.invoke('app:copy', r.sRGBHex);
      A.toast('Цвет ' + r.sRGBHex.toUpperCase() + ' скопирован', { swatch: r.sRGBHex });
    } catch (_) { /* отмена */ }
    if (!isInput(document.activeElement)) api.send('island:focusable', false);
  };
  window.__atoll = { startSpectrum, pickColor: A.pickColor };

  // ---------- события из главного процесса ----------
  api.on('media:update', (m) => {
    A.media = m;
    Liquid.playing = !!m.playing;
    setLive();
    if (A.views.home) A.views.home.setMedia(m);
    A.drawPill();
  });
  api.on('clip:update', (l) => { A.S.history = l; if (A.views.clip) A.views.clip.update(); });
  api.on('shelf:update', (l) => { A.S.shelf = l; if (A.views.shelf) A.views.shelf.update(); });
  api.on('rem:update', (l) => {
    A.S.reminders = l;
    A.alerts = A.alerts.filter((a) => !a.rem || l.some((r) => r.id === a.rem && r.fired));
    if (A.views.notes) A.views.notes.update();
    A.drawPill();
  });
  api.on('rem:fire', (r) => A.alert({
    id: 'r' + r.id, rem: r.id, text: '⏰  ' + r.text,
    actions: [{ label: 'Готово', main: true, fn: () => api.send('rem:done', r.id) }, { label: '+10 мин', fn: () => api.send('rem:snooze', r.id, 10) }],
  }));
  api.on('ui:open', (tab) => A.setOpen(true, tab));
  api.on('ui:toggle', () => A.setOpen(!A.open));
  api.on('ui:settings', (s) => { A.S.settings = s; if (A.views.settings) A.views.settings.update(); });
  api.on('ui:toast', (t) => {
    const actions = [];
    if (t.kind === 'qr' && /^https?:\/\//.test(t.value || '')) actions.push({ label: 'Открыть', main: true, fn: () => api.send('app:open', t.value) });
    if (t.kind === 'shot' && t.file) actions.push({ label: 'Показать', fn: () => api.send('app:reveal', t.file) });
    const text = t.kind === 'qr' && t.value ? 'QR: ' + String(t.value).slice(0, 60) : t.text;
    A.toast(text, { kind: t.kind === 'error' ? 'error' : '', actions: actions.length ? actions : null });
  });

  // ---------- запуск ----------
  A.applyAccent(A.S.settings.accent);
  A.showTab('home');
  A.drawPill();
  setInterval(() => { timerTick(); A.drawPill(); A.tickViews(); }, 1000);
  if (A.S.settings.cities.length) A.loadWeather(0);
  setInterval(() => A.loadWeather(0), 15 * 60 * 1000);
})();
