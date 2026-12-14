'use strict';
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, clipboard, nativeImage, shell, session, desktopCapturer } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const QRCode = require('qrcode');

const store = require('./lib/store');
const helper = require('./lib/helper');
const media = require('./lib/media');
const clips = require('./lib/clipboard');
const weather = require('./lib/weather');
const rem = require('./lib/reminders');
const ai = require('./lib/ai');
const cmd = require('./lib/commands');
const capture = require('./lib/capture');
const power = require('./lib/power');

// Размеры окна: свёрнутая пилюля и раскрытая панель. Остров всегда по центру верхнего края.
const SMALL = { w: 400, h: 72 };
const OPEN = { w: 600, h: 442 };

let win = null;
let tray = null;
let focusableNow = false;
let spectrumAsked = false;

const uid = () => crypto.randomBytes(6).toString('hex');
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => send('ui:open', 'home'));
  app.whenReady().then(start);
}

app.on('window-all-closed', () => { /* живём в трее */ });
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  clips.stop();
  media.stop();
  helper.stop();
  store.flush();
});

// ---------- окно ----------
function place(w, h) {
  if (!win || win.isDestroyed()) return;
  const b = screen.getPrimaryDisplay().bounds;
  win.setBounds({ x: b.x + Math.round((b.width - w) / 2), y: b.y, width: w, height: h });
}

function createWindow() {
  win = new BrowserWindow({
    width: SMALL.w, height: SMALL.h, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
    focusable: false, backgroundColor: '#00000000', title: 'Atoll',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  place(SMALL.w, SMALL.h);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setContentProtection(true); // остров не попадает на ваши скриншоты и записи
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('did-finish-load', () => {
    // Напоминания, которые сработали, но остались без ответа, показываем снова.
    for (const r of store.get().reminders) if (r.fired) send('rem:fire', r);
  });
}

// Окно по умолчанию не берёт фокус: клик по записи буфера вставляет её в то окно, где вы печатали.
function setFocusable(on) {
  if (!win || win.isDestroyed()) return;
  if (on === focusableNow) return;
  focusableNow = on;
  if (on) {
    // сначала запоминаем, где вы печатали, и только потом забираем фокус
    helper.send('remember:' + hwnd());
    win.setFocusable(true);
    setTimeout(() => { if (focusableNow && win && !win.isDestroyed()) win.focus(); }, 130);
  } else {
    win.setFocusable(false);
  }
}

function hwnd() {
  try {
    const b = win.getNativeWindowHandle();
    return (b.length >= 8 ? b.readBigUInt64LE(0) : BigInt(b.readUInt32LE(0))).toString();
  } catch (_) { return '0'; }
}

// ---------- запуск ----------
async function start() {
  store.load();
  setTimeout(() => helper.start(), 2500); // прогреваем помощника заранее, чтобы первая вставка была мгновенной

  // Системный звук для живого эквалайзера (Windows: loopback).
  session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((s) => cb({ video: s[0], audio: 'loopback' })).catch(() => cb({}));
  });
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(['media', 'display-capture'].includes(perm)));

  createWindow();
  createTray();
  registerShortcuts();

  clips.start(() => send('clip:update', clips.publicList()));
  media.start((m) => {
    send('media:update', m);
    if (m.playing && !spectrumAsked && win) {
      spectrumAsked = true;
      win.webContents.executeJavaScript('window.__atoll && window.__atoll.startSpectrum()', true).catch(() => {});
    }
  });
  capture.init({ preload: path.join(__dirname, 'preload.js'), onNotify: (t) => send('ui:toast', t) });
  cmd.scanApps().catch(() => {});
  setInterval(tickReminders, 1000);

  if (!app.isPackaged && process.env.ATOLL_HOOK) require(process.env.ATOLL_HOOK)({ win, ipcMain, app, send, store, clips, capture });
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Atoll');
  const build = () => Menu.buildFromTemplate([
    { label: 'Открыть остров  (Ctrl+Alt+I)', click: () => send('ui:open', 'home') },
    { label: 'Скриншот области  (Ctrl+Alt+S)', click: () => capture.area() },
    { type: 'separator' },
    { label: 'Запускать вместе с Windows', type: 'checkbox', checked: !!store.get().settings.autostart, click: (m) => { setAutostart(m.checked); tray.setContextMenu(build()); send('ui:settings', publicSettings()); } },
    { label: 'Выход', click: () => app.quit() },
  ]);
  tray.setContextMenu(build());
  tray.on('click', () => send('ui:open', 'home'));
}

