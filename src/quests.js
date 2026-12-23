'use strict';
/* =====================================================================
   Kitchen Siege — daily quests
   Three quests a day, the same for everyone. Each counts what you do from the moment the day's quests are dealt,
   in any game that keeps records (not the sandbox, modded games or the menu's demo): pests cooked, rounds cleared,
   wins, upgrades and so on, read off the lifetime stats, so every game that day counts and nothing is counted twice.
   A finished quest pays its Dough straight away, and finishing all three pays a Chef Crate and a bonus too.
   One quest a day can be swapped for another.
   ===================================================================== */
const QUESTS = [
  { id:'cook2k',    text:'Cook 2,000 pests',                          stat:'cooked',       goal:2000, dough:40 },
  { id:'cook6k',    text:'Cook 6,000 pests',                          stat:'cooked',       goal:6000, dough:70 },
  { id:'rounds40',  text:'Clear 40 rounds',                           stat:'rounds',       goal:40,   dough:40 },
  { id:'rounds100', text:'Clear 100 rounds',                          stat:'rounds',       goal:100,  dough:80 },
  { id:'win',       text:'Win a game',                                stat:'wins',         goal:1,    dough:50 },
  { id:'win2',      text:'Win two games',                             stat:'wins',         goal:2,    dough:90 },
  { id:'winHard',   text:'Win on Hard or Michelin',                   stat:'winsHard',     goal:1,    dough:100 },
  { id:'winMode',   text:'Win a game mode other than Standard',       stat:'winsMode',     goal:1,    dough:80 },
  { id:'flawless',  text:'Win without losing a life',                 stat:'flawless',     goal:1,    dough:110 },
  { id:'few',       text:'Win with three kinds of appliance or fewer', stat:'winsFew',     goal:1,    dough:100 },
  { id:'boss',      text:'Defeat a boss',                             stat:'bosses',       goal:1,    dough:70 },
  { id:'abilities', text:'Use 8 abilities',                           stat:'abilities',    goal:8,    dough:35 },
  { id:'powers',    text:'Use 3 powers',                              stat:'powers',       goal:3,    dough:35 },
  { id:'t5',        text:'Buy a tier 5 upgrade',                      stat:'t5',           goal:1,    dough:60 },
  { id:'upgrades',  text:'Buy 40 upgrades',                           stat:'upgrades',     goal:40,   dough:40 },
  { id:'place',     text:'Place 30 appliances',                       stat:'placed',       goal:30,   dough:30 },
  { id:'paragon',   text:'Build a paragon',                           stat:'paragons',     goal:1,    dough:120 },
  { id:'golden',    text:'Cook 3 golden pests',                       stat:'golden',       goal:3,    dough:45 },
  { id:'flatten',   text:'Flatten 400 pests with Rolling Pins',       stat:'flattened',    goal:400,  dough:45 },
  { id:'bakery',    text:'Clear 30 rounds in a bakery kitchen',       stat:'bakeryRounds', goal:30,   dough:50 },
];
const QUEST_BY_ID = Object.fromEntries(QUESTS.map(q => [q.id, q]));
const QUEST_BONUS = { dough:60, crate:'chef' };

/* the day's three: the same for everyone, never two that count the same thing */
function dealQuests(key){
  const rnd = mulberry32(hashStr('quests:' + key)), pool = QUESTS.slice(), out = [], stats = new Set();
  while (out.length < 3 && pool.length){
    const q = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
    if (stats.has(q.stat)) continue;
    stats.add(q.stat); out.push(q.id);
  }
  return out;
}
/* today's quests, dealt the first time they are looked at each day */
function questState(now){
  const key = dayKey(now);
  let Q = Profile.quests;
  if (!Q || Q.day !== key || !Array.isArray(Q.ids) || Q.ids.length !== 3 || Q.ids.some(id => !QUEST_BY_ID[id])){
    Q = Profile.quests = { day: key, ids: dealQuests(key), base: {}, done: [0, 0, 0], swapped: 0, bonus: 0 };
    for (const id of Q.ids){ const s = QUEST_BY_ID[id].stat; Q.base[s] = Profile.stats[s] || 0; }
    saveProfile();
  }
  return Q;
}
function questProgress(q, Q){ return clamp((Profile.stats[q.stat] || 0) - (Q.base[q.stat] || 0), 0, q.goal); }
/* pays out every quest just finished (and the bonus once all three are); called whenever stats may have moved */
function checkQuests(quiet, now){
  if (typeof Profile === 'undefined' || !Profile.stats) return [];
  const Q = questState(now), paid = [];
  Q.ids.forEach((id, i) => {
    const q = QUEST_BY_ID[id];
    if (Q.done[i] || !q || questProgress(q, Q) < q.goal) return;
    Q.done[i] = 1; addDough(q.dough); paid.push(q);
    Profile.stats.quests = (Profile.stats.quests || 0) + 1;
  });
  if (!Q.bonus && Q.done.every(Boolean)){ Q.bonus = 1; addDough(QUEST_BONUS.dough); addCrate(QUEST_BONUS.crate, 1); paid.push({ bonus: true, dough: QUEST_BONUS.dough }); }
  if (paid.length){ saveProfile(); if (!quiet) for (const q of paid) Hooks.quest(q); if (typeof checkAchievements === 'function') checkAchievements(quiet); }
  return paid;
}
/* swap one unfinished quest for another (once a day) */
function swapQuest(i, now){
  const Q = questState(now);
  if (Q.swapped || Q.done[i] || !Q.ids[i]) return false;
  const used = new Set(Q.ids.map(id => QUEST_BY_ID[id].stat));
  const pool = QUESTS.filter(q => !used.has(q.stat));
  if (!pool.length) return false;
  const q = pool[Math.floor(mulberry32(hashStr('swap:' + Q.day + ':' + i))() * pool.length)];
  Q.ids[i] = q.id; Q.base[q.stat] = Profile.stats[q.stat] || 0; Q.swapped = 1;
  saveProfile();
  return true;
}
/* a saved day of quests, cleaned up */
function cleanQuests(q){
  if (!q || typeof q !== 'object' || typeof q.day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(q.day) || !Array.isArray(q.ids)) return null;
  const ids = q.ids.filter(id => QUEST_BY_ID[id]).slice(0, 3);
  if (ids.length !== 3) return null;
  const base = {};
  for (const id of ids){ const s = QUEST_BY_ID[id].stat; base[s] = Math.max(0, Math.floor(Number(q.base && q.base[s]) || 0)); }
  const done = [0, 1, 2].map(i => Array.isArray(q.done) && q.done[i] ? 1 : 0);
  return { day: q.day, ids, base, done, swapped: q.swapped ? 1 : 0, bonus: q.bonus ? 1 : 0 };
}
