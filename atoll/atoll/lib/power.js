'use strict';
// Режим «работать с закрытой крышкой» через настройки электропитания Windows.
const { execFile } = require('child_process');

const run = (args) => new Promise((resolve, reject) => {
  execFile('powercfg', args, { windowsHide: true }, (err, _out, stderr) => (err ? reject(new Error(String(stderr || err.message).trim())) : resolve()));
});

async function setLid(on) {
  if (process.platform !== 'win32') return { ok: false, error: 'Только для Windows' };
  const value = on ? '0' : '1'; // 0: ничего не делать, 1: сон
  try {
    await run(['/setacvalueindex', 'SCHEME_CURRENT', 'SUB_BUTTONS', 'LIDACTION', value]);
    await run(['/setdcvalueindex', 'SCHEME_CURRENT', 'SUB_BUTTONS', 'LIDACTION', value]);
    await run(['/setactive', 'SCHEME_CURRENT']);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'Не удалось изменить схему питания. Запустите Atoll от имени администратора.' };
  }
}

module.exports = { setLid };
