// Daily quests: three a day, the same for everyone, counted off the lifetime stats from the moment they are dealt;
// paid once each, a bonus crate for all three, one swap a day, a fresh set the next day, and saved with the profile.
/* the test runs on its own calendar, so it gives the same answer on any day */
const RealDate = Date; let clock = new RealDate(2026, 11, 23, 10).getTime();
global.Date = class extends RealDate { constructor(...a){ if (a.length) super(...a); else super(clock); } static now(){ return clock; } };
require('./sim_load.js');
const E = require('./.combined.js');
const { G, X } = E;
E.Store.init();
let fails = 0;
function ok(c, m){ console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; }
const P = () => X.Profile();
const day1 = new Date(2026, 11, 23, 10), day2 = new Date(2026, 11, 24, 9);

ok(E.QUESTS.length >= 18 && E.QUESTS.every(q => q.id && q.text && q.stat && q.goal > 0 && q.dough > 0), 'a pool of quests, each with a goal and a Dough reward');
const a = E.dealQuests('2026-12-23'), b = E.dealQuests('2026-12-23'), c = E.dealQuests('2026-12-24');
ok(a.length === 3 && a.join() === b.join(), 'the same three quests for everyone on a day');
ok(new Set(a.map(id => E.QUEST_BY_ID[id].stat)).size === 3, 'never two quests that count the same thing');
let differ = 0; for (let d = 1; d <= 28; d++) if (E.dealQuests('2027-02-' + String(d).padStart(2, '0')).join() !== a.join()) differ++;
ok(differ >= 25 && a.join() !== c.join(), 'a different set on other days');

/* progress counts from the moment they are dealt */
P().stats.cooked = 5000; P().stats.rounds = 300; P().stats.wins = 7;
P().quests = null;
E.checkAchievements(true);   // pay out what those stats earn now, so only the quests' own achievements are left
let Q = E.questState(day1);
ok(Q.day === '2026-12-23' && Q.ids.length === 3 && Q.done.every(d => !d), 'today’s quests are dealt when first looked at');
const q0 = E.QUEST_BY_ID[Q.ids[0]];
ok(E.questProgress(q0, Q) === 0, 'what was done before they were dealt does not count');
const dough0 = P().dough;
P().stats[q0.stat] = (P().stats[q0.stat] || 0) + q0.goal - 1;
ok(E.checkQuests(true, day1).length === 0 && !Q.done[0], 'one short of the goal: not done yet');
P().stats[q0.stat] += 1;
const paid = E.checkQuests(true, day1);
ok(paid.length === 1 && Q.done[0] && P().dough === dough0 + q0.dough + 50 && P().stats.quests === 1 && P().ach.quest1, 'reaching the goal pays its Dough (' + q0.dough + '), and the first quest earns Odd Job (+50)');
ok(E.checkQuests(true, day1).length === 0 && P().dough === dough0 + q0.dough + 50, 'and pays it only once');

/* one swap a day, never of a finished quest */
ok(!E.swapQuest(0, day1), 'a finished quest cannot be swapped');
const before = Q.ids[1];
ok(E.swapQuest(1, day1) && Q.ids[1] !== before && Q.swapped, 'an unfinished quest can be swapped for another');
ok(new Set(Q.ids.map(id => E.QUEST_BY_ID[id].stat)).size === 3 && E.questProgress(E.QUEST_BY_ID[Q.ids[1]], Q) === 0, 'the new one counts from now and is not a repeat');
ok(!E.swapQuest(2, day1), 'only one swap a day');

/* all three: the bonus */
const crates0 = P().crates.chef || 0, d1 = P().dough;
for (const i of [1, 2]){ const q = E.QUEST_BY_ID[Q.ids[i]]; P().stats[q.stat] = (P().stats[q.stat] || 0) + q.goal; }
const paid2 = E.checkQuests(true, day1);
const gain = E.QUEST_BY_ID[Q.ids[1]].dough + E.QUEST_BY_ID[Q.ids[2]].dough + 60;
ok(paid2.length === 3 && paid2.some(p => p.bonus) && P().dough >= d1 + gain && (P().crates.chef || 0) === crates0 + 1 && P().stats.quests === 3, 'finishing all three pays a Chef Crate and +60 Dough');

/* saved and loaded with the profile */
const saved = JSON.parse(JSON.stringify(P()));
const back = E.cleanQuests(saved.quests);
ok(back && back.day === Q.day && back.ids.join() === Q.ids.join() && back.done.every(Boolean) && back.bonus && back.swapped, 'quests are saved with the profile');
ok(E.cleanQuests({ day:'x', ids:[1, 2] }) === null && E.cleanQuests({ day:'2026-12-23', ids:['nope', 'win', 'boss'] }) === null, 'broken saved quests are dropped');

/* a new day: a fresh set */
clock = day2.getTime();
Q = E.questState(day2);
ok(Q.day === '2026-12-24' && Q.done.every(d => !d) && !Q.swapped && !Q.bonus, 'the next day brings a fresh set');

/* the new counters: placements, upgrades, wins on hard, wins with few kinds, bakery rounds, pests flattened */
E.Admin.maxMastery();
E.newGame('bakery', 'hard', false); G.cash = 1e9;
const s0 = Object.assign({}, P().stats);
let t = null;
for (let x = 150; x < 1000 && !t; x += 21) for (let y = 90; y < 620 && !t; y += 21) if (E.canPlace('pin', x, y)) t = E.placeTower('pin', x, y);
E.upgradeTower(t, 0); E.upgradeTower(t, 0);
ok(P().stats.placed === (s0.placed || 0) + 1 && P().stats.upgrades === (s0.upgrades || 0) + 2, 'placing and upgrading are counted');
E.victory();
ok(P().stats.winsHard === (s0.winsHard || 0) + 1 && P().stats.winsFew === (s0.winsFew || 0) + 1, 'a win on Hard with one kind of appliance is counted for both');

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
