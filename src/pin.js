'use strict';
/* =====================================================================
   Kitchen Siege — the Rolling Pin
   It sets rolling pins down on the trail just ahead of the pests and rolls them back down the trail toward the
   entrance, flattening every pest in the way, head on, until a pin has crushed `pierce` pests or rolled `reach`
   along the trail. Pins roll along the floor, so they miss flying pests until they bounce (Bouncing Pins).
     roll      the attack: `count` pins, each meeting a pest head on; dmg, pierce and type as any attack
     reach     how far a pin rolls along the trail; speed, how fast; width, how much of the trail it covers
     big       how big the pin is drawn (1 a plain pin, about 1.8 the Flattener)
     flat      small pests are flattened, stunned that long (big: vehicles, boss: bosses)
     sheet     the pin leaves a sheet of dough behind it: { dur, slow, big, boss, glue, vuln }
     puff      every pest it crushes puffs up pastry round it: { dmg, r, n }
     air       pins bounce as they roll and hit flying pests too
   Abilities: Pinfall (pins roll down every trail from the exit) and Lamination (dough over every trail).
   The engine calls in through pinFire (attacks), pinTick (each frame) and runPinAbility; the kitchen is drawn
   through drawPinFloor (dough, under the pests) and drawPinRolls (the pins, over them).
   ===================================================================== */
Object.assign(ABILITIES, {
  pinfall:  { name:'Pinfall',    desc:'Pins roll down every trail from the exit, crushing everything on the way at many times the damage.' },
  laminate: { name:'Lamination', desc:'A sheet of dough rolls out over every trail: pests on it are glued in place, then slowed, and take more from every hit.' },
});
const QPN = [], QPN2 = [], QPN3 = [];
const PIN_MAX = 70, SHEET_MAX = 50;
let pinFlatTill = 0;

/* where a trail is on screen: the first and last spots a pin can stand on */
function pinTrailEnds(P){
  if (P._pinEnds) return P._pinEnds;
  let lo = null, hi = 0, seg = 0;
  for (let d = 0; d <= P.len; d += 6){
    const q = pathPos(P, d, seg); seg = q.seg;
    if (q.x < 6 || q.x > W - 6 || q.y < 6 || q.y > H - 6) continue;
    if (lo == null) lo = d;
    hi = d;
  }
  P._pinEnds = { lo: lo == null ? 0 : lo, hi: lo == null ? P.len : hi };
  return P._pinEnds;
}
/* a pin can crush it: on the floor (or the pin bounces), and the appliance can see it */
function pinCan(t, e, a, air){ return canTarget(t, e, a) && !e.air && (air || a.air || !e.def.fly); }
/* how its pins look: wood, marble, cast iron, the Flattener, pastry, the bakery line's gold */
function pinLook(t){
  if (t.paragon) return 'royal';
  const [a, b, c] = t.up;
  if (a >= 5) return 'giant';
  if (a >= 3) return 'iron';
  if (c >= 5) return 'gold';
  if (a >= 1) return 'marble';
  if (b >= 3) return 'pastry';
  return 'wood';
}

/* one pin set down on trail `pi` at `d`, rolling back toward the entrance */
function spawnRoll(t, a, pi, d, o){
  o = o || {};
  if (!G.rolls) G.rolls = [];
  const P = G.paths[pi];
  if (!P) return null;
  if (G.rolls.length >= PIN_MAX){ const i = G.rolls.findIndex(r => r.done); G.rolls.splice(i >= 0 ? i : 0, 1); }
  const ends = pinTrailEnds(P);
  d = clamp(d, ends.lo, ends.hi);
  const q = pathPos(P, d, 0), big = o.big || a.big || 1;
  const r = { tw: t, a, spec: o.spec || a, path: pi, d, d0: d, lo: ends.lo, seg: q.seg, x: q.x, y: q.y, ang: q.ang,
    left: o.reach || a.reach || 200, speed: o.speed || a.speed || 300, w: (a.width || 12) * Math.sqrt(big), pierce: o.pierce || a.pierce || 1,
    n: 0, hit: new Set(), t: 0, spin: Math.random() * TAU, done: false, fade: 0, air: !!(o.air || a.air), big, look: o.look || pinLook(t), drop: 0.12 };
  if (a.sheet && !o.noSheet){
    if (!G.sheets) G.sheets = [];
    const s = { path: pi, d0: d, d1: d, t: 0, dur: a.sheet.dur, S: a.sheet, tw: t, glued: new Set(), seed: Math.random() * 100, w: a.sheet.w || 0.78 };
    G.sheets.push(s);
    if (G.sheets.length > SHEET_MAX) G.sheets.shift();
    r.sheet = s;
  }
  G.rolls.push(r);
  return r;
}

