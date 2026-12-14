'use strict';
// Что сейчас играет в Windows. Читает системный плеер через отдельный процесс PowerShell.
const readline = require('readline');
const helper = require('./helper');

let proc = null;
let last = { title: '', artist: '', playing: false, app: '' };
let listener = () => {};

function start(onUpdate) {
  listener = onUpdate;
  if (!helper.IS_WIN) return;
  try {
    proc = helper.spawnPs('media.ps1', ['ignore', 'pipe', 'ignore']);
    proc.on('error', () => { proc = null; });
    proc.on('exit', () => { proc = null; });
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      try {
        const j = JSON.parse(line.replace(/^\uFEFF/, ''));
        last = { title: j.title || '', artist: j.artist || '', playing: !!j.playing, app: j.app || '' };
        listener(last);
      } catch (_) { /* не JSON, пропускаем */ }
    });
  } catch (_) { proc = null; }
}

function stop() { try { if (proc) proc.kill(); } catch (_) { /* уже закрыт */ } proc = null; }

module.exports = { start, stop, get: () => last };
