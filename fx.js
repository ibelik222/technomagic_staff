// Фон: магическая пыль (фиолетовая) и искры (латунь), всплывающие снизу вверх.
// window.TMFX.burst(x, y, colors) — вспышка искр в точке экрана.
(function () {
  'use strict';

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canvas = document.getElementById('sparks');
  var ctx = canvas.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var W = 0, H = 0;
  var motes = [];
  var bursts = [];
  var running = false;

  var DUST = ['164,135,236', '126,182,255', '200,170,255'];
  var BRASS = ['201,164,92', '240,200,120'];

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var target = Math.round(Math.min(90, (W * H) / 16000));
    while (motes.length < target) motes.push(spawn(true));
    motes.length = target;
  }

  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  function spawn(anywhere) {
    var spark = Math.random() < 0.3;
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : H + 10,
      r: spark ? 0.8 + Math.random() * 1.2 : 1 + Math.random() * 2.2,
      vy: spark ? 0.35 + Math.random() * 0.6 : 0.12 + Math.random() * 0.3,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.004 + Math.random() * 0.01,
      color: spark ? pick(BRASS) : pick(DUST),
      spark: spark,
      tw: Math.random() * Math.PI * 2,
    };
  }

  function burst(x, y, colors) {
    if (reduced) return;
    colors = colors || BRASS;
    for (var i = 0; i < 46; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = 1.5 + Math.random() * 4.5;
      bursts.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1.5,
        life: 1, decay: 0.012 + Math.random() * 0.02,
        r: 1 + Math.random() * 1.8,
        color: pick(colors),
      });
    }
    start();
  }

  function frame() {
    if (!running) return;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      m.y -= m.vy;
      m.sway += m.swaySpeed;
      m.tw += 0.05;
      var x = m.x + Math.sin(m.sway) * (m.spark ? 6 : 14);
      var fade = Math.min(1, m.y / (H * 0.25)); // гаснут у верхнего края
      var alpha = (m.spark ? 0.75 : 0.45) * (0.6 + 0.4 * Math.sin(m.tw)) * Math.max(0, fade);
      glow(x, m.y, m.r, m.color, alpha);
      if (m.spark) {
        ctx.strokeStyle = 'rgba(' + m.color + ',' + alpha * 0.5 + ')';
        ctx.lineWidth = m.r * 0.8;
        ctx.beginPath();
        ctx.moveTo(x, m.y);
        ctx.lineTo(x, m.y + m.vy * 14);
        ctx.stroke();
      }
      if (m.y < -10) motes[i] = spawn(false);
    }

    for (var j = bursts.length - 1; j >= 0; j--) {
      var b = bursts[j];
      b.x += b.vx;
      b.y += b.vy;
      b.vx *= 0.96;
      b.vy = b.vy * 0.96 + 0.06;
      b.life -= b.decay;
      if (b.life <= 0) { bursts.splice(j, 1); continue; }
      glow(b.x, b.y, b.r, b.color, b.life);
    }

    ctx.globalCompositeOperation = 'source-over';
    requestAnimationFrame(frame);
  }

  function glow(x, y, r, color, alpha) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    g.addColorStop(0, 'rgba(' + color + ',' + alpha + ')');
    g.addColorStop(0.35, 'rgba(' + color + ',' + alpha * 0.35 + ')');
    g.addColorStop(1, 'rgba(' + color + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function start() {
    if (running || document.hidden) return;
    running = true;
    requestAnimationFrame(frame);
  }

  function stop() { running = false; }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else if (!reduced) start();
  });
  if (!reduced) start();

  // Лёгкий параллакс рунного круга за курсором.
  var sigil = document.querySelector('.sigil');
  if (sigil && !reduced && window.matchMedia('(pointer: fine)').matches) {
    window.addEventListener('pointermove', function (e) {
      var dx = (e.clientX / W - 0.5) * 16;
      var dy = (e.clientY / H - 0.5) * 16;
      sigil.style.translate = dx + 'px ' + dy + 'px';
    });
  }

  window.TMFX = { burst: burst, GREEN: ['111,207,151', '170,240,190', '201,164,92'] };
})();
