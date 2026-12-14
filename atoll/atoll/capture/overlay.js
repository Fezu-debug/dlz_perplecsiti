(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const sel = $('sel'), size = $('size'), bar = $('bar'), dim = $('dim'), hint = $('hint');
  let start = null, rect = null, locked = false;

  api.on('cap:init', (info) => { $('bg').src = info.src; });

  const norm = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

  function draw(r) {
    dim.style.display = 'none';
    Object.assign(sel.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    size.textContent = Math.round(r.w) + ' × ' + Math.round(r.h);
    Object.assign(size.style, { display: 'block', left: r.x + 'px', top: Math.max(4, r.y - 28) + 'px' });
  }

  function placeBar(r) {
    bar.style.display = 'flex';
    const bw = bar.offsetWidth, bh = bar.offsetHeight;
    const x = Math.min(innerWidth - bw - 8, Math.max(8, r.x + r.w - bw));
    const below = r.y + r.h + 10 + bh < innerHeight;
    Object.assign(bar.style, { left: x + 'px', top: (below ? r.y + r.h + 10 : Math.max(8, r.y - bh - 10)) + 'px' });
  }

  const done = (action) => { if (rect && rect.w > 3 && rect.h > 3) api.send('cap:done', { ...rect, action }); else api.send('cap:cancel'); };

  addEventListener('mousedown', (e) => {
    if (locked || e.button !== 0 || bar.contains(e.target)) return;
    hint.style.display = 'none';
    start = { x: e.clientX, y: e.clientY };
  });
  addEventListener('mousemove', (e) => {
    if (!start || locked) return;
    rect = norm(start, { x: e.clientX, y: e.clientY });
    draw(rect);
  });
  addEventListener('mouseup', () => {
    if (!start || locked) return;
    start = null;
    if (rect && rect.w > 3 && rect.h > 3) { locked = true; document.body.style.cursor = 'default'; placeBar(rect); }
    else { rect = null; sel.style.display = size.style.display = 'none'; dim.style.display = 'block'; }
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') api.send('cap:cancel');
    else if (e.key === 'Enter' && locked) done('copy');
    else if ((e.key === 's' || e.key === 'ы') && locked) done('save');
  });
  $('copy').addEventListener('click', () => done('copy'));
  $('save').addEventListener('click', () => done('save'));
  $('cancel').addEventListener('click', () => api.send('cap:cancel'));
})();
