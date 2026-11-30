'use strict';
/* =====================================================================
   Kitchen Siege — shots with style
   Every thrown thing leaves a trail in its own colours: silver streaks behind knives and blades, crumbs
   behind toast and bagels, a frosty wake behind ice, a hot glow round chilies, coals, sparks and beans.
   Higher tiers throw bigger, brighter shots that glow; tier 5 trails turn gold and glint, and a paragon's
   shots leave rainbows. Shots burst into sparks where they land and their trail fades out behind them.
   Lobs leave a wake along their arc and show where they will land. Beams flare where they hit, lightning
   forks, blasts throw a shockwave and debris, and every upgrade sends a beam of light up from the
   appliance with its new tier.
   Drawing only: nothing here changes the game. Off with low effects or performance mode.
   ===================================================================== */
const ShotFx = (() => {
  const TAU = Math.PI * 2;
  const GOLD = '#ffd166', GOLD2 = '#fff4c2';
  /* each sprite's look: c the trail, c2 the bright tip; hot: it glows (drawn additively); own: the sprite
     draws its own tail, so it only gets a glow (and a trail from tier 4); w: trail width × the shot's size;
     dots: a trail of bits instead of a streak (crumbs, bubbles, salt) */
  const LOOK = {
    knife:{ c:'#dfe9ef', c2:'#9fd8ff', w:0.55 }, goldknife:{ c:GOLD, c2:GOLD2, w:0.6, hot:1 },
    skewer:{ c:'#d9b07a', c2:'#f2c14e', w:0.55 }, cleaver:{ c:'#e6ecee', c2:'#a9c4d0', w:0.8 },
    cutter:{ c:'#eef3f5', c2:'#bfe7fb', w:0.9 }, mezzaluna:{ c:'#eef3f5', c2:'#bfe7fb', w:0.9 }, slicer:{ c:'#f4f7f8', c2:'#bfe7fb', w:1 },
    shard:{ c:'#eef3f5', c2:'#bfe7fb', w:0.5 }, toothpick:{ c:'#e8c99a', c2:'#fff0d6', w:0.45 }, goldpick:{ c:GOLD, c2:GOLD2, w:0.5, hot:1 },
    fork:{ c:'#dfe7ea', c2:'#a0dcff', w:0.5 }, chopstick:{ c:'#d9b07a', c2:'#ffe2a8', w:0.5 },
    toast:{ c:'#e2b875', c2:'#ffdb8f', dots:1 }, waffle:{ c:'#e2b875', c2:'#ffdb8f', dots:1 }, crumb:{ c:'#c98a45', c2:'#e8b46a', dots:1 },
    boulder:{ c:'#c98a45', c2:'#f2d39b', dots:1 }, bagel:{ c:'#d39b52', c2:'#ffe0a8', dots:1 }, bigbagel:{ c:'#ff5a4e', c2:'#ffd39b', dots:1 },
    baguette:{ c:'#e0a956', c2:'#ffe8b8', dots:1 }, brioche:{ c:'#ff9a3d', c2:GOLD, own:1, hot:1 }, slice:{ c:'#f6d66b', c2:'#ff7a3d', w:0.6 },
    icecube:{ c:'#bfeaff', c2:'#ffffff', hot:1, w:0.7, cold:1 }, iceshard:{ c:'#bfeaff', c2:'#ffffff', hot:1, w:0.5, cold:1 }, icicle:{ c:'#9fdcff', c2:'#ffffff', hot:1, w:0.6, cold:1 },
    glacier:{ c:'#bfeaff', c2:'#ffffff', hot:1, w:0.8, cold:1 }, iceberg:{ c:'#bfeaff', c2:'#ffffff', hot:1, w:0.8, cold:1 }, iceball:{ c:'#bfeaff', c2:'#ffffff', hot:1, w:0.8, cold:1 },
    frostpellet:{ c:'#cfefff', c2:'#ffffff', hot:1, w:0.5, cold:1 },
    popcorn:{ c:'#fff6da', c2:GOLD, dots:1 }, kernel:{ c:'#fff6da', c2:GOLD, dots:1 }, kettle:{ c:'#e8a23c', c2:GOLD, dots:1 },
    bubble:{ c:'#bff0ff', c2:'#ffffff', dots:1, ring:1 },
    plate:{ c:'#e9eef0', c2:'#4f86c6', w:0.7 }, platter:{ c:'#e9eef0', c2:'#4f86c6', w:0.7 }, silver:{ c:'#ffe9a8', c2:'#ffffff', w:0.7, hot:1 },
    fry:{ c:'#f2c14e', c2:'#ffe28a', w:0.5 }, donut:{ c:'#f29ac0', c2:'#ffd1e6', w:0.7 }, churro:{ c:'#c98a45', c2:'#ffcf7a', w:0.55 }, funnel:{ c:'#e8b96a', c2:'#fff3d6', w:0.8 },
    zap:{ c:'#ffb067', c2:'#ffffff', own:1, hot:1 }, chip:{ c:'#7a4a26', c2:'#c9905a', w:0.5 }, echip:{ c:'#ffe066', c2:'#fff8c8', w:0.6, hot:1 },
    batter:{ c:'#f2c862', c2:'#ffe9a8', own:1 }, coal:{ c:'#ff7a2a', c2:GOLD, w:0.5, hot:1 }, hotcoal:{ c:'#ff8a3d', c2:GOLD, own:1, hot:1 }, flare:{ c:'#ff9a3d', c2:'#fff1a8', own:1, hot:1 },
    fireball:{ c:'#ff9a3d', c2:'#fff1a8', own:1, hot:1 },
    sauce:{ c:'#c9362a', c2:'#ff8a6a', own:1 }, pepper:{ c:'#6b4a36', c2:'#c9a084', own:1 }, olive:{ c:'#8fb04a', c2:'#d6322f', w:0.5 },
    grape:{ c:'#9b5ac0', c2:'#d9b0ef', w:0.55 }, meatball:{ c:'#b0603a', c2:'#e2463a', dots:1 }, pickle:{ c:'#7fb444', c2:'#d2f0a0', w:0.55 },
    mustard:{ c:'#f2c230', c2:'#ffaa3c', own:1, hot:1 }, sprinkle:{ c:'#ff6fb5', c2:'#7ee07a', w:0.45 }, chili:{ c:'#ff5a2a', c2:'#ffbe50', own:1, hot:1 },
    scoop:{ c:'#ffd1e6', c2:'#ffffff', w:0.7 }, coin:{ c:GOLD, c2:GOLD2, w:0.6, hot:1 }, bean:{ c:'#ff6fb5', c2:'#ffc2e0', w:0.6, hot:1 },
    star:{ c:'#ffb347', c2:'#fff1c2', w:0.6, hot:1 }, goldstar:{ c:GOLD, c2:'#ffffff', w:0.7, hot:1 },
    flash:{ c:'#7ab648', c2:GOLD, w:0.55 }, wasabi:{ c:'#8fd16a', c2:'#dcffc4', w:0.55, hot:1 },
    seed:{ c:'#f2c230', c2:'#fff0a0', own:1 }, hotseed:{ c:'#ff7a1a', c2:GOLD, own:1, hot:1 },
    salt:{ c:'#ffffff', c2:'#dfe8ec', dots:1 }, pepperball:{ c:'#4a4440', c2:'#9a9490', dots:1 },
    spark:{ c:'#ffe08a', c2:'#ffffff', w:0.6, hot:1 }, rocket:{ c:'#ffaa3c', c2:'#fff1a8', own:1, hot:1 },
    /* lobbed and odd ones */
    pizza:{ c:'#f2a03d', c2:'#e2463a', dots:1 }, bigpizza:{ c:'#f2a03d', c2:'#e2463a', dots:1 }, ravioli:{ c:'#f2d39b', c2:'#e2463a', dots:1 },
    vinegar:{ c:'#c9b45a', c2:'#f4eab0', w:0.6 }, oil:{ c:'#f2c14e', c2:'#fff1a8', w:0.6 }, foam:{ c:'#e6f6ff', c2:'#ffffff', dots:1, ring:1 },
    stone:{ c:'#9aa5ab', c2:'#dfe5e8', dots:1 }, caltrop:{ c:'#b7c4c9', c2:'#ffffff', w:0.45 }, cage:{ c:'#b7c4c9', c2:'#ffffff', w:0.6 },
    spaghetti:{ c:'#f2c862', c2:'#e2463a', w:0.55 }, lasagna:{ c:'#f2c862', c2:'#e2463a', w:0.6 }, shrink:{ c:'#b48cff', c2:'#efe4ff', w:0.6, hot:1 },
    brewcup:{ c:'#8a5a2b', c2:'#e8c9a0', dots:1 },
  };
  const PLAIN = { c:'#fff6e0', c2:'#ffffff', w:0.55 };
  const shapeLooks = {};
  function lookOf(spec){
    const sp = spec && spec.sprite;
    if (sp === 'shape'){
      /* a workshop shape: its own colour, and its own trail if it asked for one */
      const c = /^#[0-9a-f]{6}$/i.test(spec.color || '') ? spec.color : '#ff7a59';
      const key = c + (spec.glow ? 'g' : '') + (spec.trail ? 't' : '');
      return shapeLooks[key] || (shapeLooks[key] = { c, c2:'#ffffff', w:0.6, hot: spec.glow ? 1 : 0, own: spec.trail ? 1 : 0 });
    }
    if (sp === 'zap' && spec) return spec.plasma ? ZAP_PLASMA : spec.laser ? ZAP_LASER : LOOK.zap;
    if (sp === 'chopstick' && spec && spec.isCrit) return CRIT_STICK;
    if (sp === 'grape' && spec && spec.burn) return BURN_GRAPE;
    return LOOK[sp] || PLAIN;
  }
  const ZAP_PLASMA = { c:'#9ff3ff', c2:'#ffffff', own:1, hot:1 }, ZAP_LASER = { c:'#ff6050', c2:'#ffffff', own:1, hot:1 };
  const CRIT_STICK = { c:GOLD, c2:GOLD2, w:0.6, hot:1 }, BURN_GRAPE = { c:'#ff8a3d', c2:'#ffd166', w:0.6, hot:1 };

  /* colours */
  const rgbCache = {};
  function rgb(hex){
    let v = rgbCache[hex];
    if (!v){ const n = parseInt(hex.slice(1), 16); v = rgbCache[hex] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    return v;
  }
  function rgba(hex, a){ const v = rgb(hex); return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + (a < 0 ? 0 : a > 1 ? 1 : a).toFixed(3) + ')'; }
  function hsla(h, a){ return 'hsla(' + Math.round(((h % 1) + 1) % 1 * 360) + ',95%,64%,' + (a < 0 ? 0 : a > 1 ? 1 : a).toFixed(3) + ')'; }
  function clamp01(v){ return v < 0 ? 0 : v > 1 ? 1 : v; }
  function circle(g, x, y, r){ g.beginPath(); g.arc(x, y, r > 0 ? r : 0.01, 0, TAU); }
  function star4(g, x, y, r, rot){
    g.beginPath();
    for (let i = 0; i < 8; i++){ const a = rot + i / 8 * TAU, q = i % 2 ? r * 0.22 : r; i ? g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) : g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath();
  }
  function on(){ return typeof lowFx === 'function' ? !lowFx() : true; }
  function tierOf(tw){ return typeof shotTier === 'function' ? shotTier(tw) : 0; }
  function now(){ return (typeof G !== 'undefined' && G.time) || performance.now() / 1000; }

  /* ---------------- trails ---------------- */
  /* the last few places a shot was drawn (kept on the shot, so its trail can fade out after it lands) */
  function trailOf(p, len, maxD){
    const tr = p._tr || (p._tr = []);
    const n = tr.length;
    if (n){
      const dx = p.x - tr[n - 2], dy = p.y - tr[n - 1];
      if (dx * dx + dy * dy > 140 * 140){ tr.length = 0; }          // a bounce off the wall or a warp: start again
      else if (dx * dx + dy * dy < 0.36){                            // stopped (or the game is paused)
        if (n > 2 && !(typeof G !== 'undefined' && G.paused)) tr.splice(0, 2);   // a shot that has come to rest draws its trail in
        return tr;
      }
    }
    tr.push(p.x, p.y);
    if (tr.length > len * 2) tr.splice(0, tr.length - len * 2);
    /* no longer than maxD: fast shots keep a streak, not a laser */
    if (maxD && tr.length > 4){
      let d = 0, i = tr.length - 2;
      for (; i >= 2; i -= 2){ d += Math.hypot(tr[i] - tr[i - 2], tr[i + 1] - tr[i - 1]); if (d > maxD) break; }
      if (i > 2) tr.splice(0, i - 2);
    }
    return tr;
  }
  /* a streak in three passes: a wide soft wake, a brighter middle, a hot thin core near the head;
     from (0..1) cuts the tail off as it fades after landing */
  function streak(g, tr, L, R, tier, fade, from){
    const n = tr.length >> 1;
    if (n < 2) return;
    const start = Math.min(n - 2, Math.floor((from || 0) * (n - 1)));
    const para = tier >= 6, gold = tier >= 5 && !para;
    const c = gold ? GOLD : L.c, c2 = gold ? GOLD2 : L.c2;
    const w = R * (L.w || 0.55) * (1 + Math.min(tier, 6) * 0.07);
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (para){
      /* a paragon: the trail in bands of colour, cycling, widening towards the shot */
      const h0 = now() * 0.6;
      for (let i = start; i < n - 1; i += 3){
        const j = Math.min(n - 1, i + 3), q = j / n;
        g.strokeStyle = hsla(h0 + q * 0.6, (0.25 + 0.6 * q) * fade); g.lineWidth = Math.max(0.8, w * (0.6 + 1.6 * q));
        g.beginPath(); g.moveTo(tr[i * 2], tr[i * 2 + 1]);
        for (let k = i + 1; k <= j; k++) g.lineTo(tr[k * 2], tr[k * 2 + 1]);
        g.stroke();
      }
      return;
    }
    const passes = [[w * 2.1, 0.14, 0, c], [w * 1.05, 0.36, 0.34, c], [w * 0.42, 0.8, 0.67, c2]];
    for (const [lw, a, f0, col] of passes){
      const s = Math.max(start, Math.floor(f0 * (n - 1)));
      if (s >= n - 1) continue;
      g.strokeStyle = rgba(col, a * fade); g.lineWidth = Math.max(0.7, lw);
      g.beginPath(); g.moveTo(tr[s * 2], tr[s * 2 + 1]);
      for (let i = s + 1; i < n; i++) g.lineTo(tr[i * 2], tr[i * 2 + 1]);
      g.stroke();
    }
  }
  /* a trail of bits: crumbs behind toast, bubbles behind bubbles */
  function bits(g, tr, L, R, tier, fade, from, seed){
    const n = tr.length >> 1;
    if (n < 2) return;
    const start = Math.floor((from || 0) * (n - 1));
    const gold = tier >= 5 && tier < 6, para = tier >= 6;
    for (let i = Math.max(1, start); i < n - 1; i++){
      const q = i / n, j = Math.sin(i * 12.9898 + seed) * R * 0.45;
      const x = tr[i * 2] + j, y = tr[i * 2 + 1] + Math.cos(i * 7.31 + seed) * R * 0.45, r = Math.max(0.6, R * (0.18 + 0.32 * q));
      const col = para ? null : gold ? (i % 2 ? GOLD : GOLD2) : (i % 2 ? L.c : L.c2);
      circle(g, x, y, r);
      if (L.ring){ g.strokeStyle = rgba(L.c, 0.7 * q * fade); g.lineWidth = 0.8; g.stroke(); }
      else { g.fillStyle = para ? hsla(now() * 0.6 + q, 0.8 * q * fade) : rgba(col, 0.75 * q * fade); g.fill(); }
    }
  }
  function drawTrail(g, tr, L, R, tier, fade, from, seed){
    const hot = L.hot || tier >= 4 || L.cold;
    g.save();
    if (hot) g.globalCompositeOperation = 'lighter';
    if (L.dots) bits(g, tr, L, R, tier, fade, from, seed || 0);
    else streak(g, tr, L, R, tier, fade, from);
    g.restore();
  }
  /* glints along a tier 5 trail */
  function glints(g, tr, seed, t, fade){
    const n = tr.length >> 1;
    if (n < 4) return;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 2; k++){
      const q = (seed * 7.1 + k * 0.5 + t * 1.7) % 1, i = 1 + Math.floor((q < 0 ? q + 1 : q) * (n - 2)), tw = 0.5 + 0.5 * Math.sin(t * 18 + seed + k * 2);
      star4(g, tr[i * 2], tr[i * 2 + 1], 2.2 + 2.6 * tw, t * 3 + k);
      g.fillStyle = 'rgba(255,248,214,' + (0.85 * tw * fade).toFixed(3) + ')'; g.fill();
    }
    g.restore();
  }
  /* a soft glow round a hot shot */
  function glow(g, x, y, r, c, a){
    g.save(); g.globalCompositeOperation = 'lighter';
    circle(g, x, y, r * 1.9); g.fillStyle = rgba(c, 0.13 * a); g.fill();
    circle(g, x, y, r * 1.15); g.fillStyle = rgba(c, 0.22 * a); g.fill();
    g.restore();
  }

  /* how much to draw, by how busy the kitchen is */
  function budget(){
    const N = (typeof G !== 'undefined' && G.projs) ? G.projs.length : 0;
    return N > 900 ? 0 : N > 520 ? 4 : N > 260 ? 7 : 10;
  }

  /* ---------------- the shot itself ---------------- */
  const baseProj = Art.drawProj;
  Art.drawProj = function(g, p){
    const sp = p && p.spec;
    if (!sp || sp.sprite === 'obj' || !on()){ baseProj(g, p); return; }
    const L = lookOf(sp), tier = tierOf(p.tw), len0 = budget();
    /* trails and glows are sized to the shot, but no wider than a mid-sized one (a giant saw blade gets a streak, not a smear) */
    const R = Math.max(2.4, Math.min(9, (p.size || 5) * (sp.scale || 1)));
    if (len0 > 1){
      const len = len0 + (len0 >= 7 ? Math.min(tier, 6) : 0);
      const tr = trailOf(p, len, 40 + Math.min(tier, 6) * 8 + R * 2);
      if (!L.own || tier >= 4) drawTrail(g, tr, L, R, tier, 1, 0, p.spin || 0);
      if (tier >= 5 && len0 >= 7) glints(g, tr, p.spin || 0, now(), 1);
    }
    if (L.hot || L.cold || tier >= 3){
      const a = (L.hot || L.cold) ? 1 : 0.35 + 0.15 * (tier - 3);
      const c = tier >= 6 ? null : tier >= 5 ? GOLD : L.c;
      if (c) glow(g, p.x, p.y, R * (1 + Math.min(tier, 5) * 0.06), c, a);
      else { g.save(); g.globalCompositeOperation = 'lighter'; circle(g, p.x, p.y, R * 1.8); g.fillStyle = hsla(now() * 0.6, 0.22); g.fill(); g.restore(); }
    }
    const sc = tier >= 6 ? 1.25 : 1 + Math.min(tier, 5) * 0.04;
    if (sc !== 1){ g.save(); g.translate(p.x, p.y); g.scale(sc, sc); g.translate(-p.x, -p.y); baseProj(g, p); g.restore(); }
    else baseProj(g, p);
  };

  /* ---------------- lobs: a wake along the arc, and where it will land ---------------- */
  const baseLob = Art.drawLob;
  Art.drawLob = function(g, Lb){
    if (on() && !Lb.drop && Lb.spec && Lb.spec.sprite !== 'obj' && Lb.dur > 0){
      const L = lookOf(Lb.spec), tier = tierOf(Lb.tw), k = clamp01(Lb.t / Lb.dur);
      const pos = q => [Lb.x0 + (Lb.x1 - Lb.x0) * q, Lb.y0 + (Lb.y1 - Lb.y0) * q - Math.sin(q * Math.PI) * Lb.h];
      const c = tier >= 6 ? null : tier >= 5 ? GOLD : L.c;
      g.save();
      if (L.hot || tier >= 4) g.globalCompositeOperation = 'lighter';
      for (let j = 1; j <= 7; j++){
        const q = k - j * 0.035;
        if (q <= 0) break;
        const [x, y] = pos(q);
        circle(g, x, y, Math.max(0.7, (3.4 - j * 0.42) * (1 + tier * 0.06)));
        g.fillStyle = c ? rgba(j < 3 ? L.c2 : c, 0.55 - j * 0.07) : hsla(now() * 0.6 + j * 0.08, 0.55 - j * 0.07); g.fill();
      }
      g.restore();
      /* where it will come down */
      if (k > 0.45){
        const q = (k - 0.45) / 0.55, r = 4 + (1 - q) * 13;
        g.save(); g.strokeStyle = rgba(c || '#ffffff', 0.55 * q); g.lineWidth = 1.5; g.setLineDash([3, 3]); g.lineDashOffset = -now() * 20;
        circle(g, Lb.x1, Lb.y1, r); g.stroke(); g.setLineDash([]);
        g.restore();
      }
      if (L.hot || tier >= 3){ const [x, y] = pos(k); glow(g, x, y, 5, c || '#ffffff', L.hot ? 1 : 0.5); }
    }
    baseLob(g, Lb);
  };

  /* ---------------- effects ---------------- */
  /* where a shot lands: its trail fades back to the spot, a flash, and sparks splashing back the way it came */
  function drawImpact(g, f){
    if (f.t < 0) return;
    const k = clamp01(f.t / f.life), L = f.sp === 'shape' ? lookOf({ sprite:'shape', color: f.c }) : (f.sp === 'zap' ? LOOK.zap : (LOOK[f.sp] || PLAIN));
    const tier = f.tl || 0, para = tier >= 6, gold = tier >= 5 && !para;
    const R = Math.max(2.4, Math.min(10, f.s || 5)), busy = G.fx.length > 140;
    if (f.tr && f.tr.length > 3 && (!L.own || tier >= 4) && !busy) drawTrail(g, f.tr, L, R, tier, (1 - k) * (1 - k), k, f.seed);
    if (f.fizzle){
      /* flew out of range: a little puff */
      g.save(); g.globalAlpha = (1 - k) * 0.6; circle(g, f.x, f.y, R * (0.5 + k * 1.2)); g.fillStyle = rgba(L.c2, 0.5); g.fill(); g.restore();
      return;
    }
    const c = para ? null : gold ? GOLD : L.c, c2 = gold ? GOLD2 : L.c2;
    const big = f.mini ? 0.7 : 1 + Math.min(tier, 6) * 0.1;
    g.save(); g.globalCompositeOperation = 'lighter';
    /* the flash */
    circle(g, f.x, f.y, R * big * (0.9 + k * 1.6));
    g.fillStyle = c ? rgba(c2, 0.6 * (1 - k) * (1 - k)) : hsla(f.seed, 0.6 * (1 - k) * (1 - k)); g.fill();
    if (k < 0.3){ circle(g, f.x, f.y, R * big * 0.55); g.fillStyle = 'rgba(255,255,255,' + (0.85 * (1 - k / 0.3)).toFixed(3) + ')'; g.fill(); }
    /* sparks: a fan back the way it came, and a couple flying on */
    const n = f.mini || busy ? 3 : 5 + Math.min(tier, 6);
    g.lineCap = 'round';
    for (let i = 0; i < n; i++){
      const back = i < n - 2 || f.mini;
      const a = back ? f.ang + Math.PI + ((i + 0.5) / Math.max(1, n - 2) - 0.5) * 2.5 + Math.sin(f.seed + i * 1.7) * 0.25 : f.ang + (i - n + 1.5) * 0.5;
      const sp = R * big * (back ? 2.4 : 1.6) * (0.75 + 0.5 * Math.abs(Math.sin(f.seed * 3 + i)));
      const d0 = R * 0.4 + sp * k, d1 = d0 + R * big * (1 - k) * 0.9 + 0.5;
      const drop = 10 * k * k;
      g.strokeStyle = c ? rgba(i % 2 ? c2 : c, 1 - k) : hsla(f.seed + i / n, 1 - k);
      g.lineWidth = Math.max(0.6, R * big * 0.3 * (1 - k));
      g.beginPath(); g.moveTo(f.x + Math.cos(a) * d0, f.y + Math.sin(a) * d0 + drop * 0.6); g.lineTo(f.x + Math.cos(a) * d1, f.y + Math.sin(a) * d1 + drop); g.stroke();
    }
    /* tier 4 and up: a ring */
    if (tier >= 4 && !f.mini){
      circle(g, f.x, f.y, R * (1.2 + k * 3.2)); g.strokeStyle = c ? rgba(c, 0.6 * (1 - k)) : hsla(f.seed + k, 0.6 * (1 - k)); g.lineWidth = 1.6 * (1 - k) + 0.4; g.stroke();
    }
    if (L.cold && !f.mini){
      /* ice: a little frost star */
      star4(g, f.x, f.y, R * (1.4 + k * 1.2), f.seed); g.fillStyle = 'rgba(230,248,255,' + (0.55 * (1 - k)).toFixed(3) + ')'; g.fill();
    }
    g.restore();
  }

  /* an upgrade: a beam of light up from the appliance, motes rising, and its new tier */
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
  function drawUpBeam(g, f){
    if (f.t < 0) return;
    const k = clamp01(f.t / f.life), max = f.tier >= 5, para = f.tier >= 6, c = max ? GOLD : (f.c || '#ffffff');
    const rise = 1 - Math.pow(1 - Math.min(1, k * 2.4), 3), fade = k < 0.6 ? 1 : (1 - k) / 0.4;
    const fr = f.r || 14, Hh = (para ? 240 : max ? 190 : 130) * rise, Wd = Math.max(16, fr * (para ? 2.8 : max ? 2.4 : 1.7));
    g.save(); g.globalCompositeOperation = 'lighter';
    /* the base glow and the pillar */
    const eg = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, Wd * 1.1);
    eg.addColorStop(0, rgba(c, 0.5 * fade)); eg.addColorStop(1, rgba(c, 0));
    g.fillStyle = eg; g.beginPath(); g.ellipse(f.x, f.y, Wd * 1.1, Wd * 0.5, 0, 0, TAU); g.fill();
    if (Hh > 2){
      const gr = g.createLinearGradient(f.x, f.y, f.x, f.y - Hh);
      gr.addColorStop(0, rgba(c, 0.5 * fade)); gr.addColorStop(0.55, rgba(c, 0.16 * fade)); gr.addColorStop(1, rgba(c, 0));
      g.fillStyle = gr; g.beginPath(); g.moveTo(f.x - Wd * 0.5, f.y); g.lineTo(f.x - Wd * 0.22, f.y - Hh); g.lineTo(f.x + Wd * 0.22, f.y - Hh); g.lineTo(f.x + Wd * 0.5, f.y); g.closePath(); g.fill();
      const gc = g.createLinearGradient(f.x, f.y, f.x, f.y - Hh * 0.8);
      gc.addColorStop(0, 'rgba(255,255,255,' + (0.55 * fade).toFixed(3) + ')'); gc.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gc; g.beginPath(); g.moveTo(f.x - Wd * 0.12, f.y); g.lineTo(f.x - Wd * 0.05, f.y - Hh * 0.8); g.lineTo(f.x + Wd * 0.05, f.y - Hh * 0.8); g.lineTo(f.x + Wd * 0.12, f.y); g.closePath(); g.fill();
    }
    /* motes rising up the beam */
    for (let i = 0; i < (max ? 14 : 9); i++){
      const q = (k * 1.5 + i / (max ? 14 : 9)) % 1, x = f.x + Math.sin(i * 2.3 + f.t * 4) * Wd * 0.32, y = f.y - q * (Hh + 10);
      circle(g, x, y, (max ? 2.2 : 1.7) * (1 - q) + 0.5);
      g.fillStyle = para ? hsla(i / 14 + f.t * 0.5, (1 - q) * fade) : i % 3 ? rgba(c, (1 - q) * fade) : 'rgba(255,255,255,' + ((1 - q) * fade).toFixed(3) + ')'; g.fill();
    }
    /* tier 5: rays wheeling round it */
    if (max){
      for (let i = 0; i < 12; i++){
        const a = i / 12 * TAU + f.t * 1.4, L = Wd * 1.3 + 22 * rise;
        g.fillStyle = 'rgba(255,209,102,' + (0.2 * fade).toFixed(3) + ')';
        g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x + Math.cos(a - 0.07) * L, f.y + Math.sin(a - 0.07) * L * 0.6); g.lineTo(f.x + Math.cos(a + 0.07) * L, f.y + Math.sin(a + 0.07) * L * 0.6); g.closePath(); g.fill();
      }
    }
    g.restore();
    /* the new tier, popping up and floating off */
    const pk = clamp01((k - 0.04) / 0.22), pop = pk < 1 ? 1 + Math.sin(pk * Math.PI) * 0.35 : 1, sc = (0.55 + 0.45 * pk) * pop;
    const y = f.y - fr - 18 - k * 30, txt = para ? 'PARAGON!' : max ? 'MAXED!' : 'TIER ' + (ROMAN[f.tier] || f.tier);
    g.save(); g.globalAlpha = clamp01(pk * 2) * (k > 0.75 ? (1 - k) / 0.25 : 1);
    g.translate(f.x, y); g.scale(sc, sc);
    g.font = '700 ' + (max ? 24 : 19) + 'px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 4.5; g.strokeStyle = 'rgba(20,26,30,0.85)'; g.strokeText(txt, 0, 0);
    g.fillStyle = max ? GOLD : '#ffffff'; g.fillText(txt, 0, 0);
    g.lineWidth = 1.4; g.strokeStyle = para ? hsla(f.t * 0.7, 0.95) : rgba(c, 0.9); g.strokeText(txt, 0, 0);
    if (f.name){
      g.font = '600 12px "Barlow Condensed", "Arial Narrow", sans-serif';
      g.lineWidth = 3.5; g.strokeStyle = 'rgba(20,26,30,0.8)'; g.strokeText(f.name, 0, max ? 18 : 15);
      g.fillStyle = max ? GOLD2 : rgba(c, 1); g.fillText(f.name, 0, max ? 18 : 15);
    }
    g.restore();
  }

  /* blasts: a shockwave racing out past the fireball, a white-hot flash, debris thrown on arcs, then smoke */
  function boomExtra(g, f){
    const k = clamp01(f.t / f.life), R = f.r || 30;
    if (f.seed == null) f.seed = Math.random() * TAU;
    const c = /^#[0-9a-f]{6}$/i.test(f.c || '') ? f.c : '#ff9a3d';
    g.save(); g.globalCompositeOperation = 'lighter';
    const rr = R * (0.55 + 1.05 * Math.sqrt(k));
    circle(g, f.x, f.y, rr); g.strokeStyle = 'rgba(255,255,255,' + (0.55 * (1 - k)).toFixed(3) + ')'; g.lineWidth = Math.max(0.8, 3.2 * (1 - k)); g.stroke();
    circle(g, f.x, f.y, rr * 0.93); g.strokeStyle = rgba(c, 0.32 * (1 - k)); g.lineWidth = Math.max(1, 7 * (1 - k)); g.stroke();
    if (k < 0.22){ circle(g, f.x, f.y, R * 0.45 * (1 + k * 2.5)); g.fillStyle = 'rgba(255,252,236,' + (0.75 * (1 - k / 0.22)).toFixed(3) + ')'; g.fill(); }
    g.restore();
    if (R < 14) return;
    const n = R > 45 ? 10 : 7;
    for (let i = 0; i < n; i++){
      const a = f.seed + i / n * TAU + Math.sin(i * 3.1) * 0.3, v = R * (0.85 + (i % 3) * 0.3), d = v * Math.sqrt(k) * 1.15;
      const x = f.x + Math.cos(a) * d, y = f.y + Math.sin(a) * d * 0.8 - Math.sin(k * Math.PI) * R * 0.22 + 14 * k * k;
      const s = (1.6 + (i % 3) * 0.9) * (1 - k * 0.55);
      g.save(); g.globalAlpha = 1 - k * k; g.translate(x, y); g.rotate(a + k * 6);
      g.fillStyle = i % 2 ? '#4a3a30' : c; g.fillRect(-s, -s * 0.7, s * 2, s * 1.4);
      g.restore();
    }
    if (k > 0.2){
      const q = (k - 0.2) / 0.8;
      for (let i = 0; i < 5; i++){
        const a = f.seed * 2 + i * 1.3, d = R * (0.3 + q * 0.5);
        circle(g, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d * 0.7 - q * 10, R * 0.22 * (0.6 + q)); g.fillStyle = 'rgba(78,70,64,' + (0.22 * (1 - q)).toFixed(3) + ')'; g.fill();
      }
    }
  }
  /* beams: a flare where they hit and a glow where they start; lightning throws off forks; a jet splashes */
  function beamExtra(g, f, t){
    const k = clamp01(f.t / f.life), a = 1 - k;
    if (f.seed == null) f.seed = Math.random() * 1000;
    const w = f.w || 4;
    g.save(); g.globalCompositeOperation = 'lighter';
    if (f.water){
      for (let i = 0; i < 5; i++){
        const an = Math.atan2(f.y1 - f.y2, f.x1 - f.x2) + (i - 2) * 0.55, d = 4 + k * 16;
        circle(g, f.x2 + Math.cos(an) * d, f.y2 + Math.sin(an) * d + 8 * k * k, 1.6 * a + 0.4); g.fillStyle = 'rgba(210,240,255,' + a.toFixed(3) + ')'; g.fill();
      }
      g.restore(); return;
    }
    const c = /^#[0-9a-f]{6}$/i.test(f.c || '') ? f.c : '#ffd166';
    const fr = Math.max(3, w * 1.6) * (1 + 0.15 * Math.sin(t * 60 + f.seed));
    circle(g, f.x2, f.y2, fr * 2); g.fillStyle = rgba(c, 0.22 * a); g.fill();
    circle(g, f.x2, f.y2, fr); g.fillStyle = 'rgba(255,255,255,' + (0.55 * a).toFixed(3) + ')'; g.fill();
    star4(g, f.x2, f.y2, fr * 2.4, t * 4 + f.seed); g.fillStyle = 'rgba(255,255,255,' + (0.6 * a).toFixed(3) + ')'; g.fill();
    circle(g, f.x1, f.y1, fr * 0.9); g.fillStyle = rgba(c, 0.3 * a); g.fill();
    if (f.bolt){
      /* forks off the bolt */
      const dx = f.x2 - f.x1, dy = f.y2 - f.y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
      const hash = q => { const v = Math.sin(q * 91.17 + f.seed * 3.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (let b = 0; b < 2; b++){
        const s0 = 0.3 + b * 0.35, x0 = f.x1 + dx * s0, y0 = f.y1 + dy * s0, side = b ? 1 : -1, L = Math.min(34, len * 0.3);
        const pts = [[x0, y0]];
        for (let j = 1; j <= 3; j++){ const q = j / 3; pts.push([x0 + (dx / len) * L * q * 0.7 + nx * side * L * q + hash(b * 9 + j) * 8, y0 + (dy / len) * L * q * 0.7 + ny * side * L * q + hash(b * 9 + j + 4) * 8]); }
        for (const [lw, col] of [[3.5, rgba(c, 0.25 * a)], [1.2, 'rgba(255,255,255,' + (0.85 * a).toFixed(3) + ')']]){
          g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
        }
      }
    }
    g.restore();
  }
  /* forked lightning between pests: a flare at the end of every branch */
  function zapExtra(g, f, t){
    const k = clamp01(f.t / f.life), a = 1 - k, c = /^#[0-9a-f]{6}$/i.test(f.c || '') ? f.c : '#ffe066';
    g.save(); g.globalCompositeOperation = 'lighter';
    const segs = f.segs.length > 12 ? f.segs.slice(0, 12) : f.segs;
    for (const s of segs){
      const r = 3.5 + 1.5 * Math.sin(t * 50 + s[2]);
      circle(g, s[2], s[3], r * 2); g.fillStyle = rgba(c, 0.25 * a); g.fill();
      star4(g, s[2], s[3], r * 1.8, t * 5 + s[3]); g.fillStyle = 'rgba(255,255,255,' + (0.7 * a).toFixed(3) + ')'; g.fill();
    }
    g.restore();
  }

  const baseFx = Art.drawFx;
  Art.drawFx = function(g, f, t){
    if (f.k === 'impact'){ if (on()) drawImpact(g, f); return; }
    if (f.k === 'upbeam'){ if (on()) drawUpBeam(g, f); return; }
    baseFx(g, f, t);
    if (!on() || f.t < 0) return;
    if (f.k === 'boom') boomExtra(g, f);
    else if (f.k === 'beam') beamExtra(g, f, t);
    else if (f.k === 'zap' && f.segs) zapExtra(g, f, t);
  };

  return { LOOK, lookOf, trailOf };
})();