/* the attack: a pin set down ahead of each of the leading pests in range */
function pinFire(t, a, id){
  if (a.kind !== 'roll') return false;
  const range = attackRange(t, a), list = [];
  for (const e of query(t.x, t.y, range, QPN)) if (pinCan(t, e, a) && G.paths[e.path]) list.push(e);
  if (!list.length) return false;
  const mode = a.mode || t.tg;
  list.sort((p, q) => score(q, t, mode) - score(p, t, mode));
  const n = a.count || 1, look = pinLook(t);
  for (let i = 0; i < n; i++){
    const e = list[i % list.length], k = Math.floor(i / list.length);
    spawnRoll(t, a, e.path, e.d + 22 + e.r + k * 30, { look });
  }
  t.fireAnim = 0.3;
  Hooks.sfx('roll');
  return true;
}

/* a pest flattened under a pin */
function pinCrush(r, e){
  const a = r.a;
  applyHit(e, r.spec, r.tw);
  if (!e.dead){
    const F = a.flat;
    const dur = F ? (e.boss ? (F.boss || 0) : e.big ? (F.big || 0) : F.small) : 0;
    if (dur > 0) stunE(e, dur);
    if (!e.big || dur > 0){ e.flatT = Math.max(e.flatT || 0, (dur > 0 ? (e.boss ? dur * 0.4 : dur) : 0) + 0.2); pinFlatTill = Math.max(pinFlatTill, G.time + e.flatT); }
  }
  if (a.puff) pinPuff(r, e);
  if (r.tw && r.tw.sys && r.tw.sys.crushed != null && !r.loaf) r.tw.sys.crushed++;
  if (!G.attract && !noRecords()) Profile.stats.flattened = (Profile.stats.flattened || 0) + 1;
  if (G.vis && !lowFx()){
    for (let i = 0; i < 3; i++){ const an = r.ang + rand(-1.2, 1.2), v = rand(30, 90); part(e.x, e.y, Math.cos(an) * v, Math.sin(an) * v, 0.35, i % 2 ? '#fff8ea' : '#ead2a0', 2.6, 'dust'); }
  }
  Hooks.sfx('squish');
}
/* puff pastry: the crushed pest puffs up and the pastry knocks into the pests round it */
function pinPuff(r, e){
  const P = r.a.puff;
  if (!r.puffSpec){ r.puffSpec = { dmg: P.dmg, bonusBig: P.bonusBig || 0, pierce: 1, type: 'normal', ignoreImmune: !!r.a.ignoreImmune }; finalizeAttack(r.puffSpec, 0); }
  let n = 0;
  for (const o of query(e.x, e.y, P.r, QPN3)){
    if (o === e || o.dead || o.air || n >= (P.n || 6)) continue;
    if (!canTarget(r.tw, o, r.puffSpec)) continue;
    applyHit(o, r.puffSpec, r.tw); n++;
  }
  if (G.vis && !lowFx()){
    G.fx.push({ k:'ring', x: e.x, y: e.y, r0: 4, r1: P.r, t: 0, life: 0.3, c: '#f6dca0', w: 3 });
    for (let i = 0; i < 6; i++){ const an = rand(0, TAU), v = rand(30, 90); part(e.x, e.y, Math.cos(an) * v, Math.sin(an) * v, 0.45, i % 2 ? '#f2c46a' : '#fff3d0', 3, 'dust'); }
  }
}
function stopRoll(r){
  if (r.done) return;
  r.done = true; r.fade = 0;
  if (G.vis && !lowFx()) for (let i = 0; i < 5; i++){ const an = rand(0, TAU), v = rand(20, 60); part(r.x, r.y, Math.cos(an) * v, Math.sin(an) * v, 0.4, '#f4ead6', 3, 'dust'); }
}
function updateRolls(dt){
  let gone = 0;
  for (const r of G.rolls){
    if (r.done){ r.fade += dt; if (r.fade > 0.35) gone++; continue; }
    r.t += dt;
    if (r.drop > 0){ r.drop -= dt; continue; }        // setting down
    const P = G.paths[r.path];
    if (!P){ r.done = true; gone++; continue; }
    const d0 = r.d, step = Math.min(r.left, r.speed * dt);
    r.d = Math.max(r.lo, r.d - step); r.left -= d0 - r.d;
    const q = pathPos(P, r.d, r.seg); r.x = q.x; r.y = q.y; r.seg = q.seg; r.ang = q.ang;
    r.spin += (d0 - r.d) / (5.5 * r.big);
    if (r.sheet) r.sheet.d1 = r.d;
    /* every pest on its trail it passed over this step: each once */
    const lo = r.d - r.w, hi = d0 + r.w;
    for (const e of query(r.x, r.y, r.w + (d0 - r.d) + 6, QPN2)){
      if (e.path !== r.path || r.hit.has(e.id) || e.d + e.r < lo || e.d - e.r > hi) continue;
      if (!pinCan(r.tw, e, r.a, r.air)) continue;
      r.hit.add(e.id);
      pinCrush(r, e);
      if (++r.n >= r.pierce) break;
    }
    if (r.n >= r.pierce || r.left <= 0.01 || r.d <= r.lo + 0.01) stopRoll(r);
  }
  if (gone) G.rolls = G.rolls.filter(r => !(r.done && (r.fade > 0.35 || !G.paths[r.path])));
}
/* dough on the trail: pests on it are slowed, glued once as they step on, and take more from every hit */
const PIN_BY_PATH = [];
function updateSheets(dt){
  let gone = 0;
  for (const s of G.sheets){ s.t += dt; if (s.t >= s.dur) gone++; }
  if (gone) G.sheets = G.sheets.filter(s => s.t < s.dur);
  if (!G.sheets.length) return;
  for (let i = 0; i < G.paths.length; i++) (PIN_BY_PATH[i] || (PIN_BY_PATH[i] = [])).length = 0;
  for (const e of G.enemies) if (!e.dead && !e.air && !e.def.fly && !(e.burrowT > 0) && PIN_BY_PATH[e.path]) PIN_BY_PATH[e.path].push(e);
  for (const s of G.sheets){
    const lo = Math.min(s.d0, s.d1), hi = Math.max(s.d0, s.d1), S = s.S, list = PIN_BY_PATH[s.path];
    if (hi - lo < 4 || !list) continue;
    for (const e of list){
      if (e.d < lo || e.d > hi) continue;
      const m = e.boss ? (S.boss || 1) : e.big ? (S.big || 1) : S.slow;
      if (m < 1) slowE(e, m, 0.25);
      if (S.glue && !s.glued.has(e.id) && (!e.big || S.bigGlue)){
        s.glued.add(e.id);
        stunE(e, e.big ? S.bigGlue : S.glue);
      }
      if (S.vuln) setVuln(e, { amt: S.vuln, dur: 0.3 });
    }
  }
}
function pinTick(dt){
  if (G.rolls && G.rolls.length) updateRolls(dt);
  if (G.sheets && G.sheets.length){ growSheets(dt); updateSheets(dt); }
  if (G.time < pinFlatTill) for (const e of G.enemies) if (e.flatT > 0) e.flatT -= dt;
}

