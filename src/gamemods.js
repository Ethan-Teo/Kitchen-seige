'use strict';
/* =====================================================================
   Kitchen Siege — mods (the Mod Maker's data)
   A mod changes the rules of an ordinary game. It is plain data, never
   code, so a mod code from anyone is safe to load:
     rules    start cash, lives, the round you win on, pest health and
              speed, cash from pests, prices, the highest upgrade tier,
              no abilities, no selling
     towers   per appliance (or 'all'): damage, attack speed, range and
              pierce, price, or banned from the shop
     pests    per pest (or 'all'): health, speed and the cash it pays
   Mods live on the profile (Profile.gmods); the ones switched on
   (Profile.gmodOn) stack, and apply to new ordinary games: not daily
   challenges, events, expeditions or the Tasting Menu. A modded game
   carries its mods in its save (md), earns no medals, Dough or
   achievements, and says so. Share codes start KSX1:.
   ===================================================================== */
const GMOD_MAX = 24, GMOD_PREFIX = 'KSX1:';
const GM_NUM = (v, lo, hi, def) => { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : def; };
/* what can be changed, with its limits: [label, min, max, default] */
const GM_RULES = {
  cash:    ['Starting cash', 0, 10000000, null],
  lives:   ['Starting lives', 1, 100000, null],
  win:     ['Win on round', 5, 500, null],
  hp:      ['Pest health ×', 0.1, 20, 1],
  speed:   ['Pest speed ×', 0.25, 4, 1],
  income:  ['Cash from pests ×', 0, 20, 1],
  price:   ['Prices ×', 0.1, 10, 1],
  maxTier: ['Highest upgrade tier', 0, 5, 5],
};
const GM_TOWER = { dmg:['Damage ×', 0.1, 20, 1], rate:['Attack speed ×', 0.1, 10, 1], range:['Range ×', 0.3, 4, 1], pierce:['Pierce +', -10, 100, 0], cost:['Price ×', 0.1, 10, 1] };
const GM_PEST = { hp:['Health ×', 0.1, 20, 1], speed:['Speed ×', 0.25, 4, 1], cash:['Cash ×', 0, 20, 1] };
function defaultGameMod(){ return { v:1, name:'My Mod', by:'', blurb:'', rules:{}, towers:{}, pests:{}, flags:{}, buffs:[], created:0 }; }
/* purchasable buffs: bought with cash during a game and put on one appliance, which keeps them until it is sold */
const GM_BUFF_MAX = 12;
const GM_BUFF = { cost:['Price $', 1, 1e9, 1000], dmg:['Damage ×', 0.1, 100, 1], rate:['Attack speed ×', 0.1, 20, 1], range:['Range ×', 0.5, 4, 1], pierce:['Pierce +', 0, 1000, 0], income:['Cash from pests ×', 0, 50, 1], lives:['Lives +', 0, 1000000, 0], max:['Times you can buy it (0 = any)', 0, 999, 0] };
function cleanBuff(b){
  if (!b || typeof b !== 'object') return null;
  const o = { name: cleanText(b.name, 24, 'Buff') };
  for (const k in GM_BUFF){ const [, lo, hi, def] = GM_BUFF[k]; const v = b[k] == null || b[k] === '' ? def : GM_NUM(b[k], lo, hi, def); o[k] = ['cost', 'dur', 'pierce', 'lives', 'max'].includes(k) ? Math.round(v) : v; }
  if (b.camo) o.camo = true;
  if (b.allTypes) o.allTypes = true;
  return o;
}
function buffSummary(b, noMax){
  const x = [];
  if (b.dmg !== 1) x.push('damage ×' + b.dmg);
  if (b.rate !== 1) x.push('attack speed ×' + b.rate);
  if (b.range !== 1) x.push('range ×' + b.range);
  if (b.pierce) x.push('+' + b.pierce + ' pierce');
  if (b.camo) x.push('see ghosts');
  if (b.allTypes) x.push('hit any pest type');
  if (b.income !== 1) x.push('pest cash ×' + b.income);
  if (b.lives) x.push('+' + gmFmt(b.lives) + ' lives');
  const onTower = !gmBuffOnly(b);
  return (x.length ? x.join(', ') : 'does nothing yet') + (onTower ? ' on one appliance, until it is sold' : '') + (b.max && !noMax ? ' · ' + (b.max === 1 ? 'once a game' : 'up to ' + b.max + ' times') : '');
}
function cleanGameMod(src){
  src = src && typeof src === 'object' ? src : {};
  const m = defaultGameMod();
  m.name = cleanText(src.name, 28, 'My Mod');
  m.by = cleanText(src.by, 24, '');
  m.blurb = cleanText(src.blurb, 160, '');
  const R = src.rules && typeof src.rules === 'object' ? src.rules : {};
  for (const k in GM_RULES){
    const [, lo, hi, def] = GM_RULES[k];
    if (R[k] == null || R[k] === '') continue;
    const v = GM_NUM(R[k], lo, hi, def);
    if (v != null && v !== def) m.rules[k] = k === 'maxTier' || k === 'lives' || k === 'win' || k === 'cash' ? Math.round(v) : v;
  }
  const F = src.flags && typeof src.flags === 'object' ? src.flags : {};
  for (const k of ['noAbilities', 'noSell', 'noPowers']) if (F[k]) m.flags[k] = true;
  const T = src.towers && typeof src.towers === 'object' ? src.towers : {};
  for (const type in T){
    if (type !== 'all' && !(TOWERS[type] && !TOWERS[type].custom && !TOWERS[type].admin)) continue;
    const o = {}, s = T[type] || {};
    for (const k in GM_TOWER){ const [, lo, hi, def] = GM_TOWER[k]; if (s[k] == null || s[k] === '') continue; const v = GM_NUM(s[k], lo, hi, def); if (v !== def) o[k] = k === 'pierce' ? Math.round(v) : v; }
    if (s.ban && type !== 'all' && !TOWERS[type].hero) o.ban = true;
    if (Object.keys(o).length) m.towers[type] = o;
  }
  const P = src.pests && typeof src.pests === 'object' ? src.pests : {};
  for (const type in P){
    if (type !== 'all' && !ENEMIES[type]) continue;
    const o = {}, s = P[type] || {};
    for (const k in GM_PEST){ const [, lo, hi, def] = GM_PEST[k]; if (s[k] == null || s[k] === '') continue; const v = GM_NUM(s[k], lo, hi, def); if (v !== def) o[k] = v; }
    if (Object.keys(o).length) m.pests[type] = o;
  }
  m.buffs = (Array.isArray(src.buffs) ? src.buffs : []).slice(0, GM_BUFF_MAX).map(cleanBuff).filter(Boolean);
  m.created = Number(src.created) || 0;
  return m;
}
/* a one-line summary of what a mod changes */
const gmFmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function gameModSummary(m){
  const out = [], x = v => '×' + v;
  const R = m.rules;
  if (R.cash != null) out.push('start with $' + gmFmt(R.cash));
  if (R.lives != null) out.push(gmFmt(R.lives) + ' lives');
  if (R.win != null) out.push('win on round ' + R.win);
  if (R.hp != null) out.push('pest health ' + x(R.hp));
  if (R.speed != null) out.push('pest speed ' + x(R.speed));
  if (R.income != null) out.push('pest cash ' + x(R.income));
  if (R.price != null) out.push('prices ' + x(R.price));
  if (R.maxTier != null) out.push(R.maxTier === 0 ? 'no upgrades' : 'upgrades stop at tier ' + R.maxTier);
  if (m.flags.noAbilities) out.push('no abilities');
  if (m.flags.noSell) out.push('no selling');
  if (m.flags.noPowers) out.push('no powers');
  const tName = t => t === 'all' ? 'all appliances' : TOWERS[t].name;
  for (const t in m.towers){
    const o = m.towers[t];
    if (o.ban){ out.push(tName(t) + ' banned'); continue; }
    const bits = [];
    if (o.dmg != null) bits.push('damage ' + x(o.dmg));
    if (o.rate != null) bits.push('speed ' + x(o.rate));
    if (o.range != null) bits.push('range ' + x(o.range));
    if (o.pierce) bits.push('pierce ' + (o.pierce > 0 ? '+' : '') + o.pierce);
    if (o.cost != null) bits.push('price ' + x(o.cost));
    if (bits.length) out.push(tName(t) + ': ' + bits.join(', '));
  }
  for (const p in m.pests){
    const o = m.pests[p], bits = [];
    if (o.hp != null) bits.push('health ' + x(o.hp));
    if (o.speed != null) bits.push('speed ' + x(o.speed));
    if (o.cash != null) bits.push('cash ' + x(o.cash));
    if (bits.length) out.push((p === 'all' ? 'all pests' : ENEMIES[p].name) + ': ' + bits.join(', '));
  }
  if (m.buffs && m.buffs.length) out.push(m.buffs.length + (m.buffs.length === 1 ? ' buff' : ' buffs') + ' to buy (' + m.buffs.map(b => b.name + ' $' + gmFmt(b.cost)).join(', ') + ')');
  return out.length ? out.join(' · ') : 'Changes nothing yet.';
}

