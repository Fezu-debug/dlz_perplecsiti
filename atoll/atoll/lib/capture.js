'use strict';
// Скриншоты области и экрана, QR с экрана. Сам остров исключён из захвата (setContentProtection).
const { app, BrowserWindow, desktopCapturer, screen, clipboard, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const jsQR = require('jsqr');

let notify = () => {};
let session = null; // { img, display, win }
let preloadPath = '';

const pad = (n) => String(n).padStart(2, '0');

function shotsDir() {
  const dir = path.join(app.getPath('pictures'), 'Atoll');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function stamp() {
  const d = new Date();
  return `Atoll-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
}

async function grab() {
  const display = screen.getPrimaryDisplay();
  const sf = display.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(display.size.width * sf), height: Math.round(display.size.height * sf) },
  });
  const src = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
  if (!src || src.thumbnail.isEmpty()) throw new Error('Экран недоступен');
  return { img: src.thumbnail, display };
}

function saveAndCopy(img) {
  const file = path.join(shotsDir(), stamp());
  fs.writeFileSync(file, img.toPNG());
  clipboard.writeImage(img);
  return file;
}

async function full() {
  try {
    const { img } = await grab();
    const file = saveAndCopy(img);
    notify({ text: 'Скриншот сохранён', kind: 'shot', file });
  } catch (e) { notify({ text: 'Не удалось сделать скриншот', kind: 'error' }); }
}

async function area() {
  if (session) return;
  try {
    const { img, display } = await grab();
    const tmp = path.join(app.getPath('temp'), 'atoll-frame.png');
    fs.writeFileSync(tmp, img.toPNG());
    const b = display.bounds;
    const win = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height,
      frame: false, resizable: false, movable: false, fullscreenable: false, skipTaskbar: true,
      alwaysOnTop: true, show: false, backgroundColor: '#000000',
      webPreferences: { preload: preloadPath, contextIsolation: true, sandbox: true },
    });
    session = { img, display, win };
    win.setAlwaysOnTop(true, 'screen-saver');
    win.on('closed', () => { session = null; });
    win.loadFile(path.join(__dirname, '..', 'capture', 'overlay.html'));
    win.webContents.once('did-finish-load', () => {
      win.webContents.send('cap:init', { src: pathToFileURL(tmp).href, w: display.size.width, h: display.size.height });
      win.show();
      win.focus();
    });
  } catch (e) { session = null; notify({ text: 'Не удалось сделать скриншот', kind: 'error' }); }
}

function finish(sel) {
  if (!session) return;
  const { img, display, win } = session;
  const sf = display.scaleFactor || 1;
  const size = img.getSize();
  const x = Math.max(0, Math.round(sel.x * sf));
  const y = Math.max(0, Math.round(sel.y * sf));
  const rect = {
    x, y,
    width: Math.max(1, Math.min(size.width - x, Math.round(sel.w * sf))),
    height: Math.max(1, Math.min(size.height - y, Math.round(sel.h * sf))),
  };
  const cut = img.crop(rect);
  win.close();
  if (sel.action === 'save') {
    const file = saveAndCopy(cut);
    notify({ text: 'Скриншот сохранён', kind: 'shot', file });
  } else {
    clipboard.writeImage(cut);
    notify({ text: 'Скриншот скопирован', kind: 'shot' });
  }
}

// ---------- QR ----------
function decodeImage(img) {
  let work = img;
  const size = img.getSize();
  if (size.width > 2400) work = img.resize({ width: 2400 });
  const { width, height } = work.getSize();
  const bgra = work.toBitmap();
  const rgba = new Uint8ClampedArray(bgra.length);
  for (let i = 0; i < bgra.length; i += 4) {
    rgba[i] = bgra[i + 2]; rgba[i + 1] = bgra[i + 1]; rgba[i + 2] = bgra[i]; rgba[i + 3] = 255;
  }
  const code = jsQR(rgba, width, height, { inversionAttempts: 'attemptBoth' });
  return code ? code.data : null;
}

async function qr() {
  try {
    const { img } = await grab();
    const text = decodeImage(img);
    if (text) {
      clipboard.writeText(text);
      notify({ text: 'QR прочитан и скопирован', kind: 'qr', value: text });
    } else {
      notify({ text: 'QR-код на экране не найден', kind: 'error' });
    }
  } catch (e) { notify({ text: 'Не удалось прочитать экран', kind: 'error' }); }
}

function init({ preload, onNotify }) {
  preloadPath = preload;
  notify = onNotify;
  ipcMain.on('cap:done', (_e, sel) => finish(sel));
  ipcMain.on('cap:cancel', () => { if (session) session.win.close(); });
}

module.exports = { init, area, full, qr, decodeImage };
