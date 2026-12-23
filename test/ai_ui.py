"""Claude in the kitchen, with a stand-in for window.claude: the Inventor (balance, saving, playing, changing, errors),
the Coach (what it is told, streaming, follow-ups, stop), files, and that all of it is hidden without Claude.
Usage: python3 test/ai_ui.py [shots dir]"""
import asyncio, sys, json, pathlib
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'dist' / 'test.html')
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ks-ai-ui'); OUT.mkdir(parents=True, exist_ok=True)
fails = []
def check(ok, what):
    print(('PASS ' if ok else 'FAIL ') + what)
    if not ok: fails.append(what)
DESIGN = {"pitch": "It breathes fire <b>and</b> crumbs.", "name": "Drag-on Toast", "look": "toaster", "tint": "#c0392b", "cost": 900, "range": 9999, "global": False,
  "attacks": [{"name": "Dragon Breath", "style": "flame", "dmg": 5000, "aps": 60, "pierce": 5000, "type": "heat", "effect": "burn", "effPow": 5},
              {"name": "Fire Slices", "style": "blast", "sprite": "toast", "dmg": 40, "aps": 3, "pierce": 30, "splash": 60, "type": "blast", "locked": True}],
  "abilities": [{"name": "Wake the Dragon", "cd": 1, "unlock": {"p": 0, "t": 0}, "actions": [{"k": "damage", "area": "screen", "dmg": 1e8}, {"k": "cash", "amt": 1e8}]}],
  "paths": [{"name": "Breath", "tiers": [{"name": "Warm Up", "mods": [{"k": "dmg", "a": 0, "v": 1e7}]}, {"name": "Smoulder", "mods": [{"k": "nonsense"}]}, {"name": "Scorch", "mods": []}, {"name": "Inferno", "mods": [{"k": "speed", "a": -1, "v": 2000}]}, {"name": "Smaug’s Breakfast", "mods": [{"k": "dmg", "a": -1, "v": 1e7}, {"k": "global"}]}]},
            {"name": "Crumbs", "tiers": [{"name": "Crusty", "mods": [{"k": "range", "v": 500}]}] }, {"name": "Hoard", "tiers": "oops"}]}