/* ---------------- the library ---------------- */
function gameModStore(){ if (!Profile.gmods || typeof Profile.gmods !== 'object' || Array.isArray(Profile.gmods)) Profile.gmods = {}; return Profile.gmods; }
function gameModList(){ const S = gameModStore(); return Object.keys(S).sort((a, b) => (S[a].created || 0) - (S[b].created || 0)); }
function gameModById(id){ const S = gameModStore(); return id && S[id] ? S[id] : null; }
function gameModsOn(){ const on = Array.isArray(Profile.gmodOn) ? Profile.gmodOn : []; return on.filter(id => gameModById(id)); }
function setGameModOn(id, on){
  const list = gameModsOn().filter(x => x !== id);
  if (on && gameModById(id)) list.push(id);
  Profile.gmodOn = list; saveProfile();
}
/* move a switched-on mod up (-1) or down (+1) in the stacking order: lower ones win where two set the same number,
   and their buffs come later in the shop */
function moveGameModOn(id, dir){
  const list = gameModsOn(), i = list.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  Profile.gmodOn = list; saveProfile();
  return true;
}
/* move a buff up or down in its mod's list (the order it shows in the shop) */
function moveBuff(list, i, dir){
  const j = i + dir;
  if (!Array.isArray(list) || i < 0 || j < 0 || i >= list.length || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]];
  return true;
}
function saveGameMod(m, id){
  const S = gameModStore();
  if (!id && Object.keys(S).length >= GMOD_MAX) return null;
  if (!id){ let n = 1; while (S['gm' + n]) n++; id = 'gm' + n; }
  const c = cleanGameMod(m);
  c.created = (S[id] && S[id].created) || Date.now();
  S[id] = c;
  saveProfile();
  return id;
}
/* a mod of yours with exactly these rules, if you have one (so an example or a code is not added twice) */
function gameModKey(m){ const c = cleanGameMod(m); delete c.created; return JSON.stringify(c); }
function gameModFind(m){ const k = gameModKey(m); return gameModList().find(id => gameModKey(gameModById(id)) === k) || null; }
/* add it unless you have it already: its id, or null when your library is full */
function gameModAdd(m){ return gameModFind(m) || saveGameMod(m); }
const GM_TAGS = { easy:'Easier', hard:'Harder', fun:'Twists', buffs:'Buff shops' };
function deleteGameMod(id){
  const S = gameModStore();
  if (!S[id]) return false;
  delete S[id];
  Profile.gmodOn = gameModsOn().filter(x => x !== id);
  saveProfile();
  return true;
}
function gameModCode(m){ const c = cleanGameMod(m); delete c.created; return GMOD_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(c)))); }
function gameModFromCode(code){
  code = String(code || '').trim().replace(/\s+/g, '');
  if (!code.startsWith(GMOD_PREFIX)) throw new Error('A mod code starts with ' + GMOD_PREFIX);
  let o;
  try { o = JSON.parse(decodeURIComponent(escape(atob(code.slice(GMOD_PREFIX.length))))); } catch (e) { throw new Error('That code is damaged or incomplete.'); }
  return cleanGameMod(o);
}
/* example mods to start from */
const GM_PRESETS = {
  glass:  { name:'Glass Cannons', tag:'fun', blurb:'Everything hits twice as hard and costs half again as much.', towers:{ all:{ dmg:2, cost:1.5 } } },
  rush:   { name:'Rush Hour', tag:'hard', blurb:'Pests run 50% faster but pay 50% more.', rules:{ speed:1.5, income:1.5 } },
  swarm:  { name:'Pest Paradise', tag:'hard', blurb:'Pests are twice as tough and pay twice as much.', rules:{ hp:2, income:2 } },
  basics: { name:'Back to Basics', tag:'fun', blurb:'Upgrades stop at tier 3, no abilities, and you start rich.', rules:{ maxTier:3, cash:3000 }, flags:{ noAbilities:true } },
  knives: { name:'Knife Party', tag:'fun', blurb:'Knife Blocks are cheap and deadly; nothing else is half as good.', towers:{ knife:{ dmg:3, rate:1.5, cost:0.5 }, all:{ dmg:0.5 } } },
  marathon:{ name:'Marathon', tag:'hard', blurb:'Win on round 100 with 500 lives.', rules:{ win:100, lives:500 } },
  chessclub:{ name:'Chess Club', tag:'fun', blurb:'The Chess Set is the only appliance in the shop, and it is a little cheaper and stronger. Head chefs still help.', towers: Object.assign(Object.fromEntries(['knife','toaster','blender','dish','grill','fryer','freezer','micro','siphon','oven','mixer','pasta','gatling','boat','sub','heli','saucer','espresso','bread','mandoline','caddy','saucepan','bot','pets','lobster','chopsticks','susan','spray','rice','pin'].map(k => [k, { ban:true }])), { chess:{ dmg:1.5, cost:0.75 } }) },
  ironchef:{ name:'Iron Chef', tag:'hard', blurb:'One life. One leak and it is over. You start with extra cash to get set up.', rules:{ lives:1, cash:1500 } },
  zen:    { name:'Zen Kitchen', tag:'easy', blurb:'A calm shift: pests are slower and softer, and pay a bit less.', rules:{ speed:0.7, hp:0.75, income:0.85 } },
  turbo:  { name:'Turbo', tag:'fun', blurb:'Everything is twice as fast: pests run double speed and every appliance attacks twice as often.', rules:{ speed:2 }, towers:{ all:{ rate:2 } } },
  penny:  { name:'Penny Pincher', tag:'fun', blurb:'Everything costs half, but pests pay half too.', rules:{ price:0.5, income:0.5 } },
  sniper: { name:'Long Range', tag:'fun', blurb:'Every appliance sees 60% further but hits 20% softer.', towers:{ all:{ range:1.6, dmg:0.8 } } },
  tanks:  { name:'Tank Pests', tag:'hard', blurb:'Pests have four times the health but crawl at 60% speed. They pay double.', rules:{ hp:4, speed:0.6, income:2 } },
  million:{ name:'Millionaire', tag:'easy', blurb:'Start with $1,000,000. Pests have five times the health to make up for it.', rules:{ cash:1000000, hp:5 } },
  purist: { name:'Purist', tag:'hard', blurb:'No abilities, no powers and no selling: just placement and upgrades. 150 lives to learn with.', rules:{ lives:150 }, flags:{ noAbilities:true, noSell:true, noPowers:true } },
  tier1:  { name:'First Tier Only', tag:'fun', blurb:'Upgrades stop at tier 1, so it is all about where you place. You start with $4,000.', rules:{ maxTier:1, cash:4000 } },
  sprint: { name:'Sprint', tag:'easy', blurb:'Win on round 30, but pests are 50% tougher from the start.', rules:{ win:30, hp:1.5 } },
  bosses: { name:'Boss Brawl', tag:'hard', blurb:'Every boss has three times the health and pays three times as much.', pests: Object.fromEntries(['ratking','flylord','skunk','mole','bigcheese','greatmold','queen','compost','moth','dustdevil','beetle','pepper','phantom'].map(k => [k, { hp:3, cash:3 }])) },
  rodents:{ name:'Rodent Rampage', tag:'hard', blurb:'Mice, rats, raccoons and the Rat King are twice as tough and much faster, and pay three times as much.', pests:{ mouse:{ hp:2, speed:2, cash:3 }, rat:{ hp:2, speed:2, cash:3 }, raccoon:{ hp:2, speed:2, cash:3 }, ratking:{ hp:2, speed:1.5, cash:3 } } },
  bugswarm:{ name:'Bug Swarm', tag:'fun', blurb:'Ants and flies come fast and fragile. Every appliance hits 3 more pests at a time to keep up.', pests: Object.fromEntries(['ant','fireant','fruitfly','housefly'].map(k => [k, { hp:0.5, speed:1.6 }])), towers:{ all:{ pierce:3 } } },
  bigchill:{ name:'Big Chill', tag:'fun', blurb:'The Freezer is the star: three times the damage, 50% faster and cheaper. Pests are 20% faster to make you use it.', rules:{ speed:1.2 }, towers:{ freezer:{ dmg:3, rate:1.5, cost:0.7 } } },
  cheapbuffs:{ name:'Pocket Buffs', tag:'buffs', blurb:'A cheap buff shop for early rounds: small boosts for small change. Drag each onto an appliance.', buffs:[
    { name:'Quick Hone', cost:150, dmg:1.15 },
    { name:'Cup of Tea', cost:250, rate:1.15 },
    { name:'Step Stool', cost:300, range:1.15 },
    { name:'Spare Life', cost:200, lives:5, max:10 },
    { name:'Tip Jar', cost:800, income:1.3 },
  ] },
  buffshop:{ name:'Buff Shop', tag:'buffs', blurb:'Buy buffs with your cash during the game and drag each onto an appliance: it keeps it until it is sold. All the way up to the God Boost for $1,000,000.', buffs:[
    { name:'Sharpen Up', cost:400, dmg:1.25 },
    { name:'Espresso Shot', cost:900, rate:1.4 },
    { name:'Eagle Eye', cost:1500, range:1.3, camo:true },
    { name:'Overtime Pay', cost:3000, income:2 },
    { name:'Extra Lives', cost:5000, lives:50, max:5 },
    { name:'Rage Mode', cost:25000, dmg:2, rate:1.5, pierce:3 },
    { name:'Chef’s Blessing', cost:150000, dmg:3, rate:2, range:1.25, allTypes:true },
    { name:'God Boost', cost:1000000, dmg:10, rate:3, range:1.5, pierce:20, camo:true, allTypes:true, max:1 },
  ] },
};

