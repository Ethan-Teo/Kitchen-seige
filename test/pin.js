// Rolling Pin: pins set down ahead of the pests roll back down the trail, crushing each pest once up to their pierce;
// flying and ghost pests, knockback, flattening, dough sheets, puff pastry, both abilities and the paragon.
require('./sim_load.js');
const E = require('./.combined.js');
const { G, X } = E;
E.Store.init(); E.Admin.maxMastery();
let fails = 0;
function ok(c, m){ console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
function run(sec, each){ for (let i = 0; i < sec * 60; i++){ E.step(1 / 60); if (each) each(); } }
function fresh(round){ E.newGame('block', 'medium', false); G.cash = 1e9; G.admin.god = true; G.round = round || 12; G.roundActive = true; G.spawn = []; }
/* a rolling pin beside the trail */
function roller(up){
  for (let x = 140; x < 1000; x += 23) for (let y = 90; y < 620; y += 23){
    if (!E.canPlace('pin', x, y)) continue;
    const t = E.placeTower('pin', x, y); t.up = up.slice(); E.refreshTowers();
    if (E.sprayTrailSpot(t, t.s.range * 0.7)) return t;
    E.sellTower(t);
  }
}
/* a line of pests on the trail in the pin's reach, `gap` apart, nearest the exit first */
function line(t, type, n, gap, o){
  const at = E.sprayTrailSpot(t, t.s.range * 0.7), out = [];
  for (let i = 0; i < n; i++){
    const e = E.spawnEnemy(type, o || {}); e.path = at.path; e.d = Math.max(0, at.d - i * (gap || 6));
    const q = E.pathPos(G.paths[at.path], e.d, 0); e.x = q.x; e.y = q.y; e.seg = q.seg; e.speed = 0; e.baseSpeed = 0; out.push(e);
  }
  return out;
}
const freeze = ps => { for (const e of ps){ e.stunT = 0; } };
const T = X.TOWERS.pin;
ok(T && T.paths.length === 3 && T.paths.every(p => p.ups.length === 5) && T.paragon && E.TOWER_ORDER.includes('pin'), 'the Rolling Pin has three paths of five and a paragon');
ok(T.hot === '}' && T.faction === 'prep' && T.cost === 350, 'hotkey }, Prep Station, $350');

/* a pin is set down ahead of the pests and rolls back through them */
fresh(10);
let t = roller([0, 0, 0]);
ok(t, 'a rolling pin placed beside the trail');
let ps = line(t, 'roach', 6, 7);
const lead = Math.max(...ps.map(e => e.d));
let seen = null, start = null;
run(0.05, () => { if (!seen && G.rolls.length){ seen = G.rolls[0]; start = seen.d; } });
ok(seen && start > lead, 'a pin is set down on the trail just ahead of the leading pest (' + Math.round(start - lead) + ' ahead)');
run(1);
ok(seen.d < start - 40 && ps.every(e => e.hp < e.maxHp), 'it rolls back toward the entrance and crushes every pest on the way (' + ps.filter(e => e.hp < e.maxHp).length + '/6)');
ok(ps.every(e => e.maxHp - e.hp <= 1.001), 'each pest is crushed once by a pin');

/* pierce: a pin stops after crushing `pierce` pests */
fresh(10);
t = roller([0, 0, 0]);
ps = line(t, 'roach', 14, 5);
G.towers.forEach(o => { o.cd.main = 99; });
t.cd.main = 0;
run(0.05); t.cd.main = 99;
run(1.2);
const hitN = ps.filter(e => e.hp < e.maxHp).length;
ok(hitN === t.s.atk.main.pierce, 'one pin crushes up to its pierce of pests, then stops (' + hitN + ' of 14, pierce ' + t.s.atk.main.pierce + ')');

/* flying pests: missed until the pins bounce */
fresh(10);
t = roller([0, 0, 0]);
ps = line(t, 'housefly', 4, 8);
run(1.5);
ok(ps.every(e => e.hp === e.maxHp), 'pins roll along the floor: flying pests are missed');
fresh(10);
t = roller([0, 0, 3]);
ps = line(t, 'housefly', 4, 8);
run(1.5);
ok(ps.some(e => e.hp < e.maxHp || e.dead), 'Bouncing Pins hop and hit flying pests');
ok(t.s.atk.main.count === 3 && t.s.atk.main.air, 'Bouncing Pins: three pins at a time');

/* ghosts: only with flour */
fresh(10);
t = roller([0, 0, 0]);
ps = line(t, 'roach', 3, 8); ps.forEach(e => { e.camo = true; });
run(1.2);
ok(ps.every(e => e.hp === e.maxHp), 'ghost pests are not seen');
fresh(10);
t = roller([0, 1, 0]);
ps = line(t, 'roach', 3, 8); ps.forEach(e => { e.camo = true; });
run(1.2);
ok(ps.some(e => e.hp < e.maxHp), 'Floured Pin spots ghosts');

/* weighted handles knock pests back; the steamroller flattens them */
fresh(10);
t = roller([2, 0, 0]);
ps = line(t, 'rat', 1, 8);
let d0 = ps[0].d;
run(1);
ok(ps[0].d < d0 - 10, 'Weighted Handles knock small pests back up the trail (' + Math.round(d0 - ps[0].d) + ')');
fresh(10);
t = roller([3, 0, 0]);
ps = line(t, 'rat', 3, 8);
let flat = false;
run(1, () => { if (ps.some(e => e.stunT > 0.2 && e.flatT > 0)) flat = true; });
ok(flat, 'the Steamroller flattens small pests');

/* dough: slows what walks on it, laminated dough glues and makes them take more */
fresh(10);
t = roller([0, 2, 0]);
ps = line(t, 'roach', 2, 8);
run(0.6);
ok(G.sheets.length > 0 && Math.abs(G.sheets[0].d0 - G.sheets[0].d1) > 20, 'Rolled Dough: a sheet of dough rolls out behind the pin');
const sh = G.sheets[0], walker = E.spawnEnemy('roach', {});
walker.path = sh.path; walker.d = (sh.d0 + sh.d1) / 2; { const q = E.pathPos(G.paths[sh.path], walker.d, 0); walker.x = q.x; walker.y = q.y; walker.seg = q.seg; }
run(0.1);
ok(walker.slowT > 0 && walker.slowMult <= 0.6 + 1e-6, 'pests on the dough are 40% slower');
run(3.5);
ok(G.sheets.length === 0 || G.sheets.every(s => s !== sh), 'the dough dries up after 3 seconds');
fresh(10);
t = roller([0, 4, 0]);
ps = line(t, 'roach', 1, 8);
run(0.6);
const sh2 = G.sheets[0], ant = E.spawnEnemy('ant', {});
ant.hp = ant.maxHp = 50; ant.path = sh2.path; ant.d = (sh2.d0 + sh2.d1) / 2; { const q = E.pathPos(G.paths[sh2.path], ant.d, 0); ant.x = q.x; ant.y = q.y; ant.seg = q.seg; }
run(0.05);
ok(ant.stunT > 0.3 && ant.vulnT > 0 && ant.vulnAmt >= 3, 'Laminated Dough glues small pests as they step on it, and they take more');

/* puff pastry: a crush hurts the pests round it */
fresh(10);
t = roller([0, 3, 0]);
t.s.atk.main.pierce = 1;
ps = line(t, 'rat', 2, 0);
run(0.8);
ok(ps.every(e => e.hp < e.maxHp), 'Puff Pastry: a pin that crushes one pest puffs pastry over the pest beside it');

/* Pinfall: pins down every trail from the exit */
fresh(10);
t = roller([0, 0, 4]);
const pf = t.s.abilities.find(a => a.id === 'pinfall');
ok(pf, 'Conveyor Belt brings Pinfall');
G.towers.forEach(o => { o.cd.main = 99; });
ps = line(t, 'roach', 5, 10);
ok(E.runPinAbility(t, pf), 'Pinfall starts');
run(0.4);
ok(G.rolls.length >= G.paths.length && G.rolls.every(r => r.air), 'pins roll down every trail (' + G.rolls.length + ')');
const ends = E.pinTrailEnds(G.paths[0]);
ok(G.rolls.some(r => r.d0 > ends.hi - 20), 'from the exit end');
run(8);
ok(ps.every(e => e.dead), 'at many times the damage, they flatten the pests near the appliance');

/* Lamination: dough over every trail */
fresh(10);
t = roller([0, 5, 0]);
const lm = t.s.abilities.find(a => a.id === 'laminate');
ok(lm, 'Pâtisserie brings Lamination');
ps = line(t, 'roach', 4, 10);
G.towers.forEach(o => { o.cd.main = 99; });
ok(E.runPinAbility(t, lm), 'Lamination starts');
run(1);
ok(G.sheets.filter(s => !s.grow).length >= G.paths.length, 'dough rolls out over every trail');
ok(ps.every(e => e.vulnAmt >= 40 && e.slowMult < 0.6), 'pests on it are slowed and take more from every hit');

/* the Flattener and the Bakery Line */
fresh(30);
t = roller([5, 0, 2]);
ok(t.s.atk.main.flat.big > 0 && t.s.atk.main.bonusBoss === 250 && t.s.atk.main.big > 1.8, 'The Flattener: a colossal roller that flattens vehicles too');
t = roller([0, 2, 5]);
ok(t.s.atk.main.count === 8 && t.s.abilities.find(a => a.id === 'pinfall').gold, 'the Bakery Line: eight pins at a time and golden Pinfall');

/* the paragon */
fresh(40);
t = roller([5, 5, 5]);
t.paragon = true; t.degree = 40; E.refreshTowers();
ok(t.s.atk.main.count === 6 && t.s.atk.main.air && t.s.atk.main.sheet && t.s.atk.main.puff && t.s.abilities.length === 2, 'the Grand Pâtisserie: six giant pins with dough, puffs and both abilities');
ps = line(t, 'rat', 10, 6);
run(1);
ok(ps.every(e => e.dead), 'it flattens everything in its way');

/* no pins left behind: a new game starts clear */
E.newGame('block', 'medium', false);
ok(G.rolls.length === 0 && G.sheets.length === 0, 'a new game starts with no pins or dough');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
