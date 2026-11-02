// Mods: cleaning, codes, the library and switching on, stacking, and what a modded game changes: cash, lives, the win
// round, prices, damage, range, pierce, bans, pest health, speed and pay, no medals or Dough, saves that keep their mods.
require('./sim_load.js');
const E = require('./.combined.js');
const { G, X } = E;
E.Store.init();
let fails = 0;
function ok(c, m){ console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const P = () => E.Profile();
function spot(t){ for (let x = 120; x < 1000; x += 37) for (let y = 90; y < 620; y += 37) if (E.canPlace(t, x, y)) return [x, y]; }

/* cleaning and codes */
const m0 = E.cleanGameMod({ name:'<b>X</b>', rules:{ hp:99, speed:'1.5', lives:0, bogus:3, maxTier:7 }, towers:{ knife:{ dmg:2, ban:true }, dragon:{ dmg:9 }, all:{ ban:true, cost:1 } }, pests:{ ant:{ hp:0.5, cash:0 }, unicorn:{ hp:2 } }, flags:{ noSell:1, hack:1 } });
ok(m0.name.indexOf('<') < 0 && m0.rules.hp === 20 && m0.rules.speed === 1.5 && m0.rules.lives === 1 && !m0.rules.bogus && m0.rules.maxTier == null, 'numbers are clamped, unknown rules dropped, defaults left out');
ok(m0.towers.knife.ban && !m0.towers.dragon && !m0.towers.all && m0.pests.ant.cash === 0 && !m0.pests.unicorn && m0.flags.noSell && !m0.flags.hack, 'unknown appliances, pests and flags are dropped');
const code = E.gameModCode(m0), back = E.gameModFromCode(code);
ok(code.startsWith('KSX1:') && JSON.stringify(back.rules) === JSON.stringify(m0.rules) && back.towers.knife.dmg === 2, 'mod codes round-trip');
let threw = false; try { E.gameModFromCode('KSX1:!!'); } catch (e) { threw = true; }
ok(threw, 'a damaged code is refused');
ok(/pest health ×20/.test(E.gameModSummary(m0)) && /Knife Block banned/.test(E.gameModSummary(m0)), 'a summary says what it changes');
ok(Object.keys(E.GM_PRESETS).every(k => E.cleanGameMod(E.GM_PRESETS[k]).name === E.GM_PRESETS[k].name), 'every example mod is valid');

/* a plain game first, for comparison */
E.newGame('block', 'medium', false);
const plain = { cash: G.cash, lives: G.lives, win: G.win, knife: E.towerCost('knife') };
const kt = E.placeTower('knife', ...spot('knife'));
const plainStats = { dmg: kt.s.atk.main.dmg, rate: kt.s.atk.main.rate, range: kt.s.range, pierce: kt.s.atk.main.pierce, up: E.upgradeCost(kt, 0) };
ok(!G.mods && !E.noRecords(), 'with no mods on, games are ordinary');

/* the library */
const id = E.saveGameMod({ name:'Test Mod', rules:{ cash:5000, lives:42, win:30, hp:2, speed:1.5, income:3, price:2 }, towers:{ knife:{ dmg:3, rate:2, range:1.5, pierce:2 }, toaster:{ ban:true } }, pests:{ ant:{ hp:0.5 } }, flags:{ noSell:true } });
ok(id && E.gameModList().includes(id) && !E.gameModsOn().length, 'a mod is saved, switched off');
E.setGameModOn(id, true);
ok(E.gameModsOn()[0] === id, 'and switched on');

/* a modded game */
E.newGame('block', 'medium', false);
ok(G.mods && G.cash === 5000 && G.lives === 42 && G.win === 30, 'start cash, lives and the win round');
ok(E.towerCost('knife') === Math.max(5, Math.round(plain.knife * 2 / 5) * 5), 'prices doubled');
ok(!E.canBuild('toaster') && E.canBuild('knife'), 'the toaster is banned');
ok(!E.canSell(), 'no selling');
G.cash = 1e7;
const k2 = E.placeTower('knife', ...spot('knife'));
ok(Math.abs(k2.s.atk.main.dmg - plainStats.dmg * 3) < 1e-9 && Math.abs(k2.s.atk.main.rate - plainStats.rate / 2) < 1e-9 && Math.abs(k2.s.range - plainStats.range * 1.5) < 1e-6 && k2.s.atk.main.pierce === plainStats.pierce + 2, 'knife damage, speed, range and pierce');
ok(E.upgradeCost(k2, 0) === Math.max(5, Math.round(plainStats.up * 2 / 5) * 5), 'upgrades cost the modded price');
const ant = E.spawnEnemy('ant', {}), roach = E.spawnEnemy('roach', {});
const ref = X.ENEMIES;
ok(Math.abs(ant.speed / roach.speed - (ref.ant.speed / ref.roach.speed)) < 1e-9, 'pest speed changes for all alike');
ok(G.mod.hp === 2 && G.mod.speed === 1.5 && G.mod.cash === 3, 'health, speed and pay through the game’s rules');
{ const e = E.spawnEnemy('ant', {}); const e2 = E.spawnEnemy('fruitfly', {}); ok(e.maxHp / e2.maxHp < (ref.ant.hp / ref.fruitfly.hp) * 0.75, 'ants have half health on top'); }
ok(E.noRecords(), 'no records, achievements or medals in a modded game');
const dough = P().dough; E.metaRoundEnd(5); ok(P().dough === dough, 'and no Dough');
/* saves keep the mods even when they are switched off */
const snap = JSON.parse(JSON.stringify(E.serializeGame()));
E.setGameModOn(id, false);
E.newGame('block', 'medium', false);
ok(!G.mods && G.win === plain.win, 'switched off, new games are ordinary again');
E.loadGame(snap);
ok(G.mods && G.win === 30 && !E.canBuild('toaster') && G.mod.hp === 2, 'a loaded modded game keeps its mods');
/* stacking */
const id2 = E.saveGameMod({ name:'Two', rules:{ hp:3, maxTier:3 }, towers:{ knife:{ dmg:2 } } });
const S = E.stackGameMods([id, id2]);
ok(S.rules.hp === 6 && S.rules.maxTier === 3 && S.towers.knife.dmg === 6 && S.towers.knife.pierce === 2 && S.towers.toaster.ban, 'mods stack: multipliers multiply, bans add up');
/* challenges and events take no mods */
E.setGameModOn(id, true);
ok(E.gameModsForNew({}, null) === null && E.gameModsForNew(null, {}) === null && E.gameModsForNew(null, null), 'dailies and events stay unmodded');
/* deleting */
E.deleteGameMod(id);
ok(!E.gameModById(id) && !E.gameModsOn().includes(id), 'deleted, it is gone and switched off');
/* the gallery takes mods */
ok(E.codeKind(code) === 'mod' && E.galleryGet(code).added === 1, 'mod codes work in the gallery');
/* purchasable buffs: the Buff Shop example, put on one appliance each */
{
  const bid = E.saveGameMod(E.GM_PRESETS.buffshop);
  const bm = E.gameModById(bid);
  ok(bm.buffs.length === 8 && bm.buffs[7].name === 'God Boost' && bm.buffs[7].cost === 1000000 && bm.buffs[7].max === 1, 'the Buff Shop sells 8 buffs, the God Boost for $1,000,000');
  ok(/until it is sold/.test(E.buffSummary(bm.buffs[7])) && E.gmBuffOnly(bm.buffs[4]), 'buffs stay on one appliance until it is sold; Extra Lives needs none');
  for (const x of E.gameModsOn()) E.setGameModOn(x, false);
  E.setGameModOn(bid, true);
  E.newGame('block', 'medium', false);
  G.cash = 1e4;
  const kn = E.placeTower('knife', ...spot('knife')), k2 = E.placeTower('knife', ...spot('knife'));
  const d0 = kn.s.atk.main.dmg, r0 = kn.s.atk.main.rate, p0 = kn.s.atk.main.pierce;
  G.cash = 999999;
  ok(!E.buyGameBuff(7, kn).ok, 'the God Boost needs a full million');
  G.cash = 1000000;
  ok(!E.buyGameBuff(7, null).ok && G.cash === 1000000, 'it has to go on an appliance');
  ok(E.buyGameBuff(7, kn).ok && G.cash === 0, 'bought for $1,000,000 and put on a knife block');
  ok(Math.abs(kn.s.atk.main.dmg - d0 * 10) < 1e-9 && Math.abs(kn.s.atk.main.rate - r0 / 3) < 1e-9 && kn.s.atk.main.pierce === p0 + 20 && kn.s.camo && kn.s.allTypes, 'that knife block: ×10 damage, ×3 speed, +20 pierce, sees ghosts, hits anything');
  ok(Math.abs(k2.s.atk.main.dmg - d0) < 1e-9 && !k2.s.allTypes, 'the other knife block is unchanged');
  G.cash = 2e6;
  ok(!E.buyGameBuff(7, k2).ok, 'the God Boost only once a game');
  E.startRound(); for (let i = 0; i < 60 * 60; i++) E.step(1 / 60);
  ok(kn.s.allTypes && E.gmBuffHolders(7)[0] === kn, 'it never runs out');
  ok(E.buyGameBuff(0, kn).ok && Math.abs(kn.s.atk.main.dmg - d0 * 12.5) < 1e-9, 'buffs stack on one appliance');
  ok(!E.buyGameBuff(0, kn).ok, 'but not the same buff twice on it');
  ok(E.buyGameBuff(0, k2).ok && Math.abs(k2.s.atk.main.dmg - d0 * 1.25) < 1e-9, 'the same buff can go on another appliance');
  const lv = G.lives; ok(E.buyGameBuff(4, null).ok && G.lives === lv + 50, 'Extra Lives adds 50 lives at once');
  const base = G.mod.cash;
  E.buyGameBuff(3, k2);
  ok(Math.abs(G.mod.cash - base * 2) < 1e-9, 'Overtime Pay doubles pest cash while its appliance stands');
  /* saves keep them */
  const sv = JSON.parse(JSON.stringify(E.serializeGame()));
  E.loadGame(sv);
  const kk = G.towers.find(t => t.id === kn.id), kk2 = G.towers.find(t => t.id === k2.id);
  ok(kk && kk.gb.includes(7) && Math.abs(kk.s.atk.main.dmg - d0 * 12.5) < 1e-9 && Math.abs(G.mod.cash - base * 2) < 1e-9, 'a save keeps each appliance’s buffs and the cash bonus');
  ok(!E.buyGameBuff(7, kk2).ok, 'and still knows the God Boost was bought');
  /* selling loses them */
  E.sellTower(kk2);
  ok(Math.abs(G.mod.cash - base) < 1e-9 && E.gmBuffHolders(3).length === 0, 'selling the appliance loses its buffs (the cash bonus ends)');
  E.sellTower(kk);
  ok(E.gmBuffHolders(7).length === 0 && !E.buyGameBuff(7, G.towers[0]).ok, 'a sold God Boost is gone for good');
}

/* ---- every example mod plays ---- */
for (const id of E.gameModsOn()) E.setGameModOn(id, false);
{
  let crash = null;
  for (const k of Object.keys(E.GM_PRESETS)){
    const mid = E.saveGameMod(Object.assign(E.defaultGameMod(), JSON.parse(JSON.stringify(E.GM_PRESETS[k]))));
    if (!mid){ crash = k + ': could not save'; break; }
    E.setGameModOn(mid, true);
    try {
      E.newGame('block', 'medium', false);
      if (!G.mods) throw new Error('no mods in the game');
      const type = E.canBuild('knife') ? 'knife' : 'chess';
      G.cash = Math.max(G.cash, 5000);
      E.placeTower(type, ...spot(type));
      E.startRound(); for (let n = 0; n < 60 * 20 && G.roundActive && !G.over; n++) E.step(E.DT);
    } catch (e) { crash = k + ': ' + e.stack; }
    E.setGameModOn(mid, false); E.deleteGameMod(mid);
    if (crash) break;
  }
  ok(!crash, 'every example mod starts a game and plays a round' + (crash ? ' — ' + crash : ''));
}
{
  const cc = E.cleanGameMod(E.GM_PRESETS.chessclub);
  ok(cc.towers.chess && cc.towers.chess.dmg === 1.5 && E.BASE_TOWER_ORDER.filter(t => !X.TOWERS[t].hero && !X.TOWERS[t].custom && t !== 'chess' && X.TOWERS[t].faction).every(t => cc.towers[t] && cc.towers[t].ban), 'Chess Club bans every appliance but the Chess Set');
  const bb = E.cleanGameMod(E.GM_PRESETS.bosses);
  ok(Object.keys(bb.pests).length === 13 && bb.pests.phantom.hp === 3, 'Boss Brawl toughens all 13 bosses');
  const pu = E.cleanGameMod(E.GM_PRESETS.purist);
  ok(pu.flags.noAbilities && pu.flags.noSell && pu.flags.noPowers && pu.rules.lives === 150, 'Purist: no abilities, selling or powers');
  ok(E.cleanGameMod(E.GM_PRESETS.cheapbuffs).buffs.length === 5, 'Pocket Buffs has five buffs');
}

/* ---- bug fixes ---- */
for (const id of E.gameModsOn()) E.setGameModOn(id, false);
{
  /* every damaging part of an attack is scaled: knight forks, cluster bombs, zaps, crits */
  const a = { dmg: 2, rate: 1, pierce: 3, fork: { dmg: 10, bonusBig: 4 }, cluster: { explode: { dmg: 5 } }, zap: { dmg: 7 }, buff: { dmg: 2 } };
  E.gmScaleAtk(a, 3, 2, 1);
  ok(a.dmg === 6 && a.fork.dmg === 30 && a.fork.bonusBig === 12 && a.cluster.explode.dmg === 15 && a.zap.dmg === 21 && a.rate === 0.5 && a.pierce === 4, 'a mod scales every damaging part of an attack');
  ok(a.buff.dmg === 2, 'but not the buff it gives other appliances');
  const g = E.saveGameMod({ name:'Chess x2', towers:{ chess:{ dmg:2 } } });
  E.Admin.maxMastery(); E.setGameModOn(g, true); E.newGame('block', 'medium', false); G.cash = 1e9;
  const kn = E.placeTower('chess', ...spot('chess'));
  for (let i = 0; i < 5; i++) E.upgradeTower(kn, 2);
  ok(Math.abs(kn.s.atk.knight.fork.dmg - 900) < 1e-6, 'Royal Fork forks for double under a ×2 mod (' + kn.s.atk.knight.fork.dmg + ')');
  E.setGameModOn(g, false); E.deleteGameMod(g);
}
{
  const a1 = E.saveGameMod({ name:'Broke', rules:{ income:0 }, pests:{ ant:{ cash:0 } } });
  const a2 = E.saveGameMod({ name:'Rich', rules:{ income:2 }, pests:{ ant:{ cash:2 } } });
  const S = E.stackGameMods([a1, a2]);
  ok(S.rules.income === 0 && S.pests.ant.cash === 0, 'a ×0 stays ×0 when stacked with another mod');
  const f1 = E.saveGameMod({ name:'Fast', rules:{ speed:4, hp:20 } }), f2 = E.saveGameMod({ name:'Faster', rules:{ speed:4, hp:20 } });
  const S2 = E.stackGameMods([f1, f2]);
  ok(S2.rules.speed === 4 && S2.rules.hp === 20, 'stacked multipliers stay within the limits');
  for (const id of [a1, a2, f1, f2]) E.deleteGameMod(id);
}
{
  const n = E.gameModList().length;
  const id1 = E.gameModAdd(E.GM_PRESETS.zen), id2 = E.gameModAdd(JSON.parse(JSON.stringify(E.GM_PRESETS.zen)));
  ok(id1 && id1 === id2 && E.gameModList().length === n + 1 && E.gameModFind(E.GM_PRESETS.zen) === id1, 'the same mod is not added twice');
  E.deleteGameMod(id1);
  ok(Object.keys(E.GM_PRESETS).every(k => E.GM_TAGS[E.GM_PRESETS[k].tag]), 'every example has a kind');
  const t0 = E.saveGameMod({ name:'No ups', rules:{ maxTier:0 } });
  ok(/no upgrades/.test(E.gameModSummary(E.gameModById(t0))), 'tier 0 reads as no upgrades');
  E.setGameModOn(t0, true); E.newGame('block', 'medium', false); G.cash = 1e6;
  const kk = E.placeTower('knife', ...spot('knife'));
  const r = E.upgradeState ? E.upgradeState(kk, 0) : null;
  ok(!r || /mods/.test(r.why || ''), 'a locked tier says it is the mods (' + (r && r.why) + ')');
  E.setGameModOn(t0, false); E.deleteGameMod(t0);
}

{
  /* co-op: the host's mods go to the guest with the appliances */
  const cm = E.saveGameMod({ name:'Coop Mod', towers:{ toaster:{ ban:true }, knife:{ cost:2 } } });
  E.setGameModOn(cm, true); E.newGame('block', 'medium', false);
  const parts = E.coopTowerParts();
  ok(parts[0].md && parts[0].md.towers.toaster.ban && (parts.length < 2 || !parts[1].md), 'the host sends its mods in the first part');
  const md = JSON.parse(JSON.stringify(parts[0].md));
  E.setGameModOn(cm, false);
  E.setupGame('block', 'medium', false, null, 'standard');
  ok(!G.mods && E.canBuild('toaster'), 'a guest game starts without mods of its own');
  E.applyGameMods(E.coopModsClean(md), false);
  ok(G.mods && !E.canBuild('toaster') && G.mods.names[0] === 'Coop Mod', 'and takes on the host’s');
  E.deleteGameMod(cm);
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