function setAutostart(on) {
  store.get().settings.autostart = !!on;
  store.save();
  // Из установленной версии запускаем её саму. Из папки с кодом запускаем Electron с путём к проекту, без npm и без окна консоли.
  const opts = { openAtLogin: !!on, path: process.execPath };
  if (!app.isPackaged) opts.args = [app.getAppPath()];
  try { app.setLoginItemSettings(opts); } catch (_) { /* реестр недоступен */ }
}

function registerShortcuts() {
  const failed = [];
  const reg = (acc, fn) => { try { if (!globalShortcut.register(acc, fn)) failed.push(acc); } catch (_) { failed.push(acc); } };
  reg('Control+Alt+I', () => send('ui:toggle'));
  reg('Alt+Space', () => send('ui:open', 'search'));
  reg('Control+Alt+V', () => send('ui:open', 'clip'));
  reg('Control+Alt+A', () => send('ui:open', 'chat'));
  reg('Control+Alt+S', () => capture.area());
  reg('Control+Alt+Shift+S', () => capture.full());
  reg('Control+Alt+Q', () => capture.qr());
  reg('Control+Alt+C', () => win.webContents.executeJavaScript('window.__atoll && window.__atoll.pickColor()', true).catch(() => {}));
  reg('Control+Alt+M', () => helper.send('mute'));
  if (failed.length) {
    win.webContents.once('did-finish-load', () => send('ui:toast', { text: 'Сочетания заняты другой программой: ' + failed.join(', '), kind: 'error' }));
  }
}

// ---------- напоминания ----------
function tickReminders() {
  const now = Date.now();
  for (const r of store.get().reminders) {
    if (!r.fired && r.ts <= now) {
      r.fired = true;
      store.save();
      send('rem:fire', r);
      send('rem:update', store.get().reminders);
      shell.beep();
    }
  }
}
const pushReminders = () => { store.get().reminders.sort((a, b) => a.ts - b.ts); store.save(); send('rem:update', store.get().reminders); };

// ---------- полка ----------
const iconCache = new Map();
async function iconFor(p) {
  if (iconCache.has(p)) return iconCache.get(p);
  let img = nativeImage.createEmpty();
  try { img = await app.getFileIcon(p, { size: 'normal' }); } catch (_) { /* файл удалён */ }
  iconCache.set(p, img);
  return img;
}
async function shelfPublic() {
  return Promise.all(store.get().shelf.map(async (it) => ({
    id: it.id, name: it.name, path: it.path, exists: fs.existsSync(it.path), icon: (await iconFor(it.path)).toDataURL(),
  })));
}
const pushShelf = async () => send('shelf:update', await shelfPublic());

// ---------- состояние для интерфейса ----------
function publicSettings() {
  const { aiKeyEnc, ...rest } = store.get().settings; // зашифрованный ключ наружу не отдаём
  return { ...rest, hasKey: ai.hasKey() };
}

async function publicState() {
  const s = store.get();
  return {
    settings: publicSettings(), history: clips.publicList(), shelf: await shelfPublic(), note: s.note,
    reminders: s.reminders, chat: s.chat, providers: ai.PROVIDERS, version: app.getVersion(),
  };
}

