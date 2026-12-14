'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Страница не получает доступ к Node: только каналы с известными префиксами.
const OK = /^(state|island|clip|shelf|note|rem|weather|ai|cmd|sys|cap|set|media|ui|app):/;
const guard = (ch) => { if (!OK.test(ch)) throw new Error('channel blocked: ' + ch); };

contextBridge.exposeInMainWorld('api', {
  invoke: (ch, ...a) => { guard(ch); return ipcRenderer.invoke(ch, ...a); },
  send: (ch, ...a) => { guard(ch); ipcRenderer.send(ch, ...a); },
  on: (ch, cb) => { guard(ch); ipcRenderer.on(ch, (_e, ...a) => cb(...a)); },
});

// Файлы, брошенные на остров: настоящие пути видны только здесь.
window.addEventListener('drop', (e) => {
  const files = e.dataTransfer && e.dataTransfer.files;
  if (!files || !files.length) return;
  const paths = [];
  for (const f of files) {
    try { const p = webUtils.getPathForFile(f); if (p) paths.push(p); } catch (_) { /* пропускаем */ }
  }
  if (paths.length) ipcRenderer.send('shelf:add', paths);
});
