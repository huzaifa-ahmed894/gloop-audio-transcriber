(() => {
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Headline: words rise in (the one page-load moment)
  document.querySelectorAll('[data-split]').forEach((h) => {
    h.setAttribute('aria-label', h.textContent);
    h.innerHTML = h.textContent.split(' ').map((w, i) => `<span class="w" aria-hidden="true"><span style="--i:${i}">${w}</span></span>${i === 2 ? '<br>' : ''}`).join(' ');
  });

  // Scroll progress drives the hero parallax
  const hero = $('hero');
  const reels = document.querySelector('.reels');
  const onScroll = () => { hero.style.setProperty('--p', Math.min(scrollY / innerHeight, 1).toFixed(3)); reels.style.setProperty('--rot', (scrollY * 0.14).toFixed(1) + 'deg'); };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Cursor glow in the hero
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--mx', e.clientX - r.left + 'px');
    hero.style.setProperty('--my', e.clientY - r.top + 'px');
  });

  // Magnetic buttons
  document.querySelectorAll('[data-magnetic]').forEach((b) => {
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.25}px,${(e.clientY - r.top - r.height / 2) * 0.35}px)`;
    });
    b.addEventListener('pointerleave', () => (b.style.transform = ''));
  });

  // Sample card: plays when visible, tilts with the pointer
  const sample = $('sample'), tilt = $('tilt');
  new IntersectionObserver((es, o) => es[0].isIntersecting && (tilt.classList.add('play'), o.disconnect()), { threshold: 0.35 }).observe(sample);
  if (!calm) {
    tilt.addEventListener('pointermove', (e) => {
      const r = tilt.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      tilt.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg)`;
    });
    tilt.addEventListener('pointerleave', () => (tilt.style.transform = ''));
  }

  // Home <-> Studio with a colour curtain
  const home = $('home'), studio = $('tool'), curtain = $('curtain');
  const wipe = (kf) => curtain.animate(kf, { duration: calm ? 1 : 550, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' }).finished;
  let busy = false;
  async function go(toStudio) {
    if (busy || studio.hidden === !toStudio) return;
    busy = true;
    await wipe([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }]);
    home.hidden = toStudio; studio.hidden = !toStudio; document.body.classList.toggle('studio-open', toStudio);
    scrollTo(0, 0);
    await wipe([{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }]);
    curtain.style.transform = 'translateY(100%)'; busy = false;
  }
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => go(true)));
  $('back').onclick = () => go(false);
  $('logo').onclick = (e) => { e.preventDefault(); go(false); };
  // Nav: sliding highlight + scroll spy + compact on scroll
  const nav = $('nav'), links = $('links'), ind = $('ind');
  const anchors = [...links.querySelectorAll('a')];
  let active = null;
  const moveTo = (a) => {
    anchors.forEach((x) => x.classList.toggle('hot', x === a));
    if (!a) return (ind.style.opacity = 0);
    ind.style.width = a.offsetWidth + 'px'; ind.style.transform = `translateX(${a.offsetLeft - 4}px)`; ind.style.opacity = 1;
  };
  anchors.forEach((a) => { a.addEventListener('pointerenter', () => moveTo(a)); a.addEventListener('focus', () => moveTo(a)); });
  links.addEventListener('pointerleave', () => moveTo(active));
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { active = anchors.find((a) => a.getAttribute('href') === '#' + e.target.id) || null; moveTo(active); }
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['sample', 'facts', 'steps'].forEach((id) => spy.observe($(id)));
  new IntersectionObserver((es) => es[0].isIntersecting && (active = null, moveTo(null)), { threshold: 0.6 }).observe(hero);
  addEventListener('scroll', () => nav.classList.toggle('min', scrollY > 60), { passive: true });

  // Live timecode
  const tc = $('tc'), pad = (n) => String(n).padStart(2, '0');
  (function tick() {
    const f = Math.floor(performance.now() / 1000 * 24);
    tc.textContent = `${pad(Math.floor(f / 86400))}:${pad(Math.floor(f / 1440) % 60)}:${pad(Math.floor(f / 24) % 60)}:${pad(f % 24)}`;
    if (!calm) requestAnimationFrame(tick);
  })();

  // Symbiote edges: tendrils reach for the cursor, then pull back
  const cv = $('sym'), ctx = cv.getContext('2d');
  let W = 0, H = 0, S = 1, mouse = null, tend = [];
  function build() {
    const r = hero.getBoundingClientRect();
    if (r.width < 10) return;
    W = r.width; H = r.height;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = Math.min(W / 1400, 1) * 0.75 + 0.35;
    const per = Math.max(5, Math.round(H / 115)), n = 16;
    tend = [];
    for (const side of [-1, 1]) for (let i = 0; i < per; i++) {
      const y = (i + 0.5 + (Math.random() - 0.5) * 0.5) * H / per, ax = side < 0 ? -4 : W + 4;
      tend.push({ side, ax, ay: y, rest: (45 + Math.random() * 95) * S, ang: (Math.random() - 0.5) * 0.9, ph: Math.random() * 6.28, w0: (12 + Math.random() * 9) * S, n,
        p: Array.from({ length: n + 1 }, () => ({ x: ax, y })) });
    }
  }
  const R = () => 430 * S, REACH = () => 300 * S;
  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // base mass along each edge
    for (const side of [-1, 1]) {
      ctx.beginPath();
      const ex = side < 0 ? 0 : W;
      ctx.moveTo(ex, 0);
      for (let y = 0; y <= H + 12; y += 12) {
        let th = 14 * S + 9 * S * Math.sin(y * 0.02 + t * 0.8) + 7 * S * Math.sin(y * 0.057 - t * 1.1);
        if (mouse) {
          const dy = Math.abs(y - mouse.y), dx = side < 0 ? mouse.x : W - mouse.x;
          if (dy < 260 && dx < R()) th += 46 * S * (1 - dy / 260) * (1 - dx / R());
        }
        ctx.lineTo(ex - side * th, y);
      }
      ctx.lineTo(ex, H); ctx.closePath();
      ctx.fillStyle = '#c2410c'; ctx.fill();
    }
    for (const d of tend) {
      const dx0 = -d.side * Math.cos(d.ang), dy0 = Math.sin(d.ang), sw = Math.sin(t * 1.4 + d.ph) * 0.2;
      const cs = Math.cos(sw), sn = Math.sin(sw);
      const rx = d.ax + (dx0 * cs - dy0 * sn) * d.rest, ry = d.ay + (dy0 * cs + dx0 * sn) * d.rest;
      let tx = rx, ty = ry, s = 0;
      if (mouse) {
        const mx = mouse.x - d.ax, my = mouse.y - d.ay, dist = Math.hypot(mx, my) || 1;
        s = Math.max(0, 1 - dist / R());
        if (s > 0) {
          const L = Math.min(dist, d.rest + REACH() * s), k = Math.min(1, s * 2.4);
          tx = rx + (d.ax + mx / dist * L - rx) * k; ty = ry + (d.ay + my / dist * L - ry) * k;
        }
      }
      const vx = tx - d.ax, vy = ty - d.ay, len = Math.hypot(vx, vy) || 1, px = -vy / len, py = vx / len;
      const bend = Math.sin(t * 1.6 + d.ph) * 16 * S, cx = d.ax + vx * 0.5 + px * bend, cy = d.ay + vy * 0.5 + py * bend;
      const amp = (5 + 10 * s) * S;
      d.p.forEach((pt, j) => {
        if (j === 0) { pt.x = d.ax; pt.y = d.ay; return; }
        const u = j / d.n, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
        const wig = Math.sin(u * 5 - t * 3 + d.ph) * amp * u;
        const gx = a * d.ax + b * cx + c * tx + px * wig, gy = a * d.ay + b * cy + c * ty + py * wig;
        const e = 0.2 - u * 0.1;
        pt.x += (gx - pt.x) * e; pt.y += (gy - pt.y) * e;
      });
      for (let j = 0; j < d.n; j++) {
        const u = j / d.n, w = d.w0 * Math.pow(1 - u, 0.85) + 4;
        ctx.strokeStyle = '#c2410c'; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(d.p[j].x, d.p[j].y); ctx.lineTo(d.p[j + 1].x, d.p[j + 1].y); ctx.stroke();
      }
      const tip = d.p[d.n]; ctx.fillStyle = '#c2410c'; ctx.beginPath(); ctx.arc(tip.x, tip.y, 6 * S + 2, 0, 6.283); ctx.fill();
    }
  }
  build();
  new ResizeObserver(build).observe(hero);
  hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; });
  hero.addEventListener('pointerleave', () => (mouse = null));
  if (calm) { for (let i = 0; i < 40; i++) draw(0); }
  else (function loop(ts) {
    requestAnimationFrame(loop);
    if (!hero.offsetParent || document.hidden || !W) return;
    const r = hero.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    draw(ts / 1000);
  })(0);
})();