/* ---------------- applying mods ---------------- */
/* the mods switched on, stacked into one: multipliers multiply, the last number set wins, bans add up */
function stackGameMods(ids){
  const list = ids.map(gameModById).filter(Boolean);
  if (!list.length) return null;
  const out = { names: list.map(m => m.name), rules:{}, flags:{}, towers:{}, pests:{}, buffs:[] };
  const mulKeys = { hp:1, speed:1, income:1, price:1 };
  for (const m of list){
    for (const k in m.rules){ if (mulKeys[k]) out.rules[k] = (out.rules[k] == null ? 1 : out.rules[k]) * m.rules[k]; else if (k === 'maxTier') out.rules.maxTier = Math.min(out.rules.maxTier == null ? 5 : out.rules.maxTier, m.rules.maxTier); else out.rules[k] = m.rules[k]; }
    Object.assign(out.flags, m.flags);
    for (const t in m.towers){ const o = out.towers[t] || (out.towers[t] = {}), s = m.towers[t]; for (const k in s){ if (k === 'ban') o.ban = true; else if (k === 'pierce') o.pierce = (o.pierce || 0) + s.pierce; else o[k] = (o[k] == null ? 1 : o[k]) * s[k]; } }
    for (const p in m.pests){ const o = out.pests[p] || (out.pests[p] = {}), s = m.pests[p]; for (const k in s) o[k] = (o[k] == null ? 1 : o[k]) * s[k]; }
  }
  for (const m of list) for (const b of (m.buffs || [])) out.buffs.push(Object.assign({}, b));
  /* stacked multipliers stay inside the limits one mod could set */
  for (const k in mulKeys) if (out.rules[k] != null){ const [, lo, hi] = GM_RULES[k]; out.rules[k] = Math.min(hi, Math.max(lo, out.rules[k])); }
  for (const p in out.pests){ const o = out.pests[p]; for (const k in o){ const [, lo, hi] = GM_PEST[k]; o[k] = Math.min(hi, Math.max(lo, o[k])); } }
  return out;
}
/* a game takes on its mods: `fresh` for a new game (start cash and lives), not for a loaded one */
function applyGameMods(M, fresh){
  if (!M) return;
  G.mods = M;
  if (!Array.isArray(M.buffs)) M.buffs = [];
  G.gmBuffs = []; G.gmBought = {};
  const R = M.rules;
  G.mod = Object.assign({}, G.mod);
  if (R.hp) { G.mod.hp *= R.hp; G.mod.bigHp *= R.hp; }
  if (R.speed) G.mod.speed *= R.speed;
  if (R.income != null) G.mod.cash *= R.income;
  if (R.price) G.mod.price *= R.price;
  if (R.maxTier != null) G.mod.maxTier = Math.min(G.mod.maxTier, R.maxTier);
  if (M.flags.noAbilities) G.mod.noAbilities = true;
  if (M.flags.noSell) G.mod.noSell = true;
  if (R.win) G.win = R.win;
  if (fresh){
    if (R.cash != null) G.cash = R.cash;
    if (R.lives != null){ G.lives = R.lives; G.startLives = R.lives; }
  }
}
/* stacked mods from someone else (a co-op host): cleaned as one mod, keeping the names */
function coopModsClean(md){
  const c = cleanGameMod(md);
  return { names: (Array.isArray(md.names) ? md.names : []).slice(0, 24).map(n => cleanText(n, 28, 'Mod')), rules: c.rules, flags: c.flags, towers: c.towers, pests: c.pests, buffs: c.buffs };
}
/* the mods for a new game: only ordinary games take them */
function gameModsForNew(ch, ev){ return ch || ev ? null : stackGameMods(gameModsOn()); }
function gmTower(type){ const M = G.mods; if (!M) return null; const a = M.towers.all, b = M.towers[type]; if (!a && !b) return null; return { a: a || {}, b: b || {} }; }
function gmBanned(type){ const M = G.mods; return !!(M && M.towers[type] && M.towers[type].ban); }
function gmCost(type){ const t = gmTower(type); return t ? (t.a.cost || 1) * (t.b.cost || 1) : 1; }
/* scale one attack: its damage and every damaging part inside it (explosions, forks, clusters, crits, zaps...),
   its speed, and its pierce. A `buff` inside an attack is what it gives other appliances, so it is left alone. */