/* ---------------- abilities ---------------- */
function runPinAbility(t, ab){
  switch (ab.id){
    case 'pinfall': {
      if (!G.roundActive && !G.attract) return false;
      const a = t.s.atk.main;
      if (!a) return false;
      const spec = Object.assign({}, a, { dmg: a.dmg * ab.mul, bonusBig: (a.bonusBig || 0) * ab.mul, bonusBoss: (a.bonusBoss || 0) * ab.mul });
      finalizeAttack(spec, 0);
      const look = ab.gold ? 'gold' : pinLook(t);
      G.paths.forEach((P, pi) => {
        const ends = pinTrailEnds(P);
        for (let i = 0; i < ab.n; i++) G.timers.push({ t: i * ab.every, soft: true, fn: () => {
          if (G.towers.indexOf(t) < 0) return;
          spawnRoll(t, a, pi, ends.hi - 4, { spec, pierce: ab.pierce, reach: ends.hi - ends.lo, speed: Math.max(560, (a.speed || 300) * 1.8), air: true, look, noSheet: !ab.sheet, big: Math.max(a.big || 1, 1.2) });
        } });
      });
      if (G.vis) G.fx.push({ k:'flash', c:'rgba(255,236,190,0.35)', t:0, life:0.6 });
      Hooks.sfx('roll');
      return true;
    }
    case 'laminate': {
      if (!G.roundActive && !G.attract) return false;
      if (!G.sheets) G.sheets = [];
      const S = { dur: ab.dur, slow: ab.slow, big: ab.big, boss: ab.boss, glue: ab.glue, bigGlue: ab.bigGlue || 0, vuln: ab.vuln, w: 0.95 };
      G.paths.forEach((P, pi) => {
        const ends = pinTrailEnds(P);
        G.sheets.push({ path: pi, d0: ends.hi, d1: ends.hi, t: 0, dur: ab.dur, S, tw: t, glued: new Set(), seed: Math.random() * 100, w: S.w, grow: { to: ends.lo, speed: (ends.hi - ends.lo) / 0.8 } });
      });
      if (G.vis) G.fx.push({ k:'flash', c:'rgba(246,226,180,0.4)', t:0, life:0.7 });
      Hooks.sfx('roll');
      return true;
    }
  }
  return false;
}
/* a Lamination sheet rolls out over its trail from the exit */
function growSheets(dt){
  if (!G.sheets) return;
  for (const s of G.sheets) if (s.grow){ s.d1 = Math.max(s.grow.to, s.d1 - s.grow.speed * dt); if (s.d1 <= s.grow.to) s.grow = null; }
}

