'use strict';
/* =====================================================================
   Kitchen Siege — Claude in the kitchen, and files
   Only where the page runs inside Claude (window.claude): the player's own Claude answers.
     The Inventor   describe an appliance; Claude designs its look, attacks, ability and upgrades as plain data for
                    the tower builder. Everything it says is cleaned (cleanCustom), kept inside limits for its tier
                    and priced by the same rating the builder uses (balanceInvention), so it can't break the game.
     The Coach      reads the game as it stands and says what to do next; ask it anything.
   Files (the save, a picture of the kitchen) go through the viewer's save prompt inside Claude and an ordinary
   download anywhere else.
   ===================================================================== */
const KAI = { sample: null, dl: null, ctl: null, last: null };
async function aiConnect(){
  const c = typeof window !== 'undefined' ? window.claude : null;
  if (!c || typeof c.use !== 'function') return;
  const get = async n => { try { return await c.use(n); } catch (e) { return null; } };
  [KAI.sample, KAI.dl] = await Promise.all([get('sample'), get('downloads')]);
  aiShow();
}
function aiOn(){ return !!KAI.sample; }
/* the buttons that need Claude show only where it can answer */
function aiShow(){
  const r = $('#ai-row'); if (r) r.hidden = !aiOn();
  const b = $('#btn-coach'); if (b) b.hidden = !aiOn() || !!(G.attract) || Coop.on;
}
const AI_GONE = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'];
function aiError(e){
  const code = e && e.code;
  if (AI_GONE.includes(code)){ KAI.sample = null; aiShow(); return 'Claude isn’t available here, so this is switched off for now. Reload the page to be asked again.'; }
  return { cancelled:'Stopped.', rate_limited:'Claude is busy or you have reached your usage limit. Try again in a little while.', session_expired:'Sign in to Claude again, then retry.',
    refused:'Claude passed on that one. Try describing it differently.', invalid_json:'That design came out scrambled. Try again.', empty_completion:'Nothing came back. Try a simpler request.' }[code] || 'Something went wrong. Try again.';
}

