'use strict';
// История буфера: текст и картинки, закрепление, поиск делает интерфейс.
const { clipboard, nativeImage, app } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const store = require('./store');

let timer = null;
let lastText = null;
let lastImg = null;
let notify = () => {};

const dir = () => path.join(app.getPath('userData'), 'clips');
const uid = () => crypto.randomBytes(6).toString('hex');
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');

// Менеджеры паролей помечают копии этим форматом Windows: такие записи не сохраняем.
function isPrivate() {
  try {
    const b = clipboard.readBuffer('ExcludeClipboardContentFromMonitorProcessing');
    return !!(b && b.length);
  } catch (_) { return false; }
}

function stillUsed(file, except) {
  return store.get().history.some((e) => e !== except && e.file === file);
}

function trim() {
  const s = store.get().settings;
  const limit = Math.max(10, Math.min(500, s.clipLimit || 80));
  const h = store.get().history;
  let free = 0;
  for (let i = 0; i < h.length; i++) {
    if (h[i].pinned) continue;
    if (++free > limit) {
      const [drop] = h.splice(i, 1);
      i--;
      if (drop.file && !stillUsed(drop.file, drop)) fs.unlink(drop.file, () => {});
    }
  }
}

function add(entry) {
  const h = store.get().history;
  const i = entry.type === 'text'
    ? h.findIndex((x) => x.type === 'text' && x.text === entry.text)
    : h.findIndex((x) => x.hash === entry.hash);
  if (i >= 0) { entry.pinned = h[i].pinned; entry.id = h[i].id; h.splice(i, 1); }
  h.unshift(entry);
  trim();
  store.save();
  notify();
}

function poll() {
  if (store.get().settings.clipPaused) return;
  let text = '';
  try { text = clipboard.readText(); } catch (_) { /* буфер занят */ }
  if (text && text.trim()) {
    if (text === lastText) return;
    lastText = text; lastImg = null;
    if (isPrivate()) return;
    add({ id: uid(), type: 'text', text: text.slice(0, 100000), ts: Date.now(), pinned: false });
    return;
  }
  let img;
  try { img = clipboard.readImage(); } catch (_) { return; }
  if (!img || img.isEmpty()) return;
  const hash = md5(img.toBitmap());
  if (hash === lastImg) return;
  lastImg = hash; lastText = null;
  if (isPrivate()) return;
  fs.mkdirSync(dir(), { recursive: true });
  const file = path.join(dir(), hash + '.png');
  if (!fs.existsSync(file)) fs.writeFileSync(file, img.toPNG());
  const { width, height } = img.getSize();
  add({ id: uid(), type: 'image', file, hash, w: width, h: height, ts: Date.now(), pinned: false });
}

function start(onChange) {
  notify = onChange;
  fs.mkdirSync(dir(), { recursive: true });
  // Не записываем то, что лежало в буфере до запуска.
  try { lastText = clipboard.readText(); } catch (_) { /* пусто */ }
  timer = setInterval(poll, 700);
}

function stop() { clearInterval(timer); }

function publicList() {
  return store.get().history.map((e) => (e.type === 'text'
    ? { id: e.id, type: 'text', preview: e.text.slice(0, 320), len: e.text.length, ts: e.ts, pinned: e.pinned }
    : { id: e.id, type: 'image', url: pathToFileURL(e.file).href, w: e.w, h: e.h, ts: e.ts, pinned: e.pinned }));
}

const find = (id) => store.get().history.find((e) => e.id === id);

// Кладёт запись в буфер и поднимает её наверх истории. Возвращает true, если запись нашлась.
function use(id) {
  const e = find(id);
  if (!e) return false;
  if (e.type === 'text') { lastText = e.text; clipboard.writeText(e.text); }
  else {
    const img = nativeImage.createFromPath(e.file);
    lastImg = md5(img.toBitmap());
    clipboard.writeImage(img);
  }
  const h = store.get().history;
  h.splice(h.indexOf(e), 1);
  e.ts = Date.now();
  h.unshift(e);
  store.save();
  notify();
  return true;
}

function pin(id) { const e = find(id); if (e) { e.pinned = !e.pinned; store.save(); notify(); } }

function remove(id) {
  const e = find(id);
  if (!e) return;
  const h = store.get().history;
  h.splice(h.indexOf(e), 1);
  if (e.file && !stillUsed(e.file, e)) fs.unlink(e.file, () => {});
  store.save(); notify();
}

function clear() {
  const h = store.get().history;
  store.get().history = h.filter((e) => e.pinned);
  for (const e of h) if (!e.pinned && e.file && !stillUsed(e.file, e)) fs.unlink(e.file, () => {});
  store.save(); notify();
}

module.exports = { start, stop, publicList, use, pin, remove, clear };