/* ---------------- drawing ---------------- */
const PIN_LOOKS = {
  wood:   { barrel:'#e6c592', edge:'#b58d55', grip:'#9a6534', gripEdge:'#6e4320', shine:'rgba(255,255,255,0.4)' },
  marble: { barrel:'#f1f0ec', edge:'#a9b0b3', grip:'#7a6a5a', gripEdge:'#4a3e34', shine:'rgba(255,255,255,0.7)', vein:'rgba(120,130,140,0.45)' },
  pastry: { barrel:'#e9cf9a', edge:'#b8935a', grip:'#c9784a', gripEdge:'#7a4a22', shine:'rgba(255,255,255,0.45)', dust:true },
  iron:   { barrel:'#5d666b', edge:'#2a2f33', grip:'#8a5a2a', gripEdge:'#4a2a10', shine:'rgba(255,255,255,0.35)' },
  giant:  { barrel:'#4a5257', edge:'#1d2124', grip:'#e2383f', gripEdge:'#7a1a1e', shine:'rgba(255,255,255,0.4)', rivets:true },
  gold:   { barrel:'#f2c14e', edge:'#a8770e', grip:'#fff1c2', gripEdge:'#a8770e', shine:'rgba(255,255,255,0.75)' },
  royal:  { barrel:'#f6e7c8', edge:'#c79a1c', grip:'#7b5cff', gripEdge:'#3a2a8a', shine:'rgba(255,255,255,0.8)', vein:'rgba(199,154,28,0.6)' },
};
/* one pin from above: a barrel across the trail with a handle at each end, rolling along it */
function drawPinAt(g, x, y, ang, spin, big, look, alpha, lift){
  const L = PIN_LOOKS[look] || PIN_LOOKS.wood, R = 5.6 * big, half = 12.5 * big, grip = 6 * big;
  g.save();
  g.globalAlpha *= alpha;
  if (lift > 0){ g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(x + 2, y + 3, half + grip * 0.6, R * 0.9, ang + Math.PI / 2, 0, TAU); g.fill(); }
  g.translate(x, y - (lift || 0)); g.rotate(ang + Math.PI / 2);
  if (!lift){ g.fillStyle = 'rgba(0,0,0,0.2)'; rr(g, -half - grip + 2, -R + 3, (half + grip) * 2, R * 2, R); g.fill(); }
  /* the handles */
  for (const sd of [-1, 1]){
    rr(g, sd > 0 ? half - 1 : -half - grip + 1, -R * 0.55, grip, R * 1.1, R * 0.5);
    g.fillStyle = L.grip; g.fill(); g.strokeStyle = L.gripEdge; g.lineWidth = 1; g.stroke();
  }
  /* the barrel, with stripes that roll round it */
  rr(g, -half, -R, half * 2, R * 2, R * 0.9);
  g.fillStyle = L.barrel; g.fill(); g.strokeStyle = L.edge; g.lineWidth = 1.1; g.stroke();
  g.save(); rr(g, -half, -R, half * 2, R * 2, R * 0.9); g.clip();
  for (let k = 0; k < 3; k++){
    const p = Math.sin(spin + k * TAU / 3) * R;
    if (Math.cos(spin + k * TAU / 3) < 0) continue;     // round the back
    g.fillStyle = L.vein || 'rgba(0,0,0,0.1)'; g.fillRect(-half, p - 0.6, half * 2, 1.2);
  }
  if (L.rivets) for (let i = -2; i <= 2; i++){ g.fillStyle = '#c9d2d6'; g.beginPath(); g.arc(i * half / 2.6, Math.sin(spin + i) * R * 0.6, 1.1 * big, 0, TAU); g.fill(); }
  g.fillStyle = L.shine; g.fillRect(-half + 2, -R * 0.62, half * 2 - 4, R * 0.32);
  if (L.dust){ g.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 5; i++) g.fillRect(-half + 3 + i * half * 0.42, Math.sin(spin * 1.3 + i) * R * 0.7, 1.4, 1.4); }
  g.restore();
  g.restore();
}
function drawPinRolls(g, time){
  if (!G.rolls || !G.rolls.length) return;
  for (const r of G.rolls){
    const a = r.done ? Math.max(0, 1 - r.fade / 0.35) : 1;
    const lift = r.drop > 0 ? r.drop / 0.12 * 10 : r.air && !r.done ? Math.abs(Math.sin(r.t * 13)) * 7 : 0;
    drawPinAt(g, r.x, r.y, r.ang, r.spin, r.big, r.look, a, lift);
    /* flour kicked up behind a rolling pin */
    if (!r.done && G.vis && !lowFx() && Math.random() < 0.25) part(r.x + rand(-4, 4), r.y + rand(-4, 4), rand(-12, 12), rand(-20, -5), 0.5, '#fbf3e2', 2.4, 'dust');
  }
}
/* the dough: a pale sheet along the trail, rolled out behind the pin, fading as it dries */
function drawPinFloor(g, time){
  if (!G.sheets || !G.sheets.length) return;
  for (const s of G.sheets){
    const P = G.paths[s.path];
    if (!P) continue;
    const lo = Math.min(s.d0, s.d1), hi = Math.max(s.d0, s.d1);
    if (hi - lo < 3) continue;
    const fade = Math.max(0, Math.min(1, (s.dur - s.t) / 0.6, s.t * 8 + 0.3));
    const pts = [];
    let seg = 0;
    for (let d = lo; ; d += 10){
      const q = pathPos(P, Math.min(d, hi), seg); seg = q.seg; pts.push(q);
      if (d >= hi) break;
    }
    const w = PATH_W * s.w;
    g.save(); g.globalAlpha *= fade; g.lineCap = 'round'; g.lineJoin = 'round';
    const line = () => { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); };
    line(); g.strokeStyle = 'rgba(140,100,50,0.35)'; g.lineWidth = w + 4; g.stroke();
    line(); g.strokeStyle = s.S.glue ? '#f6dfa8' : '#f3e3bd'; g.lineWidth = w; g.stroke();
    line(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = w * 0.45; g.stroke();
    /* flour dusting and a few air bubbles in the dough */
    if (!lowFx()) for (let i = 1; i < pts.length; i += 2){
      const q = pts[i], k = Math.sin(i * 12.9898 + s.seed) * 0.5;
      g.fillStyle = i % 4 === 1 ? 'rgba(255,255,255,0.7)' : 'rgba(205,165,100,0.35)';
      g.beginPath(); g.arc(q.x + Math.cos(q.ang + Math.PI / 2) * k * w, q.y + Math.sin(q.ang + Math.PI / 2) * k * w, 1.6, 0, TAU); g.fill();
    }
    g.restore();
  }
}