/* ---------------- the Inventor: keeping a design fair ---------------- */
/* the most an upgrade change may do at each tier; `x` limits scale with the design's own numbers */
const AI_CAPS = {
  dmgPct:[50, 60, 100, 200, 500], speed:[30, 40, 60, 100, 150], count:[1, 1, 2, 3, 5], splash:[25, 30, 40, 50, 80], vstun:[0.1, 0.15, 0.3, 0.5, 1], arange:[25, 25, 30, 40, 60], range:[20, 25, 30, 40, 60],
  effect:[3, 3, 4, 6, 10], bounce:[1, 1, 2, 3, 5], chain:[1, 2, 2, 4, 7], split:[1, 2, 3, 4, 7], crit:[2, 2, 3, 6, 12], hold:[0.3, 0.4, 0.6, 1, 2], size:[25, 25, 40, 50, 80], life:[25, 40, 50, 75, 100],
  bSpeed:[5, 10, 10, 15, 30], bRange:[5, 5, 10, 10, 15], bDmg:[1, 1, 1, 2, 6], bPierce:[1, 1, 2, 3, 6], bDisc:[5, 5, 5, 10, 15], abPower:[20, 30, 50, 100, 200], abCd:[10, 15, 20, 25, 35],
};
const AI_SCALED = { dmg:[0.75, 1, 2, 5, 18], burst:[0.5, 0.5, 1, 3, 9], big:[2, 4, 8, 25, 90], pierce:[0.6, 0.8, 1.5, 4, 12] };
const AI_ABILITY_CAPS = { dur:6, fastp:150, dist:400, vuln:8, count:50, r:100 };
function balanceInvention(raw){
  raw = raw && typeof raw === 'object' ? raw : {};
  let d = cleanCustom(Object.assign({}, raw, { v:2, paragon:null, created:0, body:'' }));
  const want = clamp(d.cost, 200, 4000);
  d.range = clamp(d.range, 70, 230);
  if (d.attacks.length && d.attacks.every(a => a.locked)) d.attacks[0].locked = false;
  for (const A of d.attacks){
    /* a flamethrower keeps spraying and a mortar stays slow: near its style's own pace, the damage settles the price */
    const S = defaultAttack(A.style);
    A.aps = clamp(A.aps, S.aps * 0.6, S.aps * 2); A.pierce = Math.min(A.pierce, Math.max(8, S.pierce * 2.5)); A.dmg = Math.min(A.dmg, Math.max(4, want / 60));
    A.effPow = Math.min(A.effPow, 3); A.obj = ''; A.allTypes = false; 
    A.count = Math.min(A.count, 5); A.rangePct = clamp(A.rangePct, 40, 130); A.critMul = Math.min(A.critMul, 8); A.big = Math.min(A.big, A.dmg * 5);
    A.hold = Math.min(A.hold, 2); A.zoneDur = Math.min(A.zoneDur, 6); A.chainPct = Math.min(A.chainPct, 60); A.splitPct = Math.min(A.splitPct, 50);
  }
  d.bSpeed = Math.min(d.bSpeed, 15); d.bRange = Math.min(d.bRange, 15); d.bDmg = Math.min(d.bDmg, 1); d.bPierce = Math.min(d.bPierce, 1); d.bDisc = Math.min(d.bDisc, 10);
  d.income = Math.min(d.income, Math.round(want * 0.16));
  if (!d.attacks.length && !d.income && !d.bSpeed && !d.bRange && !d.bDmg && !d.bPierce && !d.bDisc) d.attacks = [defaultAttack('throw')];
  /* tone the numbers down until a fair price is near the one asked for, then charge the fair price */
  d.cost = want; d = cleanCustom(d);
  let R = designRating(d);
  for (let k = 0; k < 8 && R.attack && R.fair > want * 1.2; k++){
    const f = Math.max(0.3, Math.sqrt(want / R.fair));
    for (const A of d.attacks){ const lo = defaultAttack(A.style).aps * 0.6; A.dmg = Math.max(0.5, round2(A.dmg * f)); A.aps = Math.max(lo, round2(A.aps * Math.sqrt(f))); A.pierce = Math.max(1, Math.round(A.pierce * Math.sqrt(f))); if (f < 0.7 && A.count > 1) A.count--; }
    d = cleanCustom(d); R = designRating(d);
  }
  const extras = 1 + (d.global ? 0.35 : 0) + (d.camo ? 0.05 : 0) + (d.bSpeed + d.bRange + d.bDisc) * 0.01 + (d.bDmg + d.bPierce) * 0.1;
  d.cost = clamp(round5((R.attack ? R.fair : want) * extras + d.income * 5 * (R.attack ? 1 : 0)), 150, 9000);
  for (const ab of d.abilities){
    ab.cd = Math.max(ab.cd, 25);
    ab.unlock = { p: ab.unlock ? ab.unlock.p : 0, t: clamp(ab.unlock ? ab.unlock.t : 3, 2, 4) };
    const late = ab.unlock.t >= 4 ? 5 : 1;
    for (const a of ab.actions){
      for (const k in AI_ABILITY_CAPS) if (a[k] != null) a[k] = Math.min(a[k], AI_ABILITY_CAPS[k]);
      if (a.dmg != null) a.dmg = Math.min(a.dmg, (a.k === 'strike' ? 4000 : a.k === 'bombs' ? 250 : 200) * late);
      if (a.big != null) a.big = Math.min(a.big, 400 * late);
      if (a.k === 'cash') a.amt = Math.min(a.amt, 1000);
      if (a.k === 'lives') a.amt = Math.min(a.amt, 10);
    }
  }
  /* upgrades: each change inside its tier's limit; a tier left with nothing gets a plain one that suits the design */
  const base = Math.max(0.5, ...d.attacks.map(a => a.dmg)), prc = Math.max(1, ...d.attacks.map(a => a.pierce));
  const fits = templatesFor(d);
  d.paths.forEach((P, p) => P.tiers.forEach((T, i) => {
    T.cost = round5(d.cost * TIER_COST[i]);
    const seen = new Set();
    T.mods = T.mods.filter(m => {
      const key = m.k + ':' + (m.a == null ? '' : m.a); if (seen.has(key)) return false; seen.add(key);   // no stacking the same change
      return !(m.k === 'global' && i < 3) && !(m.k === 'allTypes' && i < 2);
    }).slice(0, 4);
    for (const m of T.mods){
      if (AI_CAPS[m.k]) m.v = Math.min(m.v, AI_CAPS[m.k][i]);
      else if (AI_SCALED[m.k]) m.v = Math.min(m.v, Math.max(i + 1, Math.round((m.k === 'pierce' ? prc : base) * AI_SCALED[m.k][i])));
      else if (m.k === 'income') m.v = Math.min(m.v, round5(d.cost * [0.06, 0.1, 0.2, 0.6, 2][i]));
    }
    if (!T.mods.length) T.mods = templatePath(d, fits[p % fits.length] || 'power').tiers[i].mods;
  }));
  /* every locked attack has an upgrade that unlocks it */
  d.attacks.forEach((A, a) => {
    if (!A.locked || d.paths.some(P => P.tiers.some(T => T.mods.some(m => m.k === 'unlock' && m.a === a)))) return;
    const T = d.paths[a % 3].tiers[2]; T.mods = [{ k:'unlock', a }].concat(T.mods).slice(0, 4);
  });
  /* late upgrades keep up with the built-in appliances: a path of attack upgrades that falls behind hits harder */
  d = cleanCustom(d);
  const power = up => powerOf(statsDps(previewStats(d, up))), p0 = Math.max(power([0, 0, 0]), d.attacks.some(a => !a.locked) ? d.cost * builtinValue() * 0.7 : 0);
  /* a path's strength at a tier, beside whichever second path helps it most (that one stops at tier 2) */
  const reach = (p, i) => Math.max(...[1, 2].map(o => { const up = [0, 0, 0]; up[p] = i + 1; up[(p + o) % 3] = 2; return power(up); }));
  if (p0 > 0) d.paths.forEach((P, p) => [2, 3, 4].forEach(i => {
    const T = P.tiers[i], goal = p0 * [5, 18, 140][i - 2];
    if (!T.mods.some(m => MOD_KINDS[m.k].atk)) return;
    for (let k = 0; k < 3; k++){
      const now = reach(p, i);
      if (!(now > 0) || now >= goal * 0.9) break;
      let m = T.mods.find(x => x.k === 'dmgPct' && x.a === -1);
      if (!m){ m = { k:'dmgPct', a:-1, v:0 }; T.mods.push(m); }
      m.v = clamp(Math.round(((1 + m.v / 100) * goal / now - 1) * 20) * 5, 25, 4000);
    }
  }));
  /* and none runs away: a tier past the strongest built-in appliances has its numbers halved until it is back */
  if (p0 > 0) d.paths.forEach((P, p) => [0, 1, 2, 3, 4].forEach(i => {
    for (let k = 0; k < 12 && reach(p, i) > p0 * [12, 16, 30, 90, 500][i]; k++)
      for (const m of P.tiers[i].mods) if (MOD_KINDS[m.k].atk && MOD_KINDS[m.k].num) m.v = NUM(m.v / 2, ...MOD_KINDS[m.k].num.slice(0, 2), 1, MOD_KINDS[m.k].num[2]);
  }));
  /* its words were written before the numbers were settled: the game writes its own from what each tier does */
  for (const P of d.paths) for (const T of P.tiers) T.desc = '';
  return cleanCustom(d);
}
function inventorPrompt(idea, prev){
  const list = o => Object.keys(o).join('|');
  const ex = presetDesign('grill'); ex.paragon = null; delete ex.created;
  const slim = JSON.parse(JSON.stringify(ex));
  slim.attacks = slim.attacks.map(a => { const o = {}; for (const k of ['name', 'style', 'sprite', 'dmg', 'aps', 'pierce', 'count', 'splash', 'type', 'effect', 'effPow', 'rangePct', 'locked']) o[k] = a[k]; return o; });
  slim.paths.forEach(P => P.tiers.forEach(T => { delete T.cost; delete T.desc; }));
  return 'You design appliances for Kitchen Siege, a funny kitchen tower defense game where appliances fight pests on a trail. Design ONE appliance from the player’s idea, as JSON. Be inventive and true to the idea: a pun of a name, attacks that fit it, three upgrade paths that play differently, tier names that build to a silly climax. Mechanics must come only from the fields below. Never copy names from existing games.\n\n'
    + (prev ? 'Here is the current design:\n' + JSON.stringify(prev) + '\n\nThe player wants this change (keep the rest): ' : 'The player’s idea: ') + '"""' + idea.slice(0, 600) + '"""\n\n'
    + 'Reply with only one JSON object:\n'
    + '{"pitch": one funny sentence, "name": up to 24 letters, "look": ' + BASE_TOWER_ORDER.filter(t => !TOWERS[t].hero).map(t => t + ' (' + TOWERS[t].name + ')').join('|') + ', "tint": "#rrggbb", "cost": 200-4000, "range": 70-230, "camo": sees ghost pests, "global": reaches the whole map (rare), "income": cash per round (0 unless it earns), "bSpeed","bRange","bDisc": % boosts to nearby appliances (0 unless support), "attacks": 0-3, "abilities": 0-1, "paths": exactly 3}\n'
    + 'attack: {"name", "style": ' + list(CUSTOM_STYLES) + ', "sprite" (or use "shape": ' + list(SHAPES) + ' with "color", "psize" 6-14, "glow", "trail" for custom projectiles), "dmg" 0.5-20, "aps" attacks per second, "pierce" pests hit, "count" shots at once, "splash" blast radius, "type": ' + list(TYPE_LABEL) + ', "homing", "effect": ' + list(CUSTOM_EFFECTS) + ', "effPow" 1-3, "bounce", "chainN" lightning jumps, "splitN", "critEvery", "critMul", "pattern": ' + list(PATTERNS) + ', "zone" (blast and lob): ' + list(ZONES) + ', "locked": true if an upgrade unlocks it}\n'
    + 'sprites by style: ' + Object.entries(CUSTOM_SPRITES).map(([k, v]) => k + ': ' + Object.keys(v).join(',')).join('; ') + '\n'
    + 'ability: {"name", "cd" seconds, "unlock": {"p": path 0-2, "t": tier 3 or 4 counted from 0}, "actions": 1-3 of ' + Object.entries(AB_ACTIONS).map(([k, A]) => '{"k":"' + k + '",' + A.fields.join(',') + '}').join(' ') + '} with area ' + list(AB_AREAS) + ', who ' + list(AB_WHO) + '\n'
    + 'path: {"name", "tiers": exactly 5 of {"name", "mods": 1-3 changes}}\n'
    + 'change: {"k", "a": attack number from 0 (or -1 for all), "v": amount, "e": choice, "ab": ability number}, where k is one of ' + Object.entries(MOD_KINDS).filter(([k]) => k !== 'look').map(([k, K]) => k + ' (' + K.name + (K.num ? '' : ', no v') + ')').join(', ') + '. effect, type, sprite, shape, color, tint and aim take "e".\n\n'
    + 'An example of the shape (not of the ideas): ' + JSON.stringify(slim);
}
async function inventAppliance(idea, prev, signal, onText){
  const raw = await KAI.sample.json(inventorPrompt(idea, prev), { cache: false, signal, onText });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !(raw.name || raw.attacks)) throw { code:'invalid_json' };
  return { pitch: cleanText(raw.pitch, 200, ''), d: balanceInvention(raw) };
}
/* a stand-in type, so a design can be drawn before it is saved */
function inventionIcon(d, size, up){
  TOWERS._ai = { name: d.name, size: TOWERS[d.look].size, look: d.look, custom:true, cost:0, base:{ atk:{} }, paths:[], tint: d.tint, skin: d.skin };
  try { return iconCanvas(Art.towerIcon('_ai', size, up || [0, 0, 0])); } finally { delete TOWERS._ai; }
}
const AI_IDEAS = ['A toaster that is secretly a dragon', 'A grumpy fridge that throws snowballs', 'A disco blender that shocks pests to the beat', 'A tea party that heals the kitchen', 'A waffle iron that launches sticky syrup', 'A vending machine run by ghosts'];
function showInventor(state){
  if (!aiOn()) return;
  const S = state || { idea:'', got:null };
  const ta = h('textarea', { id:'ai-idea', class:'ai-idea', maxlength:'600', 'aria-label':'Your idea', placeholder: S.got ? 'Change something: “make it fire”, “cheaper”, “add a freeze ability”…' : 'Describe any appliance you can think of…' });
  ta.value = S.got ? '' : S.idea;
  const status = h('p', { class:'note', id:'ai-status', 'aria-live':'polite', text: S.msg || '' });
  const go = h('button', { class:'btn btn-primary', id:'ai-go' }, S.got ? 'Change it' : 'Invent it');
  const stop = h('button', { class:'btn', id:'ai-stop', hidden:true, onclick: () => { if (KAI.ctl) KAI.ctl.abort(); } }, 'Stop');
  const ideas = h('div', { class:'ai-ideas' }, AI_IDEAS.map(t => h('button', { class:'btn btn-small', onclick: () => { ta.value = t; ta.focus(); } }, t)));
  const run = async () => {
    const idea = ta.value.trim();
    if (!idea){ status.textContent = 'Type an idea first, or pick one.'; ta.focus(); return; }
    if (KAI.ctl) return;
    const ctl = KAI.ctl = new AbortController();
    go.disabled = true; stop.hidden = false; status.textContent = 'Claude is sketching it on a napkin… this can take a minute.';
    const steps = [['"paths"', 'Naming the upgrades…'], ['"abilities"', 'Plugging in the ability…'], ['"attacks"', 'Building the attacks…'], ['"name"', 'It has a name…']];
    try {
      const got = await inventAppliance(idea, S.got && S.got.d, ctl.signal, ({ text }) => { const s = steps.find(([k]) => text.includes(k)); if (s) status.textContent = s[1]; });
      KAI.ctl = null;
      KAI.last = { idea: S.got ? S.idea : idea, got };
      Sfx.play('rank');
      if (UI.modalOpen && document.contains(ta)) showInventor(KAI.last); else notify(got.d.name + ' is ready in the Inventor.', 'gold');
    } catch (e) {
      KAI.ctl = null; status.textContent = aiError(e); go.disabled = !aiOn(); stop.hidden = true;
      if (!e || e.code !== 'cancelled') Sfx.play('error');
    }
  };
  go.addEventListener('click', run);
  ta.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter' && !ev.shiftKey){ ev.preventDefault(); run(); } });
  const card = S.got ? inventionCard(S, status) : null;
  modal({ title:'The Inventor', lead: S.got ? null : 'Tell Claude what to build and it designs a working appliance: attacks, ability and all fifteen upgrades. It lands in your shop at a fair price.', wide: !!S.got, cls:'ai-modal', noFocus:true,
    content:[card, S.got ? null : ideas, ta, h('div', { class:'ai-acts' }, go, stop, S.got ? h('button', { class:'btn', id:'ai-new', onclick: () => { KAI.last = null; showInventor(); } }, 'New idea') : null), status,
      h('p', { class:'note', text:'Uses your own Claude account and usage limits. Edit or delete inventions in the tower builder.' })],
    actions:[{ label:'Close' }], onClose: () => { if (KAI.ctl) KAI.ctl.abort(); } });
  if (!IS_TOUCH && !S.got) setTimeout(() => ta.focus(), 40);
}
function inventionCard(S, status){
  const d = S.got.d;
  const add = h('button', { class:'btn btn-gold', id:'ai-add', disabled: !!S.saved, onclick: () => {
    const id = saveCustomTower(d);
    if (!id){ status.textContent = 'You already have ' + CUSTOM_MAX + ' custom appliances. Delete one in the tower builder first.'; Sfx.play('error'); return; }
    S.saved = id; add.disabled = true; add.textContent = 'In your shop ✓'; Sfx.play('cash');
    if (UI.screen === 'game' && G.active) buildShop();
    status.textContent = d.name + ' is in the shop, under Custom.';
  } }, S.saved ? 'In your shop ✓' : 'Add to shop');
  const edit = h('button', { class:'btn', id:'ai-edit', onclick: () => { closeModal(); openBuilder(S.saved || null); if (!S.saved){ UI.bld.d = cleanCustom(d); renderBuilder(); } } }, 'Open in builder');
  const paths = h('div', { class:'ai-paths' }, d.paths.map((P, p) => h('section', { class:'ai-path', style:'--pc:' + PATH_COLORS[p] },
    h('h4', {}, inventionIcon(d, 48, [0, 1, 2].map(i => i === p ? 5 : 0)), P.name || 'Path ' + (p + 1)),
    h('ol', {}, P.tiers.map((T, i) => h('li', {}, h('b', { text: T.name }), ' ', h('span', { class:'num', text: money(T.cost) }), h('small', { text: tierDesc(d, p, i) })))))));
  return h('div', { class:'ai-card', id:'ai-card' },
    h('div', { class:'ai-top' }, h('span', { class:'ai-pic' }, inventionIcon(d, 112)),
      h('div', {}, h('h3', { text: d.name }), S.got.pitch ? h('p', { class:'ai-pitch', text: S.got.pitch }) : null, h('p', { text: describeCustom(d) }),
        h('div', { class:'ai-buy' }, h('span', { class:'price num', text: money(d.cost) }), add, edit))),
    paths);
}