const cleanMessages = (m) => (Array.isArray(m) ? m : [])
  .filter((x) => x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string')
  .map((x) => ({ role: x.role, content: x.content.slice(0, 20000) }));

let prevCpu = os.cpus();
function cpuLoad() {
  const cur = os.cpus();
  let idle = 0, total = 0;
  cur.forEach((c, i) => {
    for (const k in c.times) total += c.times[k] - prevCpu[i].times[k];
    idle += c.times.idle - prevCpu[i].times.idle;
  });
  prevCpu = cur;
  return total ? Math.round(100 * (1 - idle / total)) : 0;
}

// ---------- IPC ----------
ipcMain.handle('state:get', () => publicState());

ipcMain.on('island:resize', (_e, s) => { if (s && s.w > 0 && s.h > 0) place(Math.min(s.w, 900), Math.min(s.h, 700)); });
ipcMain.on('island:focusable', (_e, on) => setFocusable(!!on));
ipcMain.on('island:quit', () => app.quit());

const MEDIA_CMDS = new Set(['playpause', 'next', 'prev', 'volup', 'voldown', 'mute']);
ipcMain.on('media:cmd', (_e, c) => { if (MEDIA_CMDS.has(c)) helper.send(c); });

// буфер обмена
ipcMain.on('clip:paste', (_e, id) => {
  if (!clips.use(id)) return;
  if (focusableNow) {
    helper.send('restore');
    setFocusable(false);
    setTimeout(() => helper.send('paste'), 110);
  } else {
    helper.send('paste');
  }
});
ipcMain.on('clip:copy', (_e, id) => { clips.use(id); });
ipcMain.on('clip:pin', (_e, id) => clips.pin(id));
ipcMain.on('clip:del', (_e, id) => clips.remove(id));
ipcMain.on('clip:clear', () => clips.clear());

// полка
ipcMain.on('shelf:add', (_e, paths) => {
  const sh = store.get().shelf;
  for (const p of Array.isArray(paths) ? paths : []) {
    if (typeof p !== 'string' || sh.some((x) => x.path === p)) continue;
    sh.unshift({ id: uid(), path: p, name: path.basename(p) });
  }
  sh.splice(60);
  store.save();
  pushShelf();
  send('ui:open', 'shelf');
});
ipcMain.on('shelf:del', (_e, id) => { const sh = store.get().shelf; const i = sh.findIndex((x) => x.id === id); if (i >= 0) { sh.splice(i, 1); store.save(); pushShelf(); } });
ipcMain.on('shelf:clear', () => { store.get().shelf = []; store.save(); pushShelf(); });
ipcMain.on('shelf:drag', async (e, id) => {
  const sh = store.get().shelf;
  const files = (id === 'all' ? sh : sh.filter((x) => x.id === id)).map((x) => x.path).filter((p) => fs.existsSync(p));
  if (!files.length) return;
  e.sender.startDrag({ file: files[0], files, icon: await iconFor(files[0]) });
});

// заметка и напоминания
ipcMain.on('note:set', (_e, text) => { store.get().note = String(text).slice(0, 200000); store.save(); });
ipcMain.handle('rem:add', (_e, text) => {
  const r = rem.parseWhen(String(text));
  if (!r) return { error: 'time' };
  store.get().reminders.push({ id: uid(), ts: r.ts, text: r.text || 'Напоминание', fired: false });
  pushReminders();
  return { ok: true };
});
ipcMain.handle('rem:addAt', (_e, { ts, text }) => {
  if (!Number.isFinite(ts)) return { error: 'time' };
  store.get().reminders.push({ id: uid(), ts, text: String(text || 'Напоминание').slice(0, 200), fired: false });
  pushReminders();
  return { ok: true };
});
ipcMain.handle('rem:parse', (_e, text) => {
  const r = rem.parseWhen(String(text));
  return r ? { when: rem.formatWhen(r.ts), text: r.text } : null;
});
ipcMain.on('rem:done', (_e, id) => { const l = store.get().reminders; const i = l.findIndex((x) => x.id === id); if (i >= 0) { l.splice(i, 1); pushReminders(); } });
ipcMain.on('rem:snooze', (_e, id, min) => {
  const r = store.get().reminders.find((x) => x.id === id);
  if (r) { r.ts = Date.now() + Math.max(1, +min || 10) * 60000; r.fired = false; pushReminders(); }
});

// погода
ipcMain.handle('weather:search', async (_e, q) => {
  try { return { list: await weather.search(String(q).slice(0, 80)) }; } catch (_) { return { error: 'Город не найден. Проверьте подключение.' }; }
});
ipcMain.handle('weather:get', async (_e, p) => {
  try { return { data: await weather.forecast(+p.lat, +p.lon) }; } catch (_) { return { error: 'Нет данных о погоде. Проверьте подключение.' }; }
});

// ИИ
ipcMain.on('ai:chat', (_e, { id, messages }) => {
  ai.chat(String(id), cleanMessages(messages).slice(-30), {
    onChunk: (text) => send('ai:chunk', { id, text }),
    onDone: () => send('ai:done', { id }),
    onError: (message) => send('ai:error', { id, message }),
  });
});
ipcMain.on('ai:stop', (_e, id) => ai.stop(String(id)));
ipcMain.handle('ai:once', (_e, messages) => ai.once(cleanMessages(messages)));
ipcMain.on('ai:save', (_e, msgs) => { store.get().chat = cleanMessages(msgs).slice(-60); store.save(); });

// поиск
ipcMain.handle('cmd:query', (_e, q) => cmd.query(String(q).slice(0, 200), store.get().settings.engine));
ipcMain.handle('cmd:run', (_e, item) => {
  if (!item) return;
  if (item.kind === 'app' && cmd.knownApp(item.path)) shell.openPath(item.path);
  else if (item.kind === 'web' && /^https?:\/\//.test(item.url)) shell.openExternal(item.url);
  else if (item.kind === 'copy') clipboard.writeText(String(item.value));
});

// настройки
const ENGINES = ['google', 'duckduckgo', 'yandex', 'bing'];
const RULES = {
  accent: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
  aiProvider: (v) => ['groq', 'gemini', 'openrouter', 'custom'].includes(v),
  aiModel: (v) => typeof v === 'string' && v.length < 120,
  aiBase: (v) => typeof v === 'string' && (v === '' || /^https?:\/\//.test(v)),
  clipPaused: (v) => typeof v === 'boolean',
  clipLimit: (v) => Number.isFinite(v),
  keepOpen: (v) => typeof v === 'boolean',
  engine: (v) => ENGINES.includes(v),
};
ipcMain.handle('set:save', (_e, patch) => {
  const s = store.get().settings;
  for (const [k, v] of Object.entries(patch || {})) {
    if (RULES[k] && RULES[k](v)) s[k] = v;
    else if (k === 'autostart' && typeof v === 'boolean') setAutostart(v);
    else if (k === 'cities' && Array.isArray(v)) {
      s.cities = v.filter((c) => c && Number.isFinite(+c.lat) && Number.isFinite(+c.lon))
        .slice(0, 6).map((c) => ({ name: String(c.name).slice(0, 60), lat: +c.lat, lon: +c.lon }));
    }
  }
  store.save();
  return publicSettings();
});
ipcMain.handle('set:aiKey', (_e, key) => { ai.setKey(key); return publicSettings(); });

// система
ipcMain.handle('sys:stats', () => ({ cpu: cpuLoad(), mem: Math.round(100 * (1 - os.freemem() / os.totalmem())) }));
ipcMain.handle('sys:lid', async (_e, on) => {
  const r = await power.setLid(!!on);
  if (r.ok) { store.get().settings.lidOn = !!on; store.save(); }
  return r;
});

// захват экрана
ipcMain.on('cap:area', () => capture.area());
ipcMain.on('cap:full', () => capture.full());
ipcMain.on('cap:qr', () => capture.qr());

ipcMain.on('app:beep', () => shell.beep());
ipcMain.on('app:open', (_e, url) => { if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url); });
ipcMain.on('app:reveal', (_e, p) => { if (typeof p === 'string') shell.showItemInFolder(p); });
ipcMain.handle('app:copy', (_e, text) => { clipboard.writeText(String(text)); return true; });
ipcMain.handle('app:clipboard', () => clipboard.readText());
ipcMain.handle('app:qr', (_e, text) => QRCode.toDataURL(String(text).slice(0, 2000), { margin: 1, width: 240, errorCorrectionLevel: 'M' }));