const GM_NO_SCALE = { buff:1 };
function gmScaleDmg(o, dmg, depth){
  if (dmg !== 1){
    if (o.dmg > 0) o.dmg *= dmg;
    if (o.bonusBig) o.bonusBig *= dmg;
    if (o.bonusBoss) o.bonusBoss *= dmg;
  }
  if (depth > 2) return;
  for (const k in o){ const v = o[k]; if (v && typeof v === 'object' && !Array.isArray(v) && !GM_NO_SCALE[k] && (v.dmg > 0 || depth < 2)) gmScaleDmg(v, dmg, depth + 1); }
}
function gmScaleAtk(a, dmg, rate, pierce){
  if (!a || typeof a !== 'object') return;
  gmScaleDmg(a, dmg, 0);
  if (rate !== 1 && a.rate > 0) a.rate /= rate;
  if (pierce && a.pierce != null) a.pierce = Math.max(1, a.pierce + pierce);
}
/* an appliance's stats, changed by the mods */
function gmStats(t, s){
  const T = gmTower(t.type);
  if (!T) return;
  const dmg = (T.a.dmg || 1) * (T.b.dmg || 1), rate = (T.a.rate || 1) * (T.b.rate || 1), range = (T.a.range || 1) * (T.b.range || 1), pierce = (T.a.pierce || 0) + (T.b.pierce || 0);
  if (!s.global) s.range *= range;
  for (const id in s.atk) gmScaleAtk(s.atk[id], dmg, rate, pierce);
  if (s.aura && s.aura.dmg) s.aura.dmg *= dmg;
}
/* a pest as it spawns, changed by the mods */
function gmPest(e){
  const M = G.mods; if (!M) return;
  const a = M.pests.all || {}, b = M.pests[e.type] || {};
  const hp = (a.hp || 1) * (b.hp || 1), sp = (a.speed || 1) * (b.speed || 1), cash = (a.cash == null ? 1 : a.cash) * (b.cash == null ? 1 : b.cash);
  if (hp !== 1){ e.hp *= hp; e.maxHp *= hp; }
  if (sp !== 1) e.speed *= sp;
  if (cash !== 1) e.payMul = (e.payMul || 1) * cash;
}