/* ---------------- the Coach ---------------- */
/* the game as it stands, in words and numbers */
function coachSnapshot(){
  const tw = t => { const T = TOWERS[t.type]; if (t.hero) return T.name + ' (head chef, level ' + t.level + ')';
    if (t.paragon) return T.paragon.name + ' (paragon, degree ' + t.degree + '), damage ' + Math.round(t.dmg || 0);
    const next = [0, 1, 2].map(p => { const st = upgradeState(t, p); return st.ok ? T.paths[p].ups[t.up[p]].name + ' $' + st.cost + ' (' + T.paths[p].ups[t.up[p]].desc + ')' : null; }).filter(Boolean);
    return T.name + ' ' + t.up.join('-') + ' at x' + Math.round(t.x) + ' y' + Math.round(t.y) + ', damage ' + Math.round(t.dmg || 0) + ', cooked ' + (t.kills || 0) + (t.s && t.s.camo ? ', sees ghosts' : '') + (next.length ? '; can buy: ' + next.join('; ') : ''); };
  const round = n => { try { return 'Round ' + n + ': ' + roundGroupsFor(n).map(g => g.count + ' ' + (ENEMIES[g.type] || { name: g.type }).name).join(', '); } catch (e) { return ''; } };
  const shop = TOWER_ORDER.filter(k => TOWERS[k] && !TOWERS[k].hero && canBuild(k)).map(k => TOWERS[k].name + ' $' + listPrice(TOWERS[k].cost, k) + ': ' + String(TOWERS[k].blurb || '').split('. ')[0]);
  const immune = Object.values(ENEMIES).filter(e => e.immune && !e.boss).map(e => e.name + ' (' + e.immune.join(', ') + ')');
  return ['Kitchen: ' + MAPS[G.mapId].name + ', ' + G.paths.length + ' trail(s). Difficulty: ' + G.D.name + (G.M ? ', mode ' + G.M.name + ': ' + modeRulesText() : '') + '.',
    'Round ' + G.round + ' of ' + G.win + (G.roundActive ? ' (running)' : ' (not started)') + '. Lives ' + Math.round(G.lives) + '. Cash ' + (G.admin.infCash ? 'unlimited' : '$' + Math.floor(G.cash)) + '. Lives lost so far ' + (G.stats.leaked || 0) + '.' + (G.over ? ' THE GAME WAS JUST LOST on this round.' : ''),
    'Appliances placed (' + G.towers.length + '):', ...G.towers.slice().sort((a, b) => (b.dmg || 0) - (a.dmg || 0)).slice(0, 24).map(t => '- ' + tw(t)),
    'Coming up:', ...[0, 1, 2, 3, 4].map(i => '- ' + round(G.round + i)),
    'Immune pests: ' + immune.join('; ') + '. Ghost pests are only hit by appliances that see them. Vehicles (Cheese Wheel and up) need heavy damage.',
    'Shop: ' + shop.join(' | ')].join('\n').slice(0, 24000);
}
const COACH_RULES = 'You are the Coach in Kitchen Siege, a kitchen tower defense game: a warm, quick, slightly dramatic head chef. Advise the player using ONLY the game state given; never invent appliances, upgrades, prices or rules. Upgrades: three paths, two can be used, only one past tier 2. Name exact purchases they can afford now, or what to save for, and why (what is coming, ghosts, immunities, vehicles). Plain text without markdown. At most 90 words: one line reading the situation, then up to three lines starting with "- ".';
function showCoach(back){
  if (!aiOn() || !G.active || G.attract) return;
  const was = G.paused; G.paused = true;
  const turns = [{ role:'user', content: COACH_RULES + '\n\nThe game right now:\n' + coachSnapshot() }];
  const log = h('div', { class:'coach-log', id:'coach-log', 'aria-live':'polite' });
  const inp = h('input', { type:'text', id:'coach-q', maxlength:'300', 'aria-label':'Ask the coach', placeholder:'Ask anything about this game…' });
  const send = h('button', { class:'btn btn-primary', id:'coach-send' }, 'Ask');
  const leave = () => { if (KAI.ctl) KAI.ctl.abort(); if (back) back(); else G.paused = was; };
  const ask = async (q, shown) => {
    if (KAI.ctl || !aiOn()) return;
    const ctl = KAI.ctl = new AbortController();
    if (shown) log.append(h('p', { class:'coach-me', text: q }));
    const out = h('p', { class:'coach-says', text:'Tasting the sauce…' }); log.append(out);
    out.scrollIntoView({ block:'nearest' });
    send.disabled = true; turns.push({ role:'user', content: q });
    try {
      const { text } = await KAI.sample(turns, { cache: false, signal: ctl.signal, onText: u => { out.textContent = u.text; } });
      out.textContent = text; turns.push({ role:'assistant', content: text });
      if (turns.length > 13) turns.splice(1, 2);
    } catch (e) { turns.pop(); out.textContent = aiError(e); out.classList.add('bad'); }
    KAI.ctl = null; send.disabled = !aiOn();
  };
  const go = () => { const q = inp.value.trim(); if (!q || KAI.ctl) return; inp.value = ''; ask(q, true); };
  send.addEventListener('click', go);
  inp.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') go(); });
  const quick = h('div', { class:'ai-ideas' }, (G.over ? ['Why did I lose?', 'What should I change on the retry?'] : ['What should I buy next?', 'Am I ready for the next rounds?', 'What is my weakest spot?', 'Which appliance should I aim for a tier 5 on?'])
    .map(q => h('button', { class:'btn btn-small', onclick: () => ask(q, true) }, q)));
  modal({ title:'Ask the Coach', lead:'Claude looks over your kitchen and tells you what to do next. The game is paused.', cls:'ai-modal', noFocus:true,
    content:[quick, log, h('div', { class:'coach-ask' }, inp, send), h('p', { class:'note', text:'Uses your own Claude account and usage limits. Advice can be wrong: you’re the chef.' })],
    actions:[{ label: back ? 'Back' : 'Back to the kitchen', onClick: leave }], onClose: leave });
}

