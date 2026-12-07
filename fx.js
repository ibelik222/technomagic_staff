// Фон: редкая магическая пыль, медленно всплывающая снизу вверх.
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
    var target = Math.round(Math.min(28, (W * H) / 50000));
    while (motes.length < target) motes.push(spawn(true));
    motes.length = target;
  }

  function pick(a) { return a[(Math.random() * a.length) | 0]; }

  function spawn(anywhere) {
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : H + 10,
      r: 1 + Math.random() * 1.6,
      vy: 0.08 + Math.random() * 0.17,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.002 + Math.random() * 0.004,
      color: pick(DUST),
    };
  }

  function burst(x, y, colors) {
    if (reduced) return;
    colors = colors || BRASS;
    for (var i = 0; i < 28; i++) {
      var a = Math.random() * Math.PI * 2;
      var s = 1 + Math.random() * 3;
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
      var x = m.x + Math.sin(m.sway) * 10;
      var fade = Math.min(1, m.y / (H * 0.25)); // гаснут у верхнего края
      glow(x, m.y, m.r, m.color, 0.3 * Math.max(0, fade));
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

  window.TMFX = { burst: burst, GREEN: ['111,207,151', '170,240,190', '201,164,92'] };
})();