/* ---------------- buffs in a game ----------------
   A buff is bought and dragged (or clicked) onto one appliance: it stays on
   that appliance for the rest of the game, until the appliance is sold
   (a sold appliance's buffs are gone). Lives come at once; a cash buff
   pays while the appliance holding it stands. */
function gmBuffs(){ return G.mods && G.mods.buffs ? G.mods.buffs : []; }
function gmBuffOnly(b){ return !!b && !(b.dmg !== 1 || b.rate !== 1 || b.range !== 1 || b.pierce || b.camo || b.allTypes || b.income !== 1); }
/* can this buff go on this appliance now: why not, or null */
function gmBuffWhy(i, t){
  const b = gmBuffs()[i];
  if (!b) return 'No such buff';
  if (!G.active || G.over) return 'Start a game first';
  if (typeof Coop !== 'undefined' && Coop.on && Coop.role === 'guest') return 'In co-op, the host buys buffs';
  const n = (G.gmBought && G.gmBought[i]) || 0;
  if (b.max && n >= b.max) return 'You can buy ' + b.name + ' only ' + (b.max === 1 ? 'once' : b.max + ' times') + ' a game';
  if (!gmBuffOnly(b)){
    if (!t || !G.towers.includes(t)) return 'Drop it on one of your appliances';
    if (TOWERS[t.type].hero) return 'Head chefs can’t take buffs';
    if ((t.gb || []).includes(i)) return TOWERS[t.type].name + ' already has ' + b.name;
    if (typeof Coop !== 'undefined' && Coop.on && (t.own || 0) !== Coop.actor) return 'That’s your partner’s appliance';
  }
  if (!canAfford(b.cost)) return 'Need $' + gmFmt(b.cost - G.cash) + ' more';
  return null;
}
function buyGameBuff(i, t){
  const why = gmBuffWhy(i, t);
  if (why) return { ok:false, why };
  const b = gmBuffs()[i];
  spend(b.cost);
  G.gmBought[i] = ((G.gmBought && G.gmBought[i]) || 0) + 1;
  if (b.lives) G.lives += b.lives;
  if (!gmBuffOnly(b)){ t.gb = (t.gb || []).concat([i]); gmBuffsChanged(); }
  Hooks.sfx('rank');
  return { ok:true, t };
}
/* which appliances hold a buff */
function gmBuffHolders(i){ return G.towers.filter(t => (t.gb || []).includes(i)); }
function gmBuffsChanged(){
  if (!G.mods) return;
  if (G.gmBaseCash == null) G.gmBaseCash = G.mod.cash;
  const B = gmBuffs();
  let inc = 1;
  for (const t of G.towers) for (const i of (t.gb || [])) if (B[i]) inc *= B[i].income;
  G.mod.cash = G.gmBaseCash * inc;
  refreshTowers();
}
/* an appliance's stats with its own buffs on top */
function gmBuffStats(t, s){
  if (!t.gb || !t.gb.length) return;
  const B = gmBuffs();
  const N = { dmg:1, rate:1, range:1, pierce:0, camo:false, allTypes:false };
  for (const i of t.gb){ const b = B[i]; if (!b) continue; N.dmg *= b.dmg; N.rate *= b.rate; N.range *= b.range; N.pierce += b.pierce; if (b.camo) N.camo = true; if (b.allTypes) N.allTypes = true; }
  if (!s.global) s.range *= N.range;
  if (N.camo) s.camo = true;
  if (N.allTypes) s.allTypes = true;
  for (const id in s.atk) gmScaleAtk(s.atk[id], N.dmg, N.rate, N.pierce);
  if (s.aura && s.aura.dmg) s.aura.dmg *= N.dmg;
}
function gmBuffTick(){ /* buffs no longer run out: kept so older saves and callers still work */ }
function gmBuffSave(){ return G.gmBought && Object.keys(G.gmBought).length ? { n: G.gmBought } : undefined; }
function gmBuffLoad(d){
  if (!G.mods) return;
  const B = gmBuffs();
  G.gmBought = {};
  if (d && d.n && typeof d.n === 'object') for (const k in d.n) if (B[k]) G.gmBought[k] = Math.max(0, Math.floor(+d.n[k] || 0));
  G.gmBaseCash = null;
}
