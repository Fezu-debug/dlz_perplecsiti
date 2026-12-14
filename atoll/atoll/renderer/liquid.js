// Форма острова рисуется на canvas: нижний край — ряд пружин.
// Он тянется к курсору, пульсирует в такт музыке, а в дождь с него падают капли.
(function () {
  'use strict';
  const cv = document.getElementById('liquid');
  const ctx = cv.getContext('2d');
  const isl = document.getElementById('island');

  const N = 56;
  const y = new Float32Array(N);
  const v = new Float32Array(N);
  const mouse = { x: -9999, y: -9999 };
  const drops = [];
  let dpr = 1, W = 0, H = 0, last = performance.now(), lastDraw = 0, activeUntil = 0, pw = 0, ph = 0;

  const Liquid = { playing: false, level: 0, bands: null, rain: false, accent: '#6fd3c7' };
  window.Liquid = Liquid;

  function fit() {
    dpr = window.devicePixelRatio || 1;
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  addEventListener('resize', fit);
  fit();

  addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  document.addEventListener('mouseleave', () => { mouse.x = mouse.y = -9999; });

  function bandAt(i) {
    const b = Liquid.bands;
    if (!b) return 0;
    const k = (i / (N - 1)) * (b.length - 1);
    const a = Math.floor(k), c = Math.min(b.length - 1, a + 1);
    return b[a] + (b[c] - b[a]) * (k - a);
  }

  function step(now, r, open) {
    const dt = Math.min(2, (now - last) / 16.67);
    last = now;
    const amp = open ? 0.22 : 1;
    const dy = mouse.y - r.bottom;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const px = r.left + t * r.width;
      const taper = Math.pow(Math.sin(Math.PI * t), 0.6);
      let target = Math.sin(now / 900 + i * 0.35) * 0.9; // лёгкое дыхание
      if (dy > -2 && dy < 64) target += Math.exp(-Math.pow((px - mouse.x) / 44, 2)) * (1 - dy / 64) * 15; // тянется к курсору
      if (Liquid.playing) target += bandAt(i) * 22; // музыка
      target *= amp * taper;
      const l = y[i ? i - 1 : 0], rr = y[i < N - 1 ? i + 1 : N - 1];
      v[i] += ((target - y[i]) * 0.16 + (l + rr - 2 * y[i]) * 0.22) * dt;
      v[i] *= Math.pow(0.8, dt);
    }
    for (let i = 0; i < N; i++) y[i] += v[i] * dt;

    if (Liquid.rain && !open && Math.random() < 0.007 * dt) {
      drops.push({ x: r.left + r.width * (0.2 + Math.random() * 0.6), y: r.bottom, vy: 0, r: 2.6 });
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.vy += 0.2 * dt; d.y += d.vy * dt; d.r *= 0.998;
      if (d.y > H + 4) drops.splice(i, 1);
    }
  }

  function draw(r, rad) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const l = r.left, rt = r.right, top = r.top, bot = r.bottom;
    const x0 = l + rad, x1 = rt - rad, span = Math.max(1, x1 - x0);

    ctx.beginPath();
    ctx.moveTo(l + rad, top);
    ctx.lineTo(rt - rad, top);
    ctx.arcTo(rt, top, rt, top + rad, rad);
    ctx.lineTo(rt, bot - rad);
    ctx.arcTo(rt, bot, x1, bot, rad);
    ctx.lineTo(x1, bot + y[N - 1]);
    for (let i = N - 2; i >= 0; i--) {
      const ax = x0 + (i / (N - 1)) * span, ay = bot + y[i];
      const bx = x0 + ((i + 1) / (N - 1)) * span, by = bot + y[i + 1];
      ctx.quadraticCurveTo(bx, by, (ax + bx) / 2, (ay + by) / 2);
    }
    ctx.lineTo(x0, bot + y[0]);
    ctx.arcTo(l, bot, l, bot - rad, rad);
    ctx.lineTo(l, top + rad);
    ctx.arcTo(l, top, l + rad, top, rad);
    ctx.closePath();

    ctx.fillStyle = '#000';
    if (Liquid.playing && Liquid.level > 0.02) {
      ctx.shadowColor = Liquid.accent;
      ctx.shadowBlur = 8 + 22 * Liquid.level;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.stroke();

    ctx.fillStyle = '#000';
    for (const d of drops) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
  }

  function frame(now) {
    const r = isl.getBoundingClientRect();
    const open = isl.classList.contains('open');
    if (Math.abs(r.width - pw) > 0.5 || Math.abs(r.height - ph) > 0.5) { pw = r.width; ph = r.height; activeUntil = now + 900; }
    const near = mouse.y < r.bottom + 70 && mouse.x > r.left - 60 && mouse.x < r.right + 60;
    const busy = open || near || Liquid.playing || drops.length || now < activeUntil;
    // в покое хватает 15 кадров в секунду: процессор почти не нагружается
    if (!busy && now - lastDraw < 66) { requestAnimationFrame(frame); return; }
    lastDraw = now;
    const rad = Math.max(2, Math.min(parseFloat(getComputedStyle(isl).borderTopLeftRadius) || 18, r.height / 2, r.width / 2));
    step(now, r, open);
    draw(r, rad);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
