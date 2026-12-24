'use strict';
/* =====================================================================
   Kitchen Siege — the appliances as 3D models
   Each appliance's model is built in code with the 3D engine's builder
   (gl3d.js): boxes, rounded boxes, cylinders, balls, turned profiles,
   extruded outlines and tubes. A model follows its flat art: the same
   parts in the same places, the same upgrades showing (more knives, a saw,
   a gold trim...), standing up from the floor. Units are kitchen pixels,
   x to the right, y down the screen, z up; most models face +x.

   MODELS3D[look] = { build(B, c), key?(t, up, par), body?(t, up, par, skin) }
     c = { t, T, up, par, look, gold, lvl, flying }
   Parts that move get their pose from the appliance as it is drawn
   (anim(time, t)): spinning blades, a toast popping, a knife thrown.
   ===================================================================== */
const MODELS3D = (() => {
  const TAU = Math.PI * 2;
  const L3 = () => Art.look3d;
  /* ---------------- materials ---------------- */
  const STEEL = '#c9d2d6', STEEL_D = '#7f8b90', DARK = '#2a2f33', BLACK = '#1d2124', GOLD = '#f2c14e', GOLD_D = '#b8861b', WOOD = '#9a6a3a', WHITE = '#f4f6f6';
  function steel(B, c){ return B.color(c || STEEL).shine(0.8).glow(0).mat('metal'); }
  function plastic(B, c){ return B.color(c).shine(0.3).glow(0); }
  function matte(B, c){ return B.color(c).shine(0.05).glow(0); }
  function gold(B){ return B.color(GOLD).shine(0.9).glow(0).mat('metal'); }
  function lit(B, c, e){ return B.color(c).shine(0).glow(e == null ? 0.85 : e); }
  /* ---------------- small helpers ---------------- */
  const fired = (time, t) => t && t.fireAnim > 0;
  const ready = (time, t) => !(t && t.fireAnim > 0);
  /* a flat blade outline: from the heel at x = 0 to the tip at x = L, w wide */
  function bladePoly(L, w){ return [[0, -w / 2], [L * 0.72, -w * 0.42], [L, -w * 0.06], [L, w * 0.12], [0, w / 2]]; }
  /* a shape lying flat: extruded around its middle (thickness h) */
  function slab(B, poly, h){ B.push().at(0, 0, -h / 2).extrude(poly, h).pop(); return B; }
  /* a rod along x from x0 to x1 */
  function rodX(B, x0, x1, r, n){ B.tube([[x0, 0, 0], [x1, 0, 0]], r, n || 8); return B; }
  /* a screw head or a rivet on a surface facing up */
  function rivet(B, r){ B.cyl(r, r * 0.8, r * 0.5, 8); return B; }
  /* a round knob standing up (r, h), with a pointer line */
  function knob(B, r, h, c, mark){
    plastic(B, c || DARK); B.cyl(r, r * 0.92, h, 14);
    if (mark){ B.push().at(r * 0.45, 0, h + 0.02); B.color(mark).shine(0.2); B.flat([[-r * 0.4, -0.35], [r * 0.45, -0.35], [r * 0.45, 0.35], [-r * 0.4, 0.35]]); B.pop(); }
    return B;
  }
  /* a gold rim along the top edge of a rounded box */
  function goldRim(B, w, d, z, r){ B.push(); gold(B); B.hoop(rrPts(w + 0.3, d + 0.3, Math.min(r + 0.15, w / 2, d / 2), z - 0.35, 4), 0.62, 5); B.pop(); return B; }
  /* a star shape (n points) */
  function starPoly(r0, r1, n, a0){ const p = []; for (let i = 0; i < n * 2; i++){ const a = (a0 || -Math.PI / 2) + i / (n * 2) * TAU; const r = i % 2 ? r1 : r0; p.push([Math.cos(a) * r, Math.sin(a) * r]); } return p; }
  function circlePoly(r, n, ry){ const p = []; for (let i = 0; i < n; i++){ const a = i / n * TAU; p.push([Math.cos(a) * r, Math.sin(a) * (ry || r)]); } return p; }
  /* a spin that speeds up and slows down smoothly: the angle is kept on the appliance */
  function spinner(name, speed){
    return (time, t) => {
      if (!t) return;
      const g = t._g3 || (t._g3 = {});
      const last = g[name + 't'];
      const dt = last == null ? 0 : Math.max(0, Math.min(0.25, time - last));
      g[name + 't'] = time;
      g[name] = (g[name] || 0) + dt * (typeof speed === 'function' ? speed(t) : speed);
    };
  }
  const spun = (t, name) => (t && t._g3 && t._g3[name]) || 0;
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  /* points round a rounded rectangle (w x d, corner radius r) at height z */
  function rrPts(w, d, r, z, seg){
    seg = seg || 4; const out = [];
    const cs = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, Math.PI / 2], [-w / 2 + r, -d / 2 + r, Math.PI], [w / 2 - r, -d / 2 + r, Math.PI * 1.5]];
    for (const [cx, cy, a0] of cs) for (let i = 0; i <= seg; i++){ const a = a0 + i / seg * Math.PI / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z]); }
    return out;
  }
  /* the dark rubber foot plate an appliance stands on (its body then starts at z = 1) */
  function feet(B, w, d, r){ B.push(); matte(B, '#22272a'); B.rbox(w - 2.4, d - 2.4, 1.1, Math.max(0.5, (r || 3) - 1.2), 0); B.pop(); return B; }
  /* a turret's turn, relative to the body it sits on, so it points at the appliance's second aim */
  const aim2Turn = t => GL3D.turnFor(t && t.aim2 != null ? t.aim2 : -Math.PI / 2, 0) - ((t && t._g3rot) || 0);
  /* a part that keeps still while the body under it turns */
  const still = (time, t) => ({ rz: -((t && t._g3rot) || 0) });
  /* a puff of steam or smoke: rises and grows over a cycle, then starts again (k from 0 to 1) */
  const cycle = (time, speed, off) => ((time * speed + off) % 1 + 1) % 1;
  function puffs(B, n, x, y, z, rise, r, col, alpha, speed){
    for (let i = 0; i < n; i++){
      B.push().at(x, y, z);
      B.part((time, t) => { const k = cycle(time, speed || 0.7, i / n); return { x: Math.sin(time * 1.7 + i * 2.1) * 1.6, z: k * rise, s: 0.45 + k * 1.1 }; }, (time) => cycle(time, speed || 0.7, i / n) < 0.92);
      B.color(col || '#ffffff', alpha == null ? 0.42 : alpha).shine(0); B.sphere(r || 2.4, 10, 6);
      B.endPart();
      B.pop();
    }
    return B;
  }
  /* a flame: a teardrop of fire with a bright core, flickering */
  function flame(B, h, r, col, core, i){
    B.part(time => ({ sz: 0.82 + 0.26 * Math.sin(time * 12 + (i || 0) * 2.3), sx: 1 + 0.08 * Math.sin(time * 9 + (i || 0)), s: 1 }));
    lit(B, core || '#ffe08a', 0.9); B.color(core || '#ffe08a', 0.92);
    B.push().at(0, 0, 0.2).lathe([[0, 0], [r * 0.55, h * 0.12], [r * 0.5, h * 0.32], [r * 0.2, h * 0.55], [0, h * 0.68]], 8, { caps: false }).pop();
    lit(B, col || '#ff8a3d', 0.75); B.color(col || '#ff8a3d', 0.8);
    B.lathe([[0, 0], [r * 0.9, h * 0.12], [r, h * 0.3], [r * 0.6, h * 0.62], [r * 0.18, h * 0.88], [0, h]], 10, { caps: false });
    B.endPart();
    return B;
  }

  /* ---------------- shapes and finishes the appliances share ---------------- */
  function wood(B, c){ return B.color(c || WOOD).shine(0.12).glow(0).mat('wood'); }
  function rough(B, c){ return B.color(c).shine(0.04).glow(0).mat('rough'); }
  function gloss(B, c){ return B.color(c).shine(0.6).glow(0).mat('gloss'); }
  function chrome(B){ return B.color('#e3e9ec').shine(1).glow(0).mat('metal'); }
  function brass(B){ return B.color('#d9a441').shine(0.9).glow(0).mat('metal'); }
  function copper(B){ return B.color('#c9773f').shine(0.9).glow(0).mat('metal'); }
  function iron(B, c){ return B.color(c || '#3c4347').shine(0.35).glow(0); }
  function rubber(B){ return B.color('#1d2022').shine(0.08).glow(0); }
  /* the appliance's own colour as enamel */
  function enamel(B, k){ return B.body(k).shine(0.6).glow(0).mat('gloss'); }
  /* an outline with its corners rounded off by r (a third value on a point is its own radius) */
  function roundPoly(p, r, seg){
    seg = seg || 3; const n = p.length, out = [];
    for (let i = 0; i < n; i++){
      const c = p[i], a = p[(i - 1 + n) % n], b = p[(i + 1) % n], la = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1, lb = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1;
      const q = Math.min(c[2] == null ? r : c[2], la * 0.48, lb * 0.48), s = [c[0] + (a[0] - c[0]) / la * q, c[1] + (a[1] - c[1]) / la * q], e = [c[0] + (b[0] - c[0]) / lb * q, c[1] + (b[1] - c[1]) / lb * q];
      for (let k = 0; k <= seg; k++){ const t = k / seg, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * c[0] + t * t * e[0], u * u * s[1] + 2 * u * t * c[1] + t * t * e[1]]); }
    }
    return out;
  }
  /* an outline drawn in (or out, with d below 0) by d */
  function inset(p, d){
    const n = p.length; let area = 0;
    for (let i = 0; i < n; i++){ const a = p[i], b = p[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const s = area > 0 ? 1 : -1;
    return p.map((c, i) => {
      const a = p[(i - 1 + n) % n], b = p[(i + 1) % n]; let x = b[0] - a[0], y = b[1] - a[1]; const l = Math.hypot(x, y) || 1;
      return [c[0] - y / l * d * s, c[1] + x / l * d * s];
    });
  }
  /* a solid from its side view ([x, z] points), d deep across y and centred, with softened edges */
  function prism(B, poly, d, bev){
    bev = bev == null ? 1.2 : bev;
    B.push().at(0, d / 2, 0).rotX(Math.PI / 2);
    if (bev > 0) B.loft([[inset(poly, bev), 0], [inset(poly, bev * 0.3), bev * 0.3], [poly, bev], [poly, d - bev], [inset(poly, bev * 0.3), d - bev * 0.3], [inset(poly, bev), d]]);
    else B.extrude(poly, d);
    B.pop(); return B;
  }
  /* the same, from its front view ([y, z] points), d deep across x */
  function prismX(B, poly, d, bev){ B.push().rotZ(Math.PI / 2); prism(B, poly, d, bev); B.pop(); return B; }
  /* a cushiony box: rounded rectangles [w, d, r, z, x, y] stacked and joined smoothly */
  function pillow(B, rings, o){ B.loft(rings.map(([w, d, r, z, x, y]) => [rrPts(w, d, Math.min(r, w / 2 - 0.05, d / 2 - 0.05), 0, 5).map(p => [p[0] + (x || 0), p[1] + (y || 0)]), z]), o); return B; }
  /* a band of trim round a rounded box at height z */
  function trim(B, w, d, r, z, t){ B.hoop(rrPts(w, d, Math.min(r, w / 2, d / 2), z, 5), t || 0.55, 6); return B; }
  /* work on the side facing the viewer (x right, y down, z out), or on the side facing +x (y across, x down, z out) */
  function front(B, x, y, z){ return B.push().at(x, y, z).rotX(-Math.PI / 2); }
  function side(B, x, y, z){ return B.push().at(x, y, z).rotY(Math.PI / 2); }
  function footpads(B, x, y, r){ rubber(B); for (const sx of [-1, 1]) for (const sy of [-1, 1]) B.push().at(sx * x, sy * y, 0).cyl(r || 2.2, (r || 2.2) * 0.9, 1.6, 12).pop(); return B; }
  /* a dial with a chrome skirt, a grip and a pointer; stands on z = 0 */
  function dial(B, r, c, mark, turn){
    chrome(B); B.cyl(r * 1.18, r * 1.1, 0.6, 20);
    plastic(B, c || DARK); B.push().at(0, 0, 0.6); B.cyl(r, r * 0.86, r * 0.62, 16); B.rotZ(turn || 0).at(0, 0, r * 0.62); B.rbox(r * 1.7, r * 0.5, r * 0.42, r * 0.2, 0.15);
    B.at(r * 0.5, 0, r * 0.42 + 0.03); lit(B, mark || '#ffffff', 0.3); B.flat(rect(-r * 0.3, -r * 0.1, r * 0.6, r * 0.2)); B.pop(); return B;
  }
  /* a bolt head */
  function bolt(B, x, y, z, r, c){ B.push().at(x, y, z); steel(B, c || '#aab4b8'); B.cyl(r || 0.8, (r || 0.8) * 0.8, (r || 0.8) * 0.6, 6); B.pop(); return B; }

  /* ---------------- Knife Block ---------------- */
  function knife(B, c){
    const [a, b, cc] = c.up, par = c.par;
    /* the saw: a toothed blade spinning flat around the block */
    if (a >= 5 || par){
      B.push().at(-2, 0, 3.4);
      B.part(time => ({ rz: time * (par ? 3 : 1.2) }));
      steel(B, '#dfe6e9'); slab(B, starPoly(24, 20.8, 26, 0), 0.9);
      lit(B, par ? '#ffd166' : '#e2383f', 0.15); B.push().at(0, 0, 0.5).annulus(17.4, 18.6, 40).pop();
      steel(B, '#8e9aa0'); for (let i = 0; i < 8; i++){ const q = i / 8 * TAU; B.push().at(Math.cos(q) * 19.6, Math.sin(q) * 19.6, 0.35).cyl(0.7, 0.6, 0.5, 8).pop(); }
      B.endPart();
      B.pop();
    }
    /* the block: a wedge of end-grain wood leaning back, its knives slotted into the slope behind */
    const side0 = roundPoly([[-14, 1], [12, 1], [13.4, 8], [1, 19.5], [-14, 11.5]], 2.2);
    footpads(B, 9, 9.5, 2.2);
    B.body().shine(0.18).mat('wood'); prism(B, side0, 27, 1.5);
    B.body(0.62).shine(0.1).mat('wood'); prism(B, roundPoly([[-14.4, 1], [12.4, 1], [12.9, 3.4], [-14.4, 3.4]], 0.8), 27.6, 0.5);
    if (cc >= 5 && !par) for (const y of [-9, 0, 9]){ B.push().at(0, y, 0); plastic(B, '#c9363a'); prism(B, inset(side0, -0.35), 4.2, 0.3); B.pop(); }
    if (c.gold) for (const y of [-11.6, 11.6]){ B.push().at(0, y, 0); gold(B); prism(B, inset(side0, -0.45), 1.8, 0.35); B.pop(); }
    /* the knives: a bolster, a riveted handle */
    B.push().at(-6.6, 0, 15.6).rotY(-0.49);
    const rows = b >= 4 || par ? [[-3.6, 3], [3.8, 4]] : [[-3.6, 2], [3.8, 3]];
    for (const [x, n] of rows) for (let i = 0; i < n; i++){
      const y = (i - (n - 1) / 2) * (n > 3 ? 6.2 : 7.4), L = 9.5 - (x < 0 ? 1.6 : 0);
      matte(B, '#26160c'); B.push().at(x, y, 0.12).flat(rect(-1.9, -0.8, 3.8, 1.6)).pop();
      B.push().at(x, y, 0);
      steel(B, '#dfe6e9'); B.rbox(3.4, 1.7, 1.9, 0.6, 0.2);
      if (b >= 5 || par) gold(B); else plastic(B, '#24201f');
      B.push().at(0, 0, 1.7); B.loft([[rrPts(3, 1.9, 0.9, 0, 3), 0], [rrPts(3.3, 2.3, 1, 0, 3), L * 0.35], [rrPts(3, 2.1, 1, 0, 3), L * 0.7], [rrPts(3.6, 2.4, 1.1, 0, 3), L * 0.92], [rrPts(2.4, 1.5, 0.7, 0, 3), L]]); B.pop();
      steel(B, '#f0f4f5'); for (const z of [3.6, 6.6]) B.push().at(0, 1.05, z).rotX(-Math.PI / 2).cyl(0.42, 0.42, 0.25, 6).pop();
      B.pop();
    }
    B.pop();
    /* a brass plate with a little cleaver on the front slope */
    B.push().at(6.9, 0, 14.05).rotY(0.744);
    brass(B); B.rbox(6.4, 12, 0.7, 1.6, 0.3); B.at(0, 0, 0.72); matte(B, '#5a3a1e'); B.flat([[-1.6, -4], [1.4, -4], [1.4, 1], [-1.6, 1]]); B.flat([[-0.9, 1], [0.1, 1], [0.1, 4], [-0.9, 4]]);
    B.pop();
    /* what is ready to throw, sliding out of a steel mouth in front */
    side(B, 12.4, 0, 6); steel(B, '#8e9aa0'); B.rbox(5.4, 12, 1, 1.4, 0.4); B.at(0, 0, 1.02); matte(B, '#1c1210'); B.flat(rect(-1.5, -4.8, 3, 9.6)); B.pop();
    B.push().at(12.6, 0, 6);
    B.part(null, ready);
    if (a >= 4 && a < 5){
      steel(B, '#e4ebee');
      const cres = [];
      for (let i = 0; i <= 12; i++){ const q = -1.3 + i / 12 * 2.6; cres.push([5 + Math.cos(q) * 9, Math.sin(q) * 9]); }
      for (let i = 12; i >= 0; i--){ const q = -1.2 + i / 12 * 2.4; cres.push([3 + Math.cos(q) * 6, Math.sin(q) * 6]); }
      slab(B, cres, 1); B.push().at(12.2, 0, 0.5); lit(B, '#ffffff', 0.3); B.flat([[0, -4], [0.9, 0], [0, 4]]); B.pop();
    } else if (a === 3){
      B.push().at(6, 0, 0);
      B.part(time => ({ rz: time * 6 }));
      steel(B, '#e4ebee'); slab(B, starPoly(8, 3, 6), 1); gold(B); B.at(0, 0, -0.9).cyl(1.8, 1.8, 1.8, 12);
      B.endPart();
      B.pop();
    } else {
      const n = b >= 3 ? 3 : 1;
      for (let i = 0; i < n; i++){
        B.push().rotZ((i - (n - 1) / 2) * 0.24);
        if (cc >= 3 && a < 3){
          steel(B, '#cfd8dc'); rodX(B, 0, 19, 0.45, 6);
          ['#c9363a', '#7ab648', '#f2c14e'].forEach((col, k) => { B.push().at(6 + k * 4.6, 0, k === 1 ? 0 : -1.9); gloss(B, col); if (k === 1) B.scale(0.7, 1, 1).sphere(2.3, 12, 8); else B.rbox(3.6, 3.8, 3.8, 1.2, 0.8, 0.8); B.pop(); });
        } else {
          /* a chef's knife: a belly, a ridge and a bright edge */
          if (b >= 5) gold(B); else steel(B, '#eaf0f2');
          B.push().rotX(0.35); slab(B, [[0, -1.6], [10, -1.8], [15.5, -0.6], [18, 1.6], [13, 2.6], [0, 2.7]], 0.7); lit(B, '#ffffff', 0.4); B.push().at(0, 0, 0.37).flat([[1, 2.5], [13, 2.4], [17.4, 1.55], [12.8, 1.9], [1, 1.95]]).pop(); B.pop();
        }
        B.pop();
      }
    }
    B.endPart();
    B.pop();
    /* the cleaver lying in front */
    if (cc >= 4){
      B.push().at(-1, 18, 0.5).rotZ(0.08);
      steel(B, '#dfe6e9'); slab(B, roundPoly([[-8, -4.8], [9, -4.8], [9, 4.8], [-6, 4.8]], 1), 1); lit(B, '#ffffff', 0.3); B.push().at(0, 0, 0.53).flat(rect(-5.5, 3.6, 14, 0.8)).pop();
      matte(B, '#3a2a20'); B.push().at(6.6, -2.6, 0.54).disc(1, 10).pop();
      wood(B, '#5a3018'); B.push().at(-7.6, -2, 0).rotY(-Math.PI / 2).scale(0.7, 1, 1).capsule(1.7, 9, 10).pop();
      B.pop();
    }
    return B;
  }

  /* ---------------- Toaster ---------------- */
  function toaster(B, c){
    const [a, b, cc] = c.up, par = c.par;
    footpads(B, 8, 13, 2.2);
    /* a round-shouldered retro body between chrome skirts */
    chrome(B); pillow(B, [[24, 34, 9, 1.2], [26, 36, 10, 1.8], [26, 36, 10, 3.4], [25, 35, 10, 3.9]]);
    enamel(B); pillow(B, [[24.4, 34.4, 10, 3.6], [25.6, 35.6, 10.5, 7], [25, 35, 10.5, 11], [22.4, 32.4, 10, 14.6], [18, 28.4, 8.6, 16.6], [15, 25.4, 7.4, 17]]);
    if (c.gold) gold(B); else chrome(B); trim(B, 25.7, 35.7, 10.5, 7.4, 0.5);
    /* the chrome top plate, waffled or plain, and its two slots */
    if (c.gold) gold(B); else chrome(B); B.push().at(0, 0, 16.8).rbox(16, 27, 0.9, 6.5, 0.4).pop();
    if (cc >= 3){ B.push().at(0, 0, 17.72); matte(B, '#6b777c'); for (let y = -11; y <= 11; y += 4.4) B.flat(rect(-7, y - 0.3, 14, 0.6)); for (let x = -6; x <= 6; x += 4) B.flat(rect(x - 0.3, -11.6, 0.6, 23.2)); B.pop(); }
    const bread = a >= 3 ? '#a8662c' : b >= 3 ? '#d2a066' : '#d9a560', bagel = b >= 3 && a < 3;
    for (const sy of [-5.8, 5.8]){
      B.push().at(0, sy, 17.75); matte(B, '#141314'); B.flat(roundPoly(rect(-6.8, -2.3, 13.6, 4.6), 1)); lit(B, '#ff7a2e', 0.7); B.at(0, 0, 0.02).flat(rect(-5.6, -1.7, 11.2, 0.5)).flat(rect(-5.6, 1.2, 11.2, 0.5)); B.pop();
      B.push().at(0, sy, 6.2);
      B.part((time, t) => ({ z: t && t.fireAnim > 0 ? 8 : 2.4 + Math.sin(time * 1.6 + sy) * 0.5 }));
      if (bagel){ rough(B, bread); B.push().at(0, 0, 8.6).rotX(Math.PI / 2).torus(3.7, 1.9, 18, 9).pop(); matte(B, '#fff6da'); for (let i = 0; i < 6; i++){ const q = 0.4 + i * 0.45; B.push().at(Math.cos(q) * 3.8, 1.6, 8.6 + Math.sin(q) * 3.8).sphere(0.42, 5, 3).pop(); } }
      else {
        const loaf = roundPoly([[-5.4, 0], [5.4, 0], [5.2, 8.4], [6.2, 9.8], [5, 12.8], [0, 13.2], [-5, 12.8], [-6.2, 9.8], [-5.2, 8.4]], 1.4);
        rough(B, bread); prism(B, loaf, 2.6, 0.5); rough(B, '#f3dba6'); prism(B, inset(loaf, 1), 2.75, 0.05);
        if (a >= 1){ gloss(B, '#ffe27a'); B.push().at(0, 0, 9.6).rbox(3, 3, 0.4, 0.4, 0.1).pop(); }
      }
      B.endPart();
      B.pop();
    }
    /* the lever in its slot at the back, a dial and a light at the front */
    matte(B, '#1c1c1e'); B.push().at(-12.9, 0, 5).box(1, 2.4, 8).pop();
    B.part((time, t) => ({ z: t && t.fireAnim > 0 ? 2.6 : 0 }));
    chrome(B); B.push().at(-14, 0, 8).box(2.6, 1.4, 1).pop(); plastic(B, '#1f1f22'); B.push().at(-16, 0, 7).rbox(3.2, 8, 3, 1.4, 0.9, 0.9).pop();
    B.endPart();
    side(B, 12.9, 0, 8.4); dial(B, 2.8, '#2a2f33', '#ff5a4e', -0.6); B.pop();
    side(B, 12.8, 7.4, 8.4); B.part(null, (time, t) => !!(t && t.fireAnim > 0)); lit(B, '#ffb23e', 0.95); B.dome(1.2, 10, 4); B.endPart(); B.part(null, ready); plastic(B, '#c9363a'); B.dome(1.2, 10, 4); B.endPart(); B.pop();
    side(B, 12.8, -7.4, 8.4); chrome(B); B.cyl(1.2, 1, 0.8, 10); B.pop();
    /* a targeting ring out in front */
    if (b >= 5){
      B.push().at(20, 0, 10);
      B.part(time => ({ rx: time * 0.8 })); lit(B, '#ff5a4e', 0.65); B.push().rotY(Math.PI / 2).torus(5.4, 0.55, 26, 6).pop();
      for (let i = 0; i < 4; i++) B.push().rotX(i * Math.PI / 2).at(0, 0, 3.4).box(0.7, 0.7, 4).pop(); B.push().sphere(0.8, 8, 5).pop();
      B.endPart(); B.pop();
    }
    if (a >= 5 || par){ B.push().at(0, 0, 0.8); lit(B, '#ffb23e', 0.6); B.torus(23, 0.7, 44, 6).pop(); }
    return B;
  }

  /* ---------------- Blender ---------------- */
  function blender(B, c){
    const [a, b, cc] = c.up, par = c.par, vortex = a >= 5 || par;
    footpads(B, 11, 11, 2.4);
    /* a heavy tapered motor base with chrome bands */
    enamel(B); pillow(B, [[30, 30, 8, 1.2], [32.5, 32.5, 9, 2.6], [31.5, 31.5, 9, 5.5], [26.5, 26.5, 9, 10.4], [24.5, 24.5, 9, 11.6]]);
    if (c.gold) gold(B); else chrome(B); trim(B, 32.3, 32.3, 9, 3.4, 0.6);
    B.push().at(0, 0, 11.3); if (c.gold) gold(B); else chrome(B); B.lathe([[11.6, 0], [12.6, 0.4], [12.4, 1.6], [11.4, 2]], 30); B.pop();
    /* the front: a dial between two rows of keys */
    B.push().at(0, 15.1, 6.8).rotX(-Math.PI / 2 + 0.46); plastic(B, '#15181a'); B.rbox(22, 6.4, 0.7, 2.6, 0.2); B.push().at(0, 0, 0.6); dial(B, 2.1, '#c9d2d6', '#e2383f', -0.9 + a * 0.35); B.pop();
    [-8.6, -5.2, 5.2, 8.6].forEach((x, i) => { B.push().at(x, 0, 0.7); lit(B, ['#ff5a4e', '#ffd166', '#7ee07a', '#5ec6ff'][i], 0.4); B.rbox(2.4, 3, 0.8, 0.8, 0.25); B.pop(); }); B.pop();
    const J = 13.2, JH = 17, jug = q => 19.4 + q * 6.2;
    const liq = vortex ? '#35205a' : a >= 3 ? '#ff7f48' : cc >= 3 ? '#5fb2f5' : null;
    if (liq){ B.color(liq).shine(0.5).glow(vortex ? 0.2 : 0.08); pillow(B, [[jug(0) - 1.6, jug(0) - 1.6, 6.4, J + 0.3], [jug(0.4) - 1.6, jug(0.4) - 1.6, 7, J + 6], [jug(0.8) - 1.6, jug(0.8) - 1.6, 7.6, J + 13]]); }
    /* the blades: four bent steel wings on a hub */
    B.prep(spinner('blade', t => t.fireAnim > 0 ? 30 : 4));
    if (!liq){
      B.push().at(0, 0, J + 1.4);
      B.part((time, t) => ({ rz: spun(t, 'blade') }));
      for (let i = 0; i < 4; i++){ B.push().rotZ(i * Math.PI / 2); steel(B, '#eef3f5'); slab(B, [[0, -1.5], [6, -2.2], [6.6, 1], [0, 1.5]], 0.5); B.at(6, 0, 0).rotY(i % 2 ? 0.6 : -0.6); slab(B, [[0, -2.2], [4.2, -1.6], [3, 1], [0, 1.2]], 0.5); B.pop(); }
      steel(B, '#7f8b90'); B.push().at(0, 0, -1).cyl(2.6, 2.2, 2.2, 14).pop(); chrome(B); B.push().at(0, 0, 1.2).dome(1.5, 12, 4).pop();
      B.endPart();
      B.pop();
    }
    /* what's whirling on top */
    if (vortex || cc >= 3 || a >= 3){
      B.push().at(0, 0, J + 13.2);
      B.part((time, t) => ({ rz: -spun(t, 'blade') * (vortex ? 1 : 0.5) }));
      lit(B, vortex ? '#c98cff' : a >= 3 ? '#ffc09a' : '#ffffff', vortex ? 0.8 : 0.45); for (let i = 0; i < 4; i++) B.torus(3.2 + i * 1.9, 0.42, 16, 5, 3.4, i * 1.3);
      if (vortex){ lit(B, '#0b0418', 0); B.push().at(0, 0, 0.1).disc(2.6, 16).pop(); }
      B.endPart();
      B.pop();
    }
    /* the glass jug, square-shouldered with a pouring lip; its marks; the grip; the lid */
    const jar = vortex ? ['#8a5ac0', 0.3] : a >= 3 ? ['#ffb08a', 0.24] : cc >= 3 ? ['#9fd0ff', 0.26] : ['#c8ebff', 0.26];
    B.color(jar[0], jar[1]).shine(1).glow(0).mat('gloss'); pillow(B, [[jug(0), jug(0), 7, J], [jug(0.5), jug(0.5), 7.8, J + 8], [jug(1), jug(1), 8.6, J + JH], [jug(1) + 0.8, jug(1) + 0.8, 8.8, J + JH + 0.6]], { top: false });
    B.color('#ffffff', 0.75).shine(0.2); for (let i = 0; i < 4; i++) front(B, -4 + (i % 2 ? 0.6 : 0), 11 + i * 0.7, J + 4 + i * 3).flat(rect(-1.6, -0.25, i % 2 ? 2.4 : 3.6, 0.5)).pop();
    plastic(B, '#1d2124'); B.tube([[11.4, 0, J + 2.6], [16.6, 0, J + 4], [18.6, 0, J + 8], [18.2, 0, J + 13], [13.4, 0, J + 15.6]], [1.3, 1.6, 1.8, 1.7, 1.3], 10);
    if (c.gold) gold(B); else chrome(B); trim(B, jug(1) + 0.6, jug(1) + 0.6, 8.8, J + JH + 0.6, 0.55);
    plastic(B, '#1d2124'); trim(B, jug(1) - 1, jug(1) - 1, 8.2, J + JH + 1.4, 1);
    B.push().at(0, 0, J + JH + 1); B.color('#dff4ff', 0.18).shine(1); B.rbox(23.4, 23.4, 0.6, 8, 0.2); plastic(B, '#1d2124'); B.push().at(0, 0, 0.4).cyl(4.4, 4, 2.2, 20).pop(); if (c.gold) gold(B); else chrome(B); B.push().at(0, 0, 2.6).cyl(2.4, 2.1, 0.7, 16).pop(); B.pop();
    /* little blades flying round it */
    if (b >= 1){
      const n = Math.min(8, 2 + b);
      B.push().at(0, 0, 17);
      B.part(time => ({ rz: time * 2 }));
      for (let i = 0; i < n; i++){
        const an = i / n * TAU;
        B.push().at(Math.cos(an) * 21, Math.sin(an) * 21, 0).rotZ(an + 0.9);
        if (b >= 5) gold(B); else steel(B, '#e8eef0');
        slab(B, [[-4, -1.2], [1.4, -2.2], [5, 0], [1.4, 0.9], [-4, 0.8]], 0.7); matte(B, '#3a2a20'); B.push().at(-3.2, -0.2, 0.37).disc(0.5, 8).pop();
        B.pop();
      }
      B.endPart();
      B.pop();
    }
    return B;
  }

  /* ---------------- Grill ---------------- */
  function grill(B, c){
    const [a, b, cc] = c.up, par = c.par, hot = par || a >= 5 ? 2 : a >= 1 ? 1 : 0;
    /* a leg in front, two wheels on an axle behind, a rack between */
    steel(B, '#8e9aa0'); B.tube([[8, 0, 8], [15.5, 0, 0.8]], 1, 8);
    for (const y of [-1, 1]){
      B.tube([[-5, y * 8, 8], [-10.5, y * 13.5, 3.6]], 1, 8);
      B.push().at(-10.5, y * 13.5, 3.8).rotX(Math.PI / 2).at(0, 0, -1.1); rubber(B); B.torus(3, 1, 18, 7); B.cyl(2.4, 2.4, 1.6, 16); brass(B); B.push().at(0, 0, -0.6).cyl(1.1, 1.1, 3, 10).pop(); B.pop();
    }
    rubber(B); B.push().at(15.5, 0, 0).cyl(2, 1.7, 1.6, 12).pop();
    /* the kettle, enamelled, with a rolled steel lip */
    enamel(B); B.lathe([[0, 4], [5, 4.2], [10.5, 5.8], [15, 8.4], [18, 11.6], [19, 14, 1], [18.2, 14.4, 1], [17, 12.2]], 36, { caps: false });
    if (c.gold || par) gold(B); else chrome(B); B.push().at(0, 0, 14.3).torus(18.7, 0.75, 40, 7).pop();
    steel(B, '#6b777c'); B.push().at(0, 0, 2).cyl(4.4, 5, 2.2, 18).pop();
    /* ash and coals */
    B.push().at(0, 0, 11); rough(B, '#2a2423'); B.disc(17.4, 30); B.pop();
    const coal = hot === 2 ? '#ffc070' : hot === 1 ? '#ff8330' : '#d8501c';
    B.push().at(0, 0, 11);
    B.part(time => ({ sz: 1 + 0.1 * Math.sin(time * 5) }));
    for (let i = 0; i < 19; i++){
      const an = i * 2.4, r = Math.sqrt(i / 19) * 14.6;
      B.push().at(Math.cos(an) * r, Math.sin(an) * r, 0.3).rotZ(i);
      if (i % 3) lit(B, i % 2 ? coal : '#ff5f24', 0.8); else rough(B, '#4a3a36'); B.rbox(4 + (i % 2), 3.4, 2.2, 1.3, 1);
      B.pop();
    }
    B.endPart();
    B.pop();
    /* the grate */
    steel(B, '#cfd8dc');
    for (let x = -14; x <= 14; x += 3.5){ const h2 = Math.sqrt(Math.max(0, 16.6 * 16.6 - x * x)); B.tube([[x, -h2, 14.4], [x, h2, 14.4]], 0.4, 6); }
    for (const y of [-7, 7]){ const h2 = Math.sqrt(16.6 * 16.6 - y * y); B.tube([[-h2, y, 14], [h2, y, 14]], 0.5, 6); }
    B.push().at(0, 0, 14.4).torus(16.7, 0.55, 34, 6).pop();
    /* dinner: a steak and sausages, scored by the bars */
    const food = (x, y, r, f) => { B.push().at(x, y, 14.8).rotZ(r); f(); B.pop(); };
    food(-5, 5.5, 0.4, () => { rough(B, '#7a3a22'); B.loft([[roundPoly([[-5, -3], [3, -4], [5.4, 0], [2, 3.6], [-4, 3]], 2), 0], [roundPoly([[-5.2, -3.1], [3.1, -4.1], [5.6, 0], [2.1, 3.7], [-4.1, 3.1]], 2), 1.2], [roundPoly([[-4.6, -2.6], [2.6, -3.5], [4.8, 0], [1.6, 3.1], [-3.6, 2.6]], 2), 2]]); matte(B, '#3a1a10'); for (let i = -1; i <= 1; i++) B.push().at(i * 2.6, 0, 2.04).rotZ(0.3).flat(rect(-0.35, -2.4, 0.7, 4.8)).pop(); });
    for (let i = 0; i < (a >= 2 ? 3 : 2); i++) food(-1 + i * 3.4, -6.5 + i * 1.2, 0.25, () => { gloss(B, '#b8502c'); B.push().at(0, -4.4, 1.3).rotX(-Math.PI / 2).capsule(1.35, 8.8, 12).pop(); matte(B, '#5a2010'); for (let k = -1; k <= 1; k++) B.push().at(0, k * 2.4, 2.66).flat(rect(-0.9, -0.25, 1.8, 0.5)).pop(); });
    /* the handle in front */
    steel(B, '#8e9aa0'); B.tube([[17.6, -4, 11.4], [22, -4, 12.4], [22, 4, 12.4], [17.6, 4, 11.4]], 0.7, 7);
    wood(B, '#8a5428'); B.push().at(22, -4.2, 12.4).rotX(-Math.PI / 2).capsule(1.7, 8.4, 12).pop();
    /* a wooden side shelf with sauce, until the smoker takes its place */
    if (cc < 3 && !par){
      wood(B, '#a86c38'); for (let i = 0; i < 3; i++) B.push().at(-21 - i * 2.9, 0, 12.4).rbox(2.6, 15, 1.3, 0.5, 0.3).pop(); steel(B, '#8e9aa0'); for (const y of [-5, 5]) B.tube([[-18, y, 9.4], [-26, y, 12.2]], 0.55, 6);
      gloss(B, '#c9282c'); B.push().at(-23.5, -3.6, 13.7).lathe([[1.7, 0], [1.9, 0.6], [1.9, 4.2], [0.8, 5.6], [0.6, 7]], 14).pop();
    }
    /* a branding iron lying across it */
    if (a >= 3 && !par){
      B.push().rotZ(-0.7).at(0, 0, 18);
      wood(B, '#5a3a1e'); B.push().at(-31, 0, 0).rotY(Math.PI / 2).capsule(1.7, 10, 10).pop(); brass(B); B.push().at(-21.4, 0, 0).rotY(Math.PI / 2).cyl(1.3, 1.3, 1.4, 10).pop();
      steel(B, '#6b777c'); B.tube([[-20.5, 0, 0], [0, 0, 0]], 0.65, 8);
      B.push().at(2.6, 0, -1); lit(B, a >= 5 ? '#ffe08a' : '#ff8a3d', 0.75); B.torus(3.6, 0.9, 18, 6); B.push().at(0, 0, -0.6).rbox(4, 1.5, 1.4, 0.5, 0.2).pop(); B.pop();
      B.pop();
    }
    if (b >= 3) for (let i = 0; i < 4; i++){ B.push().at(-8 + i * 5.2, (i % 2 ? 4 : -3), 14); flame(B, 11 + (i % 2) * 3, 2.9, b >= 5 ? '#aa5cff' : '#ff8a3d', b >= 5 ? '#e7c8ff' : '#ffe08a', i); B.pop(); }
    /* a smoker barrel with its chimney */
    if (cc >= 3 || par){
      B.push().at(-23.5, -6, 0); iron(B); for (const y of [-6, 6]) B.push().at(0, y, 0).box(7, 1, 5).pop();
      iron(B, '#4a4a50').shine(0.5); B.push().at(0, -9, 8).rotX(-Math.PI / 2).lathe([[0, 0], [4.6, 0.3], [5.4, 1.4], [5.4, 16.6], [4.6, 17.7], [0, 18]], 22).pop();
      brass(B); for (const y of [-4.5, 4.5]) B.push().at(0, y, 8).rotX(Math.PI / 2).torus(5.5, 0.4, 22, 5).pop();
      steel(B, '#6b777c'); B.push().at(0, -5, 12.4).cyl(1.9, 1.7, 8.5, 14).pop(); B.push().at(0, -5, 20.6).cyl(2.6, 2.2, 1, 14).pop();
      puffs(B, 3, 0, -5, 22, 18, 2.8, '#d9d4d0', 0.36, 0.55);
      B.pop();
    }
    if (hot === 2){
      B.push().at(0, 0, 0.6); B.part(time => ({ s: 1 + 0.04 * Math.sin(time * 4) })); lit(B, '#ff7a30', 0.7); B.torus(24, 0.8, 44, 6); B.endPart(); B.pop();
      for (let i = 0; i < 4; i++){
        B.push().at(0, 0, 15);
        B.part(time => { const k = cycle(time, 0.9, i / 4); return { x: Math.cos(i * 2 + time) * 8 * k, y: Math.sin(i * 2 + time) * 8 * k, z: k * 20, s: 1 - k * 0.7 }; });
        lit(B, '#ffc85a', 0.95); B.sphere(0.9, 6, 4);
        B.endPart();
        B.pop();
      }
    }
    return B;
  }

  /* ---------------- Freezer ---------------- */
  function freezer(B, c){
    const [a, b, cc] = c.up, par = c.par;
    footpads(B, 13, 11, 2.4);
    /* a retro ice chest: a steel tub, an enamel body with pressed ribs, a fat rounded lid */
    if (c.gold) gold(B); else chrome(B); B.push().at(0, 0, 1.2).rbox(34.8, 30.8, 2.4, 6, 0.6, 0.6).pop();
    enamel(B); B.push().at(0, 0, 3.4).rbox(34, 30, 11.6, 6, 0.4).pop();
    B.body(0.9).shine(0.4); for (const x of [-11.5, -7.5, 7.5, 11.5]) front(B, x, 15, 8.6).rbox(1.8, 8, 0.8, 0.8, 0.5).pop();
    matte(B, '#5c7480'); trim(B, 34, 30, 6, 15.2, 0.7);
    enamel(B, 1.04); pillow(B, [[34.4, 30.4, 6.4, 15.6], [35.6, 31.6, 7, 16.6], [35.4, 31.4, 7, 18.8], [32.6, 28.6, 6.6, 20.6], [28, 24, 6, 21.2]]);
    if (c.gold || par) gold(B); else chrome(B); trim(B, 35.8, 31.8, 7, 17.4, 0.5);
    /* snow lying on the corners, icicles along the front edge */
    B.color('#f6fcff').shine(0.35).glow(0.08).mat('rough');
    for (const [x, y, s] of [[-13, -10, 1.2], [13.4, -9.6, 1], [-14, 9.4, 0.8], [-9, -11.4, 0.8], [9.6, -11.2, 0.7]]) B.push().at(x, y, 19.6).scale(1.5 * s, 1.15 * s, 0.62 * s).dome(3.4, 14, 5).pop();
    B.color('#dff4ff', 0.8).shine(1).glow(0.1); [-15, -12.4, -10.2, 9.6, 12.2, 14.8].forEach((x, i) => B.push().at(x, 15.4 - Math.max(0, Math.abs(x) - 13) * 0.9, 16).rotX(Math.PI).cyl(0.95, 0.05, 3.4 + (i * 7 % 4), 7).pop());
    /* a raised snowflake on the lid */
    B.push().at(0, b >= 1 ? -5 : -1, 21.15);
    lit(B, a >= 4 || par ? '#2f8fd8' : '#58aede', 0.12); B.shine(0.6);
    const w = a >= 4 ? 1.9 : 1.4;
    for (let i = 0; i < 6; i++){ B.push().rotZ(i * Math.PI / 3); B.push().at(4.2, 0, 0).rbox(8.4, w, 0.8, w * 0.45, 0.25).pop(); for (const s of [-1, 1]) B.push().at(5, 0, 0).rotZ(s * 0.9).at(1.6, 0, 0).rbox(3.4, w * 0.75, 0.8, w * 0.3, 0.2).pop(); B.pop(); }
    B.pop();
    /* the latch in front */
    front(B, 0, 15.6, 15.4); chrome(B); B.rbox(9, 5, 1, 1.2, 0.4); plastic(B, a >= 3 ? '#1f5f9e' : '#3a8fc8'); B.push().at(0, 0.4, 0.9).rbox(6.4, 2.4, 1.2, 1, 0.6).pop(); B.pop();
    front(B, 0, 15.05, 7.6); lit(B, '#7fe0ff', 0.6); B.flat(rect(-2.6, -1.3, 5.2, 2.6)); chrome(B); B.hoop(rrPts(6, 3.4, 0.8, 0.1, 3), 0.35, 5); B.pop();
    /* the ice cannon on top, aiming on its own */
    if (b >= 1){
      B.push().at(0, 2.5, 21);
      B.part((time, t) => ({ rz: aim2Turn(t) }));
      steel(B, '#9fc4d6'); B.cyl(6, 5.2, 2, 20); chrome(B); B.push().at(0, 0, 2).torus(5, 0.5, 20, 5).pop();
      if (b >= 4){
        steel(B, '#b9dcec'); B.push().at(-2, 0, 4.4).sphere(4.6, 18, 10).pop();
        side(B, 0, 0, 4.8); B.lathe([[4, 0], [4.4, 1.4], [3.6, 3], [3.6, 17], [4.8, 19], [4.8, 21, 1], [3.4, 21, 1], [3.2, 18]], 20); lit(B, '#7fe0ff', 0.6); for (const z of [6, 10, 14]) B.push().at(0, 0, z).torus(3.7, 0.45, 20, 5).pop(); B.pop();
        B.push().at(22, 0, 4.8); lit(B, '#e8f8ff', 0.6); B.sphere(3.6, 14, 8); B.pop();
      } else {
        steel(B, '#7fa8bc'); for (const y of [-5, 5]) B.push().at(6, y, 1.6).box(9, 1.2, 4).pop();
        B.push().at(13.5, 0, 2.6); B.color('#c4ecff').shine(1).glow(0.12).mat('gloss'); B.rbox(10.5, 10.5, 9, 2, 1.2, 1.2); B.color('#ffffff', 0.6).glow(0.3); B.push().at(-1.6, -1.6, 9.03).flat(roundPoly(rect(-2.4, -2.4, 4, 2), 0.7)).pop(); B.pop();
      }
      B.endPart();
      B.pop();
    }
    if (cc >= 2){
      for (let i = 0; i < 6; i++){
        B.push();
        B.part(time => { const an = time * 0.8 + i * TAU / 6, r = 23 + Math.sin(time * 2 + i) * 3; return { x: Math.cos(an) * r, y: Math.sin(an) * r, z: 9 + Math.sin(time * 1.6 + i) * 3, rz: time * 2 + i }; });
        B.color('#e6f7ff').shine(1).glow(0.3).mat('gloss'); B.push().scale(1, 1, 1.9).sphere(1.6, 6, 2).pop();
        B.endPart();
        B.pop();
      }
    }
    return B;
  }

  /* ---------------- Microwave (its door faces the way it aims) ---------------- */
  function micro(B, c){
    const [a, b, cc] = c.up, par = c.par;
    footpads(B, 12, 11, 2.2);
    enamel(B); B.push().at(0, 0, 1.4).rbox(32, 30, 15.6, 4.5, 1.8, 1).pop();
    /* a steel lid panel with louvres, and vents down the side */
    B.push().at(-3, 0, 17); steel(B, '#b4bec3'); B.rbox(22, 24, 0.5, 2.4, 0.2); B.at(3, 0, 0.5); for (let i = 0; i < 5; i++){ B.push().at(-1 + i * 2.2, 0, 0).rotY(-0.35); steel(B, '#8e9aa0'); B.box(1.8, 17, 0.4); B.pop(); } B.pop();
    for (let i = 0; i < 6; i++) front(B, -10 + i * 2.6, 15.02, 9.4).push().rbox(1.2, 7, 0.3, 0.5, 0.1).pop().pop();
    /* the door: a chrome frame, a dark window with its mesh, a glow inside while it cooks */
    const gc = a >= 5 || par ? '#7fe9ff' : '#ffb066', on = (time, t) => !!(t && (t.fireAnim > 0 || (a >= 3 && t.fireAnim > -0.3)));
    side(B, 15.9, 4.2, 9.2);
    if (c.gold) gold(B); else chrome(B); B.rbox(13.4, 19.6, 1, 2.2, 0.4);
    B.at(0, 0, 1.02);
    B.part(null, (time, t) => !on(time, t)); B.color('#1b252c').shine(1).glow(0).mat('gloss'); B.flat(roundPoly(rect(-5.3, -8.4, 10.6, 15.4), 1.4)); B.endPart();
    B.part(null, on); lit(B, gc, 0.85); B.flat(roundPoly(rect(-5.3, -8.4, 10.6, 15.4), 1.4)); B.endPart();
    B.at(0, 0, 0.03); B.color('#0e1417', 0.5).shine(0); for (let i = 0; i < 6; i++) B.flat(rect(-4.6 + i * 1.8, -7.6, 0.45, 13.8)); for (let i = 0; i < 8; i++) B.flat(rect(-4.6, -7.2 + i * 1.8, 9.4, 0.45));
    B.color('#ffffff', 0.28); B.at(0, 0, 0.02).flat([[-4.8, 1], [-4.8, 4], [4.6, -1.6], [4.6, -4.6]]);
    B.pop();
    if (c.gold) gold(B); else chrome(B); B.tube([[17, -4.4, 4.4], [19.4, -4.4, 5.4], [19.4, -4.4, 13], [17, -4.4, 14]], 0.85, 8);
    /* the panel: a clock, keys, a dial */
    side(B, 16, -10.4, 9.2); plastic(B, '#20262a'); B.rbox(13.4, 7.4, 0.5, 1.4, 0.2); B.at(0, 0, 0.52); lit(B, cc >= 3 ? '#7fe9ff' : '#7ee07a', 0.8); B.flat(rect(-5.6, -2.7, 2.6, 5.4)); matte(B, '#0c1410'); B.push().at(0, 0, 0.02); for (const y of [-1.7, -0.5, 0.9, 2.1]) B.flat(rect(-5, y - 0.35, 1.4, 0.35)); B.pop();
    for (let i = 0; i < 6; i++){ B.push().at(-1.6 + Math.floor(i / 2) * 1.9, -1.5 + (i % 2) * 3, 0); plastic(B, i === 5 ? '#ff5a4e' : '#dfe6e9'); B.rbox(1.3, 2.2, 0.35, 0.4, 0.1); B.pop(); } B.push().at(4.7, 0, 0); dial(B, 1.4, '#c9d2d6', '#e2383f', 0.6); B.pop(); B.pop();
    /* a bucket of popcorn on top */
    if (b >= 1){
      B.push().at(-5, 4, 17.4);
      const n = 14, zig = (r0, r1, h) => { for (let i = 0; i < n; i++){ gloss(B, i % 2 ? '#ffffff' : '#e2383f'); B.lathe([[r0, 0], [r1, h]], 2, { arc: TAU / n, a0: i / n * TAU, caps: false }); } };
      zig(4.4, 6.6, 9.5); matte(B, '#f2f2ee'); B.push().at(0, 0, 9.4).torus(6.6, 0.4, 24, 5).pop();
      B.push().at(0, 0, 7.6); rough(B, b >= 4 ? '#c9812a' : '#e8c878'); B.disc(6, 20); B.pop();
      const m = b >= 3 ? 16 : 9;
      for (let i = 0; i < m; i++){ const an = i * 2.4, r = Math.sqrt(i / m) * 5.2; B.push().at(Math.cos(an) * r, Math.sin(an) * r, 9 + (b >= 3 ? 2.4 : 0.4) * (1 - r / 6)); B.color(b >= 4 ? (i % 2 ? '#e8a23c' : '#d98a2a') : i % 4 ? '#fff8e2' : '#ffe9a8').shine(0.15).mat('rough'); B.sphere(1.5, 8, 5); B.push().at(1, 0.5, 0.5).sphere(1, 7, 4).pop(); B.pop(); }
      B.pop();
    }
    /* a dish antenna */
    if (cc >= 1){
      B.push().at(-12, -10.5, 17);
      steel(B, '#6b777c'); B.cyl(1.8, 1.4, 1.4, 12); B.tube([[0, 0, 1], [-1, -1, 7]], 0.6, 7);
      B.push().at(-1, -1, 7.6); B.part(time => ({ rz: Math.sin(time * 0.9) * 0.8 })); B.rotY(0.8); chrome(B); B.lathe([[0.6, 0], [3.2, 0.9], [4.6, 2.6, 1], [4.2, 2.7, 1], [2.8, 1.3], [0, 0.6]], 18, { caps: false }); if (cc >= 4) lit(B, '#7fe9ff', 0.85); else plastic(B, '#ff5a4e'); B.push().at(0, 0, 3.6).sphere(1.1, 10, 6).pop(); steel(B); B.push().at(0, 0, 0.6).cyl(0.25, 0.25, 3, 5).pop(); B.endPart(); B.pop();
      B.pop();
    }
    if (cc >= 4){ lit(B, '#7fe9ff', 0.75); trim(B, 32.8, 30.8, 4.8, 2.6, 0.5); trim(B, 32.6, 30.6, 4.6, 15.4, 0.5); }
    return B;
  }

  /* ---------------- Soda Siphon ---------------- */
  function siphon(B, c){
    const [a, b, cc] = c.up, par = c.par, fancy = a >= 5 || par;
    /* gas cartridges in a rack behind it */
    const cart = b >= 5 || par ? 3 : b >= 3 ? 2 : 1;
    B.push().at(-14.5, -9, 0); iron(B); B.rbox(cart * 5.2 + 1, 6.4, 1.6, 1.4, 0.4); for (let i = 0; i < cart; i++){ B.push().at((i - (cart - 1) / 2) * 5.2, 0, 1); steel(B, b >= 5 ? '#f2c14e' : '#dfe6e9'); B.lathe([[2.2, 0], [2.4, 0.8], [2.4, 8], [1.8, 10], [0.9, 10.8], [0.9, 12.2], [0, 12.3]], 16); plastic(B, '#e2383f'); B.push().at(0, 0, 4).torus(2.4, 0.3, 16, 4).pop(); B.pop(); } B.pop();
    /* the bottle: thick coloured glass in a woven wire jacket */
    chrome(B); B.lathe([[11, 0], [12, 0.4], [12, 2.4], [11, 3]], 32);
    B.body().shine(1).glow(0.04).mat('gloss');
    B.lathe([[10.6, 2.4], [11, 4], [11, 15], [10.2, 18], [7.6, 20.6], [6, 21.4]], 32);
    if (fancy || c.gold) gold(B); else steel(B, '#dfe6e9');
    for (const dir of [-1, 1]) for (let i = 0; i < 9; i++){ const p = []; for (let k = 0; k <= 9; k++){ const q = k / 9, z = 3 + q * 13.4, an = i / 9 * TAU + dir * q * 1.05; p.push([Math.cos(an) * 11.25, Math.sin(an) * 11.25, z]); } B.tube(p, 0.26, 4, { caps: false }); }
    B.push().at(0, 0, 16.4).torus(10.9, 0.55, 32, 6).pop();
    /* the head: a machined cap, a curved spout, a long thumb lever */
    B.push().at(0, 0, 20.8); if (fancy) gold(B); else chrome(B); B.lathe([[6.8, 0], [7.4, 0.6], [7.4, 2.6], [6.2, 3.4], [5.4, 4.4], [4.6, 7.4], [3, 8.6], [0, 9]], 26); matte(B, '#5c666b'); for (let i = 0; i < 16; i++){ const q = i / 16 * TAU; B.push().at(Math.cos(q) * 7.42, Math.sin(q) * 7.42, 0.7).rotZ(q).box(0.2, 0.6, 1.8).pop(); } B.pop();
    const nl = a >= 4 || par ? 22 : a >= 2 ? 19 : 16;
    if (fancy) gold(B); else chrome(B); B.tube([[3, 0, 25.6], [8, 0, 26.6], [nl - 5, 0, 26.2], [nl - 1.6, 0, 24], [nl, 0, 21]], [2, 1.9, 1.8, 1.7, 1.6], 12);
    if (a >= 2 || par){ B.push().at(nl - 0.1, 0, 21.4).rotY(Math.PI - 0.3); wood(B, '#c99a5c'); B.cyl(2, 2.6, 3.6, 14); B.pop(); }
    B.part((time, t) => ({ ry: t && t.fireAnim > 0 ? 0.16 : 0 })); plastic(B, '#1f2326'); B.tube([[2, 0, 29], [-5, 0, 31], [-11, 0, 29], [-15, 0, 26]], [1, 1.4, 1.5, 1.2], 9); B.endPart();
    if (cc >= 1 || par){
      for (let i = 0; i < 4; i++){
        B.push();
        B.part(time => { const an = time + i * 1.6; return { x: Math.cos(an) * 20, y: Math.sin(an) * 20, z: 10 + Math.sin(time * 2 + i) * 3 }; });
        B.color('#bff0ff', 0.4).shine(1).mat('gloss'); B.sphere(1.9 + (i % 2) * 0.8, 14, 9);
        B.endPart();
        B.pop();
      }
    }
    /* a crate of bottles beside it, standing still while it turns */
    if (cc >= 4 || par){
      B.part(still);
      B.push().at(17, 14, 0); wood(B, '#b07c48'); B.rbox(13, 11, 1.2, 0.4, 0.2); for (const z of [1.8, 4.4]){ for (const y of [-5, 5]) B.push().at(0, y, z).box(13, 1, 2).pop(); for (const x of [-6, 6]) B.push().at(x, 0, z).box(1, 11, 2).pop(); }
      for (let i = 0; i < 6; i++){ B.push().at(-3.8 + (i % 3) * 3.8, -2.3 + Math.floor(i / 3) * 4.6, 1.2); B.color(['#4f9a5e', '#c9773f', '#4f86c6'][i % 3]).shine(1).mat('gloss'); B.lathe([[1.5, 0], [1.6, 5], [0.7, 7.4], [0.7, 8.8]], 12); gold(B); B.push().at(0, 0, 8.8).cyl(0.95, 0.85, 0.7, 10).pop(); B.pop(); }
      B.pop();
      B.endPart();
    }
    return B;
  }

  /* ---------------- Dishwasher (faces the viewer until it aims) ---------------- */
  function dish(B, c){
    const [a, b, cc] = c.up, par = c.par, top = 13;
    footpads(B, 14, 14, 2.4);
    /* the cabinet, a steel worktop, the door with its bar handle */
    enamel(B); B.push().at(0, 0, 1.3).rbox(35, 35, 10.4, 5, 0.8, 1).pop();
    if (c.gold) gold(B); else steel(B, '#cdd6da'); B.push().at(0, 0, 11.4).rbox(37, 37, 1.7, 6, 0.8, 0.4).pop();
    front(B, 0, 17.3, 5.6); B.body(0.93).shine(0.5); B.rbox(29, 7.6, 0.9, 1.6, 0.4); if (c.gold) gold(B); else chrome(B); B.pop();
    B.tube([[-11, 18, 7.4], [-11, 20, 7.6], [11, 20, 7.6], [11, 18, 7.4]], 0.75, 8);
    front(B, 0, 17.45, 10.4); plastic(B, '#20262a'); B.rbox(27, 1.9, 0.5, 0.8, 0.1); B.at(0, 0, 0.52);
    lit(B, '#7ee07a', 0.9); B.push().at(-10, 0, 0).disc(0.7, 10).pop(); B.part(null, fired); lit(B, '#ffd166', 0.95); B.push().at(-7.4, 0, 0).disc(0.7, 10).pop(); B.endPart(); lit(B, '#7fd3ff', 0.7); B.push().at(6, 0, 0).flat(rect(-3.4, -0.6, 6.8, 1.2)).pop(); B.pop();
    /* a round tub in the top: the spray arm turning over the wash, under a glass bubble */
    B.prep(spinner('arm', t => t.fireAnim > 0 ? 27 : 3.6));
    B.push().at(0, -2, top);
    if (c.gold) gold(B); else chrome(B); B.torus(12.6, 1.1, 36, 7); matte(B, cc >= 3 ? '#7c5a96' : '#25495c'); B.push().at(0, 0, -0.1).disc(12, 32).pop();
    lit(B, cc >= 3 ? '#d9b3ff' : '#7fd3ff', 0.35); for (const r of [4.5, 8, 11]) B.push().at(0, 0, 0).annulus(r - 0.25, r + 0.25, 30).pop();
    B.part((time, t) => ({ rz: spun(t, 'arm') }));
    steel(B, '#e8eef0'); B.push().at(0, 0, 1); slab(B, [[-10.6, -1.2], [-3, -2.2], [3, -1], [10.6, -1.6], [11, 1.2], [3, 2.2], [-3, 1], [-10.6, 1.6]], 1); B.pop();
    for (const x of [-8, -4.6, 4.6, 8]){ B.push().at(x, 0, 1.52); lit(B, '#bfefff', 0.7); B.disc(0.7, 8); B.pop(); }
    plastic(B, '#3a4a52'); B.cyl(2.4, 2, 2.2, 16);
    B.endPart();
    B.color('#c4ecff', 0.2).shine(1).mat('gloss'); B.scale(1, 1, 0.42).dome(12, 32, 7);
    B.pop();
    /* plates standing in a wire rack */
    const kind = a >= 5 || par ? 'silver' : a >= 3 ? 'platter' : 'plate', np = a >= 4 || par ? 4 : a >= 1 ? 3 : 2, pr = kind === 'plate' ? 5.4 : 6.6;
    B.push().at(10.6, -13, top).rotZ(0.55);
    steel(B, '#8e9aa0'); for (const y of [-2.6, 2.6]) B.tube([[-6, y, 0.4], [6, y, 0.4]], 0.4, 5); for (let i = 0; i <= np; i++) B.tube([[-4.6 + i * 2.6, -2.6, 0.4], [-4.6 + i * 2.6, -2.6, 4]], 0.3, 4);
    for (let i = 0; i < np; i++){
      B.push().at(-3.3 + i * 2.6, 0, pr).rotY(Math.PI / 2 - 0.12);
      if (kind === 'silver') chrome(B); else gloss(B, '#ffffff');
      B.lathe([[0, 0], [pr * 0.6, 0], [pr, 0.8], [pr, 1.1, 1], [pr * 0.6, 0.45], [0, 0.45]], 26);
      if (kind !== 'silver'){ B.color(kind === 'platter' ? '#3f78c0' : '#7fb0dc').shine(0.5); B.push().at(0, 0, 0.98).rotX(0).annulus(pr * 0.74, pr * 0.84, 26).pop(); }
      B.pop();
    }
    B.pop();
    if (a >= 5 || par){ B.push().at(-13, -12, top); chrome(B); B.scale(1, 1, 0.9).dome(5.6, 22, 7); B.torus(5.7, 0.5, 24, 5); gold(B); B.push().at(0, 0, 6).sphere(1.3, 10, 6).pop(); B.pop(); }
    if (cc >= 1 || par){
      const n = cc >= 5 || par ? 8 : cc >= 3 ? 6 : 4;
      for (let i = 0; i < n; i++){
        B.push();
        B.part(time => { const an = time * 0.9 + i * TAU / n, r = 22 + Math.sin(time * 2.2 + i) * 3; return { x: Math.cos(an) * r, y: Math.sin(an) * r, z: 9 + Math.sin(time * 1.7 + i) * 3 }; });
        B.color(cc >= 5 || par ? ['#ffb3d9', '#b3e6ff', '#d9ffb3', '#fff0b3'][i % 4] : '#c8f0ff', 0.45).shine(1).mat('gloss'); B.sphere(2 + (i % 3) * 0.7, 14, 9);
        B.endPart();
        B.pop();
      }
    }
    /* a bottle of washing-up soap on the worktop's corner */
    if (cc >= 2 || par){ B.push().at(-13, 12.4, top); B.color('#ff8fc0', 0.85).shine(1).mat('gloss'); pillow(B, [[5, 4, 1.6, 0], [5.8, 4.4, 1.9, 1], [5.6, 4.2, 1.8, 5], [3, 2.8, 1.2, 7.4]]); plastic(B, '#ffffff'); B.push().at(0, 0, 7.2).cyl(1.3, 1, 2, 12).pop(); B.push().at(0, 2.25, 3.2).rotX(-Math.PI / 2).disc(1.4, 12).pop(); B.pop(); }
    /* the sprayer turret, aiming on its own */
    if (b >= 1 || par){
      const L = b >= 5 || par ? 26 : b >= 3 ? 22 : 18;
      B.push().at(0, -2, top + 5.4);
      B.part((time, t) => ({ rz: aim2Turn(t) }));
      steel(B, '#6b777c'); B.push().at(0, 0, -1.2).cyl(4.2, 3.4, 2, 18).pop();
      if (b >= 3 || par){ plastic(B, '#f2c14e'); B.push().at(0, 0, 0).rbox(9, 10, 5, 2.6, 1.6).pop(); } else { plastic(B, '#4b565b'); B.push().at(0, 0, 0.4).sphere(3.8, 16, 9).pop(); }
      if (b >= 5 || par){ side(B, -4.4, 0, 3.6); plastic(B, '#e2383f'); B.push().at(0, 0, -1.4).cyl(6, 6, 2.8, 24).pop(); rubber(B); for (const z of [-1.2, 1]) B.push().at(0, 0, z).torus(5.6, 0.6, 24, 5).pop(); chrome(B); B.push().at(0, 0, -2).cyl(2, 2, 4, 14).pop(); B.pop(); }
      side(B, 2, 0, 2.2); steel(B, '#8e9aa0'); B.lathe([[2.4, 0], [2.4, 3], [1.7, 4], [1.7, L - 7], [2.2, L - 6]], 16); brass(B); B.push().at(0, 0, L - 6).lathe([[2.4, 0], [3.4, 1.6], [3.6, 4.4, 1], [2.4, 4.4, 1], [2, 2]], 18).pop(); rubber(B); for (const z of [6, 8, 10]) B.push().at(0, 0, z).torus(1.8, 0.4, 14, 5).pop(); B.pop();
      B.endPart();
      B.pop();
    }
    return B;
  }

  /* ---------------- Deep Fryer (faces the viewer until it aims) ---------------- */
  function fryer(B, c){
    const [a, b, cc] = c.up, par = c.par, inferno = a >= 5 || par, top = 15.4;
    footpads(B, 14.5, 12, 2.4);
    /* a steel-topped counter fryer: enamel cabinet, folded worktop with a raised splash at the back */
    enamel(B); B.push().at(0, -0.5, 1.3).rbox(36.5, 33, 13, 4.5, 0.6, 1).pop();
    if (c.gold) gold(B); else steel(B, '#cdd6da'); B.push().at(0, -0.5, 13.8).rbox(38.5, 35, 1.7, 5, 0.8, 0.4).pop(); B.push().at(0, -16.4, 14.6).rbox(34, 2.4, 6, 1.1, 0.8).pop();
    lit(B, inferno ? '#ff7a30' : '#ffb23e', 0.7); front(B, -11, -15.15, 18).disc(1.1, 10).pop(); front(B, -8, -15.15, 18).disc(1.1, 10).pop();
    /* the vat of oil, set into the top */
    B.push().at(0, -1, top);
    steel(B, '#7f8b90'); B.hoop(rrPts(30, 21.4, 4, 0.25, 5), 0.9, 7); matte(B, '#30383c'); B.push().at(0, 0, 0.08).flat(rrPts(29.6, 21, 4, 0, 5)).pop();
    B.color(inferno ? '#f08a1c' : a >= 3 ? '#e0962a' : '#ecb040').shine(1).glow(inferno ? 0.45 : 0.28).mat('gloss'); B.push().at(0, 0, 0.14).flat(rrPts(28.4, 19.8, 3.6, 0, 5)).pop();
    B.color('#fff2b8').shine(0.6).glow(0.45); for (const [x, y, r] of [[-7, 4, 4], [6, -4.6, 3.2], [9, 5, 2.4]]) B.push().at(x, y, 0.18).scale(1, 0.6, 1).annulus(r - 0.3, r, 20).pop();
    const nb = inferno ? 14 : a >= 3 ? 10 : 7;
    for (let i = 0; i < nb; i++){
      B.push().at(-12 + ((i * 7.3) % 24), 7 - ((i * 5.1) % 15), 0.2);
      B.part(time => { const k = cycle(time, 0.8 + (i % 3) * 0.3, i * 0.37); return { s: 0.3 + k * 1.1, z: k * 0.5 }; });
      B.color('#fff6ce', 0.8).shine(1).glow(0.35); B.push().scale(1, 1, 0.7).dome(1.3, 10, 4).pop();
      B.endPart();
      B.pop();
    }
    B.pop();
    /* the basket: bright wire, down in the oil or lifted out heaped with fries */
    const lift = b >= 3 || par;
    B.push().at(-3, -2.6, top);
    B.part((time, t) => ({ z: lift && !(t && t.fire2 > 0) ? 6.5 : 0.2 }));
    steel(B, c.gold ? '#f2c14e' : '#aab6bb');
    trim(B, 17.4, 13.6, 2.4, 5.4, 0.65); trim(B, 15, 11.4, 2, 0, 0.45);
    for (let k = -6; k <= 6; k += 2.4){ B.tube([[k, -6.6, 5.2], [k * 0.92, -5.6, 0], [k * 0.92, 5.6, 0], [k, 6.6, 5.2]], 0.28, 4); } for (let k = -4.4; k <= 4.4; k += 2.2) B.tube([[-8.6, k, 5.2], [-7.4, k * 0.9, 0], [7.4, k * 0.9, 0], [8.6, k, 5.2]], 0.28, 4);
    const nf = lift ? 26 : 8;
    for (let i = 0; i < nf; i++){ B.color(b >= 5 || par ? (i % 3 ? '#f0a92c' : '#d9801c') : i % 3 ? '#f7cd55' : '#e8b03a').shine(0.25).glow(0.05); const an = i * 2.4, r = Math.sqrt(i / nf) * 6; B.push().at(Math.cos(an) * r * 1.1, Math.sin(an) * r * 0.8, (lift ? 3.4 : 1) + (1 - r / 7) * (lift ? 3 : 1)).rotZ(i * 1.7).rotY(0.35 * ((i % 3) - 1) + 0.2); B.at(-3, 0, 0).rotY(Math.PI / 2).rbox(1.3, 1.3, 6 + (i % 3), 0.3, 0.15); B.pop(); }
    steel(B, '#aab6bb'); B.tube([[6, 6.4, 5.4], [9, 11, 6.8], [12.6, 16, 6.8]], 0.7, 7); B.tube([[8.4, 5, 5.4], [10.6, 11, 6.8], [12.6, 16, 6.8]], 0.5, 6);
    B.push().at(12.6, 16, 6.8).rotZ(0.96).rotY(Math.PI / 2); plastic(B, inferno ? '#c9282c' : '#1f2326'); B.push().scale(0.8, 1, 1).capsule(1.9, 9.5, 12).pop(); chrome(B); B.push().at(0, 0, 1).cyl(2.1, 2.1, 0.8, 12).pop(); B.pop();
    B.endPart();
    B.pop();
    /* the front: a control strip with a dial, a gauge, a lamp and a drain tap */
    front(B, -3, 16, 7.4); plastic(B, '#22282c'); B.rbox(26, 7, 0.6, 1.6, 0.2); B.at(0, 0, 0.6);
    B.push().at(-9.4, 0, 0); dial(B, 2.3, '#c9d2d6', '#ff5a4e', -1.9 + a * 0.45); B.pop();
    B.push().at(-1.6, 0, 0); chrome(B); B.cyl(2.7, 2.7, 0.6, 18); matte(B, '#ffffff'); B.push().at(0, 0, 0.62).disc(2.2, 16).pop(); matte(B, '#e2383f'); B.push().at(0, 0, 0.66).rotZ(-2.4 + a * 0.35).flat([[0, -0.3], [2, 0], [0, 0.3]]).pop(); B.pop();
    B.push().at(5.6, 0, 0); B.part(null, time => Math.sin(time * 3) > -0.3); lit(B, '#ff5a4e', 0.9); B.dome(1.4, 12, 4); B.endPart(); B.part(null, time => Math.sin(time * 3) <= -0.3); plastic(B, '#8e2a24'); B.dome(1.4, 12, 4); B.endPart(); B.pop(); B.pop();
    front(B, 14, 16, 4.6); brass(B); B.cyl(1.3, 1.3, 2.4, 12); B.push().at(0, 0, 2).rotX(Math.PI / 2).at(0, 0, -2.4).cyl(0.9, 0.9, 2.4, 10).pop(); plastic(B, '#c9282c'); B.push().at(0, -1.4, 1.2).rbox(4.6, 1.1, 1.1, 0.5, 0.2).pop(); B.pop();
    if (inferno) for (let i = 0; i < 7; i++){ B.push().at(-16 + i * 5.3, 18, 0.2); flame(B, 7 + (i % 2) * 2.6, 2.6, i % 2 ? '#ffc850' : '#ff8030', '#fff3b0', i); B.pop(); }
    /* the treat at its side */
    if (cc >= 1 || par){
      B.push().at(-26, 3, 0);
      if (cc >= 5 || par){
        gloss(B, '#f4f1ea'); B.lathe([[0, 0], [6, 0], [9.4, 1.2], [9.6, 1.6, 1], [6, 0.7], [0, 0.7]], 26);
        for (let i = 0; i < 9; i++){ rough(B, i % 2 ? '#d9963e' : '#c47c2a'); B.push().at(Math.cos(i * 1.9) * 3.6, Math.sin(i * 1.9) * 3.6, 1.7 + (i % 3) * 0.8).torus(2.6 + (i % 2) * 0.7, 0.8, 14, 6, 4.4, i).pop(); }
        matte(B, '#ffffff'); for (let i = 0; i < 12; i++) B.push().at(Math.cos(i) * 4.4, Math.sin(i * 1.7) * 4.4, 3.8).sphere(0.5, 5, 3).pop(); gloss(B, '#e2383f'); B.push().at(0, 0, 4.6).sphere(1.5, 10, 6).pop();
      } else if (cc >= 4){
        gloss(B, '#5a3418'); B.push().at(3, -4, 0).lathe([[0, 0], [2.6, 0], [3.2, 3], [2.8, 3], [0, 2.4]], 16).pop();
        for (let i = 0; i < 4; i++){ B.push().at(-3.4 + i * 2.6, 3, 1.4 + (i % 2) * 0.8).rotX(-Math.PI / 2 + 0.1).rotZ(i * 0.3).at(0, 0, -7); rough(B, '#d08c3e'); B.extrude(starPoly(1.9, 1.35, 6), 14); B.pop(); }
      } else if (cc >= 3){
        rough(B, '#dba05a'); B.push().at(0, 0, 2.2).scale(1, 1, 0.8).torus(4.6, 2.7, 26, 12).pop();
        gloss(B, '#f58abb'); B.push().at(0, 0, 3).scale(1, 1, 0.7).torus(4.6, 2.5, 26, 10).pop(); for (let i = 0; i < 5; i++) B.push().at(Math.cos(i * 1.3) * 7, Math.sin(i * 1.3) * 7, 2.6).scale(1, 1, 1.4).sphere(0.95, 7, 5).pop();
        for (let i = 0; i < 14; i++){ const q = i * 1.4, r = 4 + (i % 3) * 0.9; B.push().at(Math.cos(q) * r, Math.sin(q) * r, 4.65).rotZ(i * 1.1); B.color(['#7ee07a', '#ffd166', '#5aa6d6', '#ffffff'][i % 4]).shine(0.4); B.rbox(1.5, 0.55, 0.5, 0.25, 0.1); B.pop(); }
      } else {
        for (let i = 0; i < 9; i++){ B.color(i % 2 ? '#f7cd55' : '#e8b03a').shine(0.2); B.push().at(-3.2 + (i % 5) * 1.6, i < 5 ? -1.4 : 1, 3.6).rotX((i % 3 - 1) * 0.16).rotY((i % 5 - 2) * 0.1).rbox(1.4, 1.4, 8 + (i * 5 % 3), 0.3, 0.1).pop(); }
        gloss(B, '#e2383f'); B.lathe([[3.6, 0, 1], [5.6, 7.4, 1], [5.2, 7.4, 1], [3.4, 0.8]], 4, { a0: Math.PI / 4 }); B.push().at(0, 3.35, 3.6).rotX(-Math.PI / 2 + 0.18); lit(B, '#ffd166', 0.3); B.disc(1.7, 14); B.pop();
      }
      B.pop();
    }
    return B;
  }

  /* ---------------- Pizza Oven (faces the viewer until it aims) ---------------- */
  function pizzaTop(B, r, big){
    rough(B, '#dfa552'); B.lathe([[0, 0], [r * 0.96, 0], [r * 1.02, 0.7], [r * 0.94, 1.6], [r * 0.82, 1.3], [0, 1.1]], 26);
    B.push().at(0, 0, 1.15); gloss(B, '#d2412a'); B.cyl(r * 0.84, r * 0.82, 0.25, 24);
    const p = []; for (let i = 0; i < 26; i++){ const q = i / 26 * TAU, k = r * (0.74 + 0.06 * Math.sin(i * 2.3)); p.push([Math.cos(q) * k, Math.sin(q) * k]); }
    B.at(0, 0, 0.2); B.color('#f8dc72').shine(0.4).mat('rough'); B.extrude(p, 0.35);
    const n = big ? 8 : 5; B.at(0, 0, 0.3);
    for (let i = 0; i < n; i++){ const an = i / n * TAU + 0.4, k = r * (i % 2 ? 0.3 : 0.58); B.push().at(Math.cos(an) * k, Math.sin(an) * k, 0); gloss(B, '#b8322a'); B.cyl(r * 0.14, r * 0.12, 0.35, 12); B.pop(); }
    B.color('#4a8c3a').shine(0.3); for (let i = 0; i < 3; i++) B.push().at(Math.cos(i * 2.2) * r * 0.42, Math.sin(i * 2.2) * r * 0.42, 0.3).rotZ(i).scale(1.7, 0.8, 0.4).sphere(r * 0.09, 7, 4).pop();
    B.pop();
    return B;
  }
  function oven(B, c){
    const [a, b, cc] = c.up, par = c.par, dz = 6.4, dy = -2;
    /* a hearth of cut stone blocks with a slate top */
    for (let i = 0; i < 24; i++){ const q = i / 24, per = rrPts(39, 36, 7, 0, 5), p = per[Math.floor(q * per.length)]; B.push().at(p[0] * 0.97, p[1] * 0.97 + 0.5, i % 2 ? 0 : 0.2).rotZ(Math.atan2(p[1], p[0])); rough(B, ['#a9a49c', '#8f8b86', '#b8b2a6'][i % 3]); B.rbox(5, 7.4, 4.6, 1.4, 0.8); B.pop(); }
    rough(B, '#8d8a87'); B.push().at(0, 0.5, 0).rbox(38, 35, 4, 7, 0.4).pop();
    rough(B, '#6f7276'); B.push().at(0, 0.5, 4.2).rbox(42, 39, 2.3, 7.5, 0.8, 0.5).pop();
    if (b >= 2 || par){
      for (const [y, z] of [[-10.6, 0], [-5.8, 0], [-8.2, 4.1], [-1, 0], [-3.4, 4.1]]){ B.push().at(-26.5, y, z + 2.4).rotY(Math.PI / 2); rough(B, '#7a4a26'); B.cyl(2.4, 2.4, 11, 11, { top: false, bottom: false }); wood(B, '#e0ae70'); B.push().at(0, 0, 11.02).disc(2.1, 11).pop(); matte(B, '#b07c44'); B.push().at(0, 0, 11.05).annulus(0.9, 1.2, 10).pop(); B.pop(); }
    }
    /* the dome: rows of real bricks over a plaster shell */
    B.push().at(0, dy, dz);
    B.body(0.62).shine(0.05).mat('rough'); B.lathe([[16.6, 0], [16, 4.2], [14, 8.4], [10.4, 11.8], [5.6, 13.8], [0, 14.4]], 34, { caps: false });
    const rows = [[16.9, 0.2, 22, 0.08], [16.7, 3.1, 21, 0.24], [15.7, 6, 19, 0.5], [13.7, 8.7, 16, 0.8], [10.6, 11, 12, 1.05], [6.6, 12.9, 8, 1.25]];
    rows.forEach(([r, z, n, tilt], j) => { for (let i = 0; i < n; i++){ const q = (i + (j % 2) * 0.5) / n * TAU, w = TAU * r / n - 0.55; if (z < 9 && Math.abs(Math.atan2(Math.cos(q), Math.sin(q))) < (z < 6 ? 0.52 : 0.38)) continue; B.push().rotZ(q).at(r + 0.15, 0, z).rotY(-tilt); B.body(0.9 + ((i * 7 + j * 5) % 5) * 0.06).shine(0.1).mat('rough'); B.rbox(1.6, w, 2.6, 0.5, 0.35); B.pop(); } });
    B.body(1.05).shine(0.15).mat('rough'); B.push().at(0, 0, 13.9).scale(1, 1, 0.5).dome(2.4, 12, 4).pop();
    B.pop();
    if (c.gold || par){ B.push().at(0, dy, dz + 0.4); gold(B); B.torus(18, 0.8, 40, 6); B.pop(); }
    /* the mouth: an arch of keyed stones, soot inside, a bed of fire */
    B.push().at(0, dy + 12.6, dz).rotX(-Math.PI / 2);
    const half = r => { const p = []; for (let i = 0; i <= 16; i++){ const q = Math.PI + i / 16 * Math.PI; p.push([Math.cos(q) * r, Math.sin(q) * r]); } return p; };
    for (let i = 0; i < 9; i++){ const q0 = Math.PI + (i + 0.06) / 9 * Math.PI, q1 = Math.PI + (i + 0.94) / 9 * Math.PI, r1 = i === 4 ? 11 : 10; rough(B, i === 4 ? '#d8cfbe' : i % 2 ? '#bfb6a6' : '#aaa295'); B.push().at(0, 0, 0); B.extrude([[Math.cos(q0) * 7, Math.sin(q0) * 7], [Math.cos(q0) * r1, Math.sin(q0) * r1], [Math.cos(q1) * r1, Math.sin(q1) * r1], [Math.cos(q1) * 7, Math.sin(q1) * 7]], i === 4 ? 5.6 : 5); B.pop(); }
    B.push().at(0, 0, 3.2); matte(B, '#1a0f0b'); B.flat(half(7.2)); B.pop();
    B.push().at(0, 0, 3.3);
    B.part((time, t) => ({ s: 0.85 + 0.08 * Math.sin(time * 9) + (t && t.fireAnim > 0 ? 0.15 : 0) }));
    lit(B, '#ff7a22', 0.85); B.flat(half(6)); B.push().at(0, 0, 0.05); lit(B, '#ffd05a', 0.95); B.flat([[-4.4, 0], [-3.4, -2.6], [-2.2, -1.4], [-0.6, -4.6], [0.8, -2], [2.4, -3.6], [3.4, -1.4], [4.4, 0]]); B.pop();
    B.endPart();
    B.pop();
    B.pop();
    if (b >= 3 || par) for (let i = 0; i < 3; i++){ B.push().at(-4 + i * 4, dy + 17, dz); flame(B, 7, 2, '#ffb030', '#fff0a0', i); B.pop(); }
    /* the chimney: brick below, a pot on top, smoking */
    B.push().at(8, -13.5, 11); B.body(0.85).shine(0.08).mat('rough'); B.rbox(8.4, 8.4, 9, 1, 0.4); rough(B, '#6f7276'); B.push().at(0, 0, 9).rbox(9.8, 9.8, 1.6, 1.2, 0.5).pop(); B.color('#c4683c').shine(0.2).mat('rough'); B.push().at(0, 0, 10.6).lathe([[3.4, 0], [2.8, 2.4], [2.8, 5.4], [3.6, 6.4, 1], [2.6, 6.4, 1], [2.2, 4]], 18, { caps: false }).pop(); matte(B, '#120c0a'); B.push().at(0, 0, 15.4).disc(2.5, 14).pop(); B.pop();
    puffs(B, 3, 8, -13.5, 29, 17, 2.7, b >= 5 || par ? '#ffaa5a' : '#ece7e2', 0.4, 0.6);
    /* the peel with a pizza on it, in front */
    if (a >= 1 || par){
      const big = a >= 5 || par, r = big ? 8.6 : 7.4;
      B.push().at(0, 26, 0.3); wood(B, '#cf9d60'); slab(B, roundPoly([[-r, -r * 0.7], [-r * 0.5, -r], [r * 0.5, -r], [r, -r * 0.7], [r, r * 0.5], [2, r + 1.5], [-2, r + 1.5], [-r, r * 0.5]], 2.5), 1.1);
      B.push().at(0, r + 0.6, 0.1).rotX(-Math.PI / 2); wood(B, '#a8703a'); B.push().scale(1, 0.75, 1).capsule(1.5, 10, 10).pop(); B.pop();
      B.push().at(0, -0.8, 0.6); pizzaTop(B, big ? 7.6 : 6.3, a >= 3 || par); B.pop();
      B.pop();
    }
    if (cc >= 1 || par){
      B.push().at(23, 13, 0);
      if (cc >= 3 || par){
        const n = cc >= 5 || par ? 4 : 2;
        for (let i = 0; i < n; i++){ B.push().at(0, 0, i * 2.5).rotZ(i * 0.14 - 0.15); rough(B, '#e9d9bd'); B.rbox(13, 13, 2.3, 0.6, 0.2); matte(B, '#a88c62'); B.push().at(0, 6.52, 1.5).rotX(-Math.PI / 2).flat(rect(-6, -0.12, 12, 0.24)).pop(); if (i === n - 1){ B.push().at(0, 0, 2.33); matte(B, '#d9342b'); B.annulus(3.8, 4.6, 24); B.flat([[0, -3], [2.6, 2.2], [-2.6, 2.2]]); B.pop(); } B.pop(); }
      } else {
        B.push().at(0, 0, 5.4).rotX(Math.PI / 2); chrome(B); B.push().at(0, 0, -0.35).lathe([[0, 0], [4.4, 0], [5, 0.35, 1], [4.4, 0.7], [0, 0.7]], 26).pop(); steel(B, '#7f8b90'); B.push().at(0, 0, -0.9).cyl(1.3, 1.3, 1.8, 12).pop(); B.pop();
        B.push().at(0, 0, 5.4).rotX(0.55); steel(B); B.push().at(0, 0, -5).box(1, 2.6, 5).pop(); plastic(B, '#c9282c'); B.push().at(0, 0, -12.4).capsule(1.5, 8, 10).pop(); B.pop();
      }
      B.pop();
    }
    return B;
  }

  /* ---------------- Stand Mixer (faces the viewer until it aims) ---------------- */
  function mixer(B, c){
    const [a, b, cc] = c.up, par = c.par;
    const attach = b >= 3 && b >= a && b >= cc ? 'hook' : cc >= 2 && cc > a ? 'paddle' : 'whisk';
    B.prep(spinner('mix', t => t.fireAnim > 0 || t.fire2 > 0 ? 34 : 7.5));
    const tr = () => (cc >= 4 || par || c.gold ? gold(B) : chrome(B));
    /* a swan-necked stand, one flowing shape from foot to head */
    rubber(B); for (const [x, y] of [[-9, 6], [9, 6], [-7, -18], [7, -18]]) B.push().at(x, y, 0).cyl(2, 1.8, 1, 10).pop();
    enamel(B); pillow(B, [[25, 33, 10, 0.8, 0, -5.5], [27, 35, 11, 2, 0, -5.5], [26, 34, 11, 3.8, 0, -5.5], [22, 30, 10, 5, 0, -6]]);
    prismX(B, roundPoly([[-21.5, 4], [-9, 4], [-10.4, 9], [-10, 15], [-8, 20], [-22, 20], [-21, 12]], 3), 13, 3.4);
    /* the head: a streamlined pod with a chrome band and a hub cap on its nose */
    B.push().at(0, -22.4, 21.4).rotX(-Math.PI / 2); enamel(B); B.push().scale(1, 0.92, 1).lathe([[0, 0], [4, 0.5], [7, 2.2], [8.7, 5.5], [9, 10], [8.8, 18], [8.2, 25], [7, 29.6], [5.2, 32], [0, 32.8]], 30, { caps: false }).pop();
    tr(); B.push().at(0, 0, 11).scale(1, 0.92, 1).torus(9, 0.55, 34, 6).pop(); B.push().at(0, 0, 32.2).cyl(3.4, 3, 1.5, 20).pop(); B.push().at(0, 0, 33.7).scale(1, 1, 0.5).dome(2.2, 14, 4).pop(); B.pop();
    B.push().at(0, 1, 28.7); tr(); B.rbox(3, 12, 0.7, 1.3, 0.3); B.pop();
    side(B, 8.6, -12, 21); dial(B, 2, '#20262a', '#ffffff', -1.2); B.pop();
    B.push().at(0, 4, 11.8); chrome(B); B.lathe([[2.4, 0], [3.4, 0.8], [3.8, 3]], 20); B.pop();
    /* the bowl: spun steel with a rolled lip and a handle */
    B.push().at(0, 7, 0);
    tr(); B.lathe([[6, 4.6], [6.6, 5.2], [6, 5.8]], 24);
    chrome(B); B.lathe([[5, 5.4], [9.6, 6], [12.6, 8.6], [13.8, 12.4], [14, 14, 1], [13.2, 14.2, 1], [12.4, 11.8]], 34, { caps: false }); B.push().at(0, 0, 14.1).torus(13.7, 0.5, 34, 6).pop();
    B.tube([[13.4, 2, 12.6], [17.4, 3, 12.4], [17.8, 3, 8.6], [11.4, 2, 7.8]], 0.8, 8);
    if (attach === 'hook'){
      B.push().at(0, 0.5, 10); B.color(b >= 5 || par ? '#f6d98a' : '#f3e1b8').shine(0.2).mat('rough'); B.scale(1, 1, 0.62).sphere(b >= 4 || par ? 10.4 : 9.4, 24, 12); B.push().at(3, 4, 6).scale(1, 1, 0.8).sphere(5, 14, 8).pop(); B.pop();
    } else {
      B.push().at(0, 0, 11.6); B.color(a >= 2 ? '#fff6e2' : '#f6e0b0').shine(0.4).mat('gloss'); B.disc(12.4, 32);
      B.part((time, t) => ({ rz: spun(t, 'mix') * 0.12 }));
      B.color(a >= 2 ? '#ffffff' : '#fff1cf').shine(0.4); for (let i = 0; i < 4; i++) B.push().scale(1, 1, 0.7).torus(3.4 + i * 2.1, 0.75, 20, 6, 3.6, i * 1.7).pop();
      matte(B, '#4a2814'); const nch = b >= 1 ? 11 : 7;
      for (let i = 0; i < nch; i++){ const an = i * 2.4, r = 3.4 + (i % 3) * 2.8; B.push().at(Math.cos(an) * r, Math.sin(an) * r, 0.6).rotZ(i).scale(1.2, 1, 0.9).cyl(1, 0.2, 1.1, 8).pop(); }
      B.endPart();
      B.pop();
    }
    B.pop();
    /* the attachment turning under the head */
    B.push().at(0, 4, 12.4);
    B.part((time, t) => ({ rz: spun(t, 'mix') }));
    steel(B, '#c3ccd1'); B.push().at(0, 0, -2).cyl(0.9, 0.9, 2.4, 10).pop();
    if (attach === 'whisk'){
      const nw = a >= 1 ? 6 : 4;
      steel(B, a >= 3 ? '#cfe6ff' : '#e3e9ec');
      for (let k = 0; k < nw; k++) B.push().at(0, 0, -4.2).rotZ(k * Math.PI / nw).rotX(Math.PI / 2).scale(1, 1.2, 1).torus(3.6, 0.27, 20, 5).pop();
    } else if (attach === 'hook'){
      steel(B, '#c3ccd1'); B.tube([[0, 0, -1.5], [0, 0, -3.4], [3.6, 0, -5.2], [4.4, 0, -8], [2.2, 0, -9], [0.6, 0, -7.8]], 0.9, 9);
    } else {
      steel(B, '#eef3f5'); B.push().at(0, 0, -8.6).rotX(Math.PI / 2); B.at(0, 0, -0.5).extrude(roundPoly([[-4, 0], [4, 0], [6, 7], [3.2, 7.6], [0, 8.4], [-3.2, 7.6], [-6, 7]], 1.2), 1); B.pop();
    }
    B.endPart();
    B.pop();
    if (a >= 3 || par){
      const big = a >= 5 || par;
      B.push().at(0, 2, 8);
      B.part((time, t) => ({ rz: -spun(t, 'mix') * 0.12 }));
      B.color('#cfe4f5', 0.5).shine(0.3).glow(0.3);
      for (let i = 0; i < (big ? 4 : 2); i++) B.push().at(0, 0, i * 3).torus(big ? 20 + i * 2.6 : 18 + i * 3, 0.75 - i * 0.1, 28, 6, big ? 2.4 : 1.9, i * 1.9).pop();
      B.endPart();
      B.pop();
    }
    if (a >= 2){
      for (let i = 0; i < 3; i++){
        B.push().at(0, 7, 13);
        B.part(time => { const k = cycle(time, 3, i * 0.33), an = i * 2.1 + Math.floor(time * 3 + i * 0.33) * 1.7; return { x: Math.cos(an) * (12 + k * 4), y: Math.sin(an) * (12 + k * 4), z: k * 3, s: 1 - k * 0.6 }; }, time => cycle(time, 3, i * 0.33) < 0.5);
        lit(B, '#ffe066', 0.95); slab(B, starPoly(1.6, 0.5, 4), 0.5);
        B.endPart();
        B.pop();
      }
    }
    /* thunder meringue on the head: a piped swirl, toasted at its tip, sparking */
    if (a >= 4 && !par){
      B.push().at(0, -15, 29);
      for (let i = 0; i < 4; i++){ gloss(B, i === 3 ? '#f0c98a' : '#fffaf0'); B.push().at(i * 0.25, 0, i * 1.7).scale(1, 1, 0.62).sphere(4.4 - i * 1.1, 16, 8).pop(); }
      B.part(null, time => Math.sin(time * 13) > -0.2);
      lit(B, '#ffe066', 0.95);
      for (const s of [-1, 1]) B.tube([[s * 3.4, 0, 2.4], [s * 6, 0.6, 4.6], [s * 5.2, 0.2, 1.8], [s * 8.6, 0.6, 3.4]], 0.4, 5);
      B.endPart();
      B.pop();
    }
    if (b >= 3 || par){
      B.push().at(0, 3, 10);
      B.part((time, t) => ({ rz: aim2Turn(t) }));
      B.color('#e8d2a0').shine(0.2).mat('rough'); B.tube([[6, 0, 0], [12, 0, 3], [17, 0, 1.4], [20, 0, 0]], b >= 4 || par ? [2.4, 1.8, 1.5, 1.6] : [1.6, 1.2, 1, 1.1], 9);
      B.push().at(21, 0, 0).sphere(b >= 4 || par ? 3.4 : 2.6, 14, 8).pop();
      B.endPart();
      B.pop();
    }
    if (b >= 2 || par){ B.push().at(-15.5, -13, 0); rough(B, '#f0e8d6'); pillow(B, [[8, 6.4, 2, 0], [9.4, 7.4, 2.4, 1.6], [9, 7, 2.4, 6.6], [6.4, 4, 1.6, 9], [7.6, 5, 1.8, 10.8]]); matte(B, '#c9282c'); B.tube([[-3.4, 0, 9.1], [0, 2.2, 9.1], [3.4, 0, 9.1]], 0.35, 5); front(B, 0, 3.72, 4.4); matte(B, '#d9b25a'); B.disc(2.4, 14); B.pop(); B.pop(); }
    if (cc >= 2 || par) puffs(B, 2, 0, -8, 30, 14, 2.4, '#ffffff', 0.4, 0.9);
    if (cc >= 5 || par){
      for (let i = 0; i < 8; i++){
        B.push().rotZ(i / 8 * TAU).at(21, 0, 0);
        B.part(time => { const k = cycle(time, 2.2, i * 0.37); return { s: 1 - k * 0.7 }; });
        flame(B, 8, 2.4, '#ff7a3c', '#ffd27a', i);
        B.endPart();
        B.pop();
      }
    }
    return B;
  }

  /* ---------------- Pasta Maker ---------------- */
  function pasta(B, c){
    const [a, b, cc] = c.up, par = c.par, G = c.gold || par;
    B.prep(spinner('crank', t => t.fireAnim > 0 ? 21 : 1.5));
    /* the table clamp */
    iron(B, '#5c666b'); B.push().at(-18, -4, 0).rbox(7, 9, 2, 1.4, 0.6).pop(); B.push().at(-18.6, -4, 2).rbox(3.6, 6, 7, 1.2, 0.6).pop(); chrome(B); B.push().at(-21, -4, 0.6).cyl(1, 1, 10, 10).pop(); B.push().at(-21, -4, 10.6).rotZ(0.6).rbox(6, 1.4, 1, 0.6, 0.3).pop();
    /* polished side plates holding a curved hood */
    const prof = roundPoly([[-15, 0.6], [12, 0.6], [12, 5], [8, 7.6], [6.6, 11.4], [-8, 13], [-15, 8]], 2.4);
    enamel(B); prismX(B, prof, 27, 0.6);
    if (G) gold(B); else chrome(B); for (const x of [-14.6, 14.6]){ B.push().at(x, 0, 0); prismX(B, inset(prof, -1.1), 2.8, 0.7); B.pop(); } for (const x of [-16.1, 16.1]) for (const [y, z] of [[-11, 3], [9, 2.8], [-10, 8.4]]){ side(B, x - (x < 0 ? 0.5 : 0), y, z); steel(B, '#8e9aa0'); B.cyl(0.9, 0.8, 0.5, 6); B.pop(); if (G) gold(B); else chrome(B); }
    /* the rollers, turning in their throat, a sheet of dough feeding in from behind */
    B.push().at(0, -0.6, 12.3).rotX(-0.11); matte(B, '#23292c'); B.rbox(25, 11.6, 0.9, 1.4, 0.2); B.pop();
    for (const y of [-3, 1.8]){
      B.push().at(-12, y, 12.7);
      B.part((time, t) => ({ rx: spun(t, 'crank') * (y < 0 ? 1 : -1) }));
      steel(B, '#eef3f5'); B.push().rotY(Math.PI / 2).cyl(2.3, 2.3, 24, 18).pop(); steel(B, '#7f8b90'); for (let i = 0; i < 6; i++) B.push().rotX(i / 6 * TAU).at(12, 0, 2.28).box(23.4, 0.3, 0.12).pop();
      B.endPart();
      B.pop();
    }
    B.color('#f4dc92').shine(0.2).mat('rough'); B.push().at(0, -0.6, 13); prismX(B, [[-12, 3.4], [-7, 5.4], [-2, 4.4], [0.2, 1.4], [-0.6, 0.6], [-2.4, 3.2], [-7, 4.3], [-11.6, 2.5]], 19, 0.2); B.pop();
    /* the crank, turning on the side */
    B.push().at(17, -2, 7);
    B.part((time, t) => ({ rx: spun(t, 'crank') }));
    chrome(B); B.push().rotY(Math.PI / 2).lathe([[3, 0], [3, 1], [2, 2], [0, 2.2]], 18).pop(); B.push().at(1.6, 0, 4).rbox(1.4, 2, 10.4, 0.6, 0.3).pop(); B.push().at(1.6, 0, 0).rbox(1.4, 2.4, 5, 0.6, 0.2).pop();
    side(B, 2.2, 0, 13); steel(B); B.cyl(0.7, 0.7, 2, 8); plastic(B, '#c9282c'); B.push().at(0, 0, 1).lathe([[1.2, 0], [2.1, 1], [1.7, 3.6], [2.2, 6], [1.4, 7.6], [0, 7.8]], 16).pop(); B.pop();
    B.endPart();
    B.pop();
    /* pasta coming out of the front */
    if (b >= 3 || par){
      B.push().at(0, 12, 5);
      B.part(time => ({ rx: Math.sin(time * 3) * 0.05 }));
      B.color('#f4d67e').shine(0.25).mat('rough'); prismX(B, [[-1, 1.4], [1.6, 1], [4, -2], [7, -4], [12, -4.4], [12.4, -3.6], [7.4, -3.1], [5, -1.2], [2.4, 2], [-1, 2.4]], 19, 0.2);
      if (b >= 5 || par){ B.push().at(0, 8.4, -3.2); gloss(B, '#c9363a'); B.rbox(15, 3.4, 0.8, 1.2, 0.3); B.color('#fff6da'); for (let i = 0; i < 5; i++) B.push().at(-5 + i * 2.4, (i % 2) - 0.5, 0.8).sphere(0.7, 7, 4).pop(); B.pop(); }
      B.endPart();
      B.pop();
    } else {
      const n = a >= 5 ? 11 : a >= 3 ? 9 : 7, r = a >= 5 ? 0.9 : 0.7;
      steel(B, '#8e9aa0'); front(B, 0, 11.6, 5.6).rbox(22, 4, 1.2, 1, 0.3).pop();
      for (let i = 0; i < n; i++){
        const x = -9 + i * (18 / (n - 1)), s = i % 2 ? 1 : -1;
        B.push().at(x, 12.4, 6);
        B.part(time => ({ rx: Math.sin(time * 3 + i) * 0.1, rz: Math.sin(time * 2 + i * 1.7) * 0.06 }));
        B.color(a >= 5 ? '#e6bd4c' : i % 3 ? '#f4d67e' : '#e9c661').shine(0.3).mat('rough'); B.tube([[0, 0, 0], [0, 2.4, -0.6], [s * 0.4, 4.4, -3.2], [s * 0.9, 6, -5], [s * 0.4, 8 + (i % 3) * 1.6, -5.4], [-s * 0.8, 9.6 + (i % 3) * 1.6, -5.3]], r, 7);
        B.endPart();
        B.pop();
      }
    }
    if (cc >= 2 || par){
      const n = cc >= 5 || par ? 5 : cc >= 3 ? 4 : 2, col = cc >= 4 || par ? '#e8b445' : '#f2d48a';
      for (let i = 0; i < n; i++){
        B.push().at(17 + (i % 2) * 7.6, 13 + Math.floor(i / 2) * 7.4 - (i === 4 ? 11 : 0), i === 4 ? 1.6 : 0).rotZ(0.2 * i);
        const z = []; for (let k = 0; k < 24; k++){ const q = Math.floor(k / 6), u = (k % 6) / 6 * 7 - 3.5, e = k % 2 ? 3.7 : 3.2; z.push([[u, -e], [e, u], [-u, e], [-e, -u]][q]); }
        B.color(col).shine(0.2).mat('rough'); B.extrude(z, 0.7); B.at(0, 0, 0.5).rbox(4.8, 4.8, 2, 1.8, 1.2);
        B.pop();
      }
    }
    if (a >= 3 && b < 3){ B.push().at(-21, 11, 0); B.color('#f4d67e').shine(0.2).mat('rough'); for (let i = 0; i < 6; i++) B.push().at((i % 2) * 0.6, (i % 3) * 0.5 - 0.5, 0.8 + i * 0.6).torus(4.6 - i * 0.6, 0.75, 20, 6).pop(); B.pop(); }
    return B;
  }

  /* ---------------- Pepper Gatling ---------------- */
  function gatling(B, c){
    const [a, b, cc] = c.up, par = c.par, beam = a >= 4 || par, G = c.gold || par;
    B.prep(spinner('barrel', t => t.fireAnim > 0 ? 30 : 5));
    B.prep(spinner('crank', t => t.fireAnim > 0 ? 14 : 1.5));
    /* spice-jar turrets round it, keeping their own facing */
    if (cc >= 4 || par){
      B.part(still);
      for (let i = 0; i < 4; i++){
        const an = i / 4 * TAU + Math.PI / 4;
        B.push().at(Math.cos(an) * 19, Math.sin(an) * 19, 0);
        B.part(time => ({ rz: an + Math.sin(time * 2 + i) * 0.6 }));
        B.color(['#c9363a', '#6fa83e', '#e8b52a', '#7b4b2a'][i]).shine(0.2).mat('rough'); B.cyl(3.6, 3.6, 5.6, 18); B.color('#e6f4f8', 0.35).shine(1).mat('gloss'); B.lathe([[4.2, 0], [4.4, 0.8], [4.4, 6], [3.6, 7.2]], 20);
        B.push().at(0, 0, 6.8); if (cc >= 5 || par) gold(B); else chrome(B); B.cyl(4.2, 3.8, 1.8, 20); matte(B, '#2a2f33'); for (let k = 0; k < 5; k++) B.push().at(Math.cos(k * 1.26) * 1.8, Math.sin(k * 1.26) * 1.8, 1.82).disc(0.4, 6).pop(); B.pop();
        side(B, 3.4, 0, 4.2); steel(B, '#5c666b'); B.cyl(1.5, 1.2, 6.4, 12); B.push().at(0, 0, 5.4).cyl(1.8, 1.8, 1.2, 12).pop(); B.pop();
        B.endPart();
        B.pop();
      }
      B.endPart();
    }
    if (b >= 3 || par){
      for (const sd of [-1, 1]){
        B.push().at(1, sd * 16, 2); steel(B, '#5c666b'); B.push().at(-2, -sd * 3.4, 2).box(6, 5, 2).pop(); for (let i = 0; i < 6; i++){ gloss(B, i % 2 ? '#ffffff' : b >= 5 || par ? '#f2c14e' : '#e2383f'); B.push().at(0, -3.9 + i * 1.56, 0).rbox(17, 1.62, 7, 0.4, 0.4).pop(); }
        for (let k = 0; k < 4; k++){ B.push().at(8.8, -2 + (k % 2) * 4, 2 + Math.floor(k / 2) * 3.2); rough(B, '#fff3cf'); B.sphere(1.7, 9, 6); B.push().at(0.8, 0.6, 0.6).sphere(1, 7, 4).pop(); B.pop(); }
        B.pop();
      }
      if (b >= 5 || par){ B.push().at(-14, 0, 0); rough(B, '#c99a5c'); pillow(B, [[11, 9, 3, 0], [13, 11, 4, 2], [12, 10, 4, 7], [8, 6, 3, 10]]); for (let i = 0; i < 7; i++){ rough(B, '#fff1c6'); B.push().at(Math.cos(i * 2.4) * 2, Math.sin(i * 2.4) * 2, 10.6 + (i % 2)).sphere(1.7, 8, 5).pop(); } B.pop(); }
    }
    /* the barrels: six in a cluster, held by collars, spinning */
    const len = beam ? 27 : a >= 3 ? 24 : 21, bz = 8.4;
    B.push().at(6, 0, bz);
    B.part((time, t) => ({ rx: spun(t, 'barrel') }));
    const nb = a >= 1 || par ? 6 : 4;
    for (let i = 0; i < nb; i++){
      const q = i / nb * TAU;
      B.push().at(0, Math.cos(q) * 4.2, Math.sin(q) * 4.2).rotY(Math.PI / 2);
      if (beam) lit(B, '#ff7a4d', 0.35); else steel(B, '#c3ccd1');
      B.cyl(1.6, 1.6, len - 5, 12); matte(B, '#120f0e'); B.push().at(0, 0, len - 4.96).disc(1, 10).pop();
      B.pop();
    }
    steel(B, '#7f8b90'); B.push().rotY(Math.PI / 2).cyl(1.4, 1.4, len - 7, 10).pop();
    if (beam) steel(B, '#8a2e1c'); else if (G) gold(B); else brass(B); for (const x of [len - 11, len - 7.4]) side(B, x, 0, 0).lathe([[4.4, 0], [6.4, 0.3], [6.4, 1.7], [4.4, 2]], 24).pop();
    side(B, -1, 0, 0); steel(B, '#5c666b'); B.cyl(6.2, 6.2, 4, 24); for (let i = 0; i < 6; i++){ const q = i / 6 * TAU; B.push().at(Math.cos(q) * 5, Math.sin(q) * 5, 4).cyl(0.7, 0.6, 0.5, 6).pop(); } B.pop();
    B.endPart();
    if (cc >= 3 && !beam){ side(B, len - 6, 0, 0); if (G) gold(B); else brass(B); B.lathe([[6.4, 0], [7, 2], [10, 6, 1], [9.2, 6, 1], [6, 1.6]], 26, { caps: false }); B.pop(); }
    if (a >= 2 || par){
      B.push().at(len - 3.6, 0, 0);
      B.part(time => ({ s: beam ? 1 + 0.16 * Math.sin(time * 9) : 1 }));
      B.color(a >= 5 || par ? '#ff3c14' : '#ff6e32', 0.5).glow(0.85); B.sphere(beam ? 5.8 : 3.4, 16, 10);
      if (beam){ lit(B, '#ffe2a0', 1); B.sphere(2.4, 12, 7); }
      B.endPart();
      B.pop();
    }
    B.pop();
    /* the mill: a turned pepper grinder of dark wood on an iron turntable */
    iron(B); B.cyl(13, 12.4, 2, 34); steel(B, '#8e9aa0'); for (let i = 0; i < 8; i++){ const q = i / 8 * TAU + 0.2; B.push().at(Math.cos(q) * 11.6, Math.sin(q) * 11.6, 2).cyl(0.8, 0.7, 0.5, 6).pop(); }
    B.body().shine(0.4).mat('wood'); B.lathe([[11, 1.8], [12, 3], [12.4, 6], [11, 9.6], [9.8, 11.4], [10.8, 12.6], [11, 14], [9.4, 15.6], [7, 16.4]], 36, { caps: true });
    if (G) gold(B); else brass(B); B.push().at(0, 0, 10.9).torus(10.1, 0.6, 34, 6).pop(); B.push().at(0, 0, 3).torus(12, 0.5, 36, 5).pop();
    /* a cheek plate on each side holds the barrels */
    steel(B, '#8e9aa0'); for (const y of [-1, 1]) B.push().at(9, y * 7, 0).push().at(0, 0, 3).rbox(8, 1.8, 9, 1.4, 0.6).pop().pop();
    /* a hopper of peppercorns and its crank */
    B.push().at(-1, 0, 16.2); if (G) gold(B); else steel(B); B.lathe([[4.2, 0], [5.6, 2.4], [5.8, 2.8, 1], [5, 2.8, 1], [4, 1]], 24, { caps: false }); for (let i = 0; i < 12; i++){ const q = i * 2.4, r = Math.sqrt(i / 12) * 4; matte(B, i % 3 ? '#2a1c16' : '#5a2a1c'); B.push().at(Math.cos(q) * r, Math.sin(q) * r, 1.9).sphere(0.95, 7, 4).pop(); }
    B.at(0, 0, 3.4);
    B.part((time, t) => ({ rz: spun(t, 'crank') }));
    chrome(B); B.cyl(1.2, 1, 1.6, 12); B.push().at(4, 0, 0.6).rbox(9.6, 2, 1, 0.9, 0.3).pop(); wood(B, a >= 2 || par ? '#d9481f' : '#c9282c'); B.push().at(8, 0, 1.4).lathe([[1, 0], [1.9, 1.4], [1.5, 3.2], [2, 4.8], [0, 5.8]], 14).pop();
    B.endPart();
    B.pop();
    return B;
  }

  /* ---------------- Espresso Machine ---------------- */
  function espresso(B, c){
    const [a, b, cc] = c.up, par = c.par, G = c.gold || par, met = () => (G ? gold(B) : chrome(B));
    footpads(B, 17, 12, 2.6);
    /* a cafe machine: an open brewing bay under a barrel-topped boiler, between two winged side panels */
    steel(B, '#aab6bb'); B.push().at(0, 1, 1.4).rbox(38, 32, 3.4, 3, 0.6).pop();
    matte(B, '#23292c'); B.push().at(0, -9, 4.6).rbox(37, 12, 11, 2, 0.4).pop();
    B.push().at(0, 10, 4.8); steel(B, '#5c666b'); B.rbox(32, 11.6, 0.8, 1.4, 0.2); matte(B, '#15191b'); B.at(0, 0, 0.82); for (let i = 0; i < 11; i++) B.flat(rect(-14.4 + i * 2.7, -4.6, 1.2, 9.2)); B.pop();
    const cap = roundPoly([[-15.5, 13.4], [12.6, 13.4], [14.6, 15.4], [14, 19], [9, 21.6], [-13, 21.6], [-15.5, 19]], 2.6);
    enamel(B); prismX(B, cap, 37, 1);
    const wing = roundPoly([[-16.4, 1.6], [13, 1.6], [15.4, 3.4], [12.6, 8], [15.6, 14.6], [15, 19.6], [9.6, 22.6], [-14, 22.6], [-16.4, 20]], 2.6);
    for (const x of [-19.4, 19.4]){ B.push().at(x, 0, 0); enamel(B, 0.94); prismX(B, wing, 2.8, 0.9); met(); prismX(B, inset(wing, 2), 3.1, 0.2); enamel(B); prismX(B, inset(wing, 2.8), 3.3, 0.2); B.pop(); }
    front(B, 0, 14, 17); met(); B.rbox(15, 3.6, 0.7, 1.7, 0.3); matte(B, '#6b1f1a'); B.push().at(0, 0, 0.72).flat(roundPoly(rect(-6.2, -0.9, 12.4, 1.8), 0.9)).pop(); B.pop();
    /* the cup rail on top, cups warming */
    B.push().at(0, -2.4, 21.5); steel(B, '#8e9aa0'); for (let i = 0; i < 8; i++) B.push().at(-13 + i * 3.7, 0, 0).box(0.8, 17, 0.4).pop(); met(); trim(B, 31, 18.4, 3, 3.2, 0.5); for (const [x, y] of [[-15, -8], [15, -8], [15, 8], [-15, 8]]) B.push().at(x, y, 0).cyl(0.5, 0.5, 3.2, 8).pop(); B.pop();
    const cup = (x, y, z, q) => { B.push().at(x, y, z).rotZ(q); gloss(B, '#ffffff'); B.lathe([[1.9, 0], [3, 0.8], [3.5, 3.6], [3.7, 4, 1], [3.1, 4, 1], [2.8, 1.6]], 18, { caps: false }); B.push().at(3.5, 0, 2.3).rotX(Math.PI / 2).torus(1.3, 0.42, 12, 5).pop(); matte(B, '#5a2f16'); B.push().at(0, 0, 3.2).disc(3, 16).pop(); B.color('#d9a066'); B.push().at(0, 0, 3.24).annulus(1.4, 2.6, 14).pop(); B.pop(); };
    cup(-9, -5, 21.9, 0.4); cup(-1.6, -6.4, 21.9, 1.2); cup(6, -4.6, 21.9, 0.2); if (a >= 3 || par) cup(-5.2, 1.6, 21.9, 2);
    /* two group heads with their portafilters, coffee running into a cup */
    for (const x of [-8.6, 8.6]){
      B.push().at(x, 12, 0); met(); B.push().at(0, 0, 11).lathe([[2.4, 0], [4, 0.4], [4, 2], [3.2, 3.2]], 22).pop(); steel(B, '#8e9aa0'); B.push().at(0, 0, 9.4).cyl(3.1, 3.4, 1.6, 20).pop(); B.push().at(0, 0, 8.4).cyl(0.8, 1.2, 1.2, 10).pop();
      B.push().at(0, 2.8, 10.2).rotX(-Math.PI / 2 + 0.18); met(); B.cyl(0.9, 0.9, 2.4, 10); wood(B, '#4a2818'); B.push().at(0, 0, 2).lathe([[1.1, 0], [1.9, 1.4], [1.5, 5], [1.9, 7.6], [0, 8.6]], 14).pop(); B.pop();
      B.part(null, time => Math.sin(time * 1.3 + x) > -0.5); matte(B, '#5a2f16'); for (const d of [-0.6, 0.6]) B.push().at(d, 0, 6).cyl(0.22, 0.22, 2.6, 5).pop(); B.endPart();
      B.pop(); B.push().scale(1); cup(x, 12.4, 5.6, 0.9); B.pop();
    }
    /* the pressure gauge, its needle trembling */
    front(B, 0, 14.7, 11.4); B.at(0, -0.6, -1.6); met(); B.cyl(3.7, 3.7, 2, 22); B.torus(3.6, 0.5, 22, 6); matte(B, '#fffdf4'); B.push().at(0, 0, 2.02).disc(3.2, 20).pop(); B.color('#e2383f'); B.push().at(0, 0, 2.05).annulus(2.3, 2.9, 5).pop(); matte(B, '#fffdf4'); B.push().at(0, 0, 2.07).disc(2.3, 16).pop();
    B.push().at(0, 0, 2.15); B.part(time => ({ rz: -Math.PI / 2 + Math.sin(time * 2) * 1.1 })); matte(B, '#c9282c'); B.flat([[-0.6, -0.35], [2.8, 0], [-0.6, 0.35]]); B.endPart(); B.pop(); B.pop();
    if (b >= 1 || par){ B.push().at(26, 9.5, 0); if (b >= 4 || par) gold(B); else chrome(B); B.lathe([[3.8, 0], [4.6, 1], [4.4, 4.6], [3.2, 7.6], [3.9, 9.8, 1], [3.4, 9.8, 1], [2.8, 7.6]], 22, { caps: false }); B.disc(3.8, 16); B.push().at(-0.4, 0, 9.4).rotZ(Math.PI / 2).flat([[3, -1.4], [5.2, 0], [3, 1.4]]).pop(); B.tube([[-3.2, 0, 8.6], [-6.4, 0, 8], [-6.2, 0, 3.4], [-4.2, 0, 2.2]], 0.55, 7); gloss(B, '#ffffff'); B.push().at(0, 0, 8.6).disc(3.3, 16).pop(); B.push().at(0.4, 0, 8.6).scale(1, 1, 0.5).dome(1.9, 12, 4).pop(); B.pop(); }
    if (cc >= 1 || par){ copper(B); B.tube([[-20.4, -8, 9], [-25, -8, 9], [-26.6, -8, 11], [-26.6, -8, 23], [-25, -8, 25.6], [-21, -8, 25.6]], 1.4, 12); for (const z of [13, 20]) B.push().at(-26.6, -8, z).torus(1.5, 0.45, 14, 5).pop(); B.push().at(-26.6, -8, 26).cyl(1, 1, 1.6, 8).pop(); plastic(B, '#c9282c'); B.push().at(-26.6, -8, 27.4).torus(2.2, 0.5, 14, 5).pop(); }
    if (a >= 1 || par){ B.push().at(12, 1.4, 21.4); B.color('#e6f4f8', 0.3).shine(1).mat('gloss'); B.lathe([[2.4, 0], [4.8, 4.4], [5, 7]], 20); const n = Math.min(a || 5, 5) * 3 + 3; for (let i = 0; i < n; i++){ matte(B, i % 2 ? '#4a2512' : '#6a3a1c').shine(0.4); const q = i * 2.4, r = Math.sqrt(i / n) * 3.4; B.push().at(Math.cos(q) * r, Math.sin(q) * r, 1.4 + (i / n) * 3.6).rotZ(q).scale(1.4, 1, 0.8).sphere(0.95, 7, 5).pop(); } plastic(B, '#1f2326'); B.push().at(0, 0, 7).cyl(5.1, 4.8, 0.9, 20).pop(); B.pop(); }
    puffs(B, 3, 0, -4, 25, 17, 2.7, '#ffffff', 0.4, 0.75);
    return B;
  }

  /* ---------------- Bread Machine ---------------- */
  function bread(B, c){
    const [a, b, cc] = c.up, par = c.par, G = c.gold || par, met = () => (G ? gold(B) : chrome(B));
    footpads(B, 13, 12, 2.6);
    enamel(B); pillow(B, [[35, 33, 11, 1.3], [38, 36, 12, 3], [38, 36, 12, 10], [36, 34, 12, 14], [31, 29, 11, 16.2]]);
    met(); trim(B, 38.2, 36.2, 12, 4, 0.55);
    /* a domed window in the lid; the loaf rises and falls under it */
    B.push().at(0, -3.4, 15.8); met(); trim(B, 26.4, 19.4, 7, 0.6, 0.9); matte(B, '#241a14'); B.push().at(0, 0, 0.5).flat(rrPts(26, 19, 7, 0, 5)).pop();
    lit(B, '#ff9a4a', 0.35); B.push().at(0, 0, 0.54).annulus(8.4, 9, 26).pop();
    B.push().at(0, 0, 0.4);
    B.part(time => ({ sz: 1 + 0.05 * Math.sin(time * 1.4) }));
    const crust = a >= 5 || par ? '#f0b83c' : '#c17a34';
    rough(B, crust); for (const [x, s] of [[-6, 0.92], [0, 1.05], [6, 0.92]]) B.push().at(x, 0, 0).scale(1, 1.42 * s, s).dome(4.9, 18, 7).pop();
    B.color(a >= 5 || par ? '#fff0b0' : '#f0cf94').shine(0.1).mat('rough'); for (const x of [-6, 0, 6]) B.push().at(x, 0, 4.6).rotZ(0.5).scale(0.45, 1.9, 0.5).sphere(1.9, 10, 6).pop();
    B.endPart(); B.pop();
    B.color('#fff4e0', 0.15).shine(1).mat('gloss'); pillow(B, [[25.6, 18.6, 7, 0.8], [25, 18, 7, 4], [20, 13.4, 6, 6.6], [12, 6, 3, 7.4]]);
    plastic(B, '#1f2326'); B.push().at(0, 10.8, 0.6).rbox(8, 2, 1.8, 0.9, 0.6).pop();
    B.pop();
    /* the panel on the sloping front: a clock and three keys */
    B.push().at(0, 16.2, 13.4).rotX(-0.95); plastic(B, '#20262a'); B.rbox(23, 5.6, 0.6, 2, 0.2); B.at(0, 0, 0.62); lit(B, '#ffb46a', 0.8); B.push().at(-6.6, 0, 0).flat(roundPoly(rect(-3.6, -1.7, 7.2, 3.4), 0.7)).pop(); matte(B, '#4a2210'); for (const x of [-8.6, -6.8, -4.6]) B.push().at(x, 0, 0.03).flat(rect(-0.35, -1, 0.7, 2)).pop(); ['#7ee07a', '#dfe6e9', '#ff5a4e'].forEach((col, i) => { B.push().at(1.6 + i * 3.8, 0, 0); if (i) plastic(B, col); else lit(B, col, 0.5); B.cyl(1.4, 1.2, 0.7, 14); B.pop(); }); B.pop();
    front(B, 0, 18, 6.8); met(); B.rbox(15, 4.4, 0.6, 1.8, 0.2); matte(B, '#6a3a1c'); B.push().at(0, 0, 0.62); for (let i = -2; i <= 2; i++) B.push().at(i * 2.4, 0, 0).rotZ(0.5).scale(0.5, 1, 1).disc(1.3, 10).pop(); B.pop(); B.pop();
    if (b >= 1 || par){
      B.push().at(26, -2, 0); rough(B, '#efe5d0'); pillow(B, [[9.6, 14, 3, 0], [11.6, 16.4, 4, 2], [11, 15.6, 4, 9], [7, 9, 2.6, 12], [8.6, 11, 3, 14]]); matte(B, '#b8703a'); trim(B, 7.4, 9.4, 2.6, 12, 0.5); front(B, 0, 8.1, 5.6); B.color('#c98a45'); B.disc(3, 16); B.color('#efe5d0'); B.at(0, 0, 0.03).push().scale(0.5, 1, 1).disc(2, 12).pop(); B.pop(); B.pop();
      if (b >= 3 || par){ B.push().at(26, -14.6, 6.6).rotX(Math.PI / 2); B.part(time => ({ rz: time * 0.6 })); gold(B); B.push().at(0, 0, -0.8).lathe([[0, 0], [6, 0], [6.6, 0.4], [6.6, 1.2], [6, 1.6], [5.2, 1.2], [0, 1.2]], 30).pop(); B.push().at(0, 0, 0.3).extrude(starPoly(3.4, 1.6, 5), 0.6).pop(); B.endPart(); B.pop(); }
    }
    if (cc >= 3 || par){
      wood(B, '#7a4e2a'); for (const x of [-19, 19]) B.push().at(x, -23, 0).cyl(1, 1, 22, 10).pop();
      for (let i = 0; i < 7; i++){ B.push().at(-17.4 + i * 5.8, -20.5, 21.4).rotX(-0.38); gloss(B, i % 2 ? '#ffffff' : '#2a9d8f'); B.box(5.8, 11, 0.8); B.push().at(0, 5.5, 0).cyl(2.9, 2.9, 0.8, 14).pop(); B.pop(); }
    }
    if (cc === 2){ B.push().at(-25, 12, 0); wood(B, '#5a3a22'); B.cyl(4.4, 4, 1.2, 20); B.at(0, 0, 1.2); brass(B); B.lathe([[3.6, 0], [3.8, 0.8], [3, 3], [1.6, 4.2], [0, 4.4]], 20); B.push().at(0, 0, 4.6).sphere(0.9, 10, 6).pop(); B.pop(); }
    puffs(B, 2, -4, -4, 24, 13, 2.4, '#ffffff', 0.35, 0.65);
    return B;
  }

  /* ---------------- Gravy Boat (on the water) ---------------- */
  /* the gravy boat's outline in plan, spout to the front (+x) */
  function hullPts(L, Wd, sx, sy){
    sx = sx || 1; sy = sy || 1;
    const q = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
    const cb = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
    const pts = [];
    for (let i = 0; i < 8; i++){ const t = i / 8; pts.push([q(L, L * 0.55, L * 0.05, t), q(0, -Wd * 0.7, -Wd, t)]); }
    for (let i = 0; i < 10; i++){ const t = i / 10; pts.push([cb(L * 0.05, -L * 0.5, -L * 0.92, -L * 0.92, t), cb(-Wd, -Wd * 1.1, -Wd * 0.88, 0, t)]); }
    for (let i = 0; i < 10; i++){ const t = i / 10; pts.push([cb(-L * 0.92, -L * 0.92, -L * 0.5, L * 0.05, t), cb(0, Wd * 0.88, Wd * 1.1, Wd, t)]); }
    for (let i = 0; i < 8; i++){ const t = i / 8; pts.push([q(L * 0.05, L * 0.55, L, t), q(Wd, Wd * 0.7, 0, t)]); }
    return pts.map(([x, y]) => [x * sx, y * sy]);
  }
  /* a flag on a pole, waving */
  function flag3d(B, x, y, z0, h, col, emblem){
    B.push().at(x, y, z0); matte(B, '#5a3a1e'); B.cyl(0.6, 0.5, h, 8); B.at(0, 0, h).sphere(0.9, 8, 5); B.pop();
    B.push().at(x, y, z0 + h - 0.6);
    B.part(time => ({ rz: Math.sin(time * 5 + x) * 0.25 }));
    B.push().rotX(Math.PI / 2); matte(B, col); B.at(0, 0, -0.25).extrude([[0, 0], [-11, 0.6], [-9, -2.6], [-12, -6], [0, -5]], 0.5); B.pop();
    if (emblem === 'bones'){ B.push().at(-5.5, 0.3, -2.4).rotX(Math.PI / 2); matte(B, '#f4efe6'); B.at(0, 0, 0.01); B.flat(rect(-2.6, -0.35, 5.2, 0.7)); B.push().rotZ(0.9).flat(rect(-2.6, -0.35, 5.2, 0.7)).pop(); B.push().rotZ(-0.9).flat(rect(-2.6, -0.35, 5.2, 0.7)).pop(); B.pop(); }
    else if (emblem === 'coin'){ B.push().at(-5.5, 0.3, -2.4).rotX(Math.PI / 2); lit(B, '#ffd166', 0.3); B.at(0, 0, 0.01); B.disc(1.8, 12); B.pop(); }
    B.endPart();
    B.pop();
    return B;
  }
  function boat(B, c){
    const [a, b, cc] = c.up, par = c.par;
    const isGold = par || a >= 5 || cc >= 5, L = 24, Wd = 12.5, H = 8;
    const trimC = () => { if (isGold) gold(B); else B.color(b >= 4 ? '#2e3437' : '#3f78c0').shine(0.6).mat('gloss'); };
    /* the handle: a curling scroll at the stern */
    enamel(B); B.tube([[-19, 0, 7.4], [-24, 0, 10.4], [-28, 0, 9], [-28.4, 0, 5], [-25, 0, 2.6], [-20, 0, 2.6]], [1.8, 1.7, 1.6, 1.5, 1.5, 1.6], 12); B.push().at(-29, 0, 9.6).sphere(1.9, 12, 7).pop();
    /* the hull, porcelain, swelling to a rolled rim with a rising spout */
    enamel(B);
    B.loft([[hullPts(L, Wd, 0.6, 0.5), 0], [hullPts(L, Wd, 0.8, 0.78), 1.6], [hullPts(L, Wd, 0.93, 0.95), 4], [hullPts(L, Wd, 0.98, 0.96), 6.4], [hullPts(L, Wd, 1.03, 1.02), H]]);
    trimC(); B.push().at(0, 0, H).hoop(hullPts(L * 1.03, Wd * 1.02).map(p => [p[0], p[1], 0]), 0.75, 7).pop(); B.push().at(0, 0, 3.4).hoop(hullPts(L * 0.92, Wd * 0.93).map(p => [p[0], p[1], 0]), 0.35, 5).pop();
    if (a < 4 && !par) for (let i = -2; i <= 2; i++){ B.color(isGold ? '#f2c14e' : '#3f78c0').shine(0.5); front(B, -4 + i * 5, 11.6 - Math.abs(i) * 0.5, 5.4).rotX(0.25).disc(1, 12).pop(); }
    /* the gravy, or a flight deck */
    B.push().at(-1, 0, H + 0.06);
    if (a >= 4 || par){
      B.color('#59666c').shine(0.1).mat('rough'); B.flat(hullPts(L, Wd, 0.88, 0.84));
      B.at(0, 0, 0.03); matte(B, '#ffffff'); for (let x = -14; x < 14; x += 5) B.flat(rect(x, -0.45, 3, 0.9)); lit(B, '#ffd166', 0.6); for (const y of [-5.6, 5.6]) for (let x = -12; x <= 9; x += 3.5) B.push().at(x, y, 0.1).scale(1, 1, 0.5).dome(0.6, 8, 3).pop();
    } else {
      B.color('#7a4a20').shine(1).mat('gloss'); B.flat(hullPts(L, Wd, 0.9, 0.86)); B.color('#a86f38').shine(0.8); B.push().at(-3, 0, 0.05); B.annulus(3, 3.5, 24); B.push().at(6, 1, 0).annulus(2, 2.4, 20).pop(); B.pop();
      B.color('#c99a5c'); for (let i = 0; i < 6; i++) B.push().at(-12 + i * 4.4, Math.sin(i * 2.2) * 4, 0.1).sphere(0.5, 6, 4).pop();
    }
    B.pop();
    if ((b >= 1 && b < 3) || (b >= 3 && a < 3 && cc < 3)){
      B.color('#5a8a34').shine(0.3); B.push().at(-9.6, -6, H + 3).rotZ(0.4).scale(1.6, 1, 0.3).sphere(2.2, 9, 5).pop();
      B.color(b >= 2 ? '#a02c50' : '#7a3fa0').shine(1).mat('gloss');
      for (const [x, y, z] of [[-10, -6.2, 1.2], [-7, -7, 1.2], [-8.6, -4, 1.2], [-5.6, -4.4, 1.2], [-8, -5.6, 3.4], [-6, -6, 3.2]]) B.push().at(x, y, H + z).sphere(1.9, 12, 7).pop();
      if (b >= 2){ B.push().at(-7.6, -5.6, H + 0.8); B.part(time => ({ s: 1 + 0.08 * Math.sin(time * 7) })); lit(B, '#ff8c3c', 0.7); B.torus(5, 0.45, 20, 5); B.endPart(); B.pop(); }
    }
    if (cc >= 3 || par){
      for (const [x, y, z] of [[-12.4, 4.4, 0], [-6.6, 5.6, 0], [-9.8, 4.8, 4.9]]){ B.push().at(x, y, H + z).rotZ(z ? 0.4 : 0); wood(B, '#b98a50'); B.rbox(5.2, 5.2, 4.7, 0.4, 0.2); wood(B, '#7a5530'); for (const s of [-1, 1]) B.push().at(s * 2.1, 0, 0).box(0.9, 5.5, 4.95).pop(); B.pop(); }
      if (cc >= 4 || par) for (let i = 0; i < 8; i++){ B.push().at(-9 + (i % 3) * 2 - 1, -5 + (i % 2) * 2.4, H + Math.floor(i / 3) * 0.8).rotZ(i); gold(B); B.cyl(1.9, 1.9, 0.75, 14); B.pop(); }
    }
    /* a crow's nest on its mast, with rigging */
    if (cc >= 2 || par){ B.push().at(-1, 0, H); wood(B, '#8a5a2c'); B.cyl(1, 0.7, 17, 10); matte(B, '#d9c39a'); for (const [x, y] of [[-10, 8], [-10, -8], [12, 0]]) B.tube([[0, 0, 13], [x, y, 0.4]], 0.18, 4); wood(B, '#a86c38'); B.push().at(0, 0, 11).lathe([[2.6, 0], [4, 0.6], [4.4, 3.6, 1], [3.7, 3.6, 1], [3.4, 1]], 16, { caps: false }).pop(); brass(B); for (const z of [12, 14.2]) B.push().at(0, 0, z).torus(4.2, 0.3, 18, 4).pop(); B.pop(); }
    /* a meatball cannon on a carriage */
    if (b >= 3 || par){
      B.push().at(1, 7.6, H); wood(B, '#7a4e2a'); for (const y of [-2.4, 2.4]) B.push().at(-1, y, 0).rbox(7, 1.4, 4, 0.8, 0.4).pop();
      B.push().at(-4, 0, 3.8).rotY(Math.PI / 2 - 0.1); if (b >= 5 || par) gold(B); else iron(B, '#3a4246').shine(0.7); B.lathe([[0, -1.6], [1.4, -1], [2.8, 0.6], [2.8, 4], [2.2, 5], [2, 13], [2.8, 14], [2.8, 15.6, 1], [1.6, 15.6]], 20); brass(B); for (const z of [4.4, 9]) B.push().at(0, 0, z).torus(2.5, 0.35, 18, 4).pop(); B.pop();
      B.push().at(12.4, 0, 5); B.part(null, ready); rough(B, '#8a4a2a'); B.sphere(2.3, 12, 7); B.endPart(); B.pop();
      B.pop();
    }
    if (a >= 3 || par){
      const tx = a >= 4 || par ? 12 : 7;
      B.push().at(tx, 0, H - 0.2);
      steel(B, '#5c666b'); B.cyl(5.4, 5, 1, 22); if (isGold) gold(B); else steel(B, '#a4b0b6'); pillow(B, [[9, 8, 2.6, 0.8], [9, 8, 2.8, 2.6], [6, 5.6, 2, 4.6]]);
      for (const y of a >= 4 || par ? [-1.7, 1.7] : [0]){ side(B, 3.4, y, 2.7); steel(B, '#6b777c'); B.cyl(1.1, 0.9, 11, 12); B.push().at(0, 0, 10).cyl(1.4, 1.4, 1.6, 12).pop(); B.pop(); }
      B.pop();
    }
    if (b >= 4 || par) flag3d(B, -16, 0, H, 15, b >= 5 || par ? '#c9282c' : '#1d2124', 'bones');
    else if (a >= 5) flag3d(B, -16, 0, H, 15, '#ffd166', null);
    else if (cc >= 4) flag3d(B, -16, 0, H, 15, '#2a9d8f', 'coin');
    if (par){ B.push().at(0, 0, H + 0.6); gold(B); B.hoop(hullPts(L + 3, Wd + 3).map(p => [p[0], p[1], 0]), 0.7, 6); B.pop(); }
    return B;
  }

  /* ---------------- Sub Sandwich (on the water) ---------------- */
  function sub(B, c){
    const [a, b, cc] = c.up, par = c.par;
    B.prep(spinner('prop', 14));
    /* the propeller, in a ring, with tail fins */
    B.push().at(-25, 0, 6.4);
    B.part((time, t) => ({ rx: spun(t, 'prop') }));
    brass(B); for (let i = 0; i < 4; i++){ B.push().rotX(i * Math.PI / 2).at(0, 0, 2.8).rotZ(0.6).scale(0.25, 1, 1.5).sphere(2, 12, 7).pop(); } B.push().rotY(-Math.PI / 2).at(0, 0, -1.4).lathe([[1.4, 0], [1.4, 2], [0, 3.8]], 12).pop();
    B.endPart();
    steel(B, '#8e9aa0'); B.push().at(0.4, 0, 0).rotY(Math.PI / 2).torus(5.6, 0.55, 26, 6).pop(); for (let i = 0; i < 4; i++) B.push().at(1.4, 0, 0).rotX(i * Math.PI / 2 + 0.78).at(0, 0, 2).box(1.6, 0.5, 3.8).pop();
    B.pop();
    /* the roll: a crusty bottom, everything spilling out, a scored top */
    B.body(0.9).shine(0.12).mat('rough');
    B.push().at(-22, 0, 4.4).rotY(Math.PI / 2).scale(0.5, 1, 1).lathe([[0, 0], [5.4, 0.8], [8.4, 3.4], [9.6, 8], [9.8, 22], [9.6, 36], [8.4, 40.6], [5.4, 43.2], [0, 44]], 24, { caps: false }).pop();
    const wav = (rx, ry, n, amp) => { const p = []; for (let i = 0; i < n; i++){ const q = i / n * TAU, r = 1 + (i % 2 ? amp : -amp); p.push([Math.cos(q) * rx * r, Math.sin(q) * ry * r]); } return p; };
    gloss(B, '#d9705a'); B.push().at(0, 0, 3.6).extrude(wav(23, 10.8, 40, 0.02), 0.9).pop();
    B.color('#74b63e').shine(0.35).mat('rough'); B.push().at(0, 0, 4.5).extrude(wav(23.6, 11.6, 52, 0.055), 0.8).pop(); B.color('#8fd05a').mat('rough'); B.push().at(0, 0, 5.1).rotZ(0.06).extrude(wav(22.8, 11, 48, 0.06), 0.6).pop();
    gloss(B, '#f7c63c'); for (const [x, sd] of [[-10, -1], [5, 1], [13, -1], [-15, 1], [-2, 1]]) B.push().at(x, sd * 8.6, 5.9).rotX(-sd * 0.35).extrude([[-3.6, 0], [3.6, 0], [0, sd * 5]], 0.6).pop();
    if (b >= 2 || par) for (const [x, sd] of [[-6, 1], [9, 1], [2, -1], [-13, -1]]){ gloss(B, '#d9362a'); B.push().at(x, sd * 9.4, 5.2).cyl(3, 3, 1, 18).pop(); B.color('#ff8a70'); B.push().at(x, sd * 9.4, 6.22).annulus(1, 2.2, 14).pop(); }
    B.body().shine(0.28).mat('rough');
    B.push().at(-22, 0, 6.2).rotY(Math.PI / 2).scale(0.78, 1, 1).lathe([[0, 0], [5, 0.8], [7.8, 3], [9, 7], [9.3, 14], [9.3, 30], [9, 37], [7.8, 41], [5, 43.2], [0, 44]], 26, { caps: false }).pop();
    B.body(1.28).shine(0.1).mat('rough'); for (const x of [-15, -8.4, 9.4, 15.6]) B.push().at(x, 0, 12.7).rotZ(0.7).scale(0.55, 2.1, 0.35).sphere(2.4, 12, 6).pop();
    matte(B, '#fff3d2'); for (let i = 0; i < 16; i++){ const x = -18 + (i * 8.7) % 37, y = Math.sin(i * 2.6) * 5.6; B.push().at(x, y, 6.2 + Math.sqrt(1 - (y / 9.3) ** 2) * 7.25).rotZ(i).scale(1.35, 0.7, 0.4).sphere(0.9, 7, 4).pop(); }
    if (cc >= 1 || par){
      const n = cc >= 3 || par ? 3 : 2;
      for (let i = 0; i < n; i++){ const y = n === 3 ? (i - 1) * 4.8 : (i ? 3.4 : -3.4); side(B, 17, y, 6.6); if (cc >= 4 || par) steel(B, '#a4b0b6'); else gloss(B, '#6f9f34'); B.lathe([[1.9, 0], [2, 3], [1.7, 9], [1.9, 9.6, 1], [1.2, 9.6]], 14); matte(B, '#14180e'); B.push().at(0, 0, 9.62).disc(1.1, 10).pop(); B.pop(); }
    }
    if (b >= 3 || par){
      const n = b >= 5 || par ? 3 : b >= 4 ? 2 : 1;
      for (let i = 0; i < n; i++){ B.push().at(-16 + i * 5.6, -2.6, 12.2).rotX(0.2); gloss(B, '#f2c230'); B.cyl(2.7, 2.7, 1.6, 18); steel(B, '#5c666b'); B.push().at(0, 0, 1.6).torus(2.3, 0.35, 18, 4).pop(); gloss(B, '#c9282c'); B.push().at(0, 0, 1.4).lathe([[1.6, 0], [1.4, 1.6], [0, 3.4]], 14).pop(); B.pop(); }
    }
    if (a >= 4 || par){ B.push().at(-9, 4, 12); steel(B, '#8e9aa0'); B.cyl(3.4, 3.2, 1, 18); B.part(time => ({ s: 1 + 0.08 * Math.sin(time * 8) })); lit(B, a >= 5 || par ? '#e8ff9a' : '#9be15d', 0.85); B.push().at(0, 0, 0.8).dome(2.7, 16, 6).pop(); B.endPart(); B.pop(); }
    /* the conning tower: a stuffed olive with portholes and a toothpick periscope */
    B.push().at(3, 0, 13);
    brass(B); B.push().at(0, 0, 0).cyl(4.6, 4.2, 1.2, 20).pop();
    B.color('#6a8a26').shine(1).mat('gloss'); B.push().at(0, 0, 3.2).scale(1.1, 0.9, 0.86).sphere(5, 20, 11).pop();
    side(B, 4.5, 0, 3.4); brass(B); B.torus(2, 0.45, 18, 5); gloss(B, '#e2383f'); B.cyl(1.9, 1.5, 1, 14); B.pop();
    for (const s of [-1, 1]){ B.push().at(0, s * 4.3, 3.4).rotX(-s * Math.PI / 2); brass(B); B.torus(1.4, 0.35, 14, 4); lit(B, '#7fd3ff', 0.5); B.disc(1.3, 12); B.pop(); }
    if (a >= 1 || par){
      wood(B, '#d9b77a'); B.tube([[-1, 0, 6.4], [-1, 0, 13], [0, 0, 14.4], [2, 0, 14.6]], 0.75, 8); brass(B); B.push().at(-1, 0, 8.6).torus(0.85, 0.35, 12, 4).pop();
      side(B, 1.8, 0, 14.6); if (a >= 2 || par) lit(B, '#7fd3ff', 0.7); else B.color('#b8d8e6').shine(1).mat('gloss'); B.sphere(1.4, 12, 7); B.pop();
    }
    if (cc >= 5 || par){ B.push().at(-1.5, 0, 7.8); lit(B, '#ffd166', 0.4); B.rotZ(Math.PI / 2); slab(B, starPoly(3.4, 1.5, 5), 0.9); B.pop(); }
    B.pop();
    return B;
  }

  /* ---------------- Whisk Copter (flies) ---------------- */
  function heli(B, c){
    const [a, b, cc] = c.up, par = c.par, chinook = b >= 4 || par, G = c.gold || par;
    B.prep(spinner('rotor', 24));
    /* skids: bent chrome tube */
    chrome(B);
    for (const sd of [-1, 1]){ B.tube([[-11, sd * 10.5, 1.4], [-9, sd * 10.5, 0.8], [8, sd * 10.5, 0.8], [11, sd * 10.5, 1.8], [12.4, sd * 10.5, 3.6]], 0.85, 8); for (const x of [-5, 5]) B.tube([[x, sd * 10.5, 0.8], [x * 0.9, sd * 8.4, 4], [x * 0.8, sd * 5, 6]], 0.65, 7); }
    if (a >= 4 || par){
      B.push().at(-1.5, 0, 5.6); B.body(0.85).shine(0.5).mat('gloss'); slab(B, roundPoly([[-4, -16], [2, -16], [5, 0], [2, 16], [-4, 16], [-5, 0]], 1.4), 1.4); B.pop();
      for (const sd of [-1, 1]) for (const [y, z] of [[13.6, 3.6], [9.6, 3.6]]){ side(B, -7, sd * y, z); gloss(B, '#d9281f'); B.lathe([[0, 0], [1.5, 0.5], [1.9, 3], [1.7, 9], [0.9, 13], [0, 15]], 14); B.color('#4f9a45').shine(0.4); B.push().at(0, 0, -1.4).lathe([[0.5, 0], [0.7, 1], [2, 2.2], [1.6, 2.9], [0, 3]], 8).pop(); B.pop(); }
    } else if (a >= 1){
      for (const sd of [-1, 1]){ side(B, -4, sd * 12, 4.4); steel(B, '#6b777c'); B.lathe([[1.4, 0], [2.4, 1], [2.4, 7], [1.4, 8.4], [1.1, 14, 1], [0.7, 14]], 14); B.pop(); B.push().at(0, sd * 9.4, 5.2); steel(B, '#8e9aa0'); B.box(3, 5, 1.2); B.pop(); }
    }
    /* the boom, a swept fin, the tail rotor in its ring */
    B.body(0.92).shine(0.6).mat('gloss'); B.tube([[-7, 0, 10.4], [-14, 0, 11], [-23, 0, 11.6], [-31, 0, 12.4]], [4.6, 3.2, 2.2, 1.8], 16);
    B.push().at(-29, 0, 10).rotX(Math.PI / 2); B.body(0.72).shine(0.5).mat('gloss'); B.at(0, 0, -0.6).extrude(roundPoly([[3, 1.6], [-4, 1.6], [-7.6, 10], [-3.4, 10.4]], 1), 1.2); B.pop(); B.push().at(-26, 0, 12); slab(B, roundPoly([[2, -6], [2, 6], [-1.6, 5.4], [-1.6, -5.4]], 0.8), 0.7); B.pop();
    if (G || cc >= 5 || a >= 5) gold(B); else B.color('#ffffff').shine(0.5); for (const [x, r, z] of [[-14, 3.3, 11], [-19, 2.75, 11.35]]) side(B, x, 0, z).torus(r, 0.42, 18, 5).pop();
    if (!chinook){
      B.push().at(-32.6, 2, 15.5); steel(B, '#8e9aa0'); B.push().rotX(Math.PI / 2).torus(4.6, 0.4, 22, 5).pop();
      B.part((time, t) => ({ ry: spun(t, 'rotor') * 1.25 }));
      chrome(B); for (let i = 0; i < 3; i++) B.push().rotY(i * TAU / 3).at(2, 0, 0).box(4.2, 0.4, 1).pop(); B.push().rotX(Math.PI / 2).at(0, 0, -0.7).cyl(0.9, 0.9, 1.4, 10).pop();
      B.endPart(); B.pop();
    }
    if (b >= 1 || par) for (const sd of [-1, 1]){ B.push().at(-5, sd * 5, 14.2).rotY(-Math.PI / 2 - 0.1); steel(B, '#6b777c'); B.lathe([[2, 0], [2.8, 1.4], [2.8, 5], [2.3, 6.4, 1], [1.8, 6.4]], 16); B.at(0, 0, 6.45); B.part(time => ({ s: 0.85 + 0.25 * Math.sin(time * 20 + sd) })); lit(B, '#ffa03c', 0.95); B.disc(1.8, 12); B.endPart(); B.pop(); }
    /* the cabin: an egg of enamel with a bubble canopy, frames, a seam and a stripe */
    enamel(B); B.push().at(0, 0, 9.4).scale(1.52, 1.04, 0.84).sphere(9.8, 30, 18).pop();
    B.color(G ? '#f2c14e' : '#ffffff').shine(0.6).mat(G ? 'metal' : 'gloss'); B.push().at(-1, 0, 8.2).scale(1.5, 1.03, 1).torus(9.86, 0.45, 40, 5).pop();
    if (b >= 5 || par){ for (const [x, y, r] of [[-7, -4, 3], [-4, 5, 2.8], [-9, 2, 2.2], [-1, -7, 2]]){ matte(B, '#4a5a34'); B.push().at(x, y, 9.4 + Math.sqrt(Math.max(0, 1 - (x * x) / 222 - (y * y) / 104)) * 8).scale(1, 1, 0.25).sphere(r, 12, 5).pop(); } }
    B.push().at(5, 0, 10.8); B.color(b >= 2 || par ? '#8ef08a' : '#a6def8').shine(1).glow(0.12).mat('gloss'); B.scale(1.3, 1.05, 0.86).sphere(7.2, 26, 14); B.pop();
    steel(B, '#5c666b'); B.push().at(5, 0, 10.8).rotX(Math.PI / 2).scale(1.31, 0.87, 1).torus(7.25, 0.4, 32, 5).pop(); B.push().at(5, 0, 10.8).rotY(Math.PI / 2).scale(0.87, 1.06, 1).torus(7.25, 0.4, 32, 5).pop();
    lit(B, '#ff5a4e', 0.8); B.push().at(-6, 0, 17).sphere(0.9, 8, 5).pop();
    if (cc >= 3 || par){ side(B, 12.8, 0, 8.6); steel(B, '#8e9aa0'); B.lathe([[7, 0], [5, 3.4, 1], [4.4, 3.6], [0, 5]], 14); for (let i = 0; i < 6; i++){ B.push().rotZ(i / 6 * TAU).at(5.4, 0, 1.6).rotY(0.52); lit(B, '#ffd166', 0.2); B.box(2.6, 1, 0.5); B.pop(); } B.pop(); }
    if (a >= 4 || par){ side(B, 11, 0, 5.4); iron(B); B.cyl(1.5, 1.2, 10, 12); B.push().at(0, 0, 9).cyl(1.8, 1.8, 1.6, 12).pop(); B.pop(); }
    /* rotors: great balloon whisks, wires and all */
    const rc = a >= 3 || par ? '#a9dcff' : '#eef3f5', hubs = chinook ? [[9, 0], [-19, 4]] : [[-1, 0]], R = chinook ? 21 : 24;
    for (const [hx, lift] of hubs){
      B.push().at(hx, 0, 18 + lift);
      steel(B, '#8e9aa0'); B.push().at(0, 0, -4 - lift).lathe([[2.6, 0], [1.4, 1.4], [1.2, 4.2 + lift]], 14).pop();
      B.part((time, t) => ({ rz: t && t.icon ? 0.35 : spun(t, 'rotor') + hx }));
      if (a >= 3 || par) B.color(rc).shine(1).glow(0.3).mat('metal'); else B.color(rc).shine(0.7);
      for (let i = 0; i < 2; i++) for (const w of [0.2, 0.09]) B.push().rotZ(i * Math.PI / 2).scale(1, w, 1).torus(R, w > 0.1 ? 0.85 : 0.6, 32, 6).pop();
      for (let i = 0; i < 4; i++){ wood(B, '#a86c38'); B.push().rotZ(i * Math.PI / 2).at(2, 0, 0).rotY(Math.PI / 2).lathe([[0.9, 0], [1.4, 1.6], [0.8, 5]], 10).pop(); }
      B.endPart();
      B.part(null, (time, t) => !(t && t.icon)); B.color('#ebf2f6', 0.13).shine(0); B.push().at(0, 0, 0.6).disc(R, 36).pop(); B.endPart();
      if (a >= 3 || par) lit(B, '#7fd3ff', 0.5); else if (G) gold(B); else brass(B);
      B.push().at(0, 0, -0.9).lathe([[3.2, 0], [3.4, 1], [2.4, 2.2], [0, 2.9]], 18).pop();
      B.pop();
    }
    return B;
  }

  /* ---------------- Flying Saucer (flies, spinning) ---------------- */
  function saucer(B, c){
    const [a, b, cc] = c.up, par = c.par, R = 19, SP = L3().SPRINKLES, rich = cc >= 5 || par;
    const band = rich ? '#e7b53a' : b >= 4 ? (b >= 5 ? '#ff6fb5' : '#e8d24a') : '#3f78c0';
    B.part((time, t) => ({ rz: t && t.icon ? 0.3 : time * 0.9 }));
    if (a >= 5 || par) for (let i = 0; i < 18; i++){ const an = i / 18 * TAU; B.push().at(Math.cos(an) * (R - 0.4), Math.sin(an) * (R - 0.4), 4.2).rotZ(an).rotY(Math.PI / 2); gloss(B, SP[i % 6]); B.capsule(1.1, 5.6, 10); B.pop(); }
    /* the saucer: porcelain, fluted at its rim, painted with a pattern */
    gloss(B, '#fbf8f1');
    B.lathe([[0, 0], [7, 0.2], [8, -0.8], [9, 0.3], [14.5, 1.8], [18.4, 3.8], [R, 4.8, 1], [18.2, 5.5, 1], [14, 6.1], [9.6, 6.4], [9, 6], [0, 6]], 44);
    if (rich) gold(B); else B.color(band).shine(0.6).mat('gloss'); B.push().at(0, 0, 5.2).torus(R - 0.5, 0.6, 48, 6).pop(); B.push().at(0, 0, 6.05).scale(1, 1, 0.6).torus(13.2, 0.55, 40, 5).pop();
    for (let i = 0; i < 12; i++){ const an = i / 12 * TAU; B.push().rotZ(an).at(16, 0, 5.95).rotY(0.13); B.color(band).shine(0.5).mat('gloss'); B.push().scale(1.5, 0.9, 0.35).sphere(1.2, 10, 5).pop(); for (const s of [-1, 1]) B.push().at(-0.2, s * 1.9, 0).rotZ(s * 0.7).scale(1.3, 0.55, 0.3).sphere(1, 8, 4).pop(); B.pop(); }
    /* rim lights in brass sockets, chasing round */
    const n = a >= 4 || par ? 14 : 10;
    for (let i = 0; i < n; i++){
      const an = i / n * TAU + 0.13;
      B.push().at(Math.cos(an) * 11, Math.sin(an) * 11, 6);
      brass(B); B.cyl(1.7, 1.5, 0.7, 12); B.at(0, 0, 0.7);
      B.part(null, time => Math.sin(time * 6 - i * TAU / n * 2) > -0.2); lit(B, SP[i % 6], 0.95); B.dome(1.3, 12, 5); B.endPart();
      B.part(null, time => Math.sin(time * 6 - i * TAU / n * 2) <= -0.2); B.color('#6f787c').shine(0.9).mat('gloss'); B.dome(1.3, 12, 5); B.endPart();
      B.pop();
    }
    /* thrusters under the rim */
    steel(B, '#8e9aa0'); for (let i = 0; i < 4; i++){ const an = i / 4 * TAU; B.push().at(Math.cos(an) * 13, Math.sin(an) * 13, -0.6).cyl(1.6, 2.4, 2.4, 14).pop(); }
    if (a >= 3 || par) for (const sd of [-1, 1]){ B.push().at(sd * (R + 0.4), 0, 4.4); gloss(B, '#ff6fb5'); B.scale(1.1, 0.5, 0.45).sphere(4.8, 18, 9); lit(B, '#ffe0f0', 0.7); B.push().at(sd * 2.6, 0, 2.6).sphere(1.2, 10, 6).pop(); B.pop(); }
    if (cc >= 4 || par){
      const k = rich ? 4 : 2;
      for (let i = 0; i < k; i++){ const an = i / k * TAU + Math.PI / 4; B.push().at(Math.cos(an) * (R - 2.6), Math.sin(an) * (R - 2.6), 5.4).rotZ(an); if (rich) gold(B); else steel(B); B.cyl(3.2, 3, 1, 16); B.push().at(0, 0, 0.9).dome(2.7, 16, 6).pop(); side(B, 1.4, 0, 2.2); steel(B, '#5c666b'); B.cyl(1, 0.8, 6, 10); B.push().at(0, 0, 5).cyl(1.2, 1.2, 1.4, 10).pop(); B.pop(); B.pop(); }
    }
    if (b >= 1 || par){ const m = b >= 3 || par ? 3 : 1; for (let i = 0; i < m; i++){ const an = Math.PI / 2 + (i - (m === 3 ? 1 : 0)) * 0.6; B.push().at(Math.cos(an) * 14.6, Math.sin(an) * 14.6, 7.6); rough(B, '#8f4a26'); B.sphere(2.6, 14, 8); gloss(B, '#c9301f'); B.push().at(0, 0, 0.9).scale(1, 1, 0.7).dome(2.35, 12, 4).pop(); B.pop(); } }
    if (par){ B.push().at(0, 0, 4.8); gold(B); B.torus(R + 1.2, 0.8, 48, 6); B.pop(); }
    B.endPart();
    /* the teacup cockpit, which doesn't spin: a little pilot light under a glass dome of tea steam */
    B.push().at(0, 0, 6.2);
    enamel(B); B.lathe([[4.4, 0], [5, 0.8], [4.6, 1.4], [7, 3], [9, 6.6], [9.8, 9.6, 1], [9, 9.8, 1], [8.2, 6.8], [6.4, 3.8]], 34, { caps: false });
    if (rich) gold(B); else chrome(B); B.push().at(0, 0, 9.7).torus(9.4, 0.45, 36, 6).pop();
    B.color('#c9772e').shine(1).glow(0.1).mat('gloss'); B.push().at(0, 0, 7.4).disc(8.4, 28).pop(); B.color('#e8a860').shine(0.5); B.push().at(0, 0, 7.45).annulus(5, 5.5, 24).pop(); B.push().at(0, 0, 7.45).annulus(2.4, 2.8, 18).pop();
    enamel(B); B.tube([[8.6, 0, 8], [13, 0, 8.4], [14, 0, 5.4], [11.4, 0, 3], [7, 0, 3.2]], [1, 1.1, 1.2, 1.1, 1], 10);
    if (b >= 2 || cc >= 2 || par){ B.push().at(0, 0, 7.5); lit(B, b >= 2 ? '#7ee07a' : '#7fd3ff', 0.9); B.dome(2.8, 16, 6); B.color('#e8fbff', 0.22).shine(1).mat('gloss'); B.dome(6.4, 24, 8); B.pop(); }
    else { B.push().at(-2.4, 2, 7.6).rotZ(0.5); rough(B, '#fdf6e4'); B.rbox(4.6, 4.6, 1.6, 0.8, 0.5); B.pop(); }
    B.pop();
    return B;
  }

  /* ---------------- Mandoline ---------------- */
  function carrotStar(B, r, isGold){
    if (isGold) gold(B); else B.color('#f58a1f').shine(0.5).mat('gloss');
    const p = roundPoly(starPoly(r, r * 0.48, 5), 0.6); B.push().at(0, 0, -0.65).loft([[inset(p, 0.35), 0], [p, 0.4], [p, 0.9], [inset(p, 0.35), 1.3]]).pop();
    B.color(isGold ? '#fff4c2' : '#ffb45a').shine(0.3); B.push().at(0, 0, 0.67).disc(r * 0.34, 14).pop(); B.color(isGold ? '#ffe9a0' : '#ffd9a0'); B.push().at(0, 0, 0.69).annulus(r * 0.12, r * 0.18, 10).pop();
    return B;
  }
  function mandoline(B, c){
    const [a, b, cc] = c.up, par = c.par, ninja = b >= 3 || par, isGold = a >= 5 || par;
    /* a folding wire stand holds the back up */
    chrome(B); B.tube([[-12, -8.5, 8.6], [-19, -11, 0.8], [-20, 0, 0.8], [-19, 11, 0.8], [-12, 8.5, 8.6]], 0.85, 8); rubber(B); for (const y of [-8, 8]) B.push().at(-19.6, y, 0).cyl(1.6, 1.4, 1.6, 10).pop();
    B.push().at(-1, 0, 4.6).rotY(0.22);
    /* the bed: a rounded frame with raised rails, a ribbed steel ramp, a grip at the back */
    enamel(B); slab(B, roundPoly([[-15, -7], [-18, -4], [-18, 4], [-15, 7], [-12, 11.4], [14, 11.4], [15.6, 9.6], [15.6, -9.6], [14, -11.4], [-12, -11.4]], 2.6), 2.6);
    for (const y of [-10.2, 10.2]) B.push().at(1.4, y, 1.2).rbox(27, 2.2, 1.6, 1, 0.6).pop();
    if (c.gold || par){ gold(B); for (const y of [-10.2, 10.2]) B.push().at(1.4, y, 2.8).rbox(25, 1, 0.5, 0.45, 0.2).pop(); }
    matte(B, '#20262a'); B.push().at(-15.4, 0, 1.32).scale(0.55, 1, 1).disc(3.4, 16).pop();
    if (ninja) B.color('#4a5054').shine(0.8).mat('metal'); else steel(B, '#d6dfe3'); B.push().at(1, 0, 1.3).rbox(25, 17.6, 0.5, 1.4, 0.2).pop(); steel(B, ninja ? '#6b777c' : '#aab6bb'); for (let y = -7; y <= 7; y += 2) B.push().at(8.4, y, 1.8).box(9.4, 0.5, 0.35).pop(); for (let y = -7; y <= 7; y += 2) B.push().at(-8, y, 1.8).box(6, 0.5, 0.35).pop();
    /* the V blade, honed bright, and the julienne teeth */
    matte(B, '#0f1214'); B.push().at(0, 0, 1.84).flat([[-4.4, -8.4], [4, 0], [-4.4, 8.4], [-2.4, 8.4], [6.4, 0], [-2.4, -8.4]]).pop();
    if (isGold) gold(B); else steel(B, '#f2f6f8'); for (const s of [-1, 1]){ B.push().at(0, 0, 2.5); slab(B, [[-4.8, s * 8.6], [4.4, 0], [1.4, 0], [-7.4, s * 8.6]], 0.6); B.pop(); }
    lit(B, '#ffffff', 0.5); for (const s of [-1, 1]) B.push().at(0, 0, 2.83).flat([[-4.9, s * 8.5], [4.3, 0], [3.5, 0], [-5.7, s * 8.5]]).pop();
    if (isGold) gold(B); else steel(B, '#e4ebee'); const nt = a >= 4 || par ? 7 : a >= 2 ? 4 : 0; for (let i = 0; i < nt; i++) B.push().at(-6.4, (i - (nt - 1) / 2) * (nt > 4 ? 2.2 : 3.4), 1.8).rotY(-Math.PI / 2 + 1.2).cyl(0.6, 0.1, 3, 4).pop();
    /* the hand guard, a grippy puck with a carrot stuck under it */
    B.push().at(-9.4, 0, 2); B.color('#f58a1f').shine(0.4).mat('gloss'); B.cyl(2.6, 2.6, 1.6, 14);
    plastic(B, ninja ? '#26222e' : '#2a9d8f'); B.push().at(0, 0, 1.4).lathe([[4.8, 0], [5.2, 0.6], [4.8, 1.8], [2.8, 2.8], [2.2, 4.4], [2.8, 5.6], [2, 6.6], [0, 6.9]], 24).pop(); for (let i = 0; i < 8; i++){ const q = i / 8 * TAU; B.push().at(Math.cos(q) * 4.9, Math.sin(q) * 4.9, 1.8).sphere(0.7, 7, 4).pop(); } B.pop();
    if (ninja){
      const col = par ? '#ffd166' : '#d9281f';
      B.color(col).shine(0.15); B.push().at(11, 0, -1.6).rbox(3.4, 24, 5, 0.9, 0.5).pop(); lit(B, '#ffffff', 0.4); for (const s of [-1, 1]) B.push().at(12.75, s * 4, 1).rotY(Math.PI / 2).scale(0.5, 1, 1).disc(1.7, 12).pop(); matte(B, '#14161a'); for (const s of [-1, 1]) B.push().at(12.8, s * 4, 1).rotY(Math.PI / 2).disc(0.6, 8).pop();
      for (const sd of [-1, 1]){
        B.push().at(10.6, sd * 12, 1.4);
        B.part(time => ({ rz: sd * Math.sin(time * 9 + sd) * 0.15 }));
        B.color(col).shine(0.15); B.push().sphere(1.5, 10, 6).pop(); B.push().scale(1, 1, 0.5); B.tube([[0, 0, 0], [-6, sd * 3, 0.8], [-11, sd * 2.4, 0.4], [-17, sd * 4, -1]], [1.2, 1.4, 1.3, 0.5], 6); B.pop();
        B.endPart();
        B.pop();
      }
    }
    if (cc >= 1 && cc < 3){ B.push().at(10, -7, 3); B.color('#a8e6ff').shine(1).glow(0.15).mat('gloss'); B.sphere(2.5, 14, 9); B.pop(); }
    B.pop();
    if (b >= 4 || par){ B.push().at(-4, 17, 0); B.color('#2c160c').shine(1).mat('gloss'); pillow(B, [[6, 6, 2, 0], [6.8, 6.8, 2.4, 1], [6.4, 6.4, 2.4, 5], [2.6, 2.6, 1.2, 8.4], [2.2, 2.2, 1, 10]]); gloss(B, '#d9281f'); B.push().at(0, 0, 9.8).cyl(1.7, 1.4, 2, 14).pop(); front(B, 0, 3.35, 3.4); B.color('#fff3dc'); B.disc(2, 14); B.pop(); B.pop(); }
    if (cc === 2){ wood(B, '#e0bb7a'); for (let i = 0; i < 6; i++) B.tube([[-6 + i * 1.3, -19, 0.5 + (i % 2) * 0.7], [-2 + i * 1, -12, 0.5 + (i % 2) * 0.7]], [0.45, 0.2], 6); matte(B, '#c9282c'); B.push().at(-1.4, -15.4, 0.4).box(8, 1, 1.6).pop(); }
    if (cc >= 3 || par){ B.push().at(-3, -17, 2.2); B.color('#6fb03c').shine(0.5).mat('gloss'); B.push().rotY(Math.PI / 2).loft([[rrPts(0.7, 5.4, 0.3, 0, 3), 0], [rrPts(3.4, 4.8, 1.5, 0, 3), 5], [rrPts(4, 4.2, 1.9, 0, 3), 11], [rrPts(2.4, 2.4, 1.1, 0, 3), 12.6]]).pop(); side(B, 12.4, 0, 0); B.color('#ffffff').shine(0.5); B.cyl(1.7, 1.4, 2.8, 14); B.pop(); B.pop(); }
    if (cc >= 4 || par) for (let i = 0; i < (cc >= 5 || par ? 3 : 2); i++){ B.push().at(5 + i * 6, 16.4, 0); B.color('#8fd16a').shine(0.5).mat('gloss'); B.lathe([[2.9, 0], [3, 0.8], [2, 2.2], [1.7, 2.6], [1.2, 3.6], [0, 5]], 14); B.pop(); }
    const n = a >= 4 || par ? 3 : a >= 3 ? 2 : 1;
    B.part(null, ready);
    for (let i = 0; i < n; i++){ B.push().at(18, (i - (n - 1) / 2) * 8, 1.6).rotZ(i); carrotStar(B, 4.2, isGold); B.pop(); }
    B.endPart();
    return B;
  }

  /* ---------------- Condiment Caddy ---------------- */
  function squeezeBottle(B, col, r, h){
    B.color(col).shine(0.75).glow(0).mat('gloss'); B.lathe([[r * 0.82, 0], [r, 0.7], [r, h * 0.42], [r * 0.88, h * 0.55], [r, h * 0.68], [r, h], [r * 0.7, h + r * 0.5]], 18);
    B.push().at(0, 0, h + r * 0.35); plastic(B, '#ffffff'); B.lathe([[r * 0.82, 0], [r * 0.82, r * 0.5], [r * 0.36, r * 1], [r * 0.14, r * 2.4], [0, r * 2.45]], 14); B.pop();
    B.push().at(0, 0, h * 0.2); B.color('#ffffff').shine(0.3); B.lathe([[r * 1.02, 0], [r * 1.02, h * 0.18]], 18, { caps: false }); B.pop();
    return B;
  }
  function caddy(B, c){
    const [a, b, cc] = c.up, par = c.par, hot = a >= 5 || par, G = c.gold || par;
    /* a diner caddy: an enamel tub with a chrome lip and ring, napkins tucked in behind */
    enamel(B); B.lathe([[11.6, 0], [13.6, 0.8], [14.4, 3], [14.2, 5.6, 1], [13.2, 5.6, 1], [13, 1.8]], 40, { caps: false }); B.push().at(0, 0, 1.6); B.body(0.7); B.disc(13.2, 32); B.pop();
    if (G) gold(B); else chrome(B); B.push().at(0, 0, 5.6).torus(13.8, 0.7, 40, 7).pop(); B.push().at(0, 0, 1).torus(13.6, 0.45, 40, 5).pop(); B.push().at(0, 0, 10).torus(11.6, 0.4, 36, 5).pop(); for (let i = 0; i < 4; i++){ const q = i / 4 * TAU + 0.78; B.push().at(Math.cos(q) * 11.6, Math.sin(q) * 11.6, 1.6).cyl(0.45, 0.45, 8.6, 7).pop(); }
    if (a >= 3 && cc < 3){
      B.push().at(0, 0, 1.6);
      B.part((time, t) => ({ rz: t && t.fireAnim > 0 ? time * 18 : 0 }));
      for (let i = 0; i < 6; i++){ const an = i / 6 * TAU; B.push().at(Math.cos(an) * 7.4, Math.sin(an) * 7.4, 0); squeezeBottle(B, hot ? (i % 2 ? '#ff7a1a' : '#d9281f') : (i % 2 ? '#d9281f' : '#f5bf23'), 3, 9.4); B.pop(); }
      chrome(B); B.cyl(2.6, 2.2, 13, 16); B.endPart();
      B.pop();
    } else {
      const bs = cc >= 3 ? ['#f5bf23', '#d9281f', '#6f9f34'] : ['#d9281f', '#f5bf23', '#fff6e2', '#6b3a1e'];
      bs.forEach((bc, i) => { const an = i / bs.length * TAU + 0.78; B.push().at(Math.cos(an) * 7, Math.sin(an) * 7, 1.6); squeezeBottle(B, bc, 3.5, 9.8); B.pop(); });
    }
    /* the carrying handle arching over, with a turned wooden grip */
    if (G) gold(B); else chrome(B);
    { const pts = []; for (let i = 0; i <= 16; i++){ const q = i / 16 * Math.PI; pts.push([0, -Math.cos(q) * 13.4, 5 + Math.sin(q) * 18]); } B.tube(pts, 0.85, 8); }
    wood(B, '#a8602c'); B.push().at(0, -4.4, 22.6).rotX(-Math.PI / 2).lathe([[1, 0], [1.6, 1.6], [1.45, 4.4], [1.6, 7.2], [1, 8.8]], 12).pop();
    const fz = 18;
    if (cc >= 3 || par){
      /* the mustard shotgun: twin tins on a walnut stock, brass bands, a pump */
      const sh = cc >= 5 || par ? '#ff7a1a' : '#f5bf23';
      for (const y of [-2.7, 2.7]){ side(B, 1, y, fz); B.color(sh).shine(0.8).mat('gloss'); B.lathe([[2.2, 0], [2.2, 20], [2.7, 20.4], [2.7, 22, 1], [1.7, 22]], 18); brass(B); for (const z of [3, 12]) B.push().at(0, 0, z).torus(2.3, 0.4, 18, 5).pop(); matte(B, '#241206'); B.push().at(0, 0, 21.4).disc(1.7, 12).pop(); B.pop(); }
      wood(B, '#6e3d1c'); B.push().at(-3, 0, fz - 3.2).rbox(10, 7.6, 5, 2.4, 1.2).pop(); B.tube([[-6, 0, fz - 1], [-12, 0, fz - 3], [-18, 0, fz - 5.4]], [2.6, 2.2, 3], 12); B.push().at(12, 0, fz - 3).rbox(8, 8.4, 3.4, 1.6, 0.8).pop();
      if (cc >= 4 || par) for (let i = 0; i < 6; i++){ const q = 2 + i * 0.28; B.push().at(Math.cos(q) * 14.2, Math.sin(q) * 14.2, 6); gloss(B, '#d9281f'); B.cyl(1.2, 1.2, 3.4, 12); brass(B); B.push().at(0, 0, -1).cyl(1.35, 1.3, 1.6, 12).pop(); B.pop(); }
    } else {
      const n = a >= 4 || par ? 2 : 1;
      for (let i = 0; i < n; i++){ const y = n === 2 ? (i ? 4.4 : -4.4) : 0; side(B, 0, y, fz); squeezeBottle(B, hot ? '#ff7a1a' : '#d9281f', 3.5, 13); B.pop(); }
      steel(B, '#6b777c'); B.push().at(4, 0, fz - 5).rbox(4, n === 2 ? 13 : 5, 2.4, 1, 0.4).pop();
      if (hot) for (let i = 0; i < 3; i++){
        B.push().at(23, 0, fz);
        B.part(time => { const k = cycle(time, 2, i * 0.33); return { x: k * 5, y: Math.sin(time * 9 + i) * 2, s: 1 - k * 0.8 }; });
        B.color('#ffaa3c', 0.8).glow(0.9); B.sphere(2.3, 10, 6);
        B.endPart();
        B.pop();
      }
    }
    if (b >= 1 || par){ side(B, -4, 0, fz + 5.4); iron(B, '#2c3236').shine(0.7); B.lathe([[2, 0], [2.2, 0.6], [1.5, 2.4], [1.5, 8.6], [2.4, 10.4], [2.4, 12, 1], [1.9, 12]], 18); lit(B, '#7fd3ff', 0.6); B.push().at(0, 0, 11.6).disc(1.9, 14).pop(); B.pop(); iron(B); for (const x of [-1, 4]) B.push().at(x, 0, fz + 2.4).box(1.2, 1.6, 2.4).pop(); }
    if (b >= 3 || par){ side(B, -5, 11, 10.6); if (b >= 5 || par) gold(B); else gloss(B, '#f5bf23'); B.lathe([[2, 0], [2.2, 2], [2, 9], [1.4, 11], [1.2, 28], [1.7, 28.6], [1.7, 30.6, 1], [0.9, 30.6]], 16); B.pop(); wood(B, '#6e3d1c'); B.push().at(-7, 11, 8.4).rbox(9, 2.6, 3.6, 1.2, 0.6).pop(); }
    if (b >= 4 || par){ B.push().at(-10.6, 10.6, 3.6).rotZ(Math.PI * 0.75).rotY(Math.PI / 2); B.at(0, 0, 0.6); gold(B); B.extrude(starPoly(4.2, 2, 5, 0), 0.9); for (let i = 0; i < 5; i++){ const q = i / 5 * TAU; B.push().at(Math.cos(q) * 4.2, Math.sin(q) * 4.2, 0.45).sphere(0.7, 8, 5).pop(); } B.pop(); }
    if (cc >= 1 || par){
      /* a felt cowboy hat hung on the back */
      const hc = cc >= 5 || par ? '#3a2c28' : '#8f5a2c';
      B.push().at(-8, 0, 15.4).rotY(-0.25);
      const brim = []; for (let i = 0; i < 28; i++){ const q = i / 28 * TAU; brim.push([Math.cos(q) * 9.6, Math.sin(q) * 7.4]); }
      rough(B, hc); B.loft([[inset(brim, 3), 0], [brim, 1], [inset(brim, -0.2), 1.5], [inset(brim, 3.2), 0.9]]); B.push().at(0, 0, 0.6); pillow(B, [[9.6, 7.6, 3.6, 0], [9, 7, 3.4, 3], [7.4, 5.4, 2.6, 6], [5.4, 2.6, 1.2, 6.6], [4.4, 1.2, 0.5, 5.4]]); B.pop();
      if (cc >= 2 || par){ matte(B, '#d9281f'); B.push().at(0, 0, 1.4); trim(B, 9.7, 7.7, 3.7, 0.6, 0.65); B.pop(); }
      B.pop();
    }
    if (cc >= 5 || par) puffs(B, 3, -14, 0, 9, 14, 3, '#5a3c3c', 0.35, 0.7);
    return B;
  }

  /* ---------------- Saucepan ---------------- */
  function saucepan(B, c){
    const [a, b, cc] = c.up, par = c.par, G = par || c.gold;
    const R = 14 + (a >= 1 || par ? 1.5 : 0), p = par ? -2 : L3().dominant(c.up), tier = p >= 0 ? c.up[p] : 0;
    const sauce = par ? '#ffcf4d' : p === 0 ? (tier >= 5 ? '#b8501a' : tier >= 4 ? '#8a1a14' : '#d9332a') : p === 1 ? (tier >= 4 ? '#7bc043' : '#efd98a') : p === 2 ? (tier >= 5 ? '#9b6ad9' : '#e8b52a') : b >= 1 ? '#cfd96a' : '#f0d684';
    const H = 12, top = H - 1.6;
    /* a gas ring under it, burning blue */
    iron(B); B.cyl(R + 1.4, R + 0.6, 1.2, 30); for (let i = 0; i < 4; i++){ B.push().rotZ(i * Math.PI / 2 + 0.4).at(R - 1, 0, 1).rbox(6, 1.6, 1.4, 0.6, 0.3).pop(); }
    B.part(time => ({ s: 1 + 0.015 * Math.sin(time * 14) })); lit(B, '#5ab4ff', 0.9); for (let i = 0; i < 20; i++){ const q = i / 20 * TAU; B.push().at(Math.cos(q) * (R - 0.4), Math.sin(q) * (R - 0.4), 1.2).cyl(0.75, 0.1, 2.6, 6).pop(); } B.endPart();
    /* the handle: riveted steel tang, dark grip, a hanging eye */
    B.push().rotZ(2.45).at(R - 0.6, 0, H - 2).rotY(Math.PI / 2 - 0.16);
    if (G) gold(B); else chrome(B); B.push().at(0.4, 0, -0.4).rbox(1.6, 6, 6, 0.7, 0.4).pop(); B.push().scale(0.55, 1, 1).cyl(2.1, 1.9, 8, 14).pop(); for (const y of [-1.7, 1.7]) B.push().at(-0.8, y, 1.4).rotY(-Math.PI / 2).dome(0.6, 8, 3).pop();
    if (par) gold(B); else plastic(B, '#23282b'); B.push().at(0, 0, 6).scale(0.62, 1, 1).lathe([[1.8, 0], [2.7, 1.4], [2.3, 6], [2.9, 11], [1.8, 13.4], [0, 14]], 16).pop(); if (G) gold(B); else chrome(B); B.push().at(0, 0, 20.6).rotY(Math.PI / 2).torus(1.6, 0.5, 14, 5).pop();
    B.pop();
    /* the pot: a heavy base, straight walls, a rolled pouring lip */
    if (par) gold(B); else if (a >= 1) { B.body().shine(0.9).mat('metal'); } else { B.body().shine(0.9).mat('metal'); }
    B.lathe([[R - 1.2, 3], [R - 0.2, 3.6], [R, 5], [R, H - 0.4], [R + 1, H + 0.8, 1], [R + 0.2, H + 1.1, 1], [R - 0.9, H - 0.2], [R - 0.9, 4]], 44, { caps: false });
    if (G) gold(B); else copper(B); B.push().at(0, 0, 3).lathe([[R - 1.4, 0], [R + 0.2, 0.2], [R + 0.2, 1.5], [R - 0.2, 1.8]], 44).pop();
    /* the sauce: a glossy pool, a swirl, simmering */
    B.push().at(0, 0, top); B.color(sauce).shine(1).glow(par ? 0.25 : 0.05).mat('gloss'); B.disc(R - 0.85, 36); B.body(1); B.color('#ffffff', 0.3).shine(0.4); B.push().at(0, 0, 0.05); for (const [r, w] of [[4, 0.5], [7.4, 0.4], [10.4, 0.35]]) B.annulus(r - w, r + w, 32); B.pop(); B.pop();
    for (let i = 0; i < 6; i++){
      const an = i * 1.9, rr2 = (R - 5) * (0.4 + (i % 3) * 0.28);
      B.push().at(Math.cos(an) * rr2, Math.sin(an) * rr2, top);
      B.part(time => { const k = cycle(time, 0.9, i * 0.27); return { s: 0.3 + k * 1.1 }; }, time => cycle(time, 0.9, i * 0.27) < 0.85);
      B.color(sauce, 0.85).shine(1).mat('gloss'); B.dome(1.7, 12, 4);
      B.endPart();
      B.pop();
    }
    if (a >= 2 || par){ B.push().at(R * 0.7, -R * 0.7, H); gloss(B, '#fbf8f1'); B.lathe([[1.8, 0], [3.4, 0.7], [4.2, 3.6, 1], [3.6, 3.6, 1], [3, 1.4]], 18, { caps: false }); B.color('#d9281f').shine(1).mat('gloss'); B.push().at(0, 0, 2.8).disc(3.7, 16).pop(); B.pop(); }
    if (p === 0 && tier >= 3){ B.push().at(-3, 3, top + 0.2).rotZ(0.6); gloss(B, tier >= 4 ? '#6a0c0c' : '#e2231a'); side(B, -5, 0, 0.8); B.lathe([[0, 0], [1.9, 1.5], [1.7, 7], [0.6, 11], [0, 12]], 14); B.pop(); B.color('#4f9a45').shine(0.4); B.tube([[-4.4, 0, 0.9], [-6.4, 0, 1.2], [-7.6, 0.8, 1.8]], [1.1, 0.5, 0.45], 7); B.pop(); }
    if ((p === 0 && tier >= 4) || par) puffs(B, 3, 0, -R + 4, H, 16, 3, '#ffffff', 0.35, 0.8);
    if (b >= 2 && !(p === 1 && tier >= 3)) for (let i = 0; i < 3; i++){ B.push().at(-5 + i * 5.4, 5 - (i % 2) * 9, top).rotZ(0.5 + i); B.color('#5f9a2c').shine(0.6).mat('gloss'); B.scale(2.9, 1.5, 1.1).sphere(1, 14, 7); B.pop(); }
    if (p === 1 && tier === 3){ B.push().at(0, 0, top); B.part(time => ({ s: 1 + Math.sin(time * 2) * 0.05 })); B.color('#f4d97a').shine(0.5).mat('gloss'); B.push().scale(1, 0.94, 0.5).dome(R - 4.4, 28, 8).pop(); for (let i = 0; i < 5; i++) B.push().at(Math.cos(i * 1.3) * 5, Math.sin(i * 1.3) * 5, 3.4).scale(1, 1, 0.5).sphere(2, 10, 6).pop(); B.endPart(); B.pop(); }
    if (p === 1 && tier >= 4){
      const big = tier >= 5, ey = big ? 3.6 : 3;
      for (const sd of [-1, 1]){
        B.push().at(sd * 4.2, -2, top + ey * 0.45); gloss(B, '#ffffff'); B.sphere(ey, 18, 10); B.color(sauce).shine(0.6).mat('gloss'); B.push().at(0, -0.5, 0.4).rotX(-0.5).dome(ey * 1.12, 16, 5).pop();
        B.part(time => ({ x: Math.sin(time * 1.5) * 0.6 })); matte(B, '#1d2b14'); B.push().at(0, ey * 0.72, ey * 0.5).sphere(ey * 0.42, 10, 6).pop(); lit(B, '#ffffff', 1); B.push().at(-0.5, ey * 0.98, ey * 0.82).sphere(ey * 0.13, 6, 4).pop(); B.endPart();
        B.pop();
      }
      if (big){ matte(B, '#3a0f12'); B.push().at(0, 6, top + 0.12).scale(1, 0.42, 1).disc(6, 20).pop(); gloss(B, '#ffffff'); for (let i = -2; i <= 2; i++) B.push().at(i * 2.2, 4.4, top + 0.1).rotX(-Math.PI / 2 - 0.3).cyl(0.9, 0, 2.4, 6).pop(); }
    }
    if (cc >= 1 || par){
      B.push().at(0, 0, top - 0.5);
      B.part(time => ({ rz: time * 6 }));
      steel(B, '#eef3f5'); for (let i = 0; i < 4; i++) B.push().rotZ(i * Math.PI / 4).at(0, 0, 4).rotX(Math.PI / 2).scale(0.62, 1.2, 1).torus(4.2, 0.27, 18, 5).pop();
      B.push().at(0, 0, 8.4).lathe([[1, 0], [1.2, 0.8], [0.9, 2], [1.3, 5], [1, 8], [0, 8.6]], 12).pop();
      B.endPart();
      B.pop();
    }
    if (cc >= 2 || par) for (let i = 0; i < 4; i++){ const an = 0.4 + i * 0.42; B.push().at(Math.cos(an) * (R + 0.7), Math.sin(an) * (R + 0.7), H - 1); B.color(sauce).shine(1).mat('gloss'); B.tube([[-0.8, 0, 1.8], [0.3, 0, 1], [0.2, 0, -2.4 - (i * 3 % 4)]], [1.3, 1.2, 1.1], 8); B.push().at(0.2, 0, -2.6 - (i * 3 % 4)).sphere(1.5, 10, 6).pop(); B.pop(); }
    if (cc >= 3 || par){
      B.push().at(0, 0, top + 0.15);
      B.part(time => ({ rz: time * 0.6 }));
      for (let i = 0; i < 7; i++){ const an = i * 1.3, k = (R - 4) * (0.6 + (i % 2) * 0.36); B.push().at(Math.cos(an) * k, Math.sin(an) * k, 0).rotZ(an); lit(B, i % 2 ? '#ffd166' : '#fff4c2', 0.3); slab(B, roundPoly([[-1.8, -1.2], [1.6, -1.4], [2, 1], [-1.4, 1.4]], 0.5), 0.6); B.pop(); }
      B.endPart();
      B.pop();
    }
    if (cc >= 5 || par){ B.push().at(R + 4, 9, 0); B.color('#a96bff', 0.8).shine(1).glow(0.15).mat('gloss'); B.lathe([[2.6, 0], [4, 1.4], [4, 3.6], [1.6, 6.4], [1.4, 8.6], [1.8, 9]], 20); B.pop(); B.push().at(R + 4, 9, 8.6); wood(B, '#c9a36a'); B.cyl(1.4, 1.6, 2, 10); B.pop(); }
    /* the ladle: resting in the pot, raised once it has thrown */
    B.push().at(0, 0, top);
    B.part((time, t) => t && t.fireAnim > 0 ? { rz: -0.9, ry: -0.35, z: 3 } : { rz: -0.2, ry: 0 });
    if (a >= 5 || par) gold(B); else chrome(B);
    B.push().scale(1, 1, 1).tube([[-0.6, 0, 1.6], [R - 5, 0, 4.4], [R - 1, 0, 6.6], [R + 7, 0, 12.4], [R + 9, 0, 12.4], [R + 9.6, 0, 11]], [0.9, 0.8, 0.8, 1.1, 0.9, 0.6], 8).pop();
    B.push().at(-4, 0, 0.8).lathe([[0, -1.8], [2.6, -1.2], [4.1, 0.8], [4.2, 1.6, 1], [3.7, 1.6, 1], [2.4, -0.4], [0, -1]], 20).pop(); B.color(sauce).shine(1).mat('gloss'); B.push().at(-4, 0, 1.6).disc(3.7, 18).pop();
    B.endPart();
    B.pop();
    if (par){
      B.push().at(0, -2, H + 11);
      B.part(time => ({ z: Math.sin(time * 2.4) * 1.2, rz: time * 1.3 }));
      B.color('#ff2f24').shine(1).glow(0.5).mat('gloss'); B.push().lathe([[0, -5.6], [3.6, 0.6], [2.6, 3], [0, 3.6]], 8, { caps: false }).pop(); gold(B); B.push().at(0, 0, 0.6).torus(5.6, 0.35, 28, 5).pop();
      B.endPart();
      B.pop();
    }
    return B;
  }

  /* ---------------- Kitchen Bot ---------------- */
  function bot(B, c){
    const [a, b, cc] = c.up, par = c.par, isGold = par || a >= 5, met = () => (isGold ? gold(B) : steel(B));
    B.prep(spinner('tread', 6));
    /* tracks: a rubber belt with cleats running round five road wheels */
    for (const y of [-11.4, 11.4]){
      const s = y > 0 ? 1 : -1; B.push().at(-1, y, 0);
      rubber(B); prism(B, roundPoly([[-10, 0], [10, 0], [14, 4], [11.4, 7], [-11.4, 7], [-14, 4]], 2.6), 5, 0.6);
      B.color('#3a4044').shine(0.1); for (let i = 0; i < 9; i++) B.push().at(-10.4 + i * 2.6, 0, 6.8).box(1, 5.2, 0.7).pop(); for (let i = 0; i < 8; i++) B.push().at(-8.4 + i * 2.4, 0, -0.2).box(1, 5.2, 0.6).pop();
      B.push().at(0, s * 2.52, 3.4).rotX(-s * Math.PI / 2); for (const [x, r] of [[-9.6, 2.1], [-4.8, 1.7], [0, 1.7], [4.8, 1.7], [9.6, 2.1]]){ met(); B.push().at(x, 0, 0).cyl(r, r * 0.9, 0.6, 14).pop(); matte(B, '#3a4044'); B.push().at(x, 0, 0.62).disc(r * 0.4, 8).pop(); } B.pop();
      B.pop();
    }
    /* the chassis: a wedge of enamel plate with bolted armour and a chest panel */
    const hull = roundPoly([[-12, 4], [11, 4], [13, 7.4], [9, 13], [-11, 13.6], [-13, 9]], 2);
    enamel(B); prism(B, hull, 18.4, 1.6); met(); for (const y of [-8, 8]){ B.push().at(0, y, 0); prism(B, inset(hull, -0.35), 1.4, 0.35); B.pop(); }
    B.push().at(11.2, 0, 10.2).rotY(0.98); plastic(B, '#20262a'); B.rbox(5, 9, 0.5, 1, 0.2); B.at(0, 0, 0.52); lit(B, b >= 4 || par ? '#7fd3ff' : '#7ee07a', 0.8); B.flat(rect(-1.6, -3.4, 1.2, 6.8)); lit(B, '#ffd166', 0.8); B.flat(rect(0.4, -3.4, 1.2, 3)); lit(B, '#ff5a4e', 0.8); B.flat(rect(0.4, 0.4, 1.2, 3)); B.pop();
    for (const [x, y] of [[-9.5, -5.6], [-9.5, 5.6], [5, -5.6], [5, 5.6]]) bolt(B, x, y, 13.3, 0.9);
    if (par || c.gold){ gold(B); B.push().at(-1, 0, 13.2); trim(B, 19, 15, 3, 0.4, 0.5); B.pop(); }
    /* the nail gun(s): a boxy receiver, a magazine, a nail in the muzzle */
    const n = cc >= 3 || par ? 2 : 1, L = cc >= 1 || par ? 16 : 13;
    for (let i = 0; i < n; i++){
      const y = n === 2 ? (i ? 5.6 : -5.6) : 0;
      side(B, 7, y, 8.6);
      if (isGold) gold(B); else steel(B, '#6b777c'); B.rbox(5.2, 5, 6, 1.4, 0.6); B.cyl(1.8, 1.6, L, 14); B.push().at(0, 0, L - 3.6).cyl(2.3, 2.3, 3, 14).pop(); gloss(B, '#f2a03d'); B.push().at(2.8, 0, 2.4).box(2.4, 1.6, 3).pop();
      B.part(null, ready); if (cc >= 5 || par) gold(B); else wood(B, '#e0bb7a'); B.push().at(0, 0, L).cyl(0.75, 0.1, 4.4, 8).pop(); B.endPart();
      B.pop();
    }
    /* the head: a neck, a dome with a visor and two big eyes, ear bolts, an antenna */
    const eye = b >= 4 || par ? '#7fd3ff' : '#3ff0c8';
    B.push().at(-3, 0, 13);
    steel(B, '#6b777c'); B.cyl(4.4, 4.4, 1.6, 20); for (let i = 0; i < 2; i++) B.push().at(0, 0, 0.5 + i * 0.7).torus(4.4, 0.3, 20, 4).pop();
    if (isGold) gold(B); else B.color('#eef2f4').shine(0.7).mat('gloss'); B.push().at(0, 0, 1.4).lathe([[6.2, 0], [7.4, 0.8], [7.8, 3], [7, 6.2], [4.6, 8.8], [0, 10]], 28).pop();
    B.push().at(0, 0, 4.6).scale(1, 1, 1); plastic(B, '#15191c'); { const v = []; for (let i = 0; i <= 10; i++){ const q = -0.95 + i / 10 * 1.9; v.push([Math.cos(q) * 7.1, Math.sin(q) * 7.1, 0]); } B.tube(v, 2.1, 10); }
    for (const sd of [-1, 1]){ const q = sd * 0.42; lit(B, eye, 0.95); B.push().at(Math.cos(q) * 8.7, Math.sin(q) * 8.7, 0.3).sphere(1.35, 12, 7).pop(); } B.pop();
    met(); for (const s of [-1, 1]){ B.push().at(0, s * 7.2, 5).rotX(-s * Math.PI / 2); B.cyl(2.2, 1.8, 1.8, 14); B.pop(); }
    steel(B, '#6b777c'); B.tube([[-3, 0, 10], [-4.4, -1.4, 13], [-7, -3, 16]], 0.45, 6); for (let i = 0; i < 3; i++) B.push().at(-3.6 - i, -0.6 - i * 0.7, 11.4 + i * 1.3).sphere(0.75, 8, 5).pop();
    B.push().at(-7, -3, 16.8);
    B.part(null, time => isGold || Math.sin(time * 6) > 0); lit(B, isGold ? '#ffd166' : '#ff4a3e', 0.95); B.sphere(1.8, 12, 7); B.endPart();
    B.part(null, time => !isGold && Math.sin(time * 6) <= 0); gloss(B, '#a83a32'); B.sphere(1.8, 12, 7); B.endPart();
    B.pop();
    if (b >= 4 || par){ B.push().at(0, 0, 9); B.part(time => ({ rz: time * 3 })); lit(B, '#7fd3ff', 0.85); const pts = []; for (let i = 0; i < 16; i++){ const q = i / 16 * TAU; pts.push([Math.cos(q) * (9 + (i % 2) * 2.4), Math.sin(q) * (9 + (i % 2) * 2.4), (i % 4 < 2 ? 0.8 : -0.8)]); } B.hoop(pts, 0.42, 5); B.endPart(); B.pop(); }
    B.pop();
    if (a >= 1 && a < 4){ B.push().at(-11, 6, 13.4); B.color('#f4f8fa').shine(1).mat('gloss'); B.lathe([[2.6, 0], [3, 0.6], [2.6, 5]], 8); steel(B); B.push().at(0, 0, 5).lathe([[2.8, 0], [2.6, 1.6], [0, 3]], 16).pop(); matte(B, '#2a2f33'); for (let i = 0; i < 5; i++) B.push().at(Math.cos(i * 1.26) * 1.1, Math.sin(i * 1.26) * 1.1, 7.2).sphere(0.32, 5, 3).pop(); B.pop(); }
    if (a >= 3 || par){
      B.push().at(4, -10, 12.4).rotX(Math.PI / 2 - 0.4);
      B.part(time => ({ rz: time * 4 }));
      const g = []; for (let i = 0; i < 40; i++){ const q = i / 40 * TAU, r = (i % 4) < 2 ? 5 : 3.9; g.push([Math.cos(q) * r, Math.sin(q) * r]); }
      brass(B); B.at(0, 0, -0.8).extrude(g, 1.6); steel(B, '#5c666b'); B.push().at(0, 0, 1.6).cyl(1.6, 1.4, 0.7, 12).pop(); matte(B, '#7a5410'); for (let i = 0; i < 5; i++) B.push().at(Math.cos(i * 1.26) * 2.8, Math.sin(i * 1.26) * 2.8, 1.62).disc(0.6, 8).pop();
      B.endPart();
      B.pop();
    }
    if (a >= 4 || par) ['#f4f7f8', '#3d3a38', '#bfe9ff', '#ffd166'].forEach((col, i) => { B.push().at(-12.6 + (i % 2) * 4.6, 3 + Math.floor(i / 2) * 4.4, 13.4); gloss(B, col); B.lathe([[2, 0], [2.2, 1.4], [1.6, 2.6], [0, 3.2]], 14); B.pop(); });
    if (b >= 1 && b < 3){ B.push().at(-1, -7.6, 14.4).rotZ(0.15); chrome(B); slab(B, roundPoly([[-6, -0.9], [4, -0.9], [5, -2.4], [8, -2.2], [6.4, -0.6], [6.4, 0.6], [8, 2.2], [5, 2.4], [4, 0.9], [-6, 0.9]], 0.5), 1); B.push().at(-6.4, 0, 0).torus(1.5, 0.6, 14, 5).pop(); B.pop(); }
    if (b >= 3 || par){ side(B, -12, 12.6, 11); B.color('#eef4f6').shine(0.7).mat('gloss'); B.lathe([[0, 0], [2.8, 0.6], [3.6, 2.4], [3.6, 9.6], [2.8, 11.4], [0, 12]], 20); met(); for (const z of [3, 9]) B.push().at(0, 0, z).torus(3.65, 0.35, 20, 4).pop(); B.pop(); B.color('#ffffff').shine(0.3); for (let i = 0; i < 5; i++) B.push().at(-1 + i * 0.7, 12.6 + (i % 2) * 1.6 - 0.8, 13.6 + (i % 3) * 0.6).sphere(1.3 + (i % 2) * 0.5, 9, 6).pop(); }
    if (cc >= 4 || par){
      B.push().at(-13, -3, 13.4).scale(cc >= 5 || par ? 1.25 : 1);
      if (isGold) gold(B); else steel(B, '#8e9aa0'); trim(B, 8, 10, 1.6, 0.3, 0.5); trim(B, 8, 10, 1.6, 7, 0.5); for (const [x, y] of [[-4, -5], [4, -5], [4, 5], [-4, 5], [0, -5], [0, 5], [-4, 0], [4, 0], [-4, -2.5], [-4, 2.5], [4, -2.5], [4, 2.5]]) B.tube([[x * 0.97, y * 0.97, 0.3], [x * 0.97, y * 0.97, 7]], 0.3, 5); for (const y of [-2.5, 0, 2.5]) B.tube([[-4, y, 7], [4, y, 7]], 0.3, 5); B.color('#f2c14e').shine(0.4).mat('gloss'); prism(B, [[-2, 0.4], [2.4, 0.4], [2.4, 3]], 3, 0.2);
      B.pop();
    }
    return B;
  }

  /* ---------------- Pet Basket ---------------- */
  function fish3d(B, tier, isGold){
    const R = tier >= 4 ? 7.8 : tier >= 3 ? 7.1 : 6.4, S = tier >= 4 ? 1.35 : 1;
    B.push().at(0, 0, R);
    rough(B, '#e8c98a'); B.push().at(0, 0, -R * 0.84).scale(1, 1, 0.35).sphere(R * 0.55, 14, 6).pop(); B.color('#5aa84a').shine(0.2); for (const [x, y, h] of [[-2.4, 1.4, 5], [-1.6, 2.2, 3.6], [2.6, -1.6, 4]]) B.tube([[x, y, -R * 0.7], [x + 0.5, y, -R * 0.7 + h * 0.5], [x - 0.2, y, -R * 0.7 + h]], [0.5, 0.4, 0.1], 5);
    B.part(time => ({ x: Math.sin(time * 4) * 1.4, rz: Math.cos(time * 4) * 0.35 }));
    if (isGold) gold(B); else gloss(B, tier >= 4 ? '#7f95a3' : tier >= 2 ? '#8f8a4a' : '#ff8f26');
    B.push().scale(S); B.push().rotY(Math.PI / 2).at(0, 0, -3.4).scale(1.05, 0.72, 1).lathe([[0, 0], [1, 0.8], [2.3, 3], [2.4, 4.4], [1.6, 6.4], [0, 7.4]], 16, { caps: false }).pop();
    B.push().at(-3, 0, 0).rotX(Math.PI / 2).at(0, 0, -0.25).extrude([[0.4, 0], [-3.2, 2.6], [-2.2, 0], [-3.2, -2.6]], 0.5).pop(); B.push().at(0.6, 0, 1.8).rotX(Math.PI / 2).at(0, 0, -0.2).extrude(tier >= 4 ? [[1.6, 0], [-1.4, 3], [-1.6, 0]] : [[2, 0], [0, 1.6], [-1.6, 0]], 0.4).pop();
    if (tier < 4 && !isGold){ B.color('#ffffff').shine(0.4); for (const z of [2.4, 5]) side(B, z - 3.4, 0, 0).scale(1.06, 0.74, 1).torus(2.2, 0.32, 16, 4).pop(); }
    gloss(B, '#ffffff'); for (const sd of [-1, 1]) B.push().at(2.2, sd * 1.25, 0.7).sphere(0.75, 8, 5).pop(); matte(B, '#12181c'); for (const sd of [-1, 1]) B.push().at(2.6, sd * 1.65, 0.8).sphere(0.42, 6, 4).pop();
    if (tier >= 5 || isGold){ matte(B, '#ffffff'); for (let i = 0; i < 4; i++) B.push().at(3.2, -0.9 + i * 0.6, -0.6).rotX(Math.PI).cyl(0.3, 0, 0.8, 4).pop(); }
    B.pop();
    B.endPart();
    B.color('#4ab4ec', 0.34).shine(0.9).mat('gloss'); B.push().scale(1, 1, 0.8).sphere(R * 0.94, 24, 12).pop();
    B.color('#e8f6fc', 0.2).shine(1).mat('gloss'); B.sphere(R, 26, 14); B.color('#dff4ff', 0.7); B.push().at(0, 0, R * 0.86).torus(R * 0.52, 0.45, 24, 5).pop();
    B.pop();
    return B;
  }
  function cat3d(B, tier, isGold){
    const fur = isGold ? '#ffd166' : tier >= 4 ? '#2f2a38' : tier >= 2 ? '#d0812f' : '#f0a24e', dark = isGold ? '#c98f1f' : tier >= 4 ? '#17131d' : '#9a5a1e', coat = c0 => (isGold ? gold(B) : B.color(c0).shine(0.06).glow(0).mat('rough'));
    B.push().scale(tier >= 4 ? 1.2 : 1);
    /* a loaf of a body, a curled tail, folded paws, a round head */
    coat(fur); B.push().at(1, 1.4, 3.2).scale(6.8, 4.8, 3.8).sphere(1, 20, 11).pop();
    if (tier < 4) { coat(dark); for (const x of [0, 2.4, 4.6]) B.push().at(x, 1.4, 3.2).scale(0.5, 4.86 * Math.sqrt(1 - ((x - 1) / 6.8) ** 2), 3.86 * Math.sqrt(1 - ((x - 1) / 6.8) ** 2)).sphere(1, 8, 12).pop(); }
    coat(fur); B.push().at(6.6, 3, 2.4);
    B.part(time => ({ rz: Math.sin(time * 3) * 0.4 }));
    B.tube([[0, 0, 0], [3, 2, 0.6], [3.6, -1.5, 1.4], [2, -4, 2]], [1.2, 1.1, 1, 0.8], 9); coat(isGold ? fur : tier >= 4 ? fur : '#ffffff'); B.push().at(2, -4, 2).sphere(0.95, 8, 5).pop();
    B.endPart();
    B.pop();
    coat(isGold ? fur : tier >= 4 ? fur : '#ffffff'); for (const y of [-2, 1.6]) B.push().at(-5, y, 1.2).scale(1.6, 1, 0.8).sphere(1.2, 10, 6).pop();
    B.push().at(-3.4, -1.6, 6.8);
    coat(fur); B.scale(1, 1.1, 0.95).sphere(3.9, 20, 11);
    for (const sx of [-1, 1]){ coat(fur); B.push().at(0.5, sx * 2.3, 2.6).rotX(-sx * 0.4).cyl(1.6, 0, 3, 8).pop(); matte(B, '#f59aa8'); B.push().at(-0.2, sx * 2.35, 2.7).rotX(-sx * 0.4).cyl(0.95, 0, 2.2, 6).pop(); }
    coat(isGold ? fur : tier >= 4 ? '#4a4256' : '#fff4e4'); B.push().at(-2.9, 0, -0.9).scale(0.8, 1.35, 0.9).sphere(1.4, 10, 6).pop(); matte(B, '#e0607a'); B.push().at(-3.9, 0, -0.3).sphere(0.42, 6, 4).pop();
    for (const sx of [-1, 1]){ B.push().at(-3.1, sx * 1.55, 0.8); if (tier >= 4 || isGold) lit(B, '#ffe14a', 0.8); else lit(B, '#7fd04a', 0.35); B.sphere(0.95, 10, 6); matte(B, '#101010'); B.push().at(-0.62, 0, 0).scale(0.6, 0.45, 1).sphere(0.75, 6, 4).pop(); B.pop(); matte(B, '#ffffff'); for (const d of [-0.12, 0.14]) B.tube([[-3.4, sx * 1, -0.8], [-3.4, sx * 4, -0.8 + d * 6]], 0.09, 3); }
    if (tier >= 5 || isGold){ matte(B, '#ffffff'); for (const sx of [-1, 1]) B.push().at(-3.6, sx * 0.7, -1.4).rotX(Math.PI).cyl(0.4, 0, 1.8, 5).pop(); }
    B.pop();
    B.pop();
    return B;
  }
  function bird3d(B, tier, isGold){
    const fe = isGold ? '#ffd166' : tier >= 5 ? '#d9702a' : tier >= 4 ? '#5a3a1e' : tier >= 3 ? '#8a5a2e' : tier >= 2 ? '#a08060' : '#b08a62', coat = c0 => (isGold ? gold(B) : B.color(c0).shine(0.08).glow(0).mat('rough')), sh = k => Art.look3d.shade(fe, k);
    B.push().scale(tier >= 5 || isGold ? 1.35 : tier >= 4 ? 1.15 : 1);
    coat(fe); B.push().at(-0.4, 0, 3.8).rotY(-0.25).scale(5, 3.3, 3.4).sphere(1, 18, 10).pop(); coat(isGold ? fe : sh(0.35)); B.push().at(1.8, 0, 3.2).scale(3, 2.6, 2.6).sphere(1, 14, 8).pop();
    for (const sd of [-1, 1]){
      B.push().at(0, sd * 2.6, 5);
      B.part(time => ({ rx: sd * (0.35 + Math.sin(time * 5) * 0.4) }));
      for (let i = 0; i < 4; i++){ coat(sh(-0.08 - i * 0.07)); B.push().at(-0.4 - i * 1.15, sd * (2.4 + (3 - i) * 0.5), -i * 0.12).rotZ(sd * (0.5 + i * 0.22)).scale(1.1, 3 - i * 0.3, 0.32).sphere(1, 10, 5).pop(); }
      B.endPart();
      B.pop();
    }
    for (const y of [-0.7, 0, 0.7]){ coat(sh(-0.2)); B.push().at(-5.6, y, 3.6).rotZ(-y * 0.35).rotY(-0.2).scale(2.4, 0.75, 0.3).sphere(1, 9, 5).pop(); }
    B.push().at(4, 0, 7); coat(tier >= 4 && !isGold ? '#f7f2e8' : fe); B.sphere(2.8, 16, 9);
    B.push().at(2.2, 0, -0.2); gloss(B, '#f5b323'); B.push().rotY(Math.PI / 2 + 0.25).cyl(1.1, 0.1, 2.8, 8).pop(); B.pop();
    for (const sd of [-1, 1]){ gloss(B, '#ffffff'); B.push().at(1.5, sd * 1.6, 0.8).sphere(0.85, 9, 5).pop(); matte(B, '#12181c'); B.push().at(2, sd * 2, 0.9).sphere(0.5, 7, 4).pop(); if (tier >= 3) { coat(sh(-0.35)); B.push().at(1.7, sd * 1.6, 1.7).rotZ(-sd * 0.5).rotY(0.3).box(1.8, 0.5, 0.45).pop(); } }
    if (tier === 2){ brass(B); B.push().at(2.2, -2.2, 0.9).rotZ(-0.7).rotY(Math.PI / 2).torus(1.4, 0.25, 14, 4).pop(); }
    B.pop();
    gloss(B, '#f5a020'); for (const sd of [-1, 1]){ B.tube([[0, sd * 1.2, 1.4], [0.5, sd * 1.2, 0.3]], 0.35, 5); for (const q of [-0.5, 0, 0.5]) B.tube([[0.5, sd * 1.2, 0.3], [1.9, sd * 1.2 + q, 0.15]], 0.22, 4); }
    B.pop();
    return B;
  }
  function pets(B, c){
    const [a, b, cc] = c.up, par = c.par, isGold = par;
    /* the broom, lying against it: bundled straw, a red binding */
    B.push().rotZ(-0.7);
    wood(B, '#a86c38'); B.tube([[-2, -9, 11], [-2, -26, 3]], 1, 9);
    B.push().at(-2, -26, 3).rotX(Math.PI / 2 + 0.2); B.color('#e8bf55').shine(0.05).mat('rough'); B.loft([[rrPts(3.4, 3, 1.3, 0, 3), 0], [rrPts(7, 3.6, 1.6, 0, 3), 2.4], [rrPts(11, 4, 1.8, 0, 3), 7], [rrPts(13.4, 4, 1.6, 0, 3), 10.6]]); matte(B, '#c9282c'); for (const z of [2.2, 3.8]){ B.push(); trim(B, 7.6 + (z - 2.2) * 1.4, 4.2, 1.8, z, 0.4); B.pop(); } matte(B, '#a87a2a'); for (let i = -3; i <= 3; i++) B.tube([[i * 0.9, 2.05, 4.6], [i * 1.75, 2.05, 10.4]], 0.16, 3); B.pop();
    B.pop();
    /* the basket: woven walls, a braided rim, a scalloped cushion with buttons */
    B.push().scale(1, 13.4 / 16, 1);
    B.body().shine(0.1).mat('weave'); B.lathe([[13, 0], [15, 1.6], [16.2, 6], [16.6, 8, 1], [15.4, 8.2, 1], [14.4, 5.4]], 44, { caps: false }); B.body(0.7); B.disc(13.4, 30);
    for (const d of [0, 1]){ const p = []; for (let i = 0; i < 60; i++){ const q = i / 60 * TAU, s = Math.sin(i / 60 * TAU * 15 + d * Math.PI); p.push([Math.cos(q) * (16 + s * 0.55), Math.sin(q) * (16 + s * 0.55), 8.6 + Math.cos(i / 60 * TAU * 15 + d * Math.PI) * 0.5]); } if (par) gold(B); else B.body(d ? 1.12 : 0.92).shine(0.12).mat('rough'); B.hoop(p, 0.95, 6); }
    B.push().at(0, 0, 4.4); B.color(par ? '#a8272c' : '#d23a3c').shine(0.12).mat('rough'); for (let i = 0; i < 12; i++){ const q = i / 12 * TAU; B.push().at(Math.cos(q) * 10.6, Math.sin(q) * 10.6, 0.8).scale(1, 1, 0.75).sphere(3.5, 12, 7).pop(); } B.scale(12, 12, 2.2).dome(1, 26, 6); B.pop();
    for (const [x, y] of [[0, 0], [-6, -4], [6, -4], [-6, 5], [6, 5]]){ if (par) gold(B); else gloss(B, '#fff3dc'); B.push().at(x, y, 6.6 - Math.hypot(x, y) * 0.1).scale(1, 1, 0.5).sphere(0.95, 9, 5).pop(); }
    B.pop();
    const z0 = 5.8;
    if (a >= 1 || par){ B.push().at(b >= 1 || cc >= 1 || par ? -6 : 0, b >= 1 || cc >= 1 || par ? 2.5 : 0, z0 - 0.4); fish3d(B, par ? 5 : a, isGold); B.pop(); }
    if (b >= 1 || par){ B.push().at(a >= 1 || par ? 5 : 1, a >= 1 || par ? 0 : 1, z0); cat3d(B, par ? 5 : b, isGold); B.pop(); }
    if (cc >= 1 || par){ B.push().at(10, -9.6, 9.2).rotZ(0.5); bird3d(B, par ? 5 : cc, isGold); B.pop(); }
    if (a === 0 && b === 0 && cc === 0 && !par){ /* nobody home: a ball of yarn and a bone */
      B.push().at(-3.6, 0, z0 + 3.4); B.color('#5ab4d9').shine(0.1).mat('rough'); B.sphere(3.6, 18, 10); B.color('#8fd4ee').shine(0.1); for (let i = 0; i < 6; i++) B.push().rotX(i * 0.7).rotY(i * 1.1).torus(3.55, 0.3, 22, 4).pop(); B.pop();
      B.push().at(5.4, 2.4, z0 + 1.9).rotZ(0.6); gloss(B, '#fbf3e0'); B.tube([[-3.4, 0, 0], [3.4, 0, 0]], 0.95, 9); for (const s of [-1, 1]) for (const y of [-1, 1]) B.push().at(s * 3.8, y * 1.05, 0).sphere(1.45, 10, 6).pop(); B.pop();
    }
    return B;
  }

  /* ---------------- Lobster Tank ---------------- */
  function lobster(B, c){
    const [a, b, cc] = c.up, par = c.par, G = c.gold || par;
    const water = par ? '#3a6aa8' : a >= 3 ? (a >= 4 ? '#3a2a6a' : '#2a4a7a') : b >= 3 ? '#9fd8f0' : '#52b4e0';
    const red = par ? '#ffcf4d' : '#e23a26', shell = k => { if (par) gold(B); else B.color(Art.look3d.shade(red, k || 0)).shine(0.7).glow(0).mat('gloss'); };
    /* a cabinet base, a steel-cornered tank */
    wood(B, par ? '#a57412' : '#6e4426'); B.rbox(32, 32, 2.6, 5.4, 0.6); if (G) gold(B); else steel(B, '#8aa4b0'); B.push().at(0, 0, 2.6); trim(B, 30.6, 30.6, 5, 0.3, 0.7); trim(B, 30.4, 30.4, 5, 14.6, 0.85); for (const [x, y] of [[-14.2, -14.2], [14.2, -14.2], [14.2, 14.2], [-14.2, 14.2]]) B.push().at(x * 0.98, y * 0.98, 0).cyl(0.75, 0.75, 14.6, 8).pop(); B.pop();
    front(B, 0, 16.02, 1.3); brass(B); B.rbox(10, 1.8, 0.4, 0.6, 0.1); B.pop();
    /* sand, stones, weed, a little sunken pot */
    rough(B, '#ecd6a4'); B.push().at(0, 0, 2.5).rbox(28.4, 28.4, 1, 3.8, 0.4).pop();
    for (let i = 0; i < 9; i++){ const an = i * 2.4 + 0.5, r = 7 + (i * 3.7) % 6; rough(B, ['#8f9aa0', '#b8a888', '#6f7a80'][i % 3]); B.push().at(Math.cos(an) * r, Math.sin(an) * r, 3.4).scale(1.3, 1, 0.8).sphere(1.3 + (i % 3) * 0.4, 9, 6).pop(); }
    B.color('#3f9a4a').shine(0.2); for (const [x, y, h] of [[-11, -9, 9], [-9.6, -10.6, 7], [-12, -6.6, 6], [10.6, -11, 8], [12, -8.6, 6]]) B.tube([[x, y, 3], [x + 0.9, y + 0.3, 3 + h * 0.4], [x - 0.5, y, 3 + h * 0.75], [x + 0.4, y, 3 + h]], [0.7, 0.8, 0.6, 0.1], 6);
    rough(B, '#7f8b92'); B.push().at(-2, 0, 3).scale(1.5, 1.15, 0.8).dome(5.6, 16, 6).pop();
    if (a >= 3 || par){
      for (let i = 0; i < 4; i++){
        const x0 = -10 + i * 6.4;
        B.push().at(x0, 9, 3);
        B.part(time => ({ rz: Math.sin(time * 2 + i) * 0.4, rx: Math.sin(time * 1.6 + i) * 0.15 }));
        const tc = a >= 4 || par ? '#b85ae6' : '#dd7fe0'; lit(B, tc, 0.2); B.mat('gloss'); const p = [[0, 0, 0], [1, -1, 4], [3, -2, 8], [4, -1, 11], [3, 1, 12.4], [1.8, 0.6, 11.6]]; B.tube(p, [1.7, 1.4, 1.1, 0.8, 0.5, 0.25], 9); lit(B, '#ffd6f5', 0.3); for (let k = 1; k < 4; k++) B.push().at(p[k][0] - 0.2, p[k][1] + 1.2 - k * 0.12, p[k][2]).sphere(0.55 - k * 0.08, 6, 4).pop();
        B.endPart();
        B.pop();
      }
      if (a >= 5 || par){ B.push().at(-6, 7.4, 5); lit(B, '#ffd166', 0.45); B.sphere(3, 16, 9); matte(B, '#12081f'); B.push().at(0.4, 1.8, 1.5).rotZ(0.2).scale(0.3, 1, 1).sphere(1.7, 10, 6).pop(); B.pop(); }
    }
    /* the lobster: plated tail, ridged shell, jointed legs, long feelers, claws up out of the water */
    B.push().at(1.5, 0, 8.4).scale(0.82);
    for (let i = 1; i <= 5; i++){ shell(i % 2 ? 0 : -0.12); B.push().at(-1 - i * 2.3, 0, -0.35 * i).rotY(-0.1 * i).scale(1.7, 3.9 - i * 0.36, 2.3 - i * 0.2).sphere(1, 16, 9).pop(); }
    shell(-0.1); for (const q of [-0.7, -0.35, 0, 0.35, 0.7]) B.push().at(-13, 0, -2.2).rotZ(Math.PI + q).at(2.2, 0, 0).scale(2.3, 1, 0.4).sphere(1, 10, 5).pop();
    shell(); B.push().at(2, 0, 0.4).scale(6, 4.5, 3.6).sphere(1, 22, 12).pop(); shell(-0.18); B.push().at(1, 0, 0.5).scale(0.4, 4.56, 3.66).sphere(1, 8, 14).pop(); shell(0.2); for (const [x, y] of [[4, 1.4], [3, -1.6], [5, -0.6], [-0.6, 1.8], [-1.2, -1.4]]) B.push().at(x, y, 3.5).sphere(0.45, 6, 4).pop(); B.push().at(7.4, 0, 1.4).rotY(Math.PI / 2 - 0.3).cyl(0.7, 0, 2.6, 6).pop();
    if (b >= 4 || par){ if (b >= 5 || par) gold(B); else steel(B, '#bfe9ff'); B.push().at(1.4, 0, 0.7).scale(5, 4.9, 3.9).dome(1, 20, 7).pop(); brass(B); for (const s of [-1, 1]) for (const x of [-1.4, 1.4, 4]) B.push().at(x, s * 3.4, 3).sphere(0.5, 7, 4).pop(); }
    if (b === 3){ B.color('#e6f6ff').shine(1).glow(0.2).mat('gloss'); for (let i = -1; i <= 1; i++) B.push().at(2 + i * 2.2, 0, 3.6).cyl(1, 0, 3.4, 6).pop(); }
    shell(-0.08); for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) B.tube([[i * 2 - 1, sd * 3.4, 0], [i * 2 - 1.6, sd * 6.4, 1.2], [i * 2 - 2.4, sd * 8, -2], [i * 2 - 2.8, sd * 8.4, -5.4]], [0.65, 0.6, 0.45, 0.2], 6);
    for (const sd of [-1, 1]){ shell(); B.tube([[7, sd * 1.4, 1.4], [10.6, sd * 4, 6], [11, sd * 8.4, 8.6], [8, sd * 12.4, 8.8]], [0.45, 0.35, 0.28, 0.12], 5); B.tube([[6.4, sd * 1.5, 2], [6.8, sd * 1.9, 3.8]], 0.4, 6); gloss(B, '#101418'); B.push().at(6.8, sd * 1.9, 4.2).sphere(0.95, 10, 6).pop(); }
    for (const sd of [-1, 1]){
      const big = sd > 0, k = big ? 1.25 : 1;
      B.push().at(5.6, sd * 3.6, 0.8).rotZ(sd * 0.35);
      shell(-0.06); B.tube([[0, 0, 0], [2.4, 0, 2.2], [3.4, 0, 6], [5.4, 0, 9.4]], [1.3, 1.1, 1.4, 1.2], 10); B.push().at(3, 0, 4.4).sphere(1.5, 10, 6).pop();
      B.push().at(5.4, 0, 9.8).rotY(-0.15).scale(k); shell();
      const palm = roundPoly([[-1, -1.2], [2, -2.6], [6, -2.4], [9.4, -0.4], [6.4, 0], [4.6, 0.5], [4.4, 1.6], [2, 2.4], [-1, 1.2]], 0.8).map(p => [p[0], p[1] * sd]); B.push().at(0, 0, -1.3).loft([[inset(palm, 0.8), 0], [palm, 0.9], [palm, 1.7], [inset(palm, 0.8), 2.6]]).pop();
      B.push().at(4, sd * 1.5, 0); B.part((time, t) => ({ rz: sd * (t && t.fireAnim > 0 ? 0.4 : 0.08 + 0.12 * Math.sin(time * 3 + sd)) })); const th = roundPoly([[-0.4, -0.6], [2.6, -0.3], [5.2, -0.9], [3, 1.4], [0, 1.4]], 0.5).map(p => [p[0], p[1] * sd]); B.push().at(0, 0, -0.9).loft([[inset(th, 0.4), 0], [th, 0.5], [th, 1.3], [inset(th, 0.4), 1.8]]).pop(); matte(B, '#fff3e0'); for (let i = 0; i < 3; i++) B.push().at(1 + i * 1.2, -sd * 0.5, 0).sphere(0.32, 5, 3).pop(); B.endPart(); B.pop();
      B.pop(); B.pop();
    }
    B.part(null, ready);
    B.push().at(9.6, 7, 11.8);
    if (b >= 4 || par) B.color('#bfe9ff').shine(1).glow(0.25).mat('metal'); else chrome(B); B.tube([[-2, 0, 0], [7.4, 0, 0]], [0.45, 0.55], 7); slab(B, roundPoly([[7, -0.5], [8.4, -1.9], [9.4, -1.9], [9.4, 1.9], [8.4, 1.9], [7, 0.5]], 0.4), 0.6); for (const dy of [-1.6, -0.53, 0.53, 1.6]) B.tube([[9, dy, 0], [13, dy, 0]], [0.32, 0.12], 5);
    B.pop();
    B.endPart();
    B.pop();
    if (b >= 2 || par) for (const [x, y, q] of [[-8, -8, 0.4], [7, 9, 1], [-9, 6, 0.1]]){ B.push().at(x, y, 14.4).rotZ(q).rotX(0.12); B.color('#eafaff', 0.72).shine(1).mat('gloss'); B.rbox(5.4, 5.4, 4.6, 1.2, 1, 1); B.pop(); }
    for (let i = 0; i < 5; i++){
      B.push().at(-8 + i * 4, -6 + (i % 2) * 3, 4);
      B.part(time => { const k = cycle(time, 0.8, i * 0.21); return { z: k * 11, x: Math.sin(time * 4 + i) * 0.5, s: 0.6 + k * 0.8 }; });
      B.color('#ffffff', 0.55).shine(1); B.sphere(0.85, 10, 6);
      B.endPart();
      B.pop();
    }
    if (cc >= 3 || par){ B.push().at(11, -11, 18.4).rotZ(-0.4).rotY(Math.PI / 2 - 0.2); if (cc >= 5 || par) gold(B); else gloss(B, '#ffd0de'); B.lathe([[0, 0], [2.4, 0.8], [3.8, 2], [3.4, 3], [2.8, 3.2], [2.6, 4.4], [2, 4.8], [1.8, 6], [1.2, 6.4], [0, 8.4]], 16); matte(B, '#e87f9a'); B.push().at(-2.2, 0, 2).scale(0.7, 1.2, 1).sphere(1.8, 10, 6).pop(); B.pop(); }
    B.push().at(0, 0, 2.8); B.color(water, a >= 3 || par ? 0.52 : 0.38).shine(1).mat('gloss'); B.rbox(28.6, 28.6, 12.2, 4, 0.3); B.pop();
    B.push().at(0, 0, 2.8); B.color(par ? '#ffd166' : '#d4f0fb', par ? 0.26 : 0.16).shine(1).mat('gloss'); B.rbox(30, 30, 14.2, 5, 0.4); B.pop();
    return B;
  }
  /* the siren's sonar rings and its note, over the tank */
  function lobsterAfter(g, t, time, sc, up){
    if (t.icon || !up) return;
    const cc = up[2];
    const lf = Art.look3d.lowFx();
    if (cc >= 1 && !lf){ const k = (time * 0.6) % 1; circle(g, 0, -4, 6 + k * 14); g.strokeStyle = 'rgba(255,170,200,' + (0.6 * (1 - k)).toFixed(3) + ')'; g.lineWidth = 1.2; g.stroke(); }
    if (cc >= 4) Art.look3d.musicNote(g, -10, -20 + Math.sin(time * 3) * 1.5, 1, cc >= 5 ? '#ffd166' : '#ff8fc7');
  }

  /* ---------------- Chess Set ---------------- */
  const cub = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  /* a turned profile ([r, z] from the foot up) from the flat art's right-half outline */
  function halfProfile(half, upto){
    const out = [];
    let px = half[0][0], py = half[0][1];
    out.push([px, 1.1 - py]);
    for (let i = 1; i < half.length && (upto == null || i <= upto); i++){
      const s = half[i];
      if (s.length === 2){ px = s[0]; py = s[1]; out.push([px, 1.1 - py, 1]); }
      else { for (let k = 1; k <= 5; k++){ const t = k / 5; out.push([cub(px, s[0], s[2], s[4], t), 1.1 - cub(py, s[1], s[3], s[5], t)]); } px = s[4]; py = s[5]; }
    }
    return out;
  }
  const PROF = {};
  function pieceProfile(kind){
    if (PROF[kind]) return PROF[kind];
    const H = Art.look3d.PIECE_HALF;
    let p;
    if (kind === 'rook') p = halfProfile(H.rook, 7).concat([[8.7, 24.4, 1], [6.2, 24.4, 1], [6.2, 22.8, 1], [0, 22.8]]);
    else if (kind === 'queen' || kind === 'king') p = halfProfile(H.queen, 9).concat([[7.6, 29.4, 1], [3.4, 28.6, 1], [0, 28.6]]);
    else if (kind === 'knight') p = halfProfile(Art.look3d.FOOT.concat([[0, -3.9]]));
    else p = halfProfile(H[kind]);
    return PROF[kind] = p;
  }
  /* the knight's head in profile (x, height), facing -x */
  let KNIGHT = null;
  function knightOutline(){
    if (KNIGHT) return KNIGHT;
    const segs = [[7.6, -9.0, 8.2, -15.0, 6.2, -20.6], [5.2, -23.6, 3.4, -25.6, 1.0, -26.6], [1.7, -29.7], [-0.8, -27.2], [-1.0, -29.5], [-2.6, -26.6],
      [-5.4, -25.6, -8.0, -23.0, -9.6, -19.4], [-10.4, -17.8, -10.0, -16.0, -8.4, -15.6], [-7.0, -15.2, -5.6, -16.2, -4.2, -16.0], [-2.6, -14.4, -4.4, -10.8, -5.6, -8.4], [-6.4, -6.6, -6.6, -5.0, -6.2, -3.9]];
    let px = 6.2, py = -3.9;
    const out = [[px, 1.1 - py]];
    for (const s of segs){
      if (s.length === 2){ px = s[0]; py = s[1]; out.push([px, 1.1 - py]); }
      else { for (let k = 1; k <= 5; k++){ const t = k / 5; out.push([cub(px, s[0], s[2], s[4], t), 1.1 - cub(py, s[1], s[3], s[5], t)]); } px = s[4]; py = s[5]; }
    }
    out.pop();
    return KNIGHT = out;
  }
  /* a chess piece standing at the origin; its body takes the set's colour (col overrides it) */
  function piece3d(B, kind, o){
    o = o || {};
    const paint = () => { if (o.col) B.color(o.col).shine(0.7).glow(0).mat('gloss'); else B.body().shine(0.7).glow(0).mat('gloss'); };
    const dark0 = () => B.color(o.col ? Art.look3d.shade(o.col, -0.35) : '#b39a68').shine(0.5).glow(0);
    paint();
    B.lathe(pieceProfile(kind), 34);
    /* a felt pad under it and turned rings round its foot */
    matte(B, '#2f6b4a'); B.cyl(8.6, 8.6, 0.5, 26); if (o.trim || o.gold) gold(B); else dark0(); B.push().at(0, 0, 2.6).torus(8.7, 0.45, 32, 5).pop();
    const dark = () => B.color(o.col ? Art.look3d.shade(o.col, -0.45) : '#7a6a4e').shine(0.2).glow(0);
    if (kind === 'pawn'){ paint(); B.push().at(0, 0, 20.5).sphere(5.1, 18, 10).pop(); }
    else if (kind === 'rook'){
      paint(); for (let i = 0; i < 6; i++){ const q = i / 6 * TAU; B.push().at(Math.cos(q) * 7.3, Math.sin(q) * 7.3, 24.4).rotZ(q).box(2.8, 3.6, 2.7).pop(); }
      dark(); B.push().at(0, 7.5, 13).rotX(-Math.PI / 2 - 0.08).flat(rect(-1.1, -2.2, 2.2, 4.4)).pop();
      if (o.trim){ B.push().at(0, 0, 19.6); gold(B); B.torus(8.1, 0.65, 24, 5); B.pop(); }
      if (o.flag){ B.push().at(0, 0, 27); matte(B, '#4a3020'); B.cyl(0.45, 0.45, 7, 6); B.pop(); B.push().at(0, 0, 33.4); B.part(time => ({ rz: Math.sin(time * 6) * 0.3 })); B.rotX(Math.PI / 2); matte(B, '#e2383f'); B.at(0, 0, -0.2).extrude([[0, 0], [7.5, -1.2], [0, -3.4]], 0.4); B.endPart(); B.pop(); }
    } else if (kind === 'bishop'){
      if (o.glow) lit(B, '#ffd166', 0.8); else dark();
      B.push().at(1, 0, 24.2).rotY(-0.75).box(0.9, 6.4, 6.4).pop();
      if (o.trim) gold(B); else paint();
      B.push().at(0, 0, 32.4).sphere(1.9, 10, 6).pop();
      if (o.trim){ B.push().at(0, 0, 18.4); gold(B); B.torus(3.4, 0.55, 18, 4); B.pop(); }
    } else if (kind === 'queen'){
      for (let i = 0; i < 8; i++){ const q = i / 8 * TAU; B.push().at(Math.cos(q) * 7.4, Math.sin(q) * 7.4, 30.4); if (o.trim) lit(B, '#ffe08a', 0.3); else paint(); B.sphere(1.15, 8, 5); B.pop(); }
      paint(); B.push().at(0, 0, 28.6).scale(1, 1, 0.66).dome(3.8, 16, 5).pop(); B.push().at(0, 0, 33.4).sphere(2.2, 12, 7).pop();
      if (o.gem){ B.push().at(0, 4.6, 25.4); lit(B, '#9b5de5', 0.4); B.sphere(1.5, 10, 6); B.pop(); }
    } else if (kind === 'king'){
      if (o.trim) gold(B); else paint();
      B.push().at(0, 0, 28.4).cyl(7.2, 7.4, 1.6, 20).pop();
      paint(); B.push().at(0, 0, 29.6).scale(1, 1, 0.75).dome(4.6, 16, 5).pop();
      if (o.trim) gold(B); else paint();
      B.push().at(0, 0, 37).box(1.8, 1.8, 6).pop(); B.push().at(0, 0, 38).box(5.6, 1.8, 1.8).pop();
    } else if (kind === 'knight'){
      paint();
      B.push().rotX(Math.PI / 2).at(0, 0, -3).extrude(knightOutline(), 6).pop();
      B.color(o.gold ? '#c99a1c' : (o.col ? Art.look3d.shade(o.col, -0.3) : '#bfae88')).shine(0.3);
      B.tube([[6.8, 0, 10], [5.6, 0, 18], [3.6, 0, 24], [1.6, 0, 27.4]], 1.5, 6);
      matte(B, '#2a1a12'); for (const sd of [-1, 1]) B.push().at(-4.5, sd * 3.05, 22.7).sphere(0.95, 8, 5).pop();
      if (o.bridle){
        matte(B, '#5c3418'); B.hoop([[-3, -3.2, 24.7], [-8.4, -3.2, 18], [-8.4, 3.2, 18], [-3, 3.2, 24.7]], 0.45, 4);
        B.push().at(0, 0, 5.2); B.color(o.gold ? '#9b5de5' : '#2a9d8f').shine(0.3); B.cyl(7.2, 6.8, 3, 18); B.pop();
      }
      if (o.armor){
        B.color(o.gold ? '#f2c14e' : '#c9d2d6').shine(0.85);
        for (const sd of [-1, 1]) B.push().at(-5.6, sd * 3.1, 21.8).rotX(sd * Math.PI / 2).at(0, 0, -0.35).extrude([[2.6, 3.2], [-0.4, 3.6], [-3.4, 1.4], [-3.6, -0.6], [-1, -0.4], [1.8, 1.4]], 0.7).pop();
        lit(B, o.gold ? '#9b5de5' : '#e2383f', 0.15); B.tube([[1.2, 0, 28.4], [4, 0, 32], [7.6, 0, 33], [9.4, 0, 31.4]], [1.2, 1.3, 1, 0.4], 6);
      }
      if (o.crown){ B.push().at(-0.4, 0, 27.6); gold(B); B.cyl(2.6, 3, 1.6, 10); for (let i = 0; i < 5; i++){ const q = i / 5 * TAU; B.push().at(Math.cos(q) * 2.6, Math.sin(q) * 2.6, 1.6).cyl(0.7, 0, 2.2, 5).pop(); } B.pop(); }
    }
    return B;
  }
  function chessMain(up){ let p = -1, m = 0; for (let i = 0; i < 3; i++) if (up[i] > m){ m = up[i]; p = i; } return p; }
  const CH_KIND = ['rook', 'bishop', 'knight'];
  function chess(B, c){
    const up = c.up, par = c.par, L = Art.look3d;
    /* the square of board: a moulded walnut frame, inlaid squares of maple and rosewood, brass corners */
    footpads(B, 13, 13, 2);
    wood(B, '#5e3519'); pillow(B, [[35, 35, 2.6, 0.9], [36.4, 36.4, 3, 1.8], [36, 36, 3, 2.8], [34, 34, 2.4, 3.7]]); if (par || c.gold) gold(B); else brass(B); B.push().at(0, 0, 3.7).scale(1, 1, 0.5); trim(B, 31.6, 31.6, 0.6, 0, 0.5); B.pop();
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++){ B.push().at(-11.25 + i * 7.5, -11.25 + j * 7.5, 3.4).rotZ((i + j) % 2 ? 0 : Math.PI / 2); wood(B, (i + j) % 2 ? L.CH_DARK : L.CH_LIGHT).shine(0.5); B.rbox(7.4, 7.4, 0.45, 0.3, 0.12); B.pop(); }
    if (par || c.gold) gold(B); else brass(B); for (const [x, y, q] of [[-1, -1, 0], [1, -1, 1], [1, 1, 2], [-1, 1, 3]]) B.push().at(x * 17.2, y * 17.2, 1.4).rotZ(q * Math.PI / 2).at(1.6, 1.6, 0).rbox(5, 5, 2.6, 1.6, 0.6).pop();
    B.anchor(10);
    const hop = (time, t) => ({ z: t && t.fireAnim > 0 ? Math.sin(Math.min(1, Math.max(0, t.fireAnim / 0.2)) * Math.PI) * 2.4 : t && t.fire2 > 0 ? Math.sin(Math.min(1, Math.max(0, t.fire2 / 0.3)) * Math.PI) * 2.6 : 0 });
    /* a knight turns to face what it attacks */
    const faceAim = (time, t) => ({ rz: t && t.aimed && t.aim != null ? GL3D.turnFor(t.aim, 0) + Math.PI : 0 });
    const place = (kind, x, y, k, o, main) => {
      B.push().at(x, y, 3.6);
      if (main) B.part(hop);
      if (kind === 'knight') B.part(faceAim);
      B.scale(k);
      piece3d(B, kind, o);
      if (kind === 'knight') B.endPart();
      if (main) B.endPart();
      B.pop();
    };
    if (par){
      B.push().at(0, 0, 3.75); lit(B, '#d7a6ff', 0.6); B.scale(1, 0.9, 1).torus(12.4, 0.6, 30, 4); B.pop();
      place('queen', 0, 0, 0.94, { trim: true, gem: true }, true);
      return B;
    }
    const p = chessMain(up);
    if (p < 0){ place('pawn', 0, 0, 0.95, {}, true); return B; }
    const tier = up[p], kind = CH_KIND[p];
    let q = -1;
    for (let i = 0; i < 3; i++) if (i !== p && up[i] > 0) q = i;
    if (kind === 'rook'){
      if (tier >= 5){ place('king', -8, -7, 0.62, { trim: true }); place('rook', 2, 1.5, 1.04, { trim: true, flag: true }, true); }
      else if (tier >= 3){ place('king', -6.5, -6, 0.76, { trim: tier >= 4 }); place('rook', 4, 2.5, 0.88, { trim: tier >= 4 }, true); }
      else place('rook', 0, 0, 0.98, {}, true);
    } else if (kind === 'bishop'){
      if (tier >= 5){
        B.push().at(0, 0, 3.6 + 26.5); B.part(hop); B.part(time => ({ rz: time * 0.8 })); lit(B, '#ffd166', 0.85); B.torus(8.2, 0.5, 26, 4); B.endPart(); B.endPart(); B.pop();
        place('queen', -8, -7, 0.64, { trim: true, gem: true });
        place('bishop', 2, 1.5, 1.02, { trim: true, glow: true }, true);
      } else if (tier >= 3){ place('bishop', -6.5, -6, 0.8, { glow: tier >= 4, col: L.CH_EBONY }); place('bishop', 4, 2.5, 0.88, { glow: tier >= 4 }, true); }
      else place('bishop', 0, 0, 0.95, {}, true);
    } else {
      const o = { bridle: tier >= 3, armor: tier >= 4, gold: tier >= 5, crown: tier >= 5 };
      if (tier >= 5) o.col = L.mixHex('#f2c14e', '#ffffff', 0.25);
      place('knight', 0, 0, tier >= 5 ? 1.06 : 0.98, o, true);
    }
    if (q >= 0) place(CH_KIND[q], 10.5, 10.5, 0.5, {});
    return B;
  }

  /* ---------------- Chopsticks ---------------- */
  /* one chopstick along +x from its back end at the origin, L long and w thick, tapering to its tip */
  function stick3d(B, L, w, pal, o){
    o = o || {};
    const r0 = w / 2, r1 = w * 0.2, tp = 0.26, xt = L * (1 - tp), rt = r0 + (r1 - r0) * (1 - tp), sh = o.shine == null ? 0.35 : o.shine;
    const fin = () => { if (sh > 0.8) B.mat('metal'); else if (sh > 0.6) B.mat('gloss'); else B.mat('wood'); };
    B.color(pal.c).shine(sh).glow(0); fin(); B.tube([[0, 0, 0], [L * 0.02, 0, 0], [L * 0.4, 0, 0], [xt, 0, 0]], [r0 * 0.8, r0, r0 * 0.9, rt], 4); B.push().rotX(Math.PI / 4).tube([[L * 0.01, 0, 0], [L * 0.4, 0, 0], [xt, 0, 0]], [r0 * 0.96, r0 * 0.88, rt], 4).pop();
    if (L > 12){ B.color(Art.look3d.shade(pal.c, -0.3)).shine(sh); for (const q of [0.15, 0.18, 0.21]) B.push().at(L * q, 0, 0).rotY(Math.PI / 2).torus(r0 * 0.99, 0.16, 12, 4).pop(); }
    B.color(o.tip || pal.tip || pal.c).shine(o.tip ? 0.9 : sh).glow(0); if (o.tip) B.mat('metal'); else fin(); B.tube([[xt, 0, 0], [L - 0.6, 0, 0], [L, 0, 0]], [rt, r1 * 1.1, r1 * 0.5], 12);
    if (pal.node){ B.color(pal.node).shine(0.3); for (const q of [0.24, 0.52]){ const r = r0 + (r1 - r0) * q; B.push().at(L * q, 0, 0).rotY(Math.PI / 2).torus(r * 1.02, 0.22, 10, 3).pop(); } }
    const band = o.band || pal.band;
    if (band){ B.color(band).shine(0.8).glow(0); B.push().at(L * 0.09, 0, 0).rotY(Math.PI / 2).at(0, 0, -0.65).cyl(r0 * 1.07, r0 * 1.05, 1.3, 10).pop(); }
    return B;
  }
  /* a bamboo leaf lying flat */
  function leaf3d(B){ B.color('#6fae3a').shine(0.3).glow(0); slab(B, [[-4.5, 0], [-2, -1.6], [0, -2.2], [2, -1.6], [4.5, 0], [2, 1.6], [0, 2.2], [-2, 1.6]], 0.3); return B; }
  /* the rest the sticks lie on: its long side across them, centred on (x, 0), H tall */
  function rest3d(B, kind, x, hl, H){
    B.push().at(x, 0, 0);
    if (kind === 'bamboo'){
      const r = H / 2;
      B.color('#8fbf5a').shine(0.45).glow(0); B.push().at(0, 0, r).rotX(Math.PI / 2).at(0, 0, -hl).cyl(r, r, hl * 2, 16).pop();
      B.color('#4f7f2c').shine(0.3); for (const y of [-hl * 0.42, hl * 0.42]) B.push().at(0, y, r).rotX(Math.PI / 2).torus(r * 1.03, 0.32, 16, 3).pop();
      B.color('#c9e2a0').shine(0.2); for (const sd of [-1, 1]) B.push().at(0, sd * hl, r).rotX(-sd * Math.PI / 2).disc(r * 0.72, 14).pop();
    } else if (kind === 'lacquer' || kind === 'ebony'){
      B.color('#2a2220').shine(0.75).glow(0); B.rbox(7.2, hl * 2, H, 2.2, 1);
      if (kind === 'lacquer'){ B.push().at(0, 0, H + 0.02); B.color('#b8282c').shine(0.8); B.flat(rrPts(5, hl * 2 - 2.2, 1.4, 0, 3).map(p => [p[0], p[1]])); B.pop(); }
      else { gold(B); for (const sd of [-1, 1]) B.push().at(0, sd * (hl - 1.1), -0.05).box(7.4, 2.2, H + 0.15).pop(); }
    } else if (kind === 'ingot'){
      gold(B); B.push().scale(1.1, hl / 5.2, 1).lathe([[0, 0], [4.4, 0.3], [5.2, 1.8], [4.8, 3.4, 1], [3.4, 3.2], [2.6, 3.8], [1.6, 5], [0, 5.3]], 24).pop();
    } else if (kind === 'jade'){
      B.color('#3fae8a').shine(0.7).glow(0.05); B.rbox(8, hl * 2 + 1.2, H, 3.2, 1.4);
      gold(B); for (const sd of [-1, 1]) B.push().at(0, sd * (hl - 0.3), -0.05).box(8.2, 1.8, H + 0.15).pop();
    } else {
      /* porcelain, in the appliance's own colour (a skin changes it): a smiling fish with painted scales */
      enamel(B); const f = []; for (let i = 0; i < 26; i++){ const q = i / 26 * TAU; f.push([Math.cos(q) * (3.9 - 0.5 * Math.sin(q)), Math.sin(q) * hl * 0.92]); }
      B.loft([[inset(f, 1), 0], [f, 1.2], [f, H * 0.55], [inset(f, 0.8), H * 0.86], [inset(f, 2), H]]);
      B.push().at(0, -hl * 0.9, 0.4).extrude(roundPoly([[-1.2, 1], [1.2, 1], [4.2, -2.8], [0, -1.6], [-4.2, -2.8]], 0.7), H * 0.6).pop();
      B.color('#3f78c0').shine(0.6).mat('gloss'); for (let r2 = 0; r2 < 4; r2++) for (const x of r2 % 2 ? [-1.1, 1.1] : [0]) B.push().at(x, -hl * 0.5 + r2 * 2, H + 0.05 - Math.abs(x) * 0.12).rotZ(0.3).torus(0.95, 0.17, 9, 3, 2.6, 0).pop();
      for (const x of [-1.8, 1.8]){ matte(B, '#1d2b33'); B.push().at(x, hl * 0.66, H * 0.86).sphere(0.6, 8, 5).pop(); }
    }
    B.pop();
    return B;
  }
  function chopsticks(B, c){
    const L = L3(), S = L.chopStyle(c.up, c.par), pal = L.STICK_PAL[S.pal];
    const RX = 3, hl = S.pairs > 1 ? 11 : 9, RH = 5, back = -16, pivot = -15, bg = 3.2, open = 2.55;
    const shine = S.pal === 'gold' || S.pal === 'grand' ? 0.85 : S.pal === 'lacquer' || S.pal === 'ebony' ? 0.7 : 0.3;
    const o = { tip: S.tips ? '#f2c14e' : null, band: S.band ? '#b8282c' : null, shine };
    rest3d(B, S.rest, RX, hl, RH);
    if (S.leaf) for (const [x, y, a, s] of [[RX + 3.5, hl + 1.5, 0.6, 0.85], [RX + 6, hl - 1, -0.3, 0.7]]){ B.push().at(x, y, 0.3).rotZ(a).scale(s); leaf3d(B); B.pop(); }
    /* the sticks: back ends on the floor, lying over the rest, their tips raised past it; each closes on a pinch and
       darts forward on a flick */
    const z0 = S.w / 2, pitch = Math.atan2(RH, RX - back);
    const fan = S.pairs === 3 ? [-0.3, 0, 0.3] : S.pairs === 2 ? [-0.16, 0.16] : [0];
    for (const fa of fan){
      B.push().at(pivot, 0, 0).rotZ(fa).at(-pivot, 0, 0);
      for (const sd of [-1, 1]){
        const x0 = back + (sd > 0 ? 1.2 : 0), Ls = (S.len - (sd > 0 ? 1 : 0) - x0) / Math.cos(pitch);
        B.push().at(x0, sd * bg, z0).rotZ(Math.atan2(sd * (open - bg), Ls)).rotY(-pitch);
        B.part((time, t) => { const sh = L.chopShut(t); return { x: sh * 3 + L.chopJab(t), rz: -sd * sh * 0.062 }; });
        stick3d(B, Ls, S.w, pal, o);
        B.endPart();
        B.pop();
      }
      B.pop();
    }
    /* Ebony Tongs: a steel spring joins the back ends; the Legend hangs a red tassel off it */
    if (S.p === 1 && S.tier >= 4){
      steel(B, '#aeb8bc'); B.tube([[back + 1.5, -bg, z0 + 0.3], [back - 2.5, -bg - 0.6, z0 + 0.8], [back - 4.6, 0, z0 + 1.1], [back - 2.5, bg + 0.6, z0 + 0.8], [back + 2.5, bg, z0 + 0.3]], 0.8, 6);
      if (S.tier >= 5){
        matte(B, '#c9282c'); for (const d of [-1.6, -0.5, 0.6, 1.7]) B.tube([[back - 4.8, 0, z0 + 0.6], [back - 7, d * 0.8, 0.9], [back - 10.5, d * 1.6, 0.35]], 0.35, 4);
        gold(B); B.push().at(back - 4.8, 0, z0 + 0.9).sphere(1.3, 10, 6).pop();
      }
    }
    /* Golden Dragon: the back ends carved as dragon heads */
    if (S.p === 2 && S.tier >= 5) for (const sd of [-1, 1]){
      B.push().at(back - 1.2 + (sd > 0 ? 1.2 : 0), sd * bg, z0 + 0.3).rotZ(Math.PI + sd * 0.25);
      gold(B); B.push().scale(1.5, 1, 0.9).sphere(1.9, 12, 7).pop();
      for (const s2 of [-1, 1]) B.push().at(-1.4, s2 * 1, 1).rotY(-0.9).cyl(0.5, 0, 2.6, 6).pop();
      lit(B, '#d9332a', 0.3); for (const s2 of [-1, 1]) B.push().at(1.6, s2 * 0.9, 0.9).sphere(0.42, 6, 4).pop();
      B.pop();
    }
    /* Bamboo Tempest: leaves whirl round it */
    if (S.p === 0 && S.tier >= 5){
      B.push().at(2, 0, 9); B.part(time => ({ rz: time * 1.6 }));
      for (let i = 0; i < 5; i++){ B.push().rotZ(i / 5 * TAU).at(18, 0, (i % 2) * 2).rotZ(Math.PI / 2).rotX(0.45); leaf3d(B); B.pop(); }
      B.endPart(); B.pop();
    }
    if (c.par){
      B.push().at(2, 0, 10); B.part(time => ({ rz: time * 2.2 }));
      for (let i = 0; i < 2; i++){ B.push().rotZ(i * Math.PI).at(24, 0, 0); lit(B, '#fff6c2', 0.9); B.sphere(1.2, 8, 5); B.pop(); }
      B.endPart(); B.pop();
    }
    B.extent(32, 17);
    return B;
  }

  /* ---------------- Lazy Susan ---------------- */
  function susan(B, c){
    const [a, b, cc] = c.up, par = c.par, L = L3();
    const n = par ? 4 : 1 + (b >= 1 ? 1 : 0) + (b >= 3 ? 1 : 0);
    const R = 23, foot = 2.2, bear = 1.5, th = b >= 2 || par ? 3.6 : 2.8, z1 = foot + bear, top = z1 + th;
    /* the foot, and the bearing the board turns on (its balls show on Smooth Bearings) */
    wood(B, '#5a3a22'); B.lathe([[14.6, 0], [15, 0.7], [13.4, 1.6], [12.6, foot]], 40);
    steel(B, '#aab4b8'); B.push().at(0, 0, foot).cyl(12, 12, bear, 40).pop();
    if (a >= 1 || par){ steel(B, '#eef3f5'); for (let i = 0; i < 16; i++){ const q = i / 16 * TAU; B.push().at(Math.cos(q) * 12.2, Math.sin(q) * 12.2, foot + bear / 2).sphere(0.8, 8, 5).pop(); } }
    /* Centrifuge: a blue glow round the board's edge */
    if (a >= 5 && !par){ B.push().at(0, 0, z1 + th / 2); lit(B, '#7fd3ff', 0.8); B.torus(R + 0.5, 0.65, 48, 4); B.pop(); }
    /* the board's top sits on the turntable's spot, where its riders stand */
    B.anchor(top);
    B.extent(25.5, top + 18);
    B.part((time, t) => ({ rz: (t && t.spinA) || 0 }));
    B.push().at(0, 0, z1);
    B.body().shine(0.3).mat('wood'); B.lathe([[0, 0], [R - 2, 0], [R - 0.6, 0.5], [R, 1.3], [R - 0.3, th - 0.9], [R - 1, th], [0, th]], 60); B.body(0.74).shine(0.3).mat('wood'); B.push().at(0, 0, th * 0.5).torus(R - 0.05, 0.4, 60, 5).pop();
    B.at(0, 0, th);
    /* the lip round its edge: steel on Whirling Platter, gold on Grand Banquet, a carousel's red and cream panels */
    if (par){
      for (let i = 0; i < 16; i++){ B.push().rotZ((i + 0.5) / 16 * TAU).at(R - 1.7, 0, 0); B.color(i % 2 ? '#fff3dc' : '#c9363a').shine(0.45); B.box(2, 2 * Math.PI * (R - 1.7) / 16 + 0.05, 1); B.pop(); }
      B.push().at(0, 0, 1); gold(B); B.torus(R - 0.7, 0.4, 48, 4); B.torus(R - 2.7, 0.4, 48, 4); B.pop();
    } else {
      if (a >= 4) steel(B, '#c9d2d6'); else if (b >= 5) gold(B); else B.body(0.7).shine(0.4).mat('wood');
      B.torus(R - 1.6, b >= 2 ? 1.1 : 0.9, 60, 7);
    }
    /* rings of grain, and streaks that show it turning */
    /* inlaid woods: a ring of pale and dark wedges, a compass star in the middle */
    if (!par && b < 3) for (let i = 0; i < 24; i++){ const q0 = i / 24 * TAU, q1 = (i + 1) / 24 * TAU, p = (r2, q) => [Math.cos(q) * r2, Math.sin(q) * r2]; B.body(i % 2 ? 0.72 : 1.18).shine(0.35).mat('wood'); B.push().at(0, 0, 0.03).flat([p(17.4, q0), p(19.6, q0), p(19.6, q1), p(17.4, q1)]).pop(); }
    if (n === 1 && !par && a < 3 && cc < 4){ B.push().at(0, 0, 0.035); for (let i = 0; i < 8; i++){ const l = i % 2 ? 9 : 14.6; for (const s of [-1, 1]){ B.body(s > 0 ? 0.72 : 1.18).shine(0.35).mat('wood'); B.push().rotZ(i / 8 * TAU).flat([[0, 0], [2.6, s * 1.3], [l, 0]]).pop(); } } B.pop(); }
    B.body(0.84).shine(0.1); for (const r of [5.5, 10, 14.5, 18.5]) B.push().at(0, 0, 0.02).annulus(r - 0.18, r + 0.18, 48).pop();
    B.body(0.7).shine(0.1); for (const [r, a0, a1] of [[16.5, 0.3, 1.1], [8, 2.2, 3.0], [12.5, 4.1, 4.6], [19.8, 3.3, 3.8]]) B.push().at(0, 0, 0.05).scale(1, 1, 0.3).torus(r, 0.4, 10, 3, a1 - a0, a0).pop();
    /* Extra Leaf: the seam where the two halves meet */
    if (b >= 1 && !par){ B.body(0.55); B.push().at(0, 0, 0.06).flat(rect(-R + 2, -0.35, 2 * (R - 2), 0.7)).pop(); }
    /* Banquet Board: a lace doily round the edge */
    if (b >= 3 && !par){
      const outer = [], inner = [];
      for (let i = 0; i < 48; i++){ const q = i / 48 * TAU, r = 20.6 + (i % 2 ? 0 : 1.1); outer.push([Math.cos(q) * r, Math.sin(q) * r]); inner.push([Math.cos(q) * 17.4, Math.sin(q) * 17.4]); }
      B.push().at(0, 0, 0.08); B.color('#fffcf4').shine(0.1).glow(0.05); B.strip(outer, inner);
      B.body(); B.at(0, 0, 0.02); for (let i = 0; i < 24; i++){ const q = (i + 0.5) / 24 * TAU; B.push().at(Math.cos(q) * 19.3, Math.sin(q) * 19.3, 0).disc(0.65, 8).pop(); }
      B.pop();
    }
    /* Spin Cycle: a blue spiral inlaid in it; Sauce Cyclone: a swirl of sauce */
    if (!par && (a >= 3 || cc >= 4)){
      const sauce = cc >= 4 && cc >= a, pts = [];
      for (let i = 0; i <= 40; i++){ const q = i / 40, an = q * TAU * 1.5, r = 3 + q * 15.5; pts.push([Math.cos(an) * r, Math.sin(an) * r, 0.1]); }
      if (sauce) B.color(L.SAUCE_COL[cc]).shine(0.7).glow(0); else B.color('#4f86c6').shine(0.5).glow(0.1);
      B.push().scale(1, 1, 0.5); B.tube(pts, sauce ? 0.9 : 0.42, 5); B.pop();
    }
    /* the seats, marked out */
    if (par) B.color('#8a1a1e').shine(0.2); else B.body(0.62).shine(0.1);
    for (let i = 0; i < n; i++){ const q = i / n * TAU, r = n > 1 ? L.SEAT_RING[n] : 0; B.push().at(Math.cos(q) * r, Math.sin(q) * r, 0.1).annulus(7.15, 7.75, 32).pop(); }
    /* sauce cups between the seats; drips over the edge on Sticky Glaze; a gravy boat on Saucier Supreme */
    if (cc >= 1 && !par){
      const m = n === 3 ? 3 : 4, col = L.SAUCE_COL[cc];
      for (let i = 0; i < m; i++){
        const q = (i + 0.5) / m * TAU, x = Math.cos(q) * 18.5, y = Math.sin(q) * 18.5;
        if (cc >= 3){
          B.color(col).shine(0.7).glow(0);
          B.push().at(Math.cos(q) * 22.4, Math.sin(q) * 22.4, 0.1).scale(1.5, 1, 0.7).sphere(1.3, 8, 5).pop();
          B.push().at(Math.cos(q) * 23.1, Math.sin(q) * 23.1, -1.4).scale(0.8, 0.8, 1.6).sphere(0.9, 8, 5).pop();
        }
        B.push().at(x, y, 0);
        if (cc >= 5 && i === 0){
          B.rotZ(q + Math.PI / 2);
          B.color('#f6f1e6').shine(0.75).glow(0); B.push().scale(1.55, 1, 1).lathe([[0, 0], [2.6, 0.2], [3.3, 1.6], [3.2, 2.8, 1], [2.8, 2.8], [2.2, 1.2], [0, 1.2]], 18).pop();
          B.push().at(4.6, 0, 2.2).rotY(Math.PI / 2).at(0, 0, -0.6).cyl(1.1, 0.5, 2.6, 8).pop();
          B.push().at(-4.8, 0, 1.8).rotX(Math.PI / 2).torus(1.6, 0.4, 10, 4, Math.PI, Math.PI / 2).pop();
          B.color('#7a3a14').shine(0.8); B.push().at(0, 0, 2.3).scale(1.5, 1, 1).disc(2.6, 14).pop();
        } else {
          B.color('#f6f1e6').shine(0.75).glow(0); B.lathe([[0, 0], [2.9, 0], [3.4, 2.3], [3.6, 2.6, 1], [3.1, 2.6], [2.7, 0.9], [0, 0.9]], 16);
          B.color(col).shine(0.75); B.push().at(0, 0, 1.9).disc(2.85, 14).pop();
          if (cc >= 2 && i === 1){
            B.push().at(Math.cos(q + 1.4) * 5, Math.sin(q + 1.4) * 5, 0.9).rotZ(q).rotY(Math.PI / 2).at(0, 0, -3);
            B.color('#d9332a').shine(0.6); B.capsule(0.9, 6, 8); B.color('#4f9a45').shine(0.3); B.push().at(0, 0, -0.8).cyl(0.35, 0.35, 1.2, 6).pop();
            B.pop();
          }
        }
        B.pop();
      }
    }
    /* the carousel: brass poles between the seats, and a crown with a pennant in the middle */
    if (par){
      for (let i = 0; i < 4; i++){
        const q = (i + 0.5) / 4 * TAU;
        B.push().at(Math.cos(q) * 19.5, Math.sin(q) * 19.5, 0);
        gold(B); B.cyl(0.95, 0.95, 15, 10); B.torus(1.6, 0.45, 12, 4); B.push().at(0, 0, 16).sphere(1.9, 12, 7).pop();
        B.color('#c9363a').shine(0.5); for (const z of [4, 8, 12]) B.push().at(0, 0, z).torus(1.05, 0.35, 10, 3).pop();
        B.pop();
      }
      gold(B); B.push().scale(1, 1, 0.7).dome(5, 18, 6).pop(); B.push().at(0, 0, 3.4).cyl(0.5, 0.2, 7, 6).pop();
      B.push().at(0, 0, 10); B.part(time => ({ rz: Math.sin(time * 5) * 0.25 })); B.rotX(Math.PI / 2); matte(B, '#c9363a'); B.at(0, 0, -0.2).extrude([[0, 0], [7.5, -1.2], [0, -3.2]], 0.4); B.endPart(); B.pop();
    } else if (b >= 4 && n >= 3){
      /* the Two-Tier Stand: a little cake up on a stand in the middle */
      steel(B, '#c9d2d6'); B.cyl(1.2, 1.2, 5, 10);
      B.push().at(0, 0, 5); B.color('#f6f1e6').shine(0.7); B.lathe([[0, 0], [6.8, 0.2], [7.6, 0.9, 1], [7, 0.9], [0, 0.7]], 24);
      if (b >= 5){ gold(B); B.push().at(0, 0, 0.8).torus(7.3, 0.35, 32, 4).pop(); }
      B.color('#f4b8c8').shine(0.35); B.push().at(0, 0, 0.7).cyl(5.2, 5.2, 3.4, 24).pop();
      B.color('#ffffff').shine(0.4); B.push().at(0, 0, 4.1).torus(3.6, 0.5, 18, 4).pop();
      B.color('#d9232a').shine(0.8); B.push().at(0.4, -0.4, 5).sphere(1.5, 10, 6).pop();
      B.pop();
    } else if (n > 1){ steel(B, '#c9d2d6'); B.cyl(3, 2.6, 0.9, 16); B.push().at(0, 0, 0.9).scale(1, 1, 0.4).dome(2.6, 14, 4).pop(); }
    else { B.body(0.7).shine(0.2); B.push().at(0, 0, 0.06).disc(1.7, 12).pop(); }
    B.pop();
    B.endPart();
    return B;
  }
  /* the air streaming past a fast turntable's edge, and in the shop two arrows to show it turns */
  function susanAfter(g, t, time, sc, up){
    const a = up ? up[0] : 0, R = 23 * sc, CT = GL3D.CT, LK = Art.look3d;
    g.save(); g.scale(1, CT); g.lineCap = 'round';
    if (t.icon){
      g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 2;
      for (const a0 of [0.35, 0.35 + Math.PI]){
        const r = R - 6.5;
        g.beginPath(); g.arc(0, 0, r, a0, a0 + 1.5); g.stroke();
        const ex = Math.cos(a0 + 1.5) * r, ey = Math.sin(a0 + 1.5) * r, ta = a0 + 1.5 + Math.PI / 2;
        g.beginPath(); g.moveTo(ex + Math.cos(ta - 2.5) * 4, ey + Math.sin(ta - 2.5) * 4); g.lineTo(ex, ey); g.lineTo(ex + Math.cos(ta + 2.5) * 4, ey + Math.sin(ta + 2.5) * 4); g.stroke();
      }
    } else if ((a >= 2 || t.paragon) && !LK.lowFx()){
      const spin = t.spinA || 0;
      g.lineWidth = 1.4; g.strokeStyle = t.paragon ? 'rgba(255,209,102,0.75)' : a >= 5 ? 'rgba(127,211,255,0.75)' : 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 3; i++){ const an = spin + i * TAU / 3; g.beginPath(); g.arc(0, 0, R + 2.8, an - 0.9, an); g.stroke(); }
    }
    g.restore();
  }

  /* ---------------- Head Chefs ---------------- */
  function chef(B, c){
    const t = c.t, L = Art.look3d.CHEF_LOOK[t.type] || Art.look3d.CHEF_LOOK.chef_blaze, lvl = c.lvl || 1;
    const g10 = lvl >= 10, top = lvl >= 20, big = L.big ? 1.12 : 1;
    const skin = L.skin, skinD = Art.look3d.shade(L.skin, -0.25);
    /* the round mat in the chef's colour */
    B.color(L.scarf).shine(0.25); B.cyl(16.5, 16.5, 1.2, 36);
    B.push().at(0, 0, 1.22); B.color(Art.look3d.mixHex(L.scarf, '#ffffff', 0.45)).glow(0.1);
    for (let i = 0; i < 16; i++) B.push().rotZ(i / 16 * TAU).flat(rect(12.9, -1.3, 1.1, 2.6)).pop();
    B.pop();
    B.push().at(-1, 0, 1.2).scale(big);
    /* the body: a jacket (or Nonna's cardigan), buttons down the front */
    B.body().shine(0.3);
    B.push().at(-1.5, 0, 0).scale(1.05, 1.32, 1).lathe([[6.2, 0], [8.2, 1.4], [9, 6], [8.6, 10], [7, 12.6], [4, 13.8], [0, 14]], 22).pop();
    if (!L.shawl){ steel(B, '#aab4b9'); for (const sy of [-2.4, 2.4]) for (const z of [5, 8.5]) B.push().at(7.6, sy, z).sphere(0.75, 8, 5).pop(); }
    /* at the collar: a scarf, a bow tie, a brooch, or Bruno's apron */
    if (L.shawl){ B.push().at(7.4, 0, 11.2); gold(B); B.sphere(1.6, 10, 6); B.pop(); }
    else if (L.big){
      B.push().at(7.4, 0, 1.6).rotY(Math.PI / 2 - 0.1); matte(B, '#f1e6d6'); B.at(0, 0, -0.4).rbox(10, 11, 0.9, 1.6, 0.3); B.pop();
      matte(B, '#7a4a28'); for (const z of [3.6, 6, 8.4]) B.push().at(8.2, 0, z).box(0.3, 10, 0.6).pop();
      B.push().at(1.5, 0, 12.4); B.color(L.scarf).shine(0.3); B.scale(1, 1.25, 1).torus(5.2, 1.3, 18, 6); B.pop();
    } else if (t.type === 'chef_penny'){
      B.push().at(7.6, 0, 11.6).rotY(Math.PI / 2); gold(B); B.at(0, 0, -0.6).extrude([[0, 0], [-1.8, 3.6], [1.8, 3.6], [0, 0], [-1.8, -3.6], [1.8, -3.6]].slice(0, 3), 1.2); B.at(0, 0, 0).extrude([[0, 0], [-1.8, -3.6], [1.8, -3.6]], 1.2); B.at(0, 0, 0.6).sphere(1.2, 8, 5); B.pop();
    } else {
      B.push().at(1.5, 0, 12.4); B.color(L.scarf).shine(0.3); B.scale(1, 1.25, 1).torus(5.2, 1.3, 18, 6); B.pop();
      B.push().at(6.2, 0, 11.2).rotY(Math.PI / 2 - 0.5); B.color(L.scarf).shine(0.3); B.at(0, 0, -0.7).extrude([[0, -3], [4.4, 0], [0, 3]], 1.4); B.pop();
    }
    /* the left arm resting forward */
    B.body().shine(0.3); B.tube([[-1, -9.6, 11.6], [4, -10.4, 9.6], [8.6, -10.2, 8.6]], 2.6, 10);
    B.push().at(9.6, -10, 8.4); B.color(skin).shine(0.2); B.sphere(2.3, 10, 6); B.pop();
    /* the right arm holding the item out, pushing it forward to throw */
    B.part((time, tt) => ({ x: tt && tt.fireAnim > 0 ? 3 : 0 }));
    B.body().shine(0.3); B.tube([[-1, 9.6, 11.6], [5, 10.4, 10.6], [10.6, 10.2, 10.2]], 2.6, 10);
    B.push().at(11.6, 10, 10.2); B.color(skin).shine(0.2); B.sphere(2.3, 10, 6); B.pop();
    B.push().at(12.5, 10, 10.6);
    const notFired = (time, tt) => !(tt && tt.fireAnim > 0);
    if (L.item === 'pan'){
      matte(B, '#2e3437'); B.tube([[-1, 0, 0], [5, -0.6, 0.4]], 0.9, 6);
      B.push().at(9.5, -1.5, 0.2); steel(B, '#3d4549'); B.lathe([[0, 0], [5.4, 0.2], [5.8, 1.6, 1], [5.2, 1.6, 1], [4.8, 0.6], [0, 0.6]], 18); B.pop();
      B.push().at(9.5, -1.5, 0.9); flame(B, 7, 2.6, '#ffb347', '#ffe08a', 0); B.pop();
      B.part(null, notFired); B.push().at(9.5, -0.6, 1.4).rotZ(-0.4).rotY(Math.PI / 2).at(0, 0, -3); plastic(B, '#d9332a'); B.lathe([[0, 0], [1.2, 1], [1.1, 4.6], [0.3, 6.4], [0, 6.6]], 8); B.pop(); B.endPart();
    } else if (L.item === 'cone'){
      B.push().rotY(Math.PI / 2).at(0, 0, -1); matte(B, '#e0a956'); B.cyl(0.4, 3.2, 8.5, 12); B.pop();
      B.part(null, notFired);
      const SC = Art.look3d.SCOOP_COLORS;
      for (let i = 0; i < 4; i++){ B.part(null, (time, tt) => (((tt && tt.id) || 0) + Math.floor(time * 0.5)) % 4 === i); B.color(SC[i]).shine(0.4); B.push().at(10, 0, 0).sphere(4, 12, 8).pop(); B.endPart(); }
      B.endPart();
    } else if (L.item === 'coin'){
      B.push().at(6, 0, 1);
      B.part(time => ({ rz: time * 3 + ((c.t && c.t.id) || 0) }));
      gold(B); B.rotX(Math.PI / 2).at(0, 0, -0.6).cyl(4.4, 4.4, 1.2, 20); B.at(0, 0, 1.22); B.color('#a57412').shine(0.5); B.torus(3, 0.35, 16, 3);
      B.endPart();
      B.pop();
    } else if (L.item === 'sticks'){
      matte(B, '#c99a5b'); B.tube([[-1, -0.9, 0.3], [11.5, -2.4, 0.8]], 0.5, 5); B.tube([[-1, 0.9, 0.3], [11.5, 0.8, 0.8]], 0.5, 5);
      B.part(null, notFired);
      B.push().at(12.6, -0.8, 0); matte(B, '#fbfbf4'); B.scale(3.7, 2.5, 1.8).sphere(1, 12, 6); B.pop();
      B.push().at(12.8, -1.1, 1.4); B.color('#ff8c5a').shine(0.5); B.scale(3.4, 1.9, 0.8).sphere(1, 12, 6); B.pop();
      B.push().at(12.6, -0.8, 0); matte(B, '#1f3a2a'); B.scale(0.7, 1.05, 1.05).torus(2.6, 0.5, 12, 4); B.pop();
      B.endPart();
    } else if (L.item === 'spoon'){
      matte(B, '#a8763a'); B.tube([[-1, 0, 0], [8, -1, 0.6]], 0.85, 6);
      B.push().at(11.2, -1.3, 0.6); matte(B, '#d9a76a'); B.scale(1.35, 1, 1).lathe([[0, -0.8], [2, -0.6], [2.7, 0.4], [2.7, 0.7, 1]], 14, { caps: false }); B.pop();
      B.part(null, notFired); B.push().at(11.3, -1.4, 0.8); matte(B, '#c9302a'); B.scale(1.3, 1, 1).disc(2.1, 12); B.pop(); B.endPart();
    } else {
      /* Bruno's cleaver */
      matte(B, '#5a3a24'); B.push().rotY(Math.PI / 2).at(0, 0, -1).capsule(1.3, 7, 8).pop();
      B.part((time, tt) => ({ z: tt && tt.fireAnim > 0 ? 0 : 0.5 }));
      B.push().at(9.4, -1.3, 1.6).rotX(Math.PI / 2); steel(B, '#dfe7ea'); B.at(0, 0, -0.5).rbox(9.6, 8.2, 1, 1.2, 0.3); B.pop();
      B.endPart();
    }
    B.pop();
    B.endPart();
    /* the head, and what's on it */
    B.push().at(1, 0, 18.4);
    B.color(skin).shine(0.25); B.sphere(5.6, 18, 10);
    matte(B, '#2a2a2a'); for (const sd of [-1, 1]) B.push().at(4.6, sd * 1.9, 0.9).sphere(0.75, 8, 5).pop();
    B.color(skinD).shine(0.2); B.push().at(5.5, 0, -0.4).sphere(1.1, 8, 5).pop();
    if (L.hat === 'band'){
      matte(B, '#3a3036'); B.push().at(-0.3, 0, 0.6).dome(5.85, 18, 6).pop();
      B.push().at(0, 0, 2); B.color(g10 ? '#ffd166' : '#f4f4f0').shine(0.3); B.torus(5.8, 0.9, 22, 5); B.pop();
      B.color(g10 ? '#ffd166' : '#f4f4f0').shine(0.3); for (const sd of [-1, 1]) B.tube([[-5.6, sd * 0.8, 2], [-8.6, sd * 3, 0.4], [-9.6, sd * 3.6, -1.4]], 0.6, 4);
      B.push().at(5.9, 0, 2.2).rotY(Math.PI / 2); lit(B, '#e2383f', 0.2); B.disc(1.3, 10); B.pop();
      if (top){ B.push().at(0, 0, 6.6); lit(B, '#ffd166', 0.4); slab(B, starPoly(3, 1.3, 5), 0.8); B.pop(); }
    } else if (L.hat === 'bun'){
      matte(B, '#d7dadd'); B.push().at(-0.3, 0, 0.4).dome(6, 18, 6).pop();
      matte(B, '#e8eaec'); for (let i = 0; i < 8; i++){ const q = i / 8 * TAU; if (Math.cos(q) > 0.6) continue; B.push().at(Math.cos(q) * 5.2 - 0.3, Math.sin(q) * 5.2, 1.2).sphere(1.7, 8, 5).pop(); }
      B.push().at(-2, 0, 6.4); matte(B, '#c9cdd2'); B.sphere(3, 12, 7); B.pop();
      if (g10){ B.push().at(-2, 0, 6.6).rotZ(0.6).rotY(Math.PI / 2); gold(B); B.at(0, 0, -4).cyl(0.35, 0.35, 8, 6); B.pop(); }
      B.push().at(3, -4, 3.4); plastic(B, '#e2383f'); B.sphere(1.5, 8, 5); B.at(0.6, 0, 0.6); lit(B, '#ffd166', 0.3); B.sphere(0.6, 6, 4); B.pop();
      if (top){ B.push().at(-2, 0, 9.8); lit(B, '#ffd166', 0.4); slab(B, starPoly(2.6, 1.1, 5), 0.8); B.pop(); }
    } else if (L.hat === 'cap'){
      B.push().at(3.6, 0, -2.6).scale(1, 1.1, 1.2); matte(B, '#4a2a18'); B.sphere(3.6, 12, 7); B.pop();
      B.push().at(-0.4, 0, 3.4); matte(B, '#ffffff'); B.rbox(11.6, 8.6, 3.6, 3.6, 1.6); B.pop();
      B.push().at(-0.4, 0, 5.4); B.color(g10 ? '#ffd166' : '#c3cbcf').shine(0.4); B.box(10.4, g10 ? 1.4 : 0.9, 1.7); B.pop();
      if (top){ B.push().at(-0.4, 0, 7.4); lit(B, '#ffd166', 0.4); slab(B, starPoly(2.6, 1.1, 5), 0.8); B.pop(); }
    } else {
      /* the toque: a band, then the puff on top */
      B.push().at(-0.3, 0, 3.4);
      B.color(g10 ? '#ffd166' : '#e9edef').shine(g10 ? 0.8 : 0.3); B.cyl(5.4, 5.8, 3.4, 20);
      matte(B, '#ffffff'); for (let i = 0; i < 6; i++){ const q = i / 6 * TAU + 0.3; B.push().at(Math.cos(q) * 3.4, Math.sin(q) * 3.4, 4.6).sphere(3, 10, 6).pop(); }
      B.push().at(0, 0, 5.6).sphere(3.8, 12, 7).pop();
      if (top){ B.push().at(0, 0, 9.4); lit(B, '#ffd166', 0.4); slab(B, starPoly(3, 1.3, 5), 0.8); B.pop(); }
      B.pop();
    }
    B.pop();
    /* fired up: sparks off the shoulders */
    if (lvl >= 15) for (let i = 0; i < 3; i++){
      B.part(time => { const k = cycle(time, 0.9, i / 3), a = i * 2.1; return { x: Math.cos(a) * (12 + k * 8) - 2, y: Math.sin(a) * (13 + k * 8), z: 10 + k * 8, s: 1 - k * 0.6 }; }, (time, tt) => !(tt && tt.icon));
      const col = t.type === 'chef_blaze' ? (i % 2 ? '#ffb347' : '#ff5a1f') : t.type === 'chef_gelato' ? '#e8f7ff' : L.spark || '#ffd166';
      lit(B, col, 0.9); B.sphere(1.3, 8, 5);
      B.endPart();
    }
    B.pop();
    return B;
  }
  const chefDef = {
    build: chef,
    key: t => { const l = t.level || 1; return l >= 20 ? 'L3' : l >= 15 ? 'L2' : l >= 10 ? 'L1' : 'L0'; },
    body: (t, up, par, skin) => { const L = Art.look3d.CHEF_LOOK[t.type] || Art.look3d.CHEF_LOOK.chef_blaze; return skin && skin.body ? Art.look3d.mixHex(skin.body === 'rainbow' ? '#ff7a7a' : skin.body, '#ffffff', 0.55) : L.shawl || '#fbfaf5'; },
  };

  /* a sub under water: a blue sheen over it and bubbles rising */
  function subAfter(g, t, time){
    if (t.icon || !(t.s && t.s.submerged)) return;
    g.save(); g.rotate(t.rotNow || 0);
    rr(g, -23, -10, 46, 20, 10); g.fillStyle = 'rgba(90,175,230,0.2)'; g.fill();
    for (let i = 0; i < 3; i++){ const k = (time * 0.7 + i / 3) % 1; circle(g, -14 + i * 12, -6 - k * 8, 1 + k * 1.5); g.strokeStyle = 'rgba(230,248,255,' + (1 - k) * 0.8 + ')'; g.lineWidth = 0.8; g.stroke(); }
    g.restore();
  }
  /* ---------------- Rice Cooker ----------------
     A round pot with a domed lid hinged at the back (-x) and a control panel at the front (+x). The lid pops up as it
     bursts. Pressure: a steel pot with a weighted valve, a gauge, then an industrial steamer's red valve. Sticky: a
     rice paddle leaning on it, a bowl of rice balls, a mochi mallet, then a golden paddle. Keep Warm: an orange warm
     plate under it, a timer dial, then a stack of little pots behind. */
  function rice(B, c){
    const [a, b, cc] = c.up, par = c.par, metal = a >= 3 || par, G = c.gold || par, met = () => (G ? gold(B) : chrome(B));
    if (cc >= 2 || par){ steel(B, '#5c666b'); B.cyl(18.4, 17.8, 1, 36); B.part(time => ({ s: 1 + 0.01 * Math.sin(time * 4) })); lit(B, '#ff8a3a', 0.75); for (const r of [16.8, 14.6]) B.push().at(0, 0, 1).torus(r, 0.6, 40, 5).pop(); B.endPart(); }
    if (cc >= 5 || par) for (const [x, y] of [[-17, -11.4], [-17, 11.4], [-23, 0]]){ B.push().at(x, y, 0); if (par) gold(B); else copper(B); B.lathe([[4.2, 0], [5.6, 1], [6, 4], [5.6, 7], [6.2, 7.4, 1], [5.2, 7.4, 1], [5, 4]], 22, { caps: false }); rough(B, '#fffbea'); B.push().at(0, 0, 6.2).scale(1, 1, 0.7).dome(5, 16, 6).pop(); for (let i = 0; i < 9; i++) B.push().at(Math.cos(i * 2.4) * (1 + i * 0.4), Math.sin(i * 2.4) * (1 + i * 0.4), 9.3 - i * 0.2).rotZ(i).scale(1.7, 1, 1).sphere(0.5, 6, 4).pop(); B.pop(); }
    /* a plump drum on little feet, a chrome waistband, side handles */
    rubber(B); for (let i = 0; i < 4; i++){ const q = i / 4 * TAU + 0.78; B.push().at(Math.cos(q) * 11, Math.sin(q) * 11, 0.6).cyl(2, 2.2, 1.4, 10).pop(); }
    if (metal) steel(B, a >= 5 ? '#aab4b9' : '#dfe6e9'); else enamel(B);
    B.lathe([[11.6, 1.6], [14, 2.4], [15.8, 5], [16.2, 9], [15.6, 13], [14.2, 15.6], [13, 16]], 44);
    met(); B.push().at(0, 0, 4.6).torus(15.6, 0.45, 44, 5).pop(); B.push().at(0, 0, 15.8).torus(14, 0.7, 44, 6).pop();
    plastic(B, metal ? '#2a2f33' : '#e2574a'); for (const s of [-1, 1]) B.tube([[-3.4, s * 15.4, 11], [-3, s * 19, 11.4], [3, s * 19, 11.4], [3.4, s * 15.4, 11]], [1.2, 1.4, 1.4, 1.2], 9);
    plastic(B, '#5c666b'); B.push().at(-15.8, 0, 11.6).rbox(4, 9, 5, 1.4, 0.8).pop();
    /* the panel in front: a little screen face, a switch, two lamps */
    side(B, 15.2, 0, 8.2); plastic(B, par ? '#2a2220' : '#232b30'); B.rbox(9, 13, 1.6, 2.6, 0.5); B.at(0, 0, 1.62);
    lit(B, '#bff5e0', 0.7); B.push().at(-1.6, 0, 0).flat(roundPoly(rect(-2, -4.6, 4, 9.2), 1)).pop(); matte(B, '#143028'); for (const y of [-2, 2]) B.push().at(-1.8, y, 0.03).scale(1, 0.7, 1).disc(0.8, 10).pop(); B.push().at(-1.4, 0, 0.04).rotZ(-0.9).annulus(0.8, 1.15, 4).pop();
    lit(B, '#7ee07a', 0.8); B.push().at(2.7, -4, 0).dome(0.9, 10, 4).pop(); lit(B, '#ffb347', cc >= 1 || par ? 0.9 : 0.15); B.push().at(2.7, 4, 0).dome(0.9, 10, 4).pop(); met(); B.push().at(2.7, 0, 0).rbox(2, 4, 0.8, 0.9, 0.4).pop(); B.pop();
    /* the lid: hinged at the back, it lifts as the steam bursts and shows the rice */
    rough(B, '#fffdf2'); B.push().at(0, 0, 15.4).scale(1, 1, 0.22).dome(12.8, 30, 6).pop(); for (let i = 0; i < 26; i++){ const r = Math.sqrt(i / 26) * 11; B.push().at(Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r, 18.1 - r * r * 0.018).rotZ(i * 1.7).scale(1.8, 1, 1).sphere(0.55, 6, 4).pop(); }
    B.push().at(-13, 0, 16);
    B.part((time, t) => { const k = t && t.fireAnim > 0 ? Math.sin((1 - t.fireAnim / 0.4) * Math.PI) : 0; return { ry: -k * 0.55 }; });
    B.push().at(13, 0, 0);
    if (metal) steel(B, '#eef3f5'); else enamel(B, 1.06);
    B.lathe([[14, 0.2], [14.2, 1.2], [13, 3.4], [10.4, 5.4], [6.4, 6.8], [0, 7.2]], 40); met(); B.push().at(0, 0, 1).torus(14.2, 0.4, 44, 5).pop();
    if (metal){
      iron(B, '#2f363a'); B.push().at(0, 0, 6.8).lathe([[4, 0], [3.4, 1], [2.6, 1.4], [2.4, 3]], 18).pop();
      B.part((time, t) => ({ rz: time * 2, z: t && t.fireAnim > 0 ? 1.4 : Math.abs(Math.sin(time * 9)) * 0.35 })); B.color(a >= 5 || par ? '#e2383f' : '#f2a03d').shine(0.8).mat('gloss'); B.push().at(0, 0, 9.4).lathe([[2.4, 0], [2.6, 1], [2, 2.6], [0, 3.2]], 12).pop(); B.endPart();
      if (a >= 4 || par){ B.push().at(7, 4.6, 5.2).rotY(0.4).rotX(-0.35); brass(B); B.cyl(3, 3, 1.4, 20); matte(B, '#fffdf4'); B.push().at(0, 0, 1.42).disc(2.5, 18).pop(); B.at(0, 0, 1.48); B.part(time => ({ rz: Math.sin(time * 4) * 0.4 })); matte(B, '#e2383f'); B.flat([[-0.5, -0.35], [2.2, 0], [-0.5, 0.35]]); B.endPart(); B.pop(); }
      if (a >= 5 || par) for (let i = 0; i < 8; i++){ const q = i / 8 * TAU; bolt(B, Math.cos(q) * 12, Math.sin(q) * 12, 4, 1.1); }
    } else { met(); B.push().at(0, 0, 6.9).cyl(2, 1.6, 1.2, 14).pop(); plastic(B, '#e2574a'); B.push().at(0, 0, 8).lathe([[2, 0], [2.9, 1], [2.4, 2.2], [0, 2.6]], 18).pop(); matte(B, '#2a2f33'); for (let i = 0; i < 3; i++) B.push().at(-7.4, -1.6 + i * 1.6, 6.5).rotY(-0.3).flat(rect(-1.4, -0.3, 2.8, 0.6)).pop(); }
    if (cc >= 3 || par){ B.push().at(-6, 6, 6).rotX(-0.35).rotY(-0.3); wood(B, '#c98f4f'); B.cyl(3.2, 3.2, 1.2, 20); B.color('#fff4d6'); B.push().at(0, 0, 1.22).disc(2.6, 18).pop(); lit(B, '#ff8a3a', 0.6); B.push().at(0, 0, 1.25).flat([[0, 0], [2.4, 0], [2, 1.4], [0.6, 2.3]]).pop(); matte(B, '#4a2a14'); B.push().at(0, 0, 1.28).flat(rect(-0.2, -2.2, 0.4, 2.4)).pop(); B.pop(); }
    B.pop();
    B.endPart();
    B.pop();
    if (b >= 1 || par){
      if (b >= 5 || par) gold(B); else wood(B, '#e6cfa0');
      B.push().at(9, 17.6, 1.4).rotZ(0.35).rotX(0.32); B.push().rotX(Math.PI / 2).at(0, 0, -0.7).extrude(roundPoly([[-1, 0], [1, 0], [1.2, 6], [3.8, 8.6], [4, 12.4], [2.4, 15], [-2.4, 15], [-4, 12.4], [-3.8, 8.6], [-1.2, 6]], 1.2), 1.4).pop(); rough(B, '#fffdf2'); for (const [x, z] of [[-1.4, 11], [1, 12.6], [0.2, 9.8]]) B.push().at(x, 0.9, z).scale(1.6, 0.8, 0.9).sphere(0.7, 7, 4).pop(); B.pop();
    }
    if (b >= 3 || par){
      B.push().at(-9.4, 19, 0); gloss(B, '#2a5f9a'); B.lathe([[2.6, 0], [2.8, 0.8], [5.4, 3], [6.2, 5, 1], [5.6, 5, 1], [4.8, 3.2]], 24, { caps: false }); B.disc(3, 14);
      for (const [x, y, z] of [[-1.9, -1.3, 4.6], [2, -1, 4.6], [0.1, 1.9, 4.6], [0, 0, 7.2]]){ B.push().at(x, y, z); rough(B, '#fffdf4'); prism(B, roundPoly([[-2.4, -1.6], [2.4, -1.6], [0, 2.4]], 1.4), 2.6, 0.7); matte(B, '#1c2a22'); B.push().at(0, 0, -0.9).box(1.6, 2.75, 1.5).pop(); B.pop(); } B.pop();
    }
    if (b >= 4 || par){
      B.push().at(-12, -19, 0); wood(B, '#a8703a'); B.lathe([[5.4, 0], [6, 1], [6.4, 6, 1], [5, 6, 1], [4.4, 3.4]], 20, { caps: false }); rough(B, '#ffe0ec'); B.push().at(0, 0, 4).scale(1, 1, 0.6).dome(4.8, 18, 6).pop(); wood(B, '#d9a868'); B.push().at(-1, 1, 7).rotX(-0.5).cyl(2.6, 2.6, 5.4, 16).pop(); wood(B, '#8a5a2a'); B.push().at(-1, -1, 9.8).rotX(-0.5).rotY(-Math.PI / 2 + 0.3).cyl(0.85, 0.75, 12, 9).pop(); B.pop();
    }
    return B;
  }
  /* ---------------- Rolling Pin ----------------
     A pastry board with a rolling pin lying across it, rolling forward as it sets a pin down. Heavy Pin: marble,
     then a cast-iron roller on a steel plate, then the Flattener with red handles and rivets. Pastry: a sheet of
     dough on the board, a croissant, a piping bag. Bake Line: spare pins racked behind it, then a conveyor belt
     under it, and gold pins. */
  function pin(B, c){
    const [a, b, cc] = c.up, par = c.par, heavy = a >= 3 || par, giant = a >= 5, belt = cc >= 4 || par, G = c.gold || par;
    if (belt){
      steel(B, '#8f9aa0'); for (const y of [-7.6, 7.6]) B.push().at(0, y, 0).rbox(45, 1.6, 4.4, 0.7, 0.4).pop(); rubber(B); prism(B, roundPoly([[-21, 0.4], [21, 0.4], [22.6, 2.2], [21, 4], [-21, 4], [-22.6, 2.2]], 1.6), 13.6, 0.4);
      for (let i = 0; i < 9; i++){ B.push().at(-20, 0, 4); B.part(time => ({ x: ((time * 6 + i * 4.5) % 40.5) })); B.color('#4a5257').shine(0.1); B.box(0.8, 13.4, 0.35); B.endPart(); B.pop(); }
      steel(B); for (const x of [-18, 18]) front(B, x, 8.4, 2.2).cyl(1.6, 1.4, 0.7, 14).pop();
    }
    const zb = belt ? 2.6 : 0;
    /* the board: butcher's block with a juice groove and a hanging hole, or riveted plate */
    B.push().at(0, 0, zb);
    if (heavy){ if (par) gold(B); else steel(B, giant ? '#6d777c' : '#b8c2c6'); B.rbox(32, 27, 3.2, 4.5, 0.8); for (const [x, y] of [[-13.4, -11], [13.4, -11], [13.4, 11], [-13.4, 11]]) bolt(B, x, y, 3.2, 1.1); if (giant){ B.push().at(0, 10.8, 3.22); for (let i = 0; i < 9; i++){ matte(B, i % 2 ? '#1d2022' : '#f2c14e'); B.flat([[-11.6 + i * 2.5, -1.3], [-9.1 + i * 2.5, -1.3], [-10.3 + i * 2.5, 1.3], [-12.8 + i * 2.5, 1.3]]); } B.pop(); } }
    else { B.body().shine(0.2).mat('wood'); B.rbox(32, 27, 3, 5, 0.8, 0.5); B.body(0.72).shine(0.1).mat('wood'); B.push().at(0, 0, 3).scale(1, 1, 0.4); trim(B, 28.6, 23.6, 3.6, 0, 0.55); B.pop(); }
    B.pop();
    const z0 = zb + 3.1;
    if (b >= 2 || par){ const p = []; for (let i = 0; i < 30; i++){ const q = i / 30 * TAU, k = 1 + 0.05 * Math.sin(i * 1.7); p.push([Math.cos(q) * 12.6 * k, Math.sin(q) * 8.8 * k]); } rough(B, '#f8e8c4'); B.push().at(1, 2, z0).loft([[p, 0], [inset(p, -0.2), 0.5], [inset(p, 0.6), 1.1]]).pop(); }
    rough(B, '#ffffff'); for (const [x, y, r] of [[-10, 6, 1.7], [9, -8, 1.4], [11, 5, 1.1], [-6, 9, 0.9]]) B.push().at(x, y, z0 + 0.04).disc(r, 10).pop();
    if (cc >= 1 || par){
      const n = Math.min(3, cc >= 3 || par ? 3 : cc), goldPins = cc >= 5 || par;
      wood(B, '#7a4e2a'); for (const x of [-9, 9]) B.push().at(x, -15.4 - n * 1.9, 0).rbox(2, n * 4 + 2, 3.4, 0.7, 0.4).pop();
      for (let i = 0; i < n; i++){ side(B, -8, -15.6 - i * 4, 4.6); if (goldPins) gold(B); else wood(B, ['#e6bd84', '#d9a868', '#c98f4f'][i]); B.lathe([[0.7, -4], [1.1, -2.4], [0.8, -0.4], [1.9, 0], [1.9, 16], [0.8, 16.4], [1.1, 18.4], [0.7, 20]], 14); B.pop(); }
    }
    /* the pin: turned, banded, red-handled; it really rolls as it sets a pin down */
    const R = giant ? 6.4 : heavy ? 5.7 : 4.9, half = giant ? 13 : 10.8;
    B.push().at(0, -1, z0 + R).rotZ(-0.25);
    B.part((time, t) => { const k = t && t.fireAnim > 0 ? Math.sin((1 - t.fireAnim / 0.3) * Math.PI) : 0; return { y: k * 3.4, rx: -k * 1.1 }; });
    if (par) gold(B); else if (giant) steel(B, '#59636a'); else if (heavy) steel(B, '#7f8b90'); else if (cc >= 5) gold(B); else if (a >= 1) B.color('#f3f2ee').shine(0.8).mat('gloss'); else wood(B, b >= 3 ? '#efcf96' : '#e2b478');
    side(B, 0, 0, 0); B.lathe([[R - 0.8, -half], [R, -half + 0.8], [R, half - 0.8], [R - 0.8, half]], 36);
    if (a >= 1 && !heavy && cc < 5){ B.color('#c4c0ba').shine(0.5); for (let i = 0; i < 5; i++){ const q = i * 1.3; B.tube([[Math.cos(q) * R, Math.sin(q) * R, -8 + i * 2], [Math.cos(q + 0.3) * (R + 0.02), Math.sin(q + 0.3) * (R + 0.02), -4 + i * 2], [Math.cos(q + 0.2) * R, Math.sin(q + 0.2) * R, i * 2]], 0.16, 4); } }
    if (heavy){ if (par) gold(B); else brass(B); for (const z of [-half + 2.4, half - 2.4]) B.push().at(0, 0, z).torus(R, 0.5, 34, 5).pop(); }
    if (giant || par){ chrome(B); for (let i = 0; i < 5; i++) for (let k = 0; k < 8; k++){ const q = k / 8 * TAU + (i % 2) * 0.39; B.push().at(Math.cos(q) * R, Math.sin(q) * R, (i - 2) * half / 2.9).sphere(0.95, 8, 5).pop(); } }
    for (const sd of [-1, 1]){ B.push().rotX(sd > 0 ? 0 : Math.PI).at(0, 0, half); if (G) gold(B); else chrome(B); B.cyl(R * 0.5, R * 0.42, 1.2, 18); if (giant || par) gloss(B, '#e2383f'); else gloss(B, heavy ? '#7a3a1c' : '#c9443a'); B.push().at(0, 0, 1).lathe([[R * 0.3, 0], [R * 0.46, 1.6], [R * 0.38, 4], [R * 0.5, 6.4], [R * 0.36, 7.8], [0, 8.3]], 18).pop(); B.pop(); }
    B.pop();
    B.endPart();
    B.pop();
    if (b >= 3 || par){
      B.push().at(10, 9.6, z0 + 0.9).rotZ(-0.15); const dc = i => { if (b >= 5 || par) gold(B); else rough(B, i % 2 ? '#d99a42' : '#c47e2c'); };
      for (let i = -3; i <= 3; i++){ dc(i); const q = i * 0.34; B.push().at(Math.sin(q) * 5.6, (1 - Math.cos(q)) * 5.6 - 1, 0.6).rotZ(q).scale(0.95, 2.2 - Math.abs(i) * 0.42, 1.8 - Math.abs(i) * 0.34).sphere(1.15, 12, 7).pop(); } B.pop();
    }
    if (b >= 4 || par){ B.push().at(-12.6, 5, z0 + 2.4).rotX(-Math.PI / 2 - 0.12); B.color('#eef6ff').shine(0.5); B.scale(1, 0.8, 1); B.lathe([[1.2, -4], [2.4, -2.4], [3.4, 0], [3, 4], [1, 8.4]], 18); gloss(B, '#f278b4'); B.push().at(0, 0, -2.6).torus(2.4, 0.4, 16, 5).pop(); chrome(B); B.push().at(0, 0, 8).cyl(1.1, 0.5, 2, 8).pop(); B.pop(); gloss(B, '#f58abb'); for (let i = 0; i < 3; i++) B.push().at(-12.6 + i * 0.1, 16.4, z0 - 2.6 + i * 0.9).scale(1, 1, 0.6).sphere(1.9 - i * 0.5, 12, 6).pop(); }
    if (par){ B.push().at(0, -13.6, z0); gold(B); B.lathe([[3, 0], [3.6, 0.8], [3.2, 2.4]], 18); for (let i = 0; i < 5; i++){ const q = i / 5 * TAU; B.push().at(Math.cos(q) * 3, Math.sin(q) * 3, 2.2).cyl(0.9, 0.1, 3, 6).pop(); lit(B, '#ff5a8a', 0.4); B.push().at(Math.cos(q + 0.6) * 3.4, Math.sin(q + 0.6) * 3.4, 1.4).sphere(0.5, 7, 4).pop(); gold(B); } B.pop(); }
    return B;
  }
  /* the rice cooker's cooking ring on the floor round it, and the pots it keeps warm */
  function riceAfter(g, t, time, sc, up){
    if (t.icon || !t.s || typeof riceCharge !== 'function') return;
    const c = riceCharge(t), R = 19 * sc, CT = GL3D.CT;
    g.save(); g.scale(1, CT); g.lineCap = 'round'; g.lineWidth = 2.6;
    g.strokeStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
    g.strokeStyle = c >= 1 ? '#7ee07a' : '#ffcf4d'; g.beginPath(); g.arc(0, 0, R, -Math.PI / 2, -Math.PI / 2 + TAU * c); g.stroke();
    const kept = Math.min(10, t.riceStore || 0);
    for (let i = 0; i < kept; i++){ const an = -1.2 + i * 0.26; g.beginPath(); g.arc(Math.cos(an) * (R + 5), Math.sin(an) * (R + 5), 2.4, 0, TAU); g.fillStyle = '#fffbea'; g.fill(); g.strokeStyle = '#c9a36a'; g.lineWidth = 0.8; g.stroke(); }
    g.restore();
  }
  /* ---------------- Spray Bottle ----------------
     A clear bottle with the liquid showing through, a trigger head on top pointing +x, its nozzle and trigger. Soap
     turns the liquid pink and blows bubbles; mist turns it icy, puffs vapour and finally carries a rain cloud; the
     nozzle path grows a brass nozzle, a pressure tank and hose, a gauge and a long power-washer lance. The Car Wash
     has two spinning roller brushes either side. */
  function spray(B, c){
    const [a, b, cc] = c.up, par = c.par, G = c.gold || par;
    const liquid = par ? '#7fd6ff' : a >= 3 ? '#ff7fc2' : a >= 1 ? '#ffb0da' : b >= 2 ? '#9adcff' : '#4fb4ee';
    /* the Car Wash's roller brushes, spinning along their length */
    if (par){
      for (const y of [-19, 19]){
        B.push().at(-15, y, 6);
        B.part(time => ({ rx: time * 6 * (y > 0 ? 1 : -1) }));
        side(B, 0, 0, 0); B.color('#2f7fd8').shine(0.1).mat('rough'); B.cyl(4.6, 4.6, 30, 18); for (let i = 0; i < 10; i++){ B.push().at(0, 0, i * 3); B.color(i % 2 ? '#ff5a4e' : '#2f7fd8').shine(0.1); B.extrude(starPoly(5.8, 4.4, 14, i * 0.2), 2.8); B.pop(); } chrome(B); B.push().at(0, 0, -2).cyl(1, 1, 34, 10).pop(); B.pop();
        B.endPart();
        steel(B, '#8e9aa0'); for (const x of [-1.6, 31.6]) B.push().at(x, 0, -6).rbox(1.6, 4, 8, 0.7, 0.4).pop();
        B.pop();
      }
    }
    if (cc >= 3 || par){
      B.push().at(-17.5, 0, 0);
      B.color(cc >= 5 || par ? '#e2383f' : '#f2a03d').shine(0.8).mat('gloss'); B.lathe([[4, 0], [5.6, 1], [5.6, 12], [4.6, 14.6], [2, 16], [0, 16.2]], 24); if (G) gold(B); else chrome(B); for (const z of [3, 10.4]) B.push().at(0, 0, z).torus(5.65, 0.4, 26, 5).pop(); B.push().at(0, 0, 16).cyl(1.6, 1.4, 2, 12).pop();
      if (cc >= 4 || par){ front(B, 0, 5.4, 7); brass(B); B.cyl(3, 3, 0.9, 20); matte(B, '#fffdf4'); B.push().at(0, 0, 0.92).disc(2.5, 18).pop(); B.at(0, 0, 0.98); B.part(time => ({ rz: Math.sin(time * 3) * 0.3 - 0.8 })); matte(B, '#e2383f'); B.flat([[-0.5, -0.3], [2.2, 0], [-0.5, 0.3]]); B.endPart(); B.pop(); }
      B.pop();
      rubber(B); { const p = []; for (let i = 0; i <= 14; i++){ const q = i / 14; p.push([-17.5 + q * 13, Math.sin(q * 15) * 1.6 * (1 - q), 18 + Math.sin(q * Math.PI) * 10 + q * 9.5]); } B.tube(p, 1, 8); }
    }
    /* the bottle: clear, waisted, with the liquid and dip tube inside and a round label */
    const wall = (r, z) => [r, z];
    B.color(liquid).shine(0.6).glow(par || b >= 5 ? 0.2 : 0.08); B.push().at(0, 0, 0.8).lathe([[8.6, 0], [9.6, 1], [9.4, 5], [8.2, 9], [8.6, 13]], 30).pop();
    B.color('#ffffff', 0.5).shine(0.4); B.push().at(0, 0, 13.84).annulus(7, 8.4, 28).pop();
    matte(B, '#eef3f5'); B.tube([[3, 0, 1.4], [1.2, 0, 8], [0, 0, 22]], 0.5, 7);
    front(B, 0, 8.2, 7.4); B.at(0, 0, 0.9); gloss(B, a >= 3 ? '#ff5aa8' : b >= 3 ? '#4f9ae0' : '#ffffff'); B.disc(4, 24); B.at(0, 0, 0.04); if (a >= 1) { B.color('#ffffff'); for (const [x, y, r] of [[-1.2, 0.6, 1.4], [1.2, 0.9, 1.1], [0.2, -1.3, 0.9]]) B.push().at(x, y, 0).annulus(r - 0.35, r, 14).pop(); } else { B.color(b >= 1 ? '#ffffff' : '#2f8fd8'); B.flat([[0, -2.6], [1.7, 0.6], [1.2, 1.9], [0, 2.4], [-1.2, 1.9], [-1.7, 0.6]]); } B.pop();
    B.color('#e6f6fd', 0.3).shine(1).glow(0).mat('gloss');
    B.lathe([wall(9.4, 0), wall(10.6, 0.8), wall(10.6, 4), wall(9.2, 9), wall(9.8, 14), wall(8.6, 17.6), wall(5.4, 20.4), wall(4.6, 22)], 34);
    /* the collar, ribbed, and a sculpted trigger head in the appliance's colour */
    if (G) gold(B); else plastic(B, '#ffffff'); B.push().at(0, 0, 21).cyl(5.2, 5, 3, 24).pop(); for (let i = 0; i < 16; i++){ const q = i / 16 * TAU; B.push().at(Math.cos(q) * 5.15, Math.sin(q) * 5.15, 21.4).rotZ(q).box(0.5, 0.7, 2.2).pop(); }
    enamel(B); prism(B, roundPoly([[-7, 24], [6, 24], [8.6, 26.4], [13, 26.6], [13.4, 30.4], [4, 33], [-6, 32.4], [-9.4, 28.6]], 2.2), 8.4, 2);
    if (G) gold(B); else B.body(1.25).shine(0.6).mat('gloss'); prism(B, roundPoly([[-5, 30.4], [4, 30.6], [11, 29.4], [11, 30.2], [4, 31.8], [-5, 31.4]], 0.6), 8.8, 0.2);
    B.part((time, t) => ({ x: t && t.fireAnim > 0 ? -1.8 : 0 }));
    B.color(a >= 3 ? '#ffffff' : '#ff6a3d').shine(0.6).mat('gloss'); prism(B, roundPoly([[8.4, 26.6], [11.4, 26.4], [13.4, 22], [12.4, 16.6], [10.8, 16.4], [11, 21]], 1), 3.6, 0.8);
    B.endPart();
    const nl = cc >= 5 || par ? 18 : cc >= 4 ? 13 : cc >= 1 ? 8 : 4;
    side(B, 12.6, 0, 28.6);
    if (cc >= 4 || par){ chrome(B); B.cyl(1.7, 1.4, nl, 14); rubber(B); for (let i = 0; i < 4; i++) B.push().at(0, 0, 1.4 + i * 1.6).torus(1.7, 0.45, 14, 5).pop(); } else { if (cc >= 1) brass(B); else plastic(B, '#ff6a3d'); B.lathe([[2.4, 0], [2.6, 0.8], [2.2, nl]], 16); }
    B.at(0, 0, nl); if (cc >= 5 || par) gold(B); else if (cc >= 1) brass(B); else plastic(B, '#ffffff'); B.lathe([[2.6, -0.4], [3.1, 0.2], [2.9, 2.4], [1.4, 2.8]], 6); matte(B, '#1a1d1f'); B.push().at(0, 0, 2.84).disc(0.9, 10).pop(); B.pop();
    for (let i = 0; i < 3; i++){
      B.push().at(17 + nl, 0, 28.6);
      B.part((time, t) => { const k = t && t.fireAnim > 0 ? (0.18 - t.fireAnim) * 6 : 0; return { x: k * (2 + i * 2), y: (i - 1) * k * 2.4, s: 0.6 + k }; }, (time, t) => !!(t && t.fireAnim > 0));
      B.color('#e6f6ff', 0.6).shine(0); B.sphere(2.4, 10, 6);
      B.endPart();
      B.pop();
    }
    if (a >= 2 || par){
      for (let i = 0; i < 5; i++){
        B.push();
        B.part(time => { const an = time * 0.8 + i * 1.26; return { x: Math.cos(an) * 17, y: Math.sin(an) * 17, z: 12 + Math.sin(time * 2 + i) * 4 }; });
        B.color('#d8f4ff', 0.4).shine(1).mat('gloss'); B.sphere(1.7 + (i % 3) * 0.7, 14, 9);
        B.endPart();
        B.pop();
      }
    }
    if (a >= 4 || par){ B.color('#ffffff').shine(0.3); for (let i = 0; i < 14; i++){ const an = i * 2.4, r = 5 + (i % 3) * 1.4; B.push().at(Math.cos(an) * r, Math.sin(an) * r, 20.6 - (r - 5) * 0.9 + (i % 2) * 0.6).sphere(1.7 + (i % 3) * 0.5, 11, 7).pop(); } }
    if (b >= 4 && !par) puffs(B, 3, 0, 0, 33, 12, 2.6, '#f2fbff', 0.45, 0.5);
    if (b >= 5 || par){
      B.part(still);
      B.push().at(0, 0, 42);
      B.part(time => ({ z: Math.sin(time * 1.5) * 1.2 }));
      for (const [x, y, r, z] of [[-6.4, 0, 4.4, 0], [-2, -2.6, 5.6, 1.4], [3, -1, 6, 1.2], [7, 0.4, 4.2, 0], [0, 3, 5, -0.4], [4.4, 3, 3.8, -0.6]]){ B.color(par ? '#f2f6f9' : '#9fb0be').shine(0.1); B.push().at(x, y, z).sphere(r, 16, 10).pop(); }
      B.endPart();
      for (let i = 0; i < 6; i++){ B.push().at(-6 + i * 2.4, (i % 2) * 3 - 1.5, -4); B.part(time => { const k = cycle(time, 1.8, i * 0.29); return { z: -k * 14, s: 1 - k * 0.3 }; }); B.color('#8fd8ff', 0.85).shine(1); B.scale(0.5, 0.5, 1.5).sphere(0.9, 7, 5); B.endPart(); B.pop(); }
      B.part(null, time => Math.sin(time * 5) > 0.9);
      lit(B, '#fff3a0', 0.95); B.tube([[1, 0, -3], [-1.4, 0, -7], [1.6, 0, -8], [-0.4, 0, -14]], [0.9, 0.8, 0.7, 0.1], 6);
      B.endPart();
      B.pop();
      B.endPart();
    }
    return B;
  }
  /* ---------------- the registry ---------------- */
  /* the blender's motor base stays dark unless it wears a skin */
  const darkUnlessSkin = dark => (t, up, par, skin) => skin && skin.body ? null : dark;
  const REG = {
    knife: { build: knife },
    toaster: { build: toaster },
    blender: { build: blender, body: darkUnlessSkin('#2b3a44') },
    grill: { build: grill },
    freezer: { build: freezer },
    micro: { build: micro },
    siphon: { build: siphon },
    dish: { build: dish },
    fryer: { build: fryer },
    oven: { build: oven },
    mixer: { build: mixer },
    pasta: { build: pasta },
    gatling: { build: gatling },
    espresso: { build: espresso },
    bread: { build: bread },
    boat: { build: boat },
    sub: { build: sub, alpha: t => !t.icon && t.s && t.s.submerged ? 0.72 : 1, after: subAfter },
    heli: { build: heli },
    saucer: { build: saucer },
    mandoline: { build: mandoline },
    caddy: { build: caddy },
    saucepan: { build: saucepan },
    bot: { build: bot },
    pets: { build: pets, body: (t, up, par) => par ? '#e8b52a' : null },
    lobster: { build: lobster, after: lobsterAfter },
    chess: { build: chess },
    chopsticks: { build: chopsticks, body: (t, up, par, skin) => skin && skin.body ? null : '#f4f1ea' },
    susan: { build: susan, after: susanAfter },
    spray: { build: spray },
    rice: { build: rice, after: riceAfter },
    pin: { build: pin },
    chef_blaze: chefDef, chef_gelato: chefDef, chef_penny: chefDef, chef_kenji: chefDef, chef_nonna: chefDef, chef_bruno: chefDef,
  };
  return REG;
})();