/* ---------------- the paragon: a batch of dough proving ----------------
   Every pest its pins crush goes into the batch. When the batch is full, the Grand Loaf comes out of the oven: one
   giant golden pin rolls down every trail from the exit at six times the damage, flattening everything, bosses too. */
const PIN_BATCH = 150;
PARA.pin = {
  init: () => ({ crushed: 0, batches: 0, glow: 0 }),
  tick(t, dt){
    const S = t.sys;
    if (S.glow > 0) S.glow -= dt;
    if (S.crushed < PIN_BATCH || !G.roundActive) return;
    S.crushed = 0; S.batches++; S.glow = 1;
    const a = t.s.atk.main;
    if (!a) return;
    const spec = Object.assign({}, a, { dmg: a.dmg * 6, bonusBig: (a.bonusBig || 0) * 6, bonusBoss: (a.bonusBoss || 0) * 3, flat: { small: 2, big: 1, boss: 0.6 }, sheet: null, puff: null });
    finalizeAttack(spec, 0);
    G.paths.forEach((P, pi) => {
      const ends = pinTrailEnds(P), r = spawnRoll(t, spec, pi, ends.hi - 4, { spec, pierce: 400, reach: ends.hi - ends.lo, speed: 520, air: true, look: 'gold', big: 2.6, noSheet: true });
      if (r) r.loaf = true;
    });
    if (G.vis){ G.shake = Math.max(G.shake, 0.6); G.fx.push({ k:'flash', c:'rgba(255,214,120,0.4)', t:0, life:0.7 }); }
    Hooks.sfx('roll');
  },
  round(t, when){ if (when === 'start') t.sys.glow = 0; },
  save: S => ({ c: S.crushed || 0, b: S.batches || 0 }),
  load(S, d){ S.crushed = clamp(Math.floor(+d.c || 0), 0, PIN_BATCH); S.batches = clamp(Math.floor(+d.b || 0), 0, 1e7); },
};
function pinParaBar(t){ const S = t.sys; return { v: S.crushed / PIN_BATCH, c: '#f2c14e', txt: S.crushed + '/' + PIN_BATCH + ' BATCH' }; }
function pinParaUI(t){
  const S = t.sys;
  return { title:'The batch', meter: { v: S.crushed / PIN_BATCH, c: '#f2c14e', text: S.crushed + ' of ' + PIN_BATCH + ' pests in the batch' },
    lines: ['Every pest its pins crush goes into the batch. When ' + PIN_BATCH + ' are in, the Grand Loaf comes out of the oven: one giant golden pin rolls down every trail from the exit at six times the damage, flattening everything in its way, bosses too.', 'Grand Loaves so far: ' + fmt(S.batches || 0) + '.'] };
}