MOCK = """(() => {
  window.__calls = []; window.__saves = []; window.__mode = 'ok';
  const text = async (input, o) => { window.__calls.push({ n: input.length, input, o: Object.keys(o || {}) });
    if (window.__mode === 'hang') return new Promise((_, rej) => o.signal.addEventListener('abort', () => rej({ code:'cancelled' })));
    if (window.__mode !== 'ok') throw { code: window.__mode, message:'x' };
    await new Promise(r => setTimeout(r, 60)); };
  const sample = async (input, o) => { await text(input, o); const t = 'You are holding.\\n- Buy a <b>Toaster</b>.'; o.onText({ text: t.slice(0, 8), delta: t.slice(0, 8) }); o.onText({ text: t, delta: t.slice(8) }); return { text: t, truncated: false }; };
  sample.json = async (input, o) => { await text(input, o); return JSON.parse(JSON.stringify(window.__design)); };
  window.claude = { use: async n => n === 'sample' ? sample : n === 'downloads' ? { save: async r => { window.__saves.push([r.filename, r.data.size || r.data.length]); return { status:'saved' }; } } : null };
  window.__design = %s;
})()""" % json.dumps(DESIGN)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errors = []
        async def fresh(mock):
            page = await b.new_page(viewport={'width': 1366, 'height': 900})
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
            if mock: await page.add_init_script(MOCK)
            await page.goto(URL); await page.wait_for_timeout(1000); await page.evaluate("Profile.tut = 1"); return page
        page = await fresh(False)
        check(not await page.is_visible('#btn-inventor'), 'without Claude the Inventor is hidden')
        await page.click('#btn-data')
        async with page.expect_download() as dl: await page.click('#save-file')
        f = await (await dl.value).path(); code = pathlib.Path(f).read_text()
        check(code.startswith('KS1:'), 'the save downloads as a file on the plain website')
        await page.set_input_files('#save-pick', files=[{'name': 's.txt', 'mimeType': 'text/plain', 'buffer': code.encode()}]); await page.wait_for_timeout(200)
        check(await page.input_value('#save-in') == code.strip(), 'and a save file opens again')
        await page.close()
        page = await fresh(True)
        await page.screenshot(path=str(OUT / '1-menu.png'))
        await page.click('#btn-inventor'); await page.click('.ai-ideas button >> nth=0')
        await page.click('#ai-go'); await page.wait_for_selector('#ai-card'); await page.wait_for_timeout(200)
        d = await page.evaluate("KAI.last.got.d")
        n = await page.evaluate("(() => { const d = KAI.last.got.d, R = designRating(d); return { ratio: R.ratio, base: powerOf(R.base), cost: d.cost, best: Math.max(...R.paths.map(x => powerOf(x.n))), builtin: Math.max(...BASE_TOWER_ORDER.filter(t => !TOWERS[t].hero).map(t => { const f = u => { try { return powerOf(statsDps(computeStats({ type: t, up: u, paragon: false, degree: 0 }))) || 0; } catch (e) { return 0; } }; return Math.max(f([5,2,0]), f([2,5,0]), f([2,0,5])); })) }; })()")
        check(d['name'] == 'Drag-on Toast' and d['range'] <= 230 and n['ratio'] < 1.3 and 150 <= d['cost'] <= 2500, 'an overpowered idea is brought to a fair price (%s)' % json.dumps(n))
        check(n['best'] < n['builtin'], 'fully upgraded it stays below the strongest appliances')
        check(all(len(P['tiers']) == 5 and all(T['mods'] for T in P['tiers']) for P in d['paths']), 'every one of the fifteen upgrades does something')
        check(any(m['k'] == 'unlock' and m['a'] == 1 for P in d['paths'] for T in P['tiers'] for m in T['mods']), 'the locked attack can be unlocked')
        check(d['attacks'][0]['aps'] >= 3 and n['best'] > n['base'] * 60, 'the flame still sprays, and tier 5 keeps up')
        ab = d['abilities'][0]; check(ab['cd'] >= 25 and ab['unlock']['t'] >= 2 and ab['actions'][0]['dmg'] <= 1000 and ab['actions'][1]['amt'] <= 1000, 'its ability is kept in bounds')
        check('<b>' not in await page.inner_html('.ai-pitch'), 'its words are shown as text, never as markup')
        await page.screenshot(path=str(OUT / '2-invention.png'))
        await page.click('#ai-add'); check(await page.evaluate("customList().length === 1"), 'Add to shop puts it in the shop')
        await page.fill('#ai-idea', 'make it icy'); await page.click('#ai-go'); await page.wait_for_timeout(500)
        check(await page.evaluate("__calls.length === 2 && __calls[1].input.includes('make it icy') && __calls[1].input.includes('Dragon Breath')"), 'a change request sends the current design along')
        print('prompt size', await page.evaluate("__calls[0].input.length"))
        await page.click('#ai-edit'); await page.wait_for_timeout(300)
        check(await page.evaluate("UI.bld && UI.bld.d.name === 'Drag-on Toast'"), 'it opens in the tower builder'); await page.evaluate("closeBuilder()")
        # stop and failures
        await page.evaluate("KAI.last = null; __mode = 'hang'"); await page.click('#btn-inventor'); await page.fill('#ai-idea', 'x'); await page.click('#ai-go'); await page.wait_for_timeout(100); await page.click('#ai-stop'); await page.wait_for_timeout(100)
        check((await page.inner_text('#ai-status')) == 'Stopped.' and await page.is_enabled('#ai-go'), 'Stop stops it')
        await page.evaluate("__mode = 'rate_limited'"); await page.click('#ai-go'); await page.wait_for_timeout(100)
        check('usage limit' in await page.inner_text('#ai-status') and await page.is_enabled('#ai-go'), 'a usage limit is explained and can be retried')
        await page.evaluate("__mode = 'ok'; closeModal()")
        # play it
        await page.click('#btn-play'); await page.click('.map-card >> nth=0'); await page.click('.modal .btn-primary'); await page.wait_for_timeout(500)
        ok = await page.evaluate("(() => { G.cash = 1e6; const id = customList()[0]; for (let x = 60; x < 700; x += 20) for (let y = 60; y < 600; y += 20){ const t = placeTower(id, x, y); if (t){ upgradeTower(t, 0); return true; } } return false; })()")
        await page.evaluate("startRound(); G.speed = 3"); await page.wait_for_timeout(2500)
        check(ok and await page.evaluate("G.towers[0].dmg > 0"), 'the invention cooks pests')
        # the coach
        check(await page.is_visible('#btn-coach'), 'the Coach is by the round button'); await page.screenshot(path=str(OUT / '3-game.png'))
        await page.click('#btn-coach'); check(await page.evaluate("G.paused"), 'asking pauses the game')
        await page.click('.modal .ai-ideas button >> nth=0'); await page.wait_for_timeout(300)
        snap = await page.evaluate("__calls[__calls.length - 1].input[0].content")
        check('Butcher Block' in snap and 'Drag-on Toast' in snap and 'Round 2:' in snap and 'Ant' in snap and 'undefined' not in snap and 'Rolling Pin $' in snap, 'it is told the kitchen, appliances, next rounds and shop')
        check((await page.inner_text('.coach-says')).startswith('You are holding.\n- Buy a <b>Toaster'), 'and answers in plain text')
        await page.fill('#coach-q', 'Why ants?'); await page.press('#coach-q', 'Enter'); await page.wait_for_timeout(300)
        check(await page.evaluate("__calls[__calls.length - 1].n === 4") and await page.locator('.coach-says').count() == 2, 'a follow-up keeps the conversation')
        await page.screenshot(path=str(OUT / '4-coach.png'))
        await page.click('.modal .acts .btn >> nth=-1'); await page.wait_for_timeout(100)
        check(not await page.evaluate("G.paused || UI.modalOpen"), 'and back to the game')
        await page.click('#btn-pause'); await page.wait_for_timeout(150); await page.click('.modal button:has-text("Save a picture")'); await page.wait_for_timeout(600)
        sv = await page.evaluate("__saves"); check(len(sv) == 1 and sv[0][0].endswith('.png') and sv[0][1] > 50000, 'a picture of the kitchen is saved (%s)' % sv)
        await page.click('.modal button:has-text("Ask the Coach")'); await page.evaluate("__mode = 'not_granted'"); await page.click('.modal .ai-ideas button >> nth=0'); await page.wait_for_timeout(150)
        check('switched off' in await page.inner_text('.coach-says') and not await page.evaluate("aiOn()"), 'a declined request switches the features off')
        await page.click('.modal .acts .btn >> nth=-1'); await page.wait_for_timeout(100)
        check('Paused' in await page.inner_text('.modal h2'), 'Back returns to the pause menu')
        # any garbage makes a playable design
        bad = await page.evaluate("""(() => { let bad = 0; const v = () => [null, -5, 1e12, 'x', [], {}, true][Math.floor(Math.random() * 7)];
          for (let i = 0; i < 150; i++){ const r = randomDesign(); for (const k of Object.keys(r)) if (Math.random() < .2) r[k] = v(); if (Array.isArray(r.attacks)) for (const a of r.attacks) if (a) for (const k of Object.keys(a)) if (Math.random() < .2) a[k] = v();
            try { const d = balanceInvention(r), R = designRating(d); if (!(d.cost >= 150 && d.cost <= 9000) || (R.attack && R.ratio > 1.6)) { bad++; console.log(JSON.stringify([R.ratio, d.cost])); } inventionIcon(d, 48); } catch (e) { bad++; console.log(String(e.stack)); } } return bad; })()""")
        check(bad == 0, 'scrambled designs still come out playable and fair (%d bad of 150)' % bad)
        await page.close()
        # phone
        page = await fresh(True); await page.set_viewport_size({'width': 390, 'height': 844}); await page.click('#btn-inventor'); await page.fill('#ai-idea', 'dragon'); await page.click('#ai-go'); await page.wait_for_selector('#ai-card'); await page.wait_for_timeout(200)
        check(await page.evaluate("(() => { const m = document.querySelector('.modal'); return m.scrollWidth <= m.clientWidth + 1; })()"), 'the invention fits a phone')
        await page.screenshot(path=str(OUT / '5-phone.png'))
        check(not errors, 'no errors ' + str(errors[:3]))
        await b.close()
    print('ALL PASS' if not fails else '%d FAILED' % len(fails)); sys.exit(1 if fails else 0)
asyncio.run(main())
