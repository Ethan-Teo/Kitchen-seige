/* =====================================================================
   VFX: light, smoke, marks on the floor and the big moments

   A drawing-only layer over the game. It never changes the simulation: once a frame it looks at what
   is new in G.fx, on the pests and on the appliances, and adds
     - light: hot shots, blasts, beams, fires and the appliances themselves light the kitchen
     - volume: fireballs and smoke built from shaded puffs, sparks, shards, drops and embers
     - marks: scorches, sauce, frost and puddles that stay on the floor a while, then fade
     - big moments: a boss's entrance and its end, abilities, round clears, a rippling shockwave
     - air: dust, flour, snow or steam drifting through each kind of kitchen
   renderWorld calls Vfx.frame, floor, front and light. With "Full effects" off or in performance mode it
   draws nothing, and on a slow device it steps itself down (Vfx.q: 2 all, 1 lighter, 0 marks and light only).
   ===================================================================== */
const Vfx = (() => {
  const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), c01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const MAXP = 520, MAXD = 70, LS = 0.25;
  const V = { q: 2, lock: false, P: [], B: [], D: [], F: [], S: [], Q: [], dim: 0, dimTo: 0, dimT: 0, boss: null, motes: [], map: null, last: 0, fresh: true, tw: new Map(), seen: new Set(), slow: 0, fast: 0, round: false, kick: 0, dt: 0, real: 0 };
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const on = () => !lowFx();
  const calm = () => !!(Profile.settings && Profile.settings.shake === false);

  /* ---------------- colours ---------------- */
  function rgbOf(c){
    let m;
    if ((m = /^#([0-9a-f]{6})/i.exec(c || ''))){ const n = parseInt(m[1], 16); return [n >> 16, n >> 8 & 255, n & 255]; }
    if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c || ''))) return [1, 2, 3].map(i => parseInt(m[i] + m[i], 16));
    if ((m = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c || ''))) return [+m[1], +m[2], +m[3]];
    return [255, 176, 92];
  }
  /* what a blast is made of, from its colour */
  const FAM = {
    fire:   ['#fffbe6', '#ffe27a', '#ffb23e', '#f27a22', '#c0603a', '#a07a66', '#a59082', '#b3a497'],
    frost:  ['#ffffff', '#eefaff', '#cdeeff', '#a6dbf7', '#8fc8ea', '#a9cfe4', '#c4dde9', '#d8e8ef'],
    toxic:  ['#fbffe0', '#dcf58a', '#a8d84e', '#79b43a', '#567f34', '#4f6239', '#535c44', '#585c4e'],
    arcane: ['#fff2ff', '#e9c6ff', '#c08cff', '#9259e6', '#6b43ad', '#554179', '#4e4562', '#524c5c'],
    sauce:  ['#fff0dc', '#ff9a7a', '#ee5140', '#cc3029', '#96261f', '#6d352b', '#5d423a', '#5a4c46'],
    flour:  ['#ffffff', '#fffdf6', '#fbf4e4', '#f3e8d2', '#e9dcc4', '#e2d6c0', '#ddd3c2', '#dad2c4'],
    dust:   ['#f4e8d4', '#ecdcc2', '#e0cba9', '#d2ba97', '#c5ad8c', '#bba686', '#b5a288', '#b0a08a'],
    smoke:  ['#8b7d74', '#7a6d65', '#6d615a', '#625852', '#5b524d', '#5a534f', '#5f5955', '#67615d']
  };
  const famCache = {};
  function famOf(c){
    if (famCache[c]) return famCache[c];
    const [r, g, b] = rgbOf(c), mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0;
    let h = 0; const d = mx - mn || 1;
    if (mx === r) h = ((g - b) / d + 6) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60;
    const f = s < 0.13 ? 'flour' : h < 8 || h > 335 ? 'sauce' : h < 66 ? 'fire' : h < 165 ? 'toxic' : h < 232 ? 'frost' : 'arcane';
    return famCache[c] = f;
  }

  /* ---------------- pre-drawn sprites ---------------- */
  const puffC = {}, lightC = {}, markC = {};
  /* a shaded puff: lobes with a lit top left and a shadow side; stage 0 (hottest) to 7 (cold smoke) */
  function puff(fam, stage, shape){
    const key = fam + stage + shape;
    if (puffC[key]) return puffC[key];
    const c = puffC[key] = cv(72, 72), g = c.getContext('2d'), base = rgbOf(FAM[fam][stage]), hot = stage < 3 && fam !== 'dust' && fam !== 'smoke';
    const mix = (k, to) => 'rgb(' + base.map((v, i) => Math.round(v + (to[i] - v) * k)).join(',') + ')';
    const hash = n => { const v = Math.sin(n * 127.1 + shape * 311.7) * 43758.5453; return v - Math.floor(v); };
    const lobes = [[36, 36, 19]];
    for (let i = 0; i < 7; i++){ const a = i / 7 * TAU + hash(i) * 0.7, d = 13 + hash(i + 9) * 5; lobes.push([36 + Math.cos(a) * d, 36 + Math.sin(a) * d, 9.5 + hash(i + 20) * 5]); }
    const disc = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
    g.fillStyle = mix(hot ? 0.18 : 0.24, hot ? rgbOf(FAM[fam][stage + 2]) : [30, 22, 26]);
    for (const [x, y, r] of lobes) disc(x, y, r);
    g.fillStyle = mix(0, base);
    for (const [x, y, r] of lobes) disc(x - r * 0.1, y - r * 0.14, r * 0.84);
    g.fillStyle = mix(0.32, [255, 252, 240]);
    for (const [x, y, r] of lobes) if (x + y < 78) disc(x - r * 0.26, y - r * 0.32, r * 0.46);
    /* soft rim, so puffs melt into each other */
    g.globalCompositeOperation = 'destination-in';
    const rg = g.createRadialGradient(36, 36, 20, 36, 36, 35); rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(0.7, 'rgba(0,0,0,0.92)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 72, 72);
    return c;
  }
  function lightSprite(c){
    const v = rgbOf(c).map(n => Math.min(255, Math.round(n / 24) * 24)), key = v.join(',');
    if (lightC[key]) return lightC[key];
    const o = lightC[key] = cv(64, 64), g = o.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [p, a] of [[0, 1], [0.18, 0.72], [0.4, 0.33], [0.7, 0.09], [1, 0]]) rg.addColorStop(p, 'rgba(' + key + ',' + a + ')');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    return o;
  }
  /* marks on the floor */
  function mark(kind, shape, col){
    const key = kind + shape + (col || '');
    if (markC[key]) return markC[key];
    const c = markC[key] = cv(128, 128), g = c.getContext('2d');
    const hash = n => { const v = Math.sin(n * 91.7 + shape * 57.3) * 43758.5453; return v - Math.floor(v); };
    const blob = (r, n, jag) => { g.beginPath(); for (let i = 0; i <= n; i++){ const a = i / n * TAU, q = r * (1 - jag + jag * 2 * hash(i % n)); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
    const smooth = (r, n, jag) => {
      const p = []; for (let i = 0; i < n; i++){ const a = i / n * TAU, q = r * (1 - jag + jag * 2 * hash(i + 3)); p.push([Math.cos(a) * q, Math.sin(a) * q]); }
      g.beginPath(); const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let m = mid(p[n - 1], p[0]); g.moveTo(m[0], m[1]);
      for (let i = 0; i < n; i++){ m = mid(p[i], p[(i + 1) % n]); g.quadraticCurveTo(p[i][0], p[i][1], m[0], m[1]); } g.closePath();
    };
    g.translate(64, 64);
    if (kind === 'scorch'){
      const rg = g.createRadialGradient(0, 0, 4, 0, 0, 50); rg.addColorStop(0, 'rgba(26,16,12,0.85)'); rg.addColorStop(0.45, 'rgba(44,28,20,0.6)'); rg.addColorStop(1, 'rgba(70,44,28,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill();
      g.fillStyle = 'rgba(28,17,12,0.5)'; blob(29, 26, 0.3); g.fill();
      for (let i = 0; i < 11; i++){ const a = hash(i) * TAU, l = 32 + hash(i + 40) * 28; g.save(); g.rotate(a); g.beginPath(); g.moveTo(12, -3.2); g.lineTo(l, 0); g.lineTo(12, 3.2); g.closePath(); g.fillStyle = 'rgba(38,24,17,0.42)'; g.fill(); g.restore(); }
    } else if (kind === 'sauce'){
      const v = rgbOf(col), css = (k, a) => 'rgba(' + v.map(n => Math.max(0, Math.min(255, Math.round(n * k)))).join(',') + ',' + a + ')';
      smooth(33, 13, 0.24); g.fillStyle = css(0.72, 0.9); g.fill();
      g.save(); g.translate(-1.5, -2); g.scale(0.92, 0.92); smooth(33, 13, 0.24); g.fillStyle = css(1, 0.92); g.fill(); g.restore();
      for (let i = 0; i < 8; i++){ const a = hash(i + 60) * TAU, d = 40 + hash(i + 70) * 16, r = 2 + hash(i + 80) * 4.5; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, TAU); g.fillStyle = css(0.88, 0.9); g.fill(); }
      g.beginPath(); g.ellipse(-11, -14, 9, 3.6, -0.6, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill();
    } else if (kind === 'frost'){
      const rg = g.createRadialGradient(0, 0, 4, 0, 0, 56); rg.addColorStop(0, 'rgba(228,246,255,0.8)'); rg.addColorStop(0.6, 'rgba(196,230,250,0.45)'); rg.addColorStop(1, 'rgba(190,226,248,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 56, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineCap = 'round';
      for (let i = 0; i < 9; i++){ g.save(); g.rotate(i / 9 * TAU + hash(i) * 0.4); const l = 30 + hash(i + 5) * 22; g.lineWidth = 1.5; g.beginPath(); g.moveTo(5, 0); g.lineTo(l, 0); for (const q of [0.45, 0.68]){ g.moveTo(l * q, 0); g.lineTo(l * q + 7, -6); g.moveTo(l * q, 0); g.lineTo(l * q + 7, 6); } g.stroke(); g.restore(); }
    } else if (kind === 'wet'){
      smooth(44, 14, 0.16); g.fillStyle = 'rgba(92,150,190,0.3)'; g.fill();
      g.save(); g.scale(0.9, 0.9); smooth(44, 14, 0.16); g.fillStyle = 'rgba(190,226,246,0.24)'; g.fill(); g.restore();
      g.beginPath(); g.ellipse(-15, -18, 15, 4.6, -0.55, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fill();
    } else if (kind === 'crack'){
      for (let i = 0; i < 9; i++){
        let a = i / 9 * TAU + hash(i) * 0.5, x = 0, y = 0; const pts = [[0, 0]];
        for (let j = 0; j < 5; j++){ a += (hash(i * 7 + j) - 0.5) * 1.1; const l = 8 + hash(i * 3 + j) * 6; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
        for (const [dx, col2, w] of [[1.2, 'rgba(255,250,235,0.4)', 1.4], [0, 'rgba(34,24,22,0.8)', 1]]) for (let j = 1; j < pts.length; j++){ g.beginPath(); g.moveTo(pts[j - 1][0] + dx, pts[j - 1][1] + dx); g.lineTo(pts[j][0] + dx, pts[j][1] + dx); g.strokeStyle = col2; g.lineWidth = w * (4.4 - j * 0.75); g.stroke(); }
      }
    }
    return c;
  }

  /* ---------------- adding things ---------------- */
  /* kinds: puff (volume), spark, ember, shard (ice, glass, tin), drop (sauce, lands and leaves a mark), bit (confetti), twinkle, wisp (steam) */
  function add(k, x, y, vx, vy, life, s, o){
    const P = V.P; if (P.length >= (V.q > 1 ? MAXP : 220) || V.q < 1) return null;
    const p = { k, x, y, vx, vy, t: 0, life, s, z: 0, vz: 0, rot: Math.random() * TAU, vr: rnd(-4, 4), sh: Math.random() * 3 | 0 };
    if (o) Object.assign(p, o);
    P.push(p); return p;
  }
  const many = n => Math.ceil(n * (V.q > 1 ? 1 : 0.5) * (V.P.length > 340 ? 0.4 : 1));
  function light(x, y, r, c, a, life){ if (V.F.length < 60) V.F.push({ x, y, r, c, a, t: 0, life }); }
  function decal(kind, x, y, r, col, life, a){
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) return;
    if (typeof inWater === 'function' && G.map && G.map.water && G.map.water.length && inWater(x, y, 0)) return;
    /* the same spot hit again and again: freshen the mark that is there */
    for (const d of V.D) if (d.kind === kind && d.col === col && Math.abs(d.x - x) < r * 0.45 && Math.abs(d.y - y) < r * 0.45){ d.t = Math.min(d.t, 0.4); d.r = Math.max(d.r, r); return; }
    if (V.D.length >= MAXD) V.D.shift();
    V.D.push({ kind, col, x, y, r, rot: Math.random() * TAU, sh: Math.random() * 4 | 0, t: 0, life, a: a || 1 });
  }
  function shock(x, y, r, life){ if (V.q > 1 && V.S.length < 2 && !calm()) V.S.push({ x, y, r, t: 0, life: life || 0.5 }); }
  function sparks(x, y, n, v, c, s){ for (let i = many(n); i-- > 0;){ const a = Math.random() * TAU, q = v * rnd(0.35, 1); add('spark', x, y, Math.cos(a) * q, Math.sin(a) * q * 0.85, rnd(0.18, 0.5), s || 1.7, { c: c || '#ffd98a' }); } }
  function shards(x, y, n, v, c, s){ for (let i = many(n); i-- > 0;){ const a = Math.random() * TAU, q = v * rnd(0.3, 1); add('shard', x, y, Math.cos(a) * q, Math.sin(a) * q * 0.7, rnd(0.5, 0.95), (s || 4) * rnd(0.6, 1.25), { c: c || '#cfeeff', vz: rnd(70, 170), vr: rnd(-12, 12) }); } }
  function drops(x, y, n, v, c, s){ for (let i = many(n); i-- > 0;){ const a = Math.random() * TAU, q = v * rnd(0.3, 1); add('drop', x, y, Math.cos(a) * q, Math.sin(a) * q * 0.75, 2, (s || 2.6) * rnd(0.6, 1.3), { c, vz: rnd(60, 150) }); } }
  function puffs(x, y, n, r, v, fam, life, o){ for (let i = many(n); i-- > 0;){ const a = Math.random() * TAU, q = v * rnd(0.4, 1); add('puff', x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, Math.cos(a) * q, Math.sin(a) * q * 0.85, life * rnd(0.7, 1.25), r * rnd(0.55, 1), Object.assign({ fam, up: 14 }, o)); } }
  /* a fireball: a hot heart, a ring of rolling puffs that cool to smoke, sparks and embers */
  function blast(x, y, r, c, big){
    const fam = famOf(c), R = Math.min(r, 170), n = R > 90 ? 13 : R > 45 ? 9 : R > 22 ? 6 : 3;
    puffs(x, y, n, R * 0.5, R * 2.3, fam, R > 60 ? 0.85 : 0.6);
    if (R > 34) puffs(x, y, 3, R * 0.55, R * 0.5, fam, 0.5);
    sparks(x, y, Math.min(18, 4 + R / 7), 90 + R * 3.2, FAM[fam][1], R > 60 ? 2.3 : 1.6);
    if (fam === 'frost') shards(x, y, Math.min(9, R / 9), 60 + R, '#d8f2ff', 4.5);
    else if (fam === 'fire') for (let i = many(Math.min(8, R / 11)); i-- > 0;) add('ember', x + rnd(-R, R) * 0.4, y + rnd(-R, R) * 0.4, rnd(-24, 24), rnd(-50, -14), rnd(0.6, 1.5), rnd(1, 2), null);
    light(x, y, R * 3 + 30, FAM[fam][2], R > 60 ? 0.95 : 0.7, 0.24 + R * 0.0022);
    if (R > 16 && fam !== 'flour') decal(fam === 'fire' || fam === 'arcane' ? 'scorch' : fam === 'frost' ? 'frost' : 'sauce', x, y, R * 0.8, fam === 'sauce' || fam === 'toxic' ? FAM[fam][3] : undefined, R > 60 ? 7 : 4, 0.5);
    if (R >= 74 || big) shock(x, y, R * 1.9 + 30, 0.42 + R * 0.0012);
  }

  /* how a pest goes out depends on what got it */
  function death(f){
    const e = f.el || 'plain', r = f.r || 9, x = f.x, y = f.y, c = splatColor({ type: f.type });
    if (f.gold){ for (let i = many(16); i-- > 0;){ const a = Math.random() * TAU; add('coin', x, y, Math.cos(a) * rnd(30, 120), Math.sin(a) * rnd(20, 80), 1.1, rnd(2.6, 4), { vz: rnd(120, 230) }); } light(x, y, 120, '#ffd166', 0.8, 0.5); return; }
    if (f.big){
      blast(x, y, f.boss ? 120 : Math.max(44, r * 1.7), e === 'ice' ? '#a6dbf7' : '#ffb067', true);
      if (f.boss){
        /* a boss comes apart in stages */
        for (let i = 0; i < 7; i++) V.Q.push({ t: 0.12 + i * 0.13, f: () => blast(x + rnd(-70, 70), y + rnd(-55, 55), rnd(36, 66), i % 3 ? '#ff9a3d' : '#ffd166') });
        V.Q.push({ t: 1.05, f: () => { blast(x, y, 170, '#ffb23e', true); light(x, y, 560, '#ffcf80', 0.6, 0.8); confetti(x, y, 60); } });
        decal('crack', x, y, 120, undefined, 16, 1); V.boss = null; V.dim = Math.max(V.dim, 0.3); V.dimT = 0.9; V.dimTo = 0.3;
      } else shards(x, y, 9, 120, '#aeb6bd', 5);
      return;
    }
    if (e === 'ice'){ shards(x, y, 7, 90, '#d8f2ff', 4.4); puffs(x, y, 2, r * 0.9, 26, 'frost', 0.5); if (Math.random() < 0.3) decal('frost', x, y, r * 2, undefined, 4, 0.7); }
    else if (e === 'fire'){ puffs(x, y, 2, r * 0.9, 24, 'fire', 0.5, { up: 40 }); for (let i = many(4); i-- > 0;) add('ember', x + rnd(-6, 6), y + rnd(-6, 6), rnd(-20, 20), rnd(-60, -20), rnd(0.5, 1.1), rnd(0.9, 1.7), null); if (Math.random() < 0.25) decal('scorch', x, y, r * 1.5, undefined, 4, 0.55); }
    else if (e === 'acid'){ drops(x, y, 5, 80, '#8fcf3f'); puffs(x, y, 2, r * 0.8, 22, 'toxic', 0.5); }
    else if (e === 'shock'){ sparks(x, y, 7, 190, '#bfe9ff', 1.5); light(x, y, 60, '#9fdcff', 0.6, 0.16); }
    else { drops(x, y, 4, 85, c, 2.2); puffs(x, y, 1, r * 0.8, 18, 'dust', 0.38); if (Math.random() < 0.22) decal('sauce', x, y, r * rnd(0.9, 1.4), c, 5, 0.6); }
  }
  const PARTY = ['#ff5a4e', '#ffd166', '#5ec6a8', '#5aa9e6', '#ff8fc7', '#fff6e0'];
  function confetti(x, y, n, up){
    for (let i = many(n); i-- > 0;){ const a = up ? rnd(-2.5, -0.64) : Math.random() * TAU, q = rnd(80, up ? 520 : 340); add('bit', x, y, Math.cos(a) * q, Math.sin(a) * q, rnd(1.2, 2.4), rnd(3, 5), { c: PARTY[Math.random() * PARTY.length | 0], vr: rnd(-9, 9) }); }
  }

  /* ---------------- what is new this frame ---------------- */
  function scanFx(){
    let left = V.q > 1 ? 26 : 10;
    for (const f of G.fx){
      if (f._v || f.t < 0) continue;
      f._v = 1;
      if (left <= 0) continue;
      switch (f.k){
        case 'boom': left--; blast(f.x, f.y, f.r || 30, f.c || '#ff9a3d'); break;
        case 'cooked': left--; death(f); break;
        case 'splat': left -= 0.5; drops(f.x, f.y, 5, 100, '#d8402f', 2.6); if ((f.r || 0) > 12) decal('sauce', f.x, f.y, Math.min(46, f.r * 0.62), '#cf3a2c', 4, 0.6); break;
        case 'splash': left -= 0.5; drops(f.x, f.y, 6, 110, '#a9dcf7', 2.4); decal('wet', f.x, f.y, Math.min(60, (f.r || 24) * 0.8), undefined, 4, 0.9); break;
        case 'frost': left--; puffs(f.x, f.y, 5, 20, (f.r1 || 60) * 1.1, 'frost', 0.7, { al: 0.55 }); decal('frost', f.x, f.y, Math.min(120, (f.r1 || 60) * 0.7), undefined, 5, 0.7); light(f.x, f.y, (f.r1 || 60) * 1.7, '#9fdcff', 0.5, 0.35); break;
        case 'steam': puffs(f.x, f.y, 4, 18, (f.r1 || 50) * 0.9, 'flour', 0.8, { al: 0.45, up: 34 }); break;
        case 'ring': if ((f.r1 || 0) >= 260){ light(f.x, f.y, 420, f.c || '#ffd166', 0.75, 0.5); shock(f.x, f.y, Math.min(520, f.r1), 0.75); } else if ((f.r1 || 0) > 50) light(f.x, f.y, f.r1 * 1.6, f.c || '#ffd166', 0.4, 0.3); break;
        case 'beam':
          if (f.water){ if (Math.random() < 0.4) decal('wet', f.x2, f.y2, 16, undefined, 3, 0.7); drops(f.x2, f.y2, 2, 70, '#bfe6fb', 1.8); }
          else { sparks(f.x2, f.y2, 3, 130, f.c || '#ffd98a', 1.4); if (f.laser && Math.random() < 0.3) decal('scorch', f.x2, f.y2, 11, undefined, 3.5, 0.7); }
          break;
        case 'zap': if (f.pts && f.pts.length){ const p = f.pts[f.pts.length - 1]; sparks(p.x != null ? p.x : p[0], p.y != null ? p.y : p[1], 3, 150, '#cfefff', 1.3); } break;
        case 'upbeam': for (let i = many(4 + (f.tier || 1) * 4); i-- > 0;) add('twinkle', f.x + rnd(-24, 24), f.y + rnd(-14, 22), rnd(-8, 8), rnd(-90, -30), rnd(0.6, 1.4), rnd(3, 6), { c: f.tier >= 5 ? '#ffd166' : '#fff4c2' });
          light(f.x, f.y, 90 + (f.tier || 1) * 26, f.tier >= 5 ? '#ffd166' : '#ffe9b0', 0.7, 0.7); if (f.tier >= 5){ shock(f.x, f.y, 260, 0.6); cast(0.26, 0.9); } break;
        case 'leak': leaked(f); break;
        case 'flash': if (!f.leak) cast(0.2, 0.45); break;
        case 'impact': if (f.big || (f.tl || 0) >= 4) sparks(f.x, f.y, 2, 120, f.c || '#ffe9b0', 1.2); break;
        case 'flare': case 'meteor': if (f.x != null) light(f.x, f.y, (f.r || 80) * 1.8, '#ff9a3d', 0.8, 0.6); break;
      }
    }
  }
  /* a pest gets into the pantry: crumbs fly from the door and red closes in for a moment */
  function leaked(f){
    const x = Math.max(16, Math.min(W - 16, f.x)), y = Math.max(16, Math.min(H - 16, f.y)), n = Math.min(10, 3 + Math.sqrt(f.n || 1));
    drops(x, y, n, 130, '#d9b27a', 2.6); shards(x, y, n * 0.6, 120, '#8a5a34', 4); puffs(x, y, 3, 14, 60, 'dust', 0.5, { al: 0.7 });
    light(x, y, 150, '#ff4a3a', 0.8, 0.45); V.hurt = Math.min(1, V.hurt + 0.3 + Math.min(0.5, (f.n || 1) / 40));
  }
  /* three quarters, half, a quarter: each knocks something off a boss, and it smokes more the closer it is to done */
  function wound(b, dt){
    const q = b.hp / (b.maxHp || 1), stage = q > 0.75 ? 0 : q > 0.5 ? 1 : q > 0.25 ? 2 : 3, had = V.wounds.get(b.id);
    if (had == null){ V.wounds.set(b.id, stage); return; }
    if (stage > had){
      V.wounds.set(b.id, stage);
      const c = splatColor(b);
      shards(b.x, b.y, 8 + stage * 3, 190, c, 6); drops(b.x, b.y, 8, 170, c, 3.4); puffs(b.x, b.y, 6, b.r * 0.6, 120, 'fire', 0.6); sparks(b.x, b.y, 12, 330, '#ffe27a', 2.2);
      light(b.x, b.y, 220, '#ffb23e', 0.8, 0.4); shock(b.x, b.y, 150 + stage * 45, 0.5); decal('crack', b.x, b.y, 44 + stage * 10, undefined, 8, 0.9);
      if (!perfMode()) G.shake = Math.max(G.shake, 0.22 + stage * 0.07);
      Hooks.sfx('wound');
    } else if (stage < had) V.wounds.set(b.id, stage);
    if (stage >= 2 && Math.random() < dt * (stage === 3 ? 11 : 5)) add('puff', b.x + rnd(-b.r, b.r) * 0.5, b.y - b.r * 0.3, rnd(-10, 10), rnd(-30, -12), 0.9, stage === 3 ? 11 : 8, { fam:'smoke', al: 0.55, up: 30 });
    if (stage === 3 && Math.random() < dt * 12) add('ember', b.x + rnd(-b.r, b.r) * 0.7, b.y - b.r * 0.2, rnd(-16, 16), rnd(-60, -20), rnd(0.5, 1), rnd(1, 2), null);
  }
  /* a paragon is made: light is drawn in from all round, a pillar goes up, then it bursts */
  function paragonBorn(t){
    cast(0.5, 1.5);
    for (let k = 0; k < 4; k++) V.Q.push({ t: k * 0.12, f: () => { for (let i = many(12); i-- > 0;){ const a = Math.random() * TAU, d = rnd(130, 210); add('pull', t.x + Math.cos(a) * d, t.y + Math.sin(a) * d * 0.85, 0, 0, 0.42, rnd(1.6, 2.6), { tx: t.x, ty: t.y, x0: t.x + Math.cos(a) * d, y0: t.y + Math.sin(a) * d * 0.85, c: i % 3 ? '#ffd166' : '#ff9ad5' }); } } });
    V.B.push({ x: t.x, y: t.y, t: -0.55, life: 1.3 });
    V.Q.push({ t: 0.75, f: () => {
      light(t.x, t.y, 420, '#ffd98a', 0.85, 0.8); shock(t.x, t.y, 430, 0.85); decal('crack', t.x, t.y, 70, undefined, 10, 0.8);
      sparks(t.x, t.y, 30, 520, '#ffd166', 2.6); puffs(t.x, t.y, 12, 20, 230, 'flour', 0.8, { al: 0.6 });
      for (let i = many(16); i-- > 0;) add('twinkle', t.x + rnd(-60, 60), t.y + rnd(-50, 40), rnd(-20, 20), rnd(-90, -30), rnd(0.7, 1.5), rnd(6, 12), { c: PARTY[i % PARTY.length] });
      if (!perfMode()) G.shake = Math.max(G.shake, 0.55);
      Hooks.sfx('burst');
    } });
  }
  /* a firework: a rocket trails up, then opens */
  function firework(x, y, c){
    V.Q.push({ t: 0, f: () => add('rocket', x + rnd(-30, 30), H + 6, 0, 0, 0.5, 2.4, { x0: x, y0: H + 6, tx: x, ty: y, c }) });
    V.Q.push({ t: 0.5, f: () => {
      const n = many(40); for (let i = 0; i < n; i++){ const a = i / n * TAU, q = i % 2 ? 470 : 290; add('star', x, y, Math.cos(a) * q, Math.sin(a) * q, rnd(1, 1.5), i % 2 ? 4.2 : 3, { c: i % 2 ? c : '#fff4c2' }); }
      light(x, y, 240, c, 0.75, 0.6); Hooks.sfx('firework');
    } });
  }
  function finale(){ cast(0.42, 2.6); for (let i = 0; i < 9; i++) V.Q.push({ t: 0.05 + i * 0.2, f: () => firework(110 + (i * 0.382 % 1) * (W - 220), rnd(110, 330), PARTY[i % 5]) }); confetti(30, H - 8, 50, true); confetti(W - 30, H - 8, 50, true); }

  function cast(a, dur){ if (calm()) return; V.dimTo = Math.max(V.dimTo, a); V.dimT = Math.max(V.dimT, dur); }

  /* a muzzle: what comes out of the front of each appliance as it fires */
  const MUZZLE = { toaster:'fire', gatling:'fire', grill:'fire', fryer:'fire', saucepan:'steam', espresso:'steam', oven:'fire', freezer:'cold', micro:'zap', rice:'steam', boat:'fire', bread:'flour', pin:'flour', mixer:'flour' };
  const GLOW = { grill:['#ff7a2a', 0.36], oven:['#ffab54', 0.3], toaster:['#ff8f43', 0.22], fryer:['#ffc45c', 0.2], saucepan:['#ff9a50', 0.24], freezer:['#9adcff', 0.3], micro:['#b8f0ff', 0.2], espresso:['#ffc98a', 0.14], rice:['#ffd9a0', 0.14] };
  function scanTowers(dt){
    const seen = V.tw, stamp = V.frameN;
    for (const t of G.towers){
      let s = seen.get(t.id);
      if (!s){
        s = { fa: 0, stamp, par: !!t.paragon }; seen.set(t.id, s);
        if (!V.fresh){ /* set down: dust squeezed out from under it */
          const n = 10; for (let i = many(n); i-- > 0;){ const a = i / n * TAU; add('puff', t.x + Math.cos(a) * t.size * 0.7, t.y + 8 + Math.sin(a) * t.size * 0.5, Math.cos(a) * 95, Math.sin(a) * 62, rnd(0.35, 0.6), 10, { fam:'dust', al: 0.75, up: 6 }); }
        }
      }
      s.stamp = stamp; s.x = t.x; s.y = t.y;
      if (t.paragon && !s.par){ s.par = true; if (!V.fresh) paragonBorn(t); }
      const fa = t.fireAnim || 0;
      if (fa > s.fa + 0.05 && fa > 0 && V.q > 0){
        const m = MUZZLE[t.type], a = t.aim || 0, air = TOWERS[t.type].flyer && t.fx != null, d = (t.size || 18) * 0.95, x = (air ? t.fx : t.x) + Math.cos(a) * d, y = (air ? t.fy : t.y) + Math.sin(a) * d, tier = Math.max(t.up[0], t.up[1], t.up[2]);
        if (m === 'fire'){ add('puff', x, y, Math.cos(a) * 60, Math.sin(a) * 60, 0.24, 6 + tier, { fam:'fire', up: 8 }); light(x, y, 46 + tier * 9, '#ffb23e', 0.6, 0.1); if (tier >= 3) for (let i = many(2); i-- > 0;){ const b = a + rnd(-0.4, 0.4), q = rnd(120, 260); add('spark', x, y, Math.cos(b) * q, Math.sin(b) * q, rnd(0.12, 0.28), 1.4, { c:'#ffe27a' }); } }
        else if (m === 'steam') add('puff', x, y, Math.cos(a) * 36, Math.sin(a) * 36 - 10, 0.5, 7 + tier * 0.6, { fam:'flour', al: 0.5, up: 26 });
        else if (m === 'cold') add('puff', x, y, Math.cos(a) * 46, Math.sin(a) * 46, 0.5, 8 + tier, { fam:'frost', al: 0.5, up: 4 });
        else if (m === 'flour') add('puff', x, y, Math.cos(a) * 30, Math.sin(a) * 30, 0.42, 7, { fam:'flour', al: 0.55, up: 10 });
        else if (m === 'zap') light(x, y, 60 + tier * 8, '#9fe8ff', 0.5, 0.12);
      }
      s.fa = fa;
    }
    if (seen.size > G.towers.length) for (const [id, s] of seen) if (s.stamp !== stamp){ seen.delete(id); if (!V.fresh && s.x != null){ puffs(s.x, s.y, 7, 13, 70, 'dust', 0.55, { al: 0.8 }); for (let i = many(6); i-- > 0;) add('coin', s.x, s.y, rnd(-70, 70), rnd(-40, 40), 0.9, 3, { vz: rnd(110, 200) }); } }
  }
  function scanPests(dt){
    let n = 0, step = Math.max(1, Math.ceil(G.enemies.length / 60)), i = V.frameN % step;
    for (; i < G.enemies.length; i += step){
      const e = G.enemies[i]; if (e.dead) continue;
      if (e.burn && Math.random() < dt * 5 * step && n++ < 8) add('ember', e.x + rnd(-e.r, e.r) * 0.6, e.y - e.r * 0.4, rnd(-12, 12), rnd(-46, -18), rnd(0.4, 0.9), rnd(0.8, 1.5), null);
      else if (e.stunT > 0 && e.freezeT <= 0 && Math.random() < dt * 2.5 * step && n++ < 8) sparks(e.x, e.y - e.r * 0.4, 2, 110, '#a8e2ff', 1.1);
      else if (e.acid && Math.random() < dt * 2.5 * step && n++ < 8) add('puff', e.x, e.y - e.r * 0.4, rnd(-8, 8), -10, 0.7, 5, { fam:'toxic', al: 0.4, up: 20 });
      else if (e.freezeT > 0 && Math.random() < dt * 2.2 * step && n++ < 8) add('twinkle', e.x + rnd(-e.r, e.r), e.y + rnd(-e.r, e.r) * 0.8, 0, -8, 0.5, rnd(2.5, 4.5), { c:'#ffffff' });
    }
    for (const b of G.bosses) if (!V.seen.has(b.id)){
      V.seen.add(b.id);
      if (!V.fresh && !G.attract){ V.boss = { e: b, t: 0, hit: false }; cast(0.42, 2.1); }
    }
    for (const b of G.bosses) if (!b.dead) wound(b, dt);
    for (const b of G.bosses) if (b.def && !b.def.fly && !(b.freezeT > 0) && Math.random() < dt * 5) add('puff', b.x + rnd(-b.r, b.r) * 0.7, b.y + b.r * 0.6, rnd(-18, 18), rnd(-4, 8), 0.55, 8, { fam:'dust', al: 0.5, up: 5 });
    if (V.boss){
      const B = V.boss; B.t += dt;
      if (!B.hit && B.t > 0.5 && B.e.x > 10 && B.e.y > 10 && B.e.x < W - 10 && B.e.y < H - 10){ B.hit = true; decal('crack', B.e.x, B.e.y, 95, undefined, 14, 1); shock(B.e.x, B.e.y, 340, 0.8); for (let i = many(14); i-- > 0;){ const a = i / 14 * TAU, R = B.e.r; add('puff', B.e.x + Math.cos(a) * R * 1.1, B.e.y + Math.sin(a) * R * 0.9 + 6, Math.cos(a) * 210, Math.sin(a) * 160, rnd(0.6, 0.95), 20, { fam:'dust', al: 0.7, up: 8 }); } shards(B.e.x, B.e.y, 9, 150, '#8b8078', 5); if (!perfMode()) G.shake = Math.max(G.shake, 0.6); }
      if (B.t > 2.4 || B.e.dead) V.boss = null;
    }
  }
  /* things that keep burning or smoking */
  function scanFloor(dt){
    for (const p of G.puddles) if (p.spec && p.spec.burn && Math.random() < dt * 4) add('ember', p.x + rnd(-p.r, p.r) * 0.7, p.y + rnd(-p.r, p.r) * 0.5, rnd(-8, 8), rnd(-40, -16), rnd(0.5, 1), rnd(0.8, 1.5), null);
  }

  /* ---------------- the air of each kitchen ---------------- */
  const AIR = {
    freezer: { n: 46, c:'#ffffff', s:[1, 2.4], vx:[-14, -4], vy:[14, 34], a: 0.85, shaft: 'rgba(200,234,255,', sa: 0.1 },
    bakery:  { n: 30, c:'#fff8ea', s:[0.8, 1.9], vx:[3, 10], vy:[-4, 5], a: 0.75, shaft: 'rgba(255,236,196,', sa: 0.17 },
    pantry:  { n: 24, c:'#fff0cf', s:[0.8, 1.7], vx:[2, 8], vy:[-5, 3], a: 0.6, shaft: 'rgba(255,226,170,', sa: 0.15 },
    diner:   { n: 18, c:'#ffeef0', s:[0.8, 1.5], vx:[-4, 5], vy:[-9, -2], a: 0.5, shaft: 'rgba(255,214,190,', sa: 0.1 },
    block:   { n: 22, c:'#fff2d2', s:[0.8, 1.7], vx:[2, 8], vy:[-5, 2], a: 0.6, shaft: 'rgba(255,224,164,', sa: 0.15 }
  };
  const airOf = () => AIR[(G.map && G.map.theme) || 'block'] || AIR.block;
  let shaftC = null, shaftKey = '';
  function shafts(){
    const A = airOf(), key = A.shaft;
    if (shaftKey === key) return shaftC;
    shaftKey = key; shaftC = cv(W / 4, H / 4);
    const g = shaftC.getContext('2d'); g.scale(0.25, 0.25);
    for (const [x, w, a] of [[60, 150, 1], [330, 90, 0.7], [560, 210, 0.9]]){
      g.save(); g.transform(1, 0, 0.62, 1, x, -10);
      const lg = g.createLinearGradient(0, 0, w, 0); lg.addColorStop(0, A.shaft + '0)'); lg.addColorStop(0.3, A.shaft + a + ')'); lg.addColorStop(0.7, A.shaft + a + ')'); lg.addColorStop(1, A.shaft + '0)');
      g.fillStyle = lg; g.fillRect(0, 0, w, H + 20); g.restore();
    }
    g.setTransform(0.25, 0, 0, 0.25, 0, 0); g.globalCompositeOperation = 'destination-in';
    const f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, 'rgba(0,0,0,1)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H);
    return shaftC;
  }
  function drawAir(g, t){
    const A = airOf();
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = A.sa * (0.85 + 0.15 * Math.sin(t * 0.35)); g.drawImage(shafts(), 0, 0, W, H); g.restore();
    if (V.motes.length !== A.n){ V.motes = []; for (let i = 0; i < A.n; i++) V.motes.push({ x: rnd(0, W), y: rnd(0, H), s: rnd(A.s[0], A.s[1]), vx: rnd(A.vx[0], A.vx[1]), vy: rnd(A.vy[0], A.vy[1]), p: rnd(0, 9) }); }
    g.save(); g.fillStyle = A.c;
    for (const m of V.motes){
      m.x += (m.vx + Math.sin(t * 0.8 + m.p) * 5) * V.dt; m.y += (m.vy + Math.cos(t * 0.6 + m.p) * 3) * V.dt;
      if (m.x < -5) m.x = W + 4; else if (m.x > W + 5) m.x = -4; if (m.y < -5) m.y = H + 4; else if (m.y > H + 5) m.y = -4;
      g.globalAlpha = A.a * (0.45 + 0.55 * Math.sin(t * 1.3 + m.p * 3) ** 2); g.beginPath(); g.arc(m.x, m.y, m.s, 0, TAU); g.fill();
    }
    g.restore();
  }

  /* ---------------- one frame ---------------- */
  function reset(){ V.P.length = V.B.length = V.D.length = V.F.length = V.S.length = V.Q.length = 0; V.tw.clear(); V.seen.clear(); V.wounds.clear(); V.hurt = 0; V.ended = ''; V.boss = null; V.dim = V.dimTo = V.dimT = 0; V.motes = []; V.fresh = true; V.round = G.roundActive; }
  function clear(){ reset(); }
  V.frameN = 0; V.now = 0; V.hurt = 0; V.wounds = new Map(); V.ended = '';
  function frame(t){
    const now = performance.now() / 1000, rdt = Math.min(0.1, Math.max(0, now - V.real)); V.real = now; V.frameN++;
    if (G.map !== V.map || t < V.last - 1.5){ V.map = G.map; reset(); V.last = t; }
    V.dt = Math.min(0.12, Math.max(0, t - V.last)); V.last = t;
    /* the game's clock stops when a game ends; the last scene plays on by the real one */
    if (G.over || (G.won && typeof UI !== 'undefined' && UI.modalOpen)) V.dt = rdt;
    V.now += V.dt;
    if (!on()){ if (V.P.length || V.D.length || V.F.length) reset(); V.fresh = true; for (const f of G.fx) f._v = 1; return; }
    /* step down on a slow device, and back up when there is room */
    if (!V.lock && rdt > 0 && !document.hidden){
      if (rdt > 0.036){ V.slow += rdt; V.fast = 0; } else { V.fast += rdt; V.slow = Math.max(0, V.slow - rdt * 0.5); }
      if (V.slow > 2.5 && V.q > 0){ V.q--; V.slow = 0; V.fast = -20 * (3 - V.q); }
      if (V.fast > 12 && V.q < 2){ V.q++; V.fast = 0; }
    }
    const dt = V.dt;
    if (dt > 0 || V.fresh){ scanFx(); scanTowers(dt); scanPests(dt); scanFloor(dt); V.fresh = false; }
    if (V.round && !G.roundActive && !G.over && !G.attract){
      /* the kitchen is clear: every appliance gleams, and every tenth round throws confetti */
      for (const tw of G.towers.slice(0, 40)) for (let i = 0; i < 2; i++) add('twinkle', tw.x + rnd(-16, 16), tw.y + rnd(-20, 10), 0, -16, rnd(0.6, 1.2), rnd(5, 9), { c:'#ffe9a8' });
      if (G.round % 10 === 0 || G.won){ confetti(40, H - 10, 60, true); confetti(W - 40, H - 10, 60, true); }
    }
    V.round = G.roundActive;
    if (!G.attract){
      const end = G.over ? 'over' : G.won && !G.freeplay ? 'won' : '';
      if (end !== V.ended){ if (end === 'won') finale(); else if (end === 'over'){ V.hurt = 1; cast(0.55, 60); } V.ended = end; }
    }
    V.hurt = Math.max(0, V.hurt - dt * 1.1);
    if (V.Q.length){ for (const q of V.Q) q.t -= dt; const due = V.Q.filter(q => q.t <= 0); V.Q = V.Q.filter(q => q.t > 0); for (const q of due) q.f(); }
    for (const p of V.P){
      p.t += dt;
      if (p.k === 'pull' || p.k === 'rocket'){ const q = c01(p.t / p.life), e = p.k === 'pull' ? q * q : 1 - (1 - q) * (1 - q); p.px = p.x; p.py = p.y; p.x = p.x0 + (p.tx - p.x0) * e; p.y = p.y0 + (p.ty - p.y0) * e; continue; }
      if (p.k === 'star'){ const q = Math.exp(-2.6 * dt); p.vx *= q; p.vy = p.vy * q + 70 * dt; p.x += p.vx * dt; p.y += p.vy * dt; continue; }
      const dr = p.k === 'puff' ? 5.2 : p.k === 'spark' ? 3.4 : p.k === 'bit' ? 2.4 : p.k === 'drop' || p.k === 'shard' || p.k === 'coin' ? 0.6 : 0.8, q = Math.exp(-dr * dt);
      p.vx *= q; p.vy *= q; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.k === 'puff') p.y -= (p.up || 0) * dt * (p.t / p.life);
      else if (p.k === 'bit'){ p.vy += 190 * dt; p.vx += Math.sin(p.t * 7 + p.sh) * 60 * dt; }
      else if (p.k === 'ember') p.vx += Math.sin(p.t * 9 + p.rot) * 60 * dt;
      else if (p.k === 'drop' || p.k === 'shard' || p.k === 'coin'){
        p.z += p.vz * dt; p.vz -= 560 * dt;
        if (p.z < 0){ p.z = 0;
          if (p.k === 'drop'){ p.t = p.life; if (p.s > 2.7 && Math.random() < 0.35) decal('sauce', p.x, p.y, p.s * 1.9, p.c, 4, 0.65); }
          else { p.vz *= -0.42; p.vx *= 0.6; p.vy *= 0.6; p.vr *= 0.5; }
        }
      }
    }
    if (dt > 0){ V.P = V.P.filter(p => p.t < p.life); V.D = V.D.filter(d => (d.t += dt) < d.life); V.F = V.F.filter(f => (f.t += dt) < f.life); V.S = V.S.filter(s => (s.t += dt) < s.life); V.B = V.B.filter(b => (b.t += dt) < b.life); }
    V.dimT -= dt; if (V.dimT <= 0) V.dimTo = 0;
    V.dim += (V.dimTo - V.dim) * Math.min(1, dt * (V.dimTo > V.dim ? 9 : 3.2));
  }

  /* a smooth shake that settles, with a touch of roll; the picture is scaled up a hair so no edge shows */
  function shake(ctx){
    if (calm() || !(G.shake > 0)) return;
    const s = Math.min(1, G.shake), a = s * s * 9 + s * 3, t = V.real;
    const nx = Math.sin(t * 61) * 0.6 + Math.sin(t * 97 + 1.7) * 0.4, ny = Math.sin(t * 71 + 4) * 0.6 + Math.sin(t * 113 + 0.6) * 0.4, z = 1 + a * 2.6 / W;
    ctx.translate(W / 2 + nx * a, H / 2 + ny * a); ctx.rotate(Math.sin(t * 53) * a * 0.0006); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
  }

  /* the marks on the floor, under everything that moves */
  function floor(g){
    if (!on() || !V.D.length) return;
    g.save();
    const base = g.getTransform();
    for (const d of V.D){
      const k = d.t / d.life, pop = Math.min(1, 0.7 + d.t * 4);
      g.globalAlpha = d.a * (k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45);
      g.translate(d.x, d.y); g.rotate(d.rot);
      const R = d.r * 1.35 * pop; g.drawImage(mark(d.kind, d.sh, d.col), -R, -R, R * 2, R * 2);
      g.setTransform(base);
    }
    g.restore();
  }

  /* the pillar of light over a new paragon */
  function pillar(g, b){
    if (b.t < 0) return;
    const k = b.t / b.life, w = 34 * (k < 0.15 ? k / 0.15 : Math.pow(1 - (k - 0.15) / 0.85, 0.7)), y1 = b.y + 14;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const [m, c, a] of [[2.1, '255,170,70', 0.22], [1.15, '255,214,120', 0.4], [0.45, '255,250,230', 0.75]]){
      const lg = g.createLinearGradient(b.x - w * m, 0, b.x + w * m, 0); lg.addColorStop(0, 'rgba(' + c + ',0)'); lg.addColorStop(0.5, 'rgba(' + c + ',' + a + ')'); lg.addColorStop(1, 'rgba(' + c + ',0)');
      g.fillStyle = lg; g.fillRect(b.x - w * m, -20, w * m * 2, y1 + 20); g.beginPath(); g.ellipse(b.x, y1, w * m, w * m * 0.35, 0, 0, Math.PI); g.fill();
    }
    g.restore();
  }
  /* what stands under a maxed appliance: a slow ring of light in its path's colour; a paragon gets a sunburst of its own */
  const AURA = ['#ff8a4a', '#4fc3ff', '#8edb5a'], auraC = {};
  function auraSprite(c, para){
    const key = c + para; if (auraC[key]) return auraC[key];
    const o = auraC[key] = cv(200, 200), g = o.getContext('2d'), v = rgbOf(c).join(','); g.translate(100, 100);
    const rg = g.createRadialGradient(0, 0, 20, 0, 0, 96); rg.addColorStop(0, 'rgba(' + v + ',0.5)'); rg.addColorStop(0.6, 'rgba(' + v + ',0.2)'); rg.addColorStop(1, 'rgba(' + v + ',0)'); g.fillStyle = rg; g.fillRect(-100, -100, 200, 200);
    if (para) for (let i = 0; i < 12; i++){ g.save(); g.rotate(i / 12 * TAU); const lg = g.createLinearGradient(30, 0, 98, 0); lg.addColorStop(0, 'rgba(255,240,190,0.65)'); lg.addColorStop(1, 'rgba(255,214,120,0)'); g.fillStyle = lg; g.beginPath(); g.moveTo(28, -2); g.lineTo(98, i % 2 ? -6 : -11); g.lineTo(98, i % 2 ? 6 : 11); g.lineTo(28, 2); g.fill(); g.restore(); }
    g.lineCap = 'round';
    for (const [r, n, w, a] of para ? [[70, 6, 4, 0.95], [82, 24, 2, 0.6]] : [[70, 3, 4, 0.9], [80, 12, 2, 0.45]]) for (let i = 0; i < n; i++){ g.strokeStyle = 'rgba(' + (i % 2 && para ? '255,248,220' : v) + ',' + a + ')'; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, i / n * TAU, (i + 0.62) / n * TAU); g.stroke(); }
    return o;
  }
  function auras(g){
    if (!on() || V.q < 1) return;
    const base = g.getTransform(), t = V.now; let n = 0;
    for (const tw of G.towers){
      const p = tw.paragon ? 3 : tw.up[0] === 5 ? 0 : tw.up[1] === 5 ? 1 : tw.up[2] === 5 ? 2 : -1;
      if (p < 0 || TOWERS[tw.type].hero || n++ > 30) continue;
      const R = (tw.size || 18) * (p === 3 ? 4 : 3) * (1 + 0.03 * Math.sin(t * 2.4 + tw.id)), im = auraSprite(p === 3 ? '#ffc94d' : AURA[p], p === 3);
      g.globalAlpha = p === 3 ? 0.9 : 0.7; g.translate(tw.x, tw.y + 4); g.scale(1, 0.86); g.rotate(t * (p === 3 ? 0.5 : 0.8) * (tw.id % 2 ? 1 : -1)); g.drawImage(im, -R, -R, R * 2, R * 2); g.setTransform(base);
      if (V.q > 1 && V.dt > 0 && Math.random() < V.dt * (p === 3 ? 5 : 1.6)){ const a = Math.random() * TAU; add('twinkle', tw.x + Math.cos(a) * R * 0.75, tw.y + Math.sin(a) * R * 0.6, 0, -26, rnd(0.6, 1.1), rnd(3, p === 3 ? 7 : 5), { c: p === 3 ? '#ffe08a' : AURA[p] }); }
    }
    g.globalAlpha = 1;
  }

  function star(g, r){ g.beginPath(); for (let i = 0; i < 8; i++){ const a = i / 8 * TAU, q = i % 2 ? r * 0.2 : r; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); }
  /* everything in the air, over the appliances */
  function front(g, t, menu){
    if (!on()) return;
    ripple(g);
    if (V.q > 0) drawAir(g, t);
    for (const b of V.B) pillar(g, b);
    if (!V.P.length) return;
    g.save();
    /* smoke first (oldest at the back), hot things over it */
    const base = g.getTransform();
    for (const p of V.P) if (p.k === 'puff'){
      const k = p.t / p.life, st = Math.min(7, Math.floor((p.fam === 'dust' || p.fam === 'flour' || p.fam === 'smoke' ? 0.2 + k * 0.8 : Math.pow(k, 0.8)) * 8)), r = p.s * (0.55 + 0.75 * Math.sqrt(k)) * 1.35;
      g.globalAlpha = (p.al || 0.94) * (k < 0.3 ? 1 : Math.pow(1 - (k - 0.3) / 0.7, 1.35));
      g.translate(p.x, p.y); g.rotate(p.rot * 0.25); g.drawImage(puff(p.fam, st, p.sh), -r, -r, r * 2, r * 2); g.setTransform(base);
    }
    for (const p of V.P){
      const k = p.t / p.life;
      if (p.k === 'shard' || p.k === 'coin' || p.k === 'drop'){
        g.globalAlpha = p.k === 'drop' ? 0.95 : k < 0.7 ? 1 : (1 - k) / 0.3;
        if (p.z > 3){ g.fillStyle = 'rgba(30,20,16,0.2)'; g.beginPath(); g.ellipse(p.x, p.y, p.s * 0.8, p.s * 0.45, 0, 0, TAU); g.fill(); }
        g.translate(p.x, p.y - p.z);
        if (p.k === 'drop'){ g.fillStyle = p.c; g.beginPath(); g.arc(0, 0, p.s, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(-p.s * 0.3, -p.s * 0.35, p.s * 0.3, 0, TAU); g.fill(); }
        else if (p.k === 'coin'){ g.scale(Math.max(0.15, Math.abs(Math.cos(p.rot * 1.6 + p.t * 9))), 1); g.fillStyle = '#c98a1f'; g.beginPath(); g.arc(0, 0.7, p.s, 0, TAU); g.fill(); g.fillStyle = '#ffd458'; g.beginPath(); g.arc(0, 0, p.s, 0, TAU); g.fill(); g.fillStyle = '#fff1b8'; g.beginPath(); g.arc(-p.s * 0.25, -p.s * 0.3, p.s * 0.36, 0, TAU); g.fill(); }
        else { g.rotate(p.rot); const s = p.s; g.fillStyle = p.c; g.beginPath(); g.moveTo(-s, -s * 0.25); g.lineTo(s * 0.2, -s * 0.7); g.lineTo(s, s * 0.1); g.lineTo(-s * 0.1, s * 0.6); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.moveTo(-s, -s * 0.25); g.lineTo(s * 0.2, -s * 0.7); g.lineTo(0, 0); g.closePath(); g.fill(); }
        g.setTransform(base);
      } else if (p.k === 'bit'){
        g.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25; g.translate(p.x, p.y); g.rotate(p.rot); g.scale(1, Math.cos(p.t * 8 + p.rot)); g.fillStyle = p.c; g.fillRect(-p.s, -p.s * 0.5, p.s * 2, p.s); g.setTransform(base);
      }
    }
    g.lineCap = 'round';
    for (const p of V.P){
      const k = p.t / p.life;
      if (p.k === 'spark'){
        /* a coloured streak with a white core: it reads on pale tiles as well as dark ones */
        const L = 0.05, x2 = p.x - p.vx * L, y2 = p.y - p.vy * L; g.globalAlpha = 1 - k;
        g.strokeStyle = p.c; g.lineWidth = p.s * 1.9; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x2, y2); g.stroke();
        g.strokeStyle = '#fffdf2'; g.lineWidth = p.s * 0.8; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo((p.x + x2) / 2, (p.y + y2) / 2); g.stroke();
      } else if (p.k === 'pull' || p.k === 'rocket'){
        if (p.px == null) continue; const m = p.k === 'pull' ? 3 : 4; g.globalAlpha = p.k === 'pull' ? 0.4 + 0.6 * k : 1 - k * 0.4;
        const x2 = p.x - (p.x - p.px) * m, y2 = p.y - (p.y - p.py) * m;
        g.strokeStyle = p.c; g.lineWidth = p.s * 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x2, y2); g.stroke(); g.fillStyle = '#fffdf2'; g.beginPath(); g.arc(p.x, p.y, p.s, 0, TAU); g.fill();
      } else if (p.k === 'star'){
        const a = 1 - k * k; g.globalAlpha = a * (k > 0.6 ? 0.55 + 0.45 * Math.sin(p.t * 40 + p.rot) : 1); g.strokeStyle = p.c; g.lineWidth = p.s; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.07, p.y - p.vy * 0.07); g.stroke();
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(p.x, p.y, p.s * 0.7, 0, TAU); g.fill();
      } else if (p.k === 'ember'){
        const a = (1 - k) * (0.65 + 0.35 * Math.sin(p.t * 30 + p.rot)); g.globalAlpha = a; g.fillStyle = k < 0.4 ? '#ffc94d' : '#f26a26'; g.beginPath(); g.arc(p.x, p.y, p.s, 0, TAU); g.fill();
      } else if (p.k === 'twinkle'){
        g.globalAlpha = Math.sin(k * Math.PI); g.translate(p.x, p.y); g.rotate(p.rot * 0.2 + p.t); g.fillStyle = p.c; star(g, p.s * 1.25); g.fillStyle = '#ffffff'; star(g, p.s * 0.7); g.setTransform(base);
      }
    }
    g.restore();
  }
  /* a shockwave bends the picture behind it: the ring is drawn again, a little larger */
  function ripple(g){
    if (!V.S.length || V.q < 2) return;
    const m = g.getTransform(), c = g.canvas;
    for (const s of V.S){
      const k = s.t / s.life, r = s.r * (0.12 + 0.88 * Math.sqrt(k)), w = 16 + r * 0.2;
      /* three rings, the bend strongest in the middle one, so the picture eases in and out of the wave */
      for (const [q0, q1, amt] of [[0, 1, 0.012], [0.2, 0.8, 0.026], [0.38, 0.62, 0.036]]){
        const ro = r - w * q0, ri = Math.max(1, r - w * q1), z = 1 + amt * (1 - k), R = ro + 3;
        if (ro <= ri + 1) continue;
        g.save(); g.beginPath(); g.arc(s.x, s.y, ro, 0, TAU); g.arc(s.x, s.y, ri, 0, TAU, true); g.clip();
        const x0 = Math.max(0, m.a * (s.x - R) + m.e), y0 = Math.max(0, m.d * (s.y - R) + m.f), x1 = Math.min(c.width, m.a * (s.x + R) + m.e), y1 = Math.min(c.height, m.d * (s.y + R) + m.f);
        if (x1 - x0 > 4 && y1 - y0 > 4){ const X = (x0 - m.e) / m.a, Y = (y0 - m.f) / m.d, ww = (x1 - x0) / m.a, hh = (y1 - y0) / m.d;
          g.drawImage(c, x0, y0, x1 - x0, y1 - y0, s.x + (X - s.x) * z, s.y + (Y - s.y) * z, ww * z, hh * z); }
        g.restore();
      }
      g.save(); g.globalAlpha = 0.5 * (1 - k); g.strokeStyle = '#fffaf0'; g.lineWidth = 1 + 5 * (1 - k); g.beginPath(); g.arc(s.x, s.y, r, 0, TAU); g.stroke(); g.restore();
    }
  }

  /* ---------------- light: gathered on a small canvas, laid over the whole kitchen ---------------- */
  let LC = null, MC = null;
  const HOT = { fire: 1, hotcoal: 1, coal: 1, flare: 1, ember: 1, plasma: 1, laser: 1, fireball: 1, meteor: 1 };
  function light2(g, t, menu){
    if (!on()) return;
    if (!LC){ LC = cv(W * LS, H * LS); MC = cv(W * LS, H * LS); }
    const l = LC.getContext('2d'); l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.clearRect(0, 0, LC.width, LC.height);
    l.globalCompositeOperation = 'lighter'; l.setTransform(LS, 0, 0, LS, 0, 0);
    let n = 0; const cap = V.q > 1 ? 150 : 60;
    const put = (x, y, r, c, a) => { if (n >= cap || a < 0.02) return; n++; l.globalAlpha = a > 1 ? 1 : a; l.drawImage(lightSprite(c), x - r, y - r, r * 2, r * 2); };
    for (const f of V.F){ const k = f.t / f.life; put(f.x, f.y, f.r * (0.85 + 0.2 * k), f.c, f.a * (1 - k) * (1 - k * 0.4)); }
    for (const f of G.fx) if (f.t >= 0){
      const a = 1 - f.t / f.life;
      if (f.k === 'beam' && !f.water){ const c = f.c || '#ffd98a'; for (const q of [0, 0.5, 1]) put(f.x1 + (f.x2 - f.x1) * q, f.y1 + (f.y2 - f.y1) * q, 34 + (f.w || 5) * 4, c, 0.42 * a); }
      else if (f.k === 'zap'){ const p = f.pts || f.segs; if (p) for (let i = 0; i < p.length && i < 6; i++){ const q = p[i]; put(q.x != null ? q.x : q[q.length - 2], q.y != null ? q.y : q[q.length - 1], 44, f.c || '#9fdcff', 0.42 * a); } }
    }
    for (const tw of G.towers){ const q = GLOW[tw.type]; if (q) put(tw.x, tw.y, tw.size * (tw.paragon ? 4.6 : 2.9), q[0], q[1] * (0.85 + 0.15 * Math.sin(t * 7 + tw.x)) + (tw.fireAnim > 0 ? 0.14 : 0)); }
    let m = 0;
    for (const p of G.projs){ if (m >= 50) break; const s = p.spec || {}; const c = s.color; if (HOT[s.sprite] || s.glow || s.burn){ m++; put(p.x, p.y, 24 + (p.size || 5) * 2.6, c || '#ff9a3d', 0.42); } }
    for (const L of G.lobs){ if (m >= 60) break; const s = L.spec || {}; if ((HOT[s.sprite] || s.burn) && L.x != null){ m++; put(L.x, L.y, 40, '#ff9a3d', 0.4); } }
    m = 0; for (const e of G.enemies){ if (m >= 34) break; if (e.dead) continue; if (e.burn){ m++; put(e.x, e.y, e.r * 2.6 + 12, '#ff8a3d', 0.34); } else if (e.gold){ m++; put(e.x, e.y, 60, '#ffd166', 0.45); } }
    for (const p of G.puddles) if (p.spec && p.spec.burn) put(p.x, p.y, p.r * 1.7, '#ff7a2a', 0.36);
    for (const p of V.P) if (p.k === 'puff' && p.fam === 'fire' && p.t < p.life * 0.4 && p.s > 12) put(p.x, p.y, p.s * 2.2, '#ffab4a', 0.3);
    let spot = null; const B = V.boss, foe = B && !B.e.dead ? B.e : null;
    if (foe){ const a = Math.sin(c01(B.t / 2.4) * Math.PI); spot = [Math.max(20, Math.min(W - 20, foe.x)), Math.max(20, Math.min(H - 20, foe.y)), a]; }
    if (V.dim > 0.015 && V.q > 0){
      /* a moment of dusk: the kitchen darkens except where something shines */
      const d = MC.getContext('2d'), k = 1 - V.dim; d.globalCompositeOperation = 'source-over'; d.globalAlpha = 1;
      d.fillStyle = 'rgb(' + [k * 0.94, k * 0.93, k + (1 - k) * 0.12].map(v => Math.round(255 * Math.min(1, v + 0.05 * (1 - V.dim * 2.2 < 0 ? 0 : 1 - V.dim * 2.2)))).join(',') + ')'; d.fillRect(0, 0, MC.width, MC.height);
      d.globalCompositeOperation = 'lighter'; d.drawImage(LC, 0, 0);
      /* the spotlight on a boss only lifts the dusk: it adds no glare, so the boss stays clear to see */
      if (spot){ d.globalAlpha = spot[2]; d.drawImage(lightSprite('#ffe8c8'), (spot[0] - 230) * LS, (spot[1] - 230) * LS, 460 * LS, 460 * LS); d.drawImage(lightSprite('#ffe8c8'), (spot[0] - 200) * LS, (spot[1] - 200) * LS, 400 * LS, 400 * LS); }
      g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(MC, -14, -14, W + 28, H + 28); g.restore();
    }
    if (n){
      /* pale tiles would wash out under plain added light, so part of it tints and part of it adds */
      g.save(); g.imageSmoothingEnabled = true;
      if (V.q > 0){ g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.5; g.drawImage(LC, 0, 0, W, H); }
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.17 + V.dim * 0.35; g.drawImage(LC, 0, 0, W, H); g.restore();
    }
    if (foe && !menu){
      /* a boss walks in: red closes in from the edges */
      const a = Math.sin(c01(B.t / 2.4) * Math.PI) * (calm() ? 0.4 : 0.55 + 0.12 * Math.sin(B.t * 7)), rg = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.64);
      rg.addColorStop(0, 'rgba(150,16,20,0)'); rg.addColorStop(1, 'rgba(150,16,20,' + a.toFixed(3) + ')'); g.fillStyle = rg; g.fillRect(-14, -14, W + 28, H + 28);
    }
  }

  /* the edges run red when pests get through, and keep a slow pulse while lives are nearly gone */
  function edge(g, menu){
    if (!on() || menu || G.attract) return;
    const low = !G.over && G.roundActive && G.lives > 0 && G.startLives > 30 && G.lives <= G.startLives * 0.15 ? 0.14 + (calm() ? 0 : 0.08 * Math.sin(V.now * 4)) : 0;
    const a = Math.max(V.hurt * (calm() ? 0.22 : 0.42), low);
    if (a < 0.02) return;
    const rg = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.66); rg.addColorStop(0, 'rgba(190,20,20,0)'); rg.addColorStop(1, 'rgba(190,20,20,' + a.toFixed(3) + ')');
    g.save(); g.fillStyle = rg; g.fillRect(-14, -14, W + 28, H + 28); g.restore();
  }

  /* an ability goes off: light gathers on the appliance, then it lets go */
  function ability(t){
    if (!G.vis || !on() || !t) return;
    const x = t.fx != null && TOWERS[t.type].flyer ? t.fx : t.x, y = t.fy != null && TOWERS[t.type].flyer ? t.fy : t.y;
    cast(0.26, 0.5); light(x, y, 260, '#ffe2a0', 1, 0.6); shock(x, y, 210, 0.5);
    for (let i = many(18); i-- > 0;){ const a = i / 18 * TAU; add('spark', x + Math.cos(a) * 16, y + Math.sin(a) * 16, Math.cos(a) * 330, Math.sin(a) * 330, 0.42, 2.2, { c:'#ffcf4d' }); }
    for (let i = many(8); i-- > 0;) add('twinkle', x + rnd(-26, 26), y + rnd(-26, 20), 0, rnd(-70, -30), rnd(0.5, 1), rnd(5, 9), { c:'#ffd166' });
  }
  const baseFx = Art.drawFx;
  Art.drawFx = function(g, f, t){
    if (f.k === 'flash' && (calm() || (f.leak && on()))) return;   // a leak reddens the edges instead (edge)
    baseFx(g, f, t); };

  return { V, frame, shake, floor, auras, edge, finale, front, light: light2, ability, clear, blast, decal, confetti, shock, famOf, puff, mark };
})();
