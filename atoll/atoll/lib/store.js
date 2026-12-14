'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let file = '';
let data = null;
let timer = null;

const defaults = () => ({
  settings: {
    accent: '#6fd3c7',
    cities: [],
    aiProvider: 'groq',
    aiModel: '',
    aiBase: '',
    aiKeyEnc: '',
    clipPaused: false,
    clipLimit: 80,
    keepOpen: false,
    autostart: false,
    lidOn: false,
    engine: 'google',
  },
  history: [],
  shelf: [],
  note: '',
  reminders: [],
  chat: [],
});

function load() {
  file = path.join(app.getPath('userData'), 'atoll.json');
  const d = defaults();
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    data = { ...d, ...j, settings: { ...d.settings, ...(j.settings || {}) } };
  } catch (_) {
    data = d;
  }
  return data;
}

function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
}

function flush() {
  clearTimeout(timer);
  if (!data) return;
  try { fs.writeFileSync(file, JSON.stringify(data)); } catch (_) { /* диск недоступен */ }
}

module.exports = { load, save, flush, get: () => data };
