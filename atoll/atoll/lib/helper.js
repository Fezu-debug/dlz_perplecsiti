'use strict';
// Постоянный процесс PowerShell: быстрые нажатия клавиш без запуска нового процесса каждый раз.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const IS_WIN = process.platform === 'win32';
let proc = null;

function scriptPath(name) {
  const dst = path.join(app.getPath('userData'), name);
  fs.writeFileSync(dst, fs.readFileSync(path.join(__dirname, 'ps', name), 'utf8'));
  return dst;
}

function spawnPs(name, stdio) {
  return spawn('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath(name)],
    { windowsHide: true, stdio });
}

function start() {
  if (!IS_WIN || proc) return;
  try {
    proc = spawnPs('keys.ps1', ['pipe', 'ignore', 'ignore']);
    proc.on('error', () => { proc = null; });
    proc.on('exit', () => { proc = null; });
  } catch (_) { proc = null; }
}

function send(cmd) {
  if (!IS_WIN) return;
  if (!proc) start();
  try { if (proc) proc.stdin.write(cmd + '\n'); } catch (_) { /* помощник упал, поднимется при следующей команде */ }
}

function stop() { try { if (proc) proc.kill(); } catch (_) { /* уже закрыт */ } proc = null; }

module.exports = { start, send, stop, spawnPs, IS_WIN };