/* ---------------- files ---------------- */
function canSaveFiles(){ return !!KAI.dl || !(typeof window !== 'undefined' && window.claude && window.claude.use); }
async function saveFile(name, data){
  if (KAI.dl){
    try { await KAI.dl.save({ filename: name, data }); return 'Saved ' + name + '.'; }
    catch (e) { return e && e.code === 'declined' ? 'Not saved.' : e && e.code === 'rate_limited' ? 'One save at a time. Try again in a moment.' : 'This file could not be saved here.'; }
  }
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type:'text/plain' }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'Saved ' + name + '.';
}
function fileStamp(){ return dayKey(); }
/* a picture of the kitchen as it is on screen, with a caption strip under it */
function kitchenPhoto(){
  const cv = $('#cv'), k = cv.width / W, bar = Math.round(46 * k), out = document.createElement('canvas');
  out.width = cv.width; out.height = cv.height + bar;
  const g = out.getContext('2d');
  g.drawImage(cv, 0, 0); g.fillStyle = '#1d2b33'; g.fillRect(0, cv.height, out.width, bar);
  g.textBaseline = 'middle'; g.fillStyle = '#ffcf4d'; g.font = '700 ' + Math.round(22 * k) + 'px "Barlow Condensed", sans-serif'; g.fillText('KITCHEN SIEGE', 16 * k, cv.height + bar / 2);
  g.fillStyle = '#fff'; g.textAlign = 'right'; g.font = '600 ' + Math.round(18 * k) + 'px "Barlow Condensed", sans-serif';
  g.fillText(MAPS[G.mapId].name + ' · ' + G.D.name + ' · Round ' + G.round + ' · ' + fmt(G.stats.kills) + ' cooked', out.width - 16 * k, cv.height + bar / 2);
  return new Promise(res => out.toBlob(res, 'image/png'));
}
async function savePhoto(status){
  const blob = await kitchenPhoto();
  const msg = blob ? await saveFile('kitchen-siege-round-' + G.round + '.png', blob) : 'The picture could not be made.';
  if (status) status.textContent = msg; else toast(msg, 'info');
}
