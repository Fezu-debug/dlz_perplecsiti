// Вкладки: Главная, Буфер, Полка, Текст.
(function () {
  'use strict';
  const { h, ico, pad, ago, mmss } = A;
  const F = A.factories;

  const ICON = {
    prev: 'M6 5v14 M19 5L9 12l10 7z',
    next: 'M18 5v14 M5 5l10 7-10 7z',
    play: 'M7 4l13 8-13 8z',
    pause: 'M8 5v14 M16 5v14',
    volDown: 'M4 10v4h4l5 4V6L8 10z M16.5 9.5a4 4 0 0 1 0 5',
    volUp: 'M4 10v4h4l5 4V6L8 10z M16 8.5a5 5 0 0 1 0 7 M18.5 6a8.5 8.5 0 0 1 0 12',
    area: 'M6 2v14a2 2 0 0 0 2 2h14 M2 6h14a2 2 0 0 1 2 2v14',
    screen: 'M3 4h18v12H3z M8 20h8 M12 16v4',
    pipette: 'M20.5 3.5a2.1 2.1 0 0 0-3 0L14 7l-1-1-2 2 5 5 2-2-1-1 3.5-3.5a2.1 2.1 0 0 0 0-3z M12 9l-8 8v3h3l8-8',
    qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 14h2v6h-4 M14 18v2',
    lid: 'M5 5h14v10H5z M2 19h20',
    mute: 'M4 9h4l5-4v14l-5-4H4z M17 9l4 6 M21 9l-4 6',
    pin: 'M12 17v5 M8 3h8l-1 7 3 4H6l3-4z',
    close: 'M6 6l12 12 M18 6L6 18',
  };
  A.ICON = ICON;

  // ---------- Главная ----------
  F.home = () => {
    const title = h('div', { class: 'np-title' });
    const artist = h('div', { class: 'np-artist' });
    const play = h('button', { class: 'ib big', title: 'Пауза или воспроизведение', onclick: () => api.send('media:cmd', 'playpause') });
    const mk = (path, tip, cmd) => h('button', { class: 'ib', title: tip, html: ico(path), onclick: () => api.send('media:cmd', cmd) });
    const np = h('div', { class: 'np' },
      h('div', {}, title, artist),
      h('div', { class: 'np-ctl' }, mk(ICON.prev, 'Назад', 'prev'), play, mk(ICON.next, 'Вперёд', 'next'),
        h('span', { class: 'grow' }), mk(ICON.volDown, 'Тише', 'voldown'), mk(ICON.volUp, 'Громче', 'volup')));

    const big = h('div', { class: 'clock-big' });
    const date = h('div', { class: 'clock-date' });
    const wx = h('div', { class: 'clock-wx' });
    const wxText = h('div', { class: 'small dim' });
    const clock = h('div', { class: 'clock', title: 'Открыть погоду', onclick: () => A.showTab('weather') }, big, date, wx, wxText);

    const tEl = h('div', { class: 'timer-time' });
    const tBtn = h('button', { class: 'btn primary', onclick: () => { if (A.timer.running || A.timer.left > 0) A.timerToggle(); else A.timerStart(25 * 60); } });
    const tReset = h('button', { class: 'btn quiet', text: 'Сброс', onclick: () => A.timerReset() });
    const presets = h('div', { class: 'presets' }, [5, 15, 25, 50].map((m) => h('button', { class: 'chip', text: m + ' мин', onclick: () => A.timerStart(m * 60) })));
    const timerBlk = h('div', { class: 'blk' }, h('div', { class: 'h', text: 'Таймер' }), tEl, presets, h('div', { class: 'row' }, tBtn, tReset));

    const meter = (label) => {
      const val = h('span');
      const bar = h('i');
      return {
        el: h('div', { class: 'meter' }, h('div', { class: 'lab' }, h('span', { text: label }), val), h('div', { class: 'bar' }, bar)),
        set(p, text) { val.textContent = text || p + '%'; bar.style.width = p + '%'; bar.classList.toggle('hot', p > 85); },
      };
    };
    const cpu = meter('Процессор'), ram = meter('Память'), bat = meter('Батарея');
    bat.el.style.display = 'none';
    const sysBlk = h('div', { class: 'blk' }, h('div', { class: 'h', text: 'Система' }), cpu.el, ram.el, bat.el);

    const q = (icon, label, tip, fn) => h('button', { class: 'q', title: tip, onclick: fn, html: ico(icon) + '<span>' + label + '</span>' });
    const lid = q(ICON.lid, 'Крышка', 'Работать с закрытой крышкой', async () => {
      const on = !A.S.settings.lidOn;
      const r = await api.invoke('sys:lid', on);
      if (r.ok) { A.S.settings.lidOn = on; paintLid(); A.toast(on ? 'Ноутбук работает с закрытой крышкой' : 'При закрытии крышки будет сон'); }
      else A.toast(r.error, { kind: 'error', ms: 5200 });
    });
    const paintLid = () => lid.classList.toggle('on', !!A.S.settings.lidOn);
    const quick = h('div', { class: 'blk' }, h('div', { class: 'h', text: 'Быстрые действия' }),
      h('div', { class: 'quick' },
        q(ICON.area, 'Область', 'Скриншот области. Ctrl+Alt+S', () => api.send('cap:area')),
        q(ICON.screen, 'Экран', 'Скриншот экрана. Ctrl+Alt+Shift+S', () => api.send('cap:full')),
        q(ICON.pipette, 'Пипетка', 'Взять цвет с экрана. Ctrl+Alt+C', () => A.pickColor()),
        q(ICON.qr, 'QR', 'Прочитать QR с экрана. Ctrl+Alt+Q', () => api.send('cap:qr')),
        lid,
        q(ICON.mute, 'Звук', 'Выключить или включить звук. Ctrl+Alt+M', () => api.send('media:cmd', 'mute'))));

    let beat = 0;
    async function stats() {
      try {
        const s = await api.invoke('sys:stats');
        cpu.set(s.cpu); ram.set(s.mem);
        if (navigator.getBattery) {
          const b = await navigator.getBattery();
          const none = b.charging && b.level === 1 && b.chargingTime === 0;
          bat.el.style.display = none ? 'none' : '';
          if (!none) bat.set(Math.round(b.level * 100), Math.round(b.level * 100) + '%' + (b.charging ? ', заряжается' : ''));
        }
      } catch (_) { /* окно закрывается */ }
    }

    const view = {
      el: h('div', { class: 'home' }, h('div', { class: 'home-top' }, np, clock), h('div', { class: 'home-bot' }, timerBlk, sysBlk, quick)),
      setMedia(m) {
        title.textContent = m.title || 'Ничего не играет';
        artist.textContent = m.title ? (m.artist || '') : 'Запустите музыку или видео';
        play.innerHTML = ico(m.playing ? ICON.pause : ICON.play);
      },
      weather() {
        const d = A.wx[0];
        wx.textContent = d ? d.now.emoji + '  ' + d.now.temp + '°' : '';
        wxText.textContent = d ? d.now.text : '';
      },
      tick() {
        const d = new Date();
        big.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
        date.textContent = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
        const t = A.timer;
        const idle = !t.running && t.left === 0;
        tEl.textContent = mmss(idle ? 25 * 60 : t.left);
        tEl.style.opacity = idle ? '.45' : '1';
        tBtn.textContent = t.running ? 'Пауза' : t.left > 0 ? 'Продолжить' : 'Старт';
        if (A.open && A.tab === 'home' && beat++ % 2 === 0) stats();
      },
      show() { paintLid(); view.tick(); view.setMedia(A.media); view.weather(); stats(); },
    };
    return view;
  };

  // ---------- Буфер ----------
  F.clip = () => {
    const q = h('input', { class: 'field', placeholder: 'Поиск по буферу', oninput: () => view.update() });
    const pause = h('button', { class: 'chip', onclick: async () => { A.S.settings = await api.invoke('set:save', { clipPaused: !A.S.settings.clipPaused }); paint(); } });
    const list = h('div', { class: 'cliplist scroll' });
    const paint = () => { pause.textContent = A.S.settings.clipPaused ? 'Запись на паузе' : 'Запись идёт'; pause.classList.toggle('on', !A.S.settings.clipPaused); };

    const view = {
      el: h('div', {}, h('div', { class: 'row' }, h('div', { class: 'grow' }, q), pause, h('button', { class: 'btn quiet', text: 'Очистить', onclick: () => api.send('clip:clear') })), list),
      update() {
        paint();
        const term = q.value.trim().toLowerCase();
        const all = A.S.history.filter((e) => !term || (e.type === 'text' && e.preview.toLowerCase().includes(term)));
        const items = [...all.filter((e) => e.pinned), ...all.filter((e) => !e.pinned)];
        if (!items.length) {
          list.replaceChildren(h('div', { class: 'empty' }, h('b', { text: term ? 'Ничего не найдено' : 'Пока пусто' }),
            term ? 'Попробуйте другое слово.' : 'Скопируйте текст или картинку, и они появятся здесь. Клик по записи вставит её туда, где вы печатали.'));
          return;
        }
        list.replaceChildren(...items.map((e) => h('div', { class: 'clip' + (e.pinned ? ' pinned' : ''), onclick: () => { api.send('clip:paste', e.id); A.toast('Вставлено', { ms: 1200 }); } },
          h('span', { class: 'pin-mark', html: e.pinned ? ico(ICON.pin, 'filled') : '' }),
          e.type === 'image' ? h('img', { src: e.url, alt: 'Картинка из буфера' }) : h('div', { class: 'pv', text: e.preview }),
          h('span', { class: 'meta', text: ago(e.ts) }),
          h('span', { class: 'acts' },
            h('button', { class: 'ib', title: e.pinned ? 'Открепить' : 'Закрепить', html: ico(ICON.pin), onclick: (ev) => { ev.stopPropagation(); api.send('clip:pin', e.id); } }),
            h('button', { class: 'ib', title: 'Удалить', html: ico(ICON.close), onclick: (ev) => { ev.stopPropagation(); api.send('clip:del', e.id); } })))));
      },
      show() { view.update(); },
    };
    return view;
  };

  // ---------- Полка ----------
  F.shelf = () => {
    const grid = h('div', { class: 'shelf scroll' });
    const all = h('button', { class: 'chip', title: 'Перетащите, чтобы унести все файлы сразу', text: 'Унести все', draggable: 'true', ondragstart: (ev) => { ev.preventDefault(); api.send('shelf:drag', 'all'); } });
    const view = {
      el: h('div', {}, h('div', { class: 'row' }, h('div', { class: 'h grow', text: 'Полка' }), all, h('button', { class: 'btn quiet', text: 'Очистить', onclick: () => api.send('shelf:clear') })), grid),
      update() {
        const items = A.S.shelf;
        all.style.display = items.length ? '' : 'none';
        if (!items.length) {
          grid.className = 'dropzone';
          grid.replaceChildren(h('div', { class: 'empty' }, h('b', { text: 'Перетащите файлы сюда' }), 'Они останутся на полке, пока вы их не уберёте. Потом перетащите их в любое окно.'));
          return;
        }
        grid.className = 'shelf scroll';
        grid.replaceChildren(...items.map((f) => h('div', {
          class: 'file' + (f.exists ? '' : ' gone'), draggable: 'true', title: f.path + (f.exists ? '' : ' (файл не найден)'),
          ondragstart: (ev) => { ev.preventDefault(); api.send('shelf:drag', f.id); },
          ondblclick: () => api.send('app:reveal', f.path),
        }, h('img', { src: f.icon, alt: '' }), h('div', { class: 'nm', text: f.name }),
        h('button', { class: 'x', title: 'Убрать с полки', html: ico(ICON.close), onclick: (ev) => { ev.stopPropagation(); api.send('shelf:del', f.id); } }))));
      },
      show() { view.update(); },
    };
    return view;
  };

  // ---------- Текст ----------
  F.text = () => {
    const T = window.Tools;
    const input = h('textarea', { class: 'field selectable', placeholder: 'Вставьте или введите текст, затем выберите действие', spellcheck: 'false', oninput: () => stats() });
    const info = h('div', { class: 'small dim grow' });
    const msg = h('div', { class: 'small msg-err' });
    const undo = [];

    function stats() { const s = T.stats(input.value); info.textContent = s.chars + ' симв., ' + s.words + ' слов, ' + s.lines + ' строк'; }
    function put(text) { undo.push(input.value); input.value = text; stats(); }
    function apply(fn) {
      msg.textContent = '';
      const r = fn(input.value);
      if (r && r.error) { msg.textContent = r.error; return; }
      put(typeof r === 'string' ? r : r.text);
    }
    const chip = (label, fn, tip) => h('button', { class: 'chip', title: tip || '', text: label, onclick: () => apply(fn) });

    const qrBox = h('div', { class: 'qr-pop', style: 'display:none' });
    const qrChip = h('button', { class: 'chip', text: 'QR', onclick: async () => {
      const src = input.value.trim();
      if (!src) return;
      const url = await api.invoke('app:qr', src);
      qrBox.style.display = 'flex';
      qrBox.replaceChildren(h('img', { src: url, alt: 'QR-код' }),
        h('div', { class: 'col' }, h('div', { text: 'QR-код готов' }), h('div', { class: 'small dim', text: 'Наведите на него камеру телефона.' }),
          h('button', { class: 'btn', text: 'Скрыть', onclick: () => { qrBox.style.display = 'none'; } })));
    } });

    const AI = [
      ['Перевести', 'Переведи текст на русский, а если он уже на русском, то на английский. Выведи только перевод.'],
      ['Исправить', 'Исправь орфографию, пунктуацию и грамматику. Сохрани смысл и стиль. Выведи только исправленный текст.'],
      ['Короче', 'Сократи текст, сохранив смысл. Выведи только результат.'],
      ['Объяснить', 'Объясни простыми словами и коротко, о чём этот текст.'],
    ];
    const ai = h('div', { class: 'grp' });
    const paintAi = () => ai.replaceChildren(...(A.S.settings.hasKey
      ? AI.map(([label, prompt]) => h('button', { class: 'chip', text: label, onclick: async (ev) => {
        const b = ev.currentTarget, src = input.value.trim();
        if (!src) return;
        b.textContent = '…';
        const r = await api.invoke('ai:once', [{ role: 'user', content: prompt + '\n\n' + src }]);
        b.textContent = label;
        if (r.error) msg.textContent = r.error; else { msg.textContent = ''; put(r.text); }
      } }))
      : [h('button', { class: 'chip', text: 'ИИ: добавьте ключ в настройках', onclick: () => A.showTab('settings') })]));

    const view = {
      el: h('div', { class: 'tt' },
        input,
        h('div', { class: 'groups' },
          h('div', { class: 'grp' }, chip('ABC', T.cases.upper), chip('abc', T.cases.lower), chip('Предложение', T.cases.sentence), chip('Заголовок', T.cases.title), chip('camelCase', T.cases.camel), chip('snake_case', T.cases.snake)),
          h('div', { class: 'grp' }, chip('Раскладка', T.fixLayout, 'ghbdtn превращается в привет и обратно'), chip('Транслит', T.translit), chip('Сортировка', T.lines.sort), chip('Без дублей', T.lines.uniq), chip('Без пустых', T.lines.dropEmpty), chip('Обрезать', T.lines.trim, 'Убрать пробелы по краям строк')),
          h('div', { class: 'grp' }, chip('JSON', (s) => T.json(s, true)), chip('Сжать JSON', (s) => T.json(s, false)), chip('В Base64', T.b64enc), chip('Из Base64', T.b64dec), chip('В URL', T.urlEnc), chip('Из URL', T.urlDec), qrChip),
          ai),
        qrBox, msg,
        h('div', { class: 'row' }, info,
          h('button', { class: 'btn quiet', text: 'Из буфера', onclick: async () => { put(await api.invoke('app:clipboard')); } }),
          h('button', { class: 'btn quiet', text: 'Отменить', onclick: () => { if (undo.length) { input.value = undo.pop(); stats(); } } }),
          h('button', { class: 'btn primary', text: 'Копировать', onclick: async () => { await api.invoke('app:copy', input.value); A.toast('Текст скопирован', { ms: 1500 }); } }))),
      show() { stats(); paintAi(); },
    };
    return view;
  };
})();
