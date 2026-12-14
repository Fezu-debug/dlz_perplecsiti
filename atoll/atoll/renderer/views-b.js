// Вкладки: Заметки, Погода, Чат, Поиск, Настройки.
(function () {
  'use strict';
  const { h, ico, pad, md } = A;
  const F = A.factories;
  const ICON = A.ICON;

  function fmtWhen(ts) {
    const d = new Date(ts), n = new Date();
    const day0 = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day0(d) - day0(n)) / 864e5);
    const time = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (diff === 0) return 'сегодня в ' + time;
    if (diff === 1) return 'завтра в ' + time;
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + ' в ' + time;
  }

  // ---------- Заметки и напоминания ----------
  F.notes = () => {
    let saveTimer = 0, seq = 0;
    const note = h('textarea', { class: 'field selectable', placeholder: 'Быстрая заметка. Сохраняется сама.', value: A.S.note, oninput: () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => api.send('note:set', note.value), 350); } });
    const hint = h('div', { class: 'parse' });
    const rin = h('input', { class: 'field selectable', placeholder: 'Напомнить: «через 30 минут позвонить»', oninput: () => preview(), onkeydown: (e) => { if (e.key === 'Enter') add(); } });
    const list = h('div', { class: 'reminders scroll' });

    async function preview() {
      const n = ++seq, v = rin.value.trim();
      if (!v) { hint.textContent = ''; return; }
      const r = await api.invoke('rem:parse', v);
      if (n !== seq) return;
      hint.textContent = r ? 'Сработает ' + r.when + (r.text ? ': ' + r.text : '') : 'Добавьте время: «через 20 минут», «завтра в 9:00» или «31.12 23:59»';
      hint.style.color = r ? '' : 'var(--dim)';
    }
    async function add() {
      const v = rin.value.trim();
      if (!v) return;
      const r = await api.invoke('rem:add', v);
      if (r.error) { preview(); return; }
      rin.value = ''; hint.textContent = '';
    }
    const quick = (label, ts) => h('button', { class: 'chip', text: label, onclick: async () => {
      await api.invoke('rem:addAt', { ts: ts(), text: rin.value.trim() || 'Напоминание' });
      rin.value = ''; hint.textContent = '';
    } });
    const tomorrow9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); };

    const view = {
      el: h('div', { class: 'notes' }, note, h('div', { class: 'sep' }),
        h('div', { class: 'row' }, h('div', { class: 'grow' }, rin), h('button', { class: 'btn primary', text: 'Добавить', onclick: add })),
        h('div', { class: 'row' }, quick('Через 10 минут', () => Date.now() + 600e3), quick('Через час', () => Date.now() + 3600e3), quick('Завтра в 9:00', tomorrow9), h('span', { class: 'grow' })),
        hint, list),
      update() {
        const rems = A.S.reminders;
        list.replaceChildren(...rems.map((r) => h('div', { class: 'rem' + (r.fired ? ' due' : '') },
          h('span', { class: 'when', text: r.fired ? 'пора' : fmtWhen(r.ts) }),
          h('span', { class: 'what', text: r.text }),
          r.fired ? h('button', { class: 'btn quiet', text: '+10 мин', onclick: () => api.send('rem:snooze', r.id, 10) }) : null,
          h('button', { class: 'ib', title: r.fired ? 'Готово' : 'Удалить', html: ico(r.fired ? 'M5 12l5 5L20 7' : ICON.close), onclick: () => api.send('rem:done', r.id) }))));
      },
      show() { view.update(); },
    };
    return view;
  };

  // ---------- Погода ----------
  F.weather = () => {
    let idx = 0, adding = false, seq = 0, timer = 0;
    const cities = h('div', { class: 'wx-cities' });
    const body = h('div', { class: 'col grow scroll', style: 'gap:12px' });

    const chip = (label, on, fn) => h('button', { class: 'chip' + (on ? ' on' : ''), text: label, onclick: fn });

    function searchUI() {
      const found = h('div', { class: 'found' });
      const input = h('input', { class: 'field selectable', placeholder: 'Название города', oninput: () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const n = ++seq, q = input.value.trim();
          if (q.length < 2) { found.replaceChildren(); return; }
          const r = await api.invoke('weather:search', q);
          if (n !== seq) return;
          if (r.error) { found.replaceChildren(h('div', { class: 'msg-err small', text: r.error })); return; }
          if (!r.list.length) { found.replaceChildren(h('div', { class: 'dim small', text: 'Ничего не найдено.' })); return; }
          found.replaceChildren(...r.list.map((c) => h('button', { onclick: async () => {
            A.S.settings = await api.invoke('set:save', { cities: [...A.S.settings.cities, { name: c.name, lat: c.lat, lon: c.lon }] });
            idx = A.S.settings.cities.length - 1; adding = false;
            render(); A.loadWeather(idx).then(render);
          } }, c.name, h('span', { class: 'faint small', text: '  ' + c.full.split(',').slice(-1)[0].trim() }))));
        }, 400);
      } });
      setTimeout(() => A.focusInput(input), 50);
      return h('div', { class: 'col' }, h('div', { class: 'h', text: A.S.settings.cities.length ? 'Добавить город' : 'Найдите свой город' }), input, found,
        !A.S.settings.cities.length ? null : h('button', { class: 'btn quiet', text: 'Отмена', onclick: () => { adding = false; render(); } }));
    }

    function render() {
      const cs = A.S.settings.cities;
      cities.replaceChildren(...cs.map((c, i) => chip(c.name.split(',')[0], i === idx && !adding, () => { idx = i; adding = false; render(); A.loadWeather(i).then(render); })),
        h('button', { class: 'chip', text: '＋ Город', onclick: () => { adding = true; render(); } }));
      if (!cs.length || adding) { body.replaceChildren(searchUI()); return; }
      if (idx >= cs.length) idx = 0;
      const d = A.wx[idx], err = A.wxErr[idx];
      if (!d) {
        body.replaceChildren(h('div', { class: 'empty' }, err ? [h('b', { text: 'Нет данных' }), err, h('div', {}, h('button', { class: 'btn', text: 'Повторить', onclick: () => { A.wxErr[idx] = ''; render(); A.loadWeather(idx).then(render); } }))] : 'Загружаю прогноз…'));
        return;
      }
      const remove = h('button', { class: 'ib', title: 'Убрать город', html: ico(ICON.close), onclick: async () => {
        const next = A.S.settings.cities.filter((_, i) => i !== idx);
        A.S.settings = await api.invoke('set:save', { cities: next });
        A.wx.splice(idx, 1); A.wxErr.splice(idx, 1); idx = 0; A.onWeather(); render();
      } });
      body.replaceChildren(
        h('div', { class: 'wx-now' },
          h('div', { class: 'wx-emoji', text: d.now.emoji }),
          h('div', { class: 'wx-temp', text: d.now.temp + '°' }),
          h('div', { class: 'col grow', style: 'gap:2px' }, h('div', { class: 'h', text: d.now.text }), h('div', { class: 'small dim', text: 'Ветер ' + d.now.wind + ' м/с, влажность ' + d.now.humidity + '%' }), h('div', { class: 'small faint', text: cs[idx].name })),
          remove),
        h('div', { class: 'wx-hours' }, d.hours.map((x) => h('div', { class: 'hour' },
          h('div', { class: 'small dim', text: pad(new Date(x.t).getHours()) }), h('div', { text: x.emoji }), h('div', { text: x.temp + '°' }),
          h('div', { class: 'p', text: x.precip >= 0.1 ? x.precip.toFixed(1) + ' мм' : '' })))),
        h('div', { class: 'wx-days' }, d.days.map((x, i) => h('div', { class: 'day' },
          h('span', { class: 'd', text: i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : new Date(x.date + 'T12:00:00').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' }) }),
          h('span', { text: x.emoji }),
          h('span', { class: 'mm' }, x.min + '°', h('b', { text: x.max + '°' }))))));
    }

    const view = {
      el: h('div', {}, cities, body),
      update() { render(); },
      show() { adding = false; render(); if (A.S.settings.cities.length) A.loadWeather(idx).then(render); },
    };
    return view;
  };

  // ---------- Чат ----------
  F.chat = () => {
    let msgs = A.S.chat.slice();
    let busy = null, current = null, bodyEl = null;
    const list = h('div', { class: 'msgs scroll' });
    const sendBtn = h('button', { class: 'btn primary', onclick: () => (busy ? stop() : send(input.value)) });
    const input = h('textarea', { class: 'field selectable', placeholder: 'Спросите что угодно', rows: '1',
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } },
      oninput: () => grow() });

    function grow() { input.style.height = '40px'; input.style.height = Math.min(96, input.scrollHeight) + 'px'; }
    function toBottom() { list.scrollTop = list.scrollHeight; }

    function bubble(m, last) {
      if (m.role === 'user') return h('div', { class: 'msg user', text: m.content });
      const body = h('div', { html: md(m.content) });
      if (last && busy) bodyEl = body;
      return h('div', { class: 'msg ai' }, body,
        !(last && busy) && m.content ? h('button', { class: 'btn quiet copy', text: 'Копировать', onclick: () => { api.invoke('app:copy', m.content); A.toast('Ответ скопирован', { ms: 1400 }); } }) : null);
    }

    function render() {
      sendBtn.textContent = busy ? 'Стоп' : 'Отправить';
      if (!msgs.length) {
        list.replaceChildren(h('div', { class: 'empty' }, A.S.settings.hasKey
          ? [h('b', { text: 'Чат готов' }), 'Спросите что угодно. Ctrl+Alt+A открывает его из любого места.']
          : [h('b', { text: 'Нужен ключ ИИ' }), 'Вставьте бесплатный ключ в настройках, и чат заработает.', h('div', {}, h('button', { class: 'btn primary', text: 'Открыть настройки', onclick: () => A.showTab('settings') }))]));
        return;
      }
      list.replaceChildren(...msgs.map((m, i) => bubble(m, i === msgs.length - 1)));
      toBottom();
    }

    function persist() { api.send('ai:save', msgs); }

    function send(text) {
      text = String(text).trim();
      if (!text || busy) return;
      if (!A.S.settings.hasKey) { A.toast('Добавьте ключ ИИ в настройках', { kind: 'error' }); A.showTab('settings'); return; }
      msgs.push({ role: 'user', content: text });
      current = { role: 'assistant', content: '' };
      msgs.push(current);
      input.value = ''; grow();
      busy = 'c' + Date.now();
      render();
      api.send('ai:chat', { id: busy, messages: msgs.slice(0, -1) });
    }
    function stop() { if (busy) api.send('ai:stop', busy); }
    function finish() { busy = null; bodyEl = null; if (current && !current.content) msgs.pop(); current = null; persist(); render(); }

    api.on('ai:chunk', ({ id, text }) => {
      if (id !== busy || !current) return;
      current.content += text;
      if (bodyEl) bodyEl.innerHTML = md(current.content);
      toBottom();
    });
    api.on('ai:done', ({ id }) => { if (id === busy) finish(); });
    api.on('ai:error', ({ id, message }) => {
      if (id !== busy) return;
      finish();
      list.append(h('div', { class: 'msg ai msg-err', text: message }));
      toBottom();
    });

    const view = {
      el: h('div', {},
        h('div', { class: 'row' }, h('div', { class: 'h grow', text: 'Чат' }), h('button', { class: 'btn quiet', text: 'Новый чат', onclick: () => { if (busy) stop(); msgs = []; persist(); render(); } })),
        list, h('div', { class: 'composer' }, h('div', { class: 'grow' }, input), sendBtn)),
      ask(text) { send(text); },
      update() { render(); },
      show() { render(); },
    };
    render();
    return view;
  };

  // ---------- Поиск ----------
  F.search = () => {
    let items = [], sel = 0, seq = 0, timer = 0;
    const list = h('div', { class: 'results scroll' });
    const input = h('input', { class: 'field selectable', placeholder: 'Программа, расчёт, валюта, единицы или запрос', spellcheck: 'false',
      oninput: () => { clearTimeout(timer); timer = setTimeout(run, 130); },
      onkeydown: (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); paint(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paint(); }
        else if (e.key === 'Enter') { e.preventDefault(); exec(items[sel]); }
        else if (e.key === 'Tab') { e.preventDefault(); askAi(); }
        else if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; items = []; paint(); }
      } });

    async function run() {
      const n = ++seq, q = input.value.trim();
      if (!q) { items = []; paint(); return; }
      const r = await api.invoke('cmd:query', q);
      if (n !== seq) return;
      items = r; sel = 0; paint();
    }
    function askAi() {
      const q = input.value.trim();
      if (!q) return;
      input.value = ''; items = []; paint();
      A.showTab('chat');
      A.views.chat.ask(q);
    }
    async function exec(it) {
      if (!it) return;
      if (it.kind === 'ai') { askAi(); return; }
      await api.invoke('cmd:run', it);
      if (it.kind === 'copy') A.toast('Скопировано: ' + it.title, { ms: 1800 });
      else { input.value = ''; items = []; paint(); A.setOpen(false); }
    }
    function paint() {
      if (!items.length) {
        list.replaceChildren(h('div', { class: 'empty' }, h('b', { text: 'Начните печатать' }), 'Запускайте программы, считайте «12*7,5», переводите «100 usd в rub» или «5 км в мили».'));
        return;
      }
      list.replaceChildren(...items.map((it, i) => h('div', { class: 'result' + (i === sel ? ' on' : ''), onclick: () => exec(it) },
        h('div', { class: 'ic', text: it.icon }),
        h('div', { class: 'grow' }, h('div', { class: 'tt1', text: it.title }), h('div', { class: 'small dim', text: it.sub })))));
      const on = list.querySelector('.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
    }

    const view = {
      el: h('div', { class: 'search' }, input, list),
      show() { paint(); A.focusInput(input); },
    };
    return view;
  };

  // ---------- Настройки ----------
  F.settings = () => {
    const root = h('div', { class: 'set scroll' });
    const cfg = () => A.S.settings;
    const save = async (patch) => { A.S.settings = await api.invoke('set:save', patch); if (patch.accent) A.applyAccent(patch.accent); };

    const row = (label, control, sub) => h('div', { class: 'setrow' }, h('div', { class: 'lab' }, label, sub ? h('div', { class: 'small dim', text: sub }) : null), control);
    const group = (title, ...rows) => h('div', { class: 'setgrp' }, h('div', { class: 'h', text: title }), ...rows);
    const sw = (get, set) => {
      const b = h('button', { class: 'switch' + (get() ? ' on' : ''), role: 'switch', 'aria-checked': String(!!get()), onclick: async () => {
        await set(!get());
        b.classList.toggle('on', !!get());
        b.setAttribute('aria-checked', String(!!get()));
      } });
      return b;
    };
    const select = (opts, value, change) => h('select', { class: 'field', onchange: (e) => change(e.target.value) },
      opts.map(([v, l]) => h('option', { value: v, text: l, selected: String(v) === String(value) })));

    const HINT = { groq: ['console.groq.com/keys', 'https://console.groq.com/keys'], gemini: ['aistudio.google.com/apikey', 'https://aistudio.google.com/apikey'], openrouter: ['openrouter.ai/keys', 'https://openrouter.ai/keys'] };
    const KEYS = [['Control+Alt+I', 'Показать или скрыть остров'], ['Alt+Space', 'Поиск'], ['Control+Alt+V', 'История буфера'], ['Control+Alt+A', 'Чат с ИИ'], ['Control+Alt+S', 'Скриншот области'], ['Control+Alt+Shift+S', 'Скриншот экрана'], ['Control+Alt+Q', 'QR с экрана'], ['Control+Alt+C', 'Пипетка'], ['Control+Alt+M', 'Выключить звук']];

    function paint() {
      const s = cfg();
      const keyIn = h('input', { class: 'field', type: 'password', placeholder: s.hasKey ? 'Ключ сохранён. Вставьте новый, чтобы заменить' : 'Вставьте ключ' });
      const prov = A.S.providers[s.aiProvider] || { model: '' };
      const hint = HINT[s.aiProvider];
      root.replaceChildren(
        group('Внешний вид',
          row('Цвет акцента', h('div', { class: 'swatches' }, ['#6fd3c7', '#9db4ff', '#f2b8d0', '#ffd27a', '#b9e07a', '#ff9f80'].map((c) =>
            h('button', { class: 'swatch' + (s.accent === c ? ' on' : ''), style: 'background:' + c, title: c, onclick: async () => { await save({ accent: c }); paint(); } }))))),
        group('Остров',
          row('Не сворачивать', sw(() => cfg().keepOpen, (v) => save({ keepOpen: v })), 'Остров остаётся раскрытым, пока вы его не закроете'),
          row('Запускать вместе с Windows', sw(() => cfg().autostart, (v) => save({ autostart: v }))),
          row('Поисковая система', select([['google', 'Google'], ['duckduckgo', 'DuckDuckGo'], ['yandex', 'Яндекс'], ['bing', 'Bing']], s.engine, (v) => save({ engine: v })))),
        group('Буфер обмена',
          row('Записывать историю', sw(() => !cfg().clipPaused, (v) => save({ clipPaused: !v })), 'Копии из менеджеров паролей не сохраняются'),
          row('Сколько хранить', select([[40, '40 записей'], [80, '80 записей'], [150, '150 записей'], [300, '300 записей']], s.clipLimit, (v) => save({ clipLimit: +v }))),
          row('Очистить историю', h('button', { class: 'btn danger', text: 'Очистить', onclick: () => { api.send('clip:clear'); A.toast('История очищена', { ms: 1500 }); } }), 'Закреплённые записи останутся')),
        group('ИИ',
          row('Сервис', select([['groq', 'Groq'], ['gemini', 'Google Gemini'], ['openrouter', 'OpenRouter'], ['custom', 'Свой адрес']], s.aiProvider, async (v) => { await save({ aiProvider: v }); paint(); })),
          hint ? row('Бесплатный ключ', h('button', { class: 'btn', text: hint[0], onclick: () => api.send('app:open', hint[1]) })) : null,
          row('Ключ', h('div', { class: 'row' }, keyIn, h('button', { class: 'btn primary', text: 'Сохранить', onclick: async () => {
            A.S.settings = await api.invoke('set:aiKey', keyIn.value);
            A.toast(A.S.settings.hasKey ? 'Ключ сохранён' : 'Ключ удалён', { ms: 1600 });
            paint();
          } })), 'Хранится на этом компьютере в зашифрованном виде'),
          row('Модель', h('input', { class: 'field', value: s.aiModel, placeholder: prov.model || 'название модели', onchange: (e) => save({ aiModel: e.target.value.trim() }) })),
          s.aiProvider === 'custom' ? row('Адрес API', h('input', { class: 'field', value: s.aiBase, placeholder: 'https://…/v1', onchange: (e) => save({ aiBase: e.target.value.trim() }) })) : null),
        group('Сочетания клавиш', ...KEYS.map(([k, d]) => row(d, h('span', { class: 'dim selectable', text: k.replace(/Control/g, 'Ctrl') })))),
        group('Atoll ' + A.S.version, row('Закрыть приложение', h('button', { class: 'btn danger', text: 'Выход', onclick: () => api.send('island:quit') }))));
    }

    const view = { el: root, update() { paint(); }, show() { paint(); } };
    return view;
  };
})();
