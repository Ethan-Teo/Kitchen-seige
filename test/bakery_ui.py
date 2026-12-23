"""The bakery update in the browser: the Rolling Pin in the shop, on the trail and in its panel (Pinfall from the
ability bar), the two bakery kitchens, the Kitchen Editor's marble floor and props, the daily quests in the Daily
modal (with a swap), and the news for returning players. Screenshots go to the folder given (default /tmp/ks-bakery-ui).
"""
import asyncio, sys, pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'dist' / 'test.html')
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ks-bakery-ui')
OUT.mkdir(parents=True, exist_ok=True)
fails = []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

PUT = '''const put = (type, x, y, up) => { for (let r = 0; r < 320; r += 8) for (let an = 0; an < 6.28; an += 0.4){ const t = placeTower(type, x + Math.cos(an) * r, y + Math.sin(an) * r); if (t){ for (let p = 0; p < 3; p++) for (let k = 0; k < up[p]; k++) upgradeTower(t, p); return t; } } };'''

async def start(page, idx):
    await page.goto(URL)
    await page.wait_for_timeout(1000)
    await page.evaluate("Profile.tut = 1")
    await page.click('#btn-play'); await page.wait_for_timeout(300)
    await page.click(f'.map-card >> nth={idx}')
    await page.click('.modal .btn-primary'); await page.wait_for_timeout(700)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await b.new_page(viewport={'width': 1366, 'height': 820})
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(URL)
        await page.wait_for_timeout(1000)
        # the news for returning players
        await page.evaluate("Profile.stats.games = 3; Profile.news = BAKERY_NEWS; UI.modalOpen = false; showBakeryNews()")
        await page.wait_for_timeout(400)
        title = await page.locator('.modal h2').first.inner_text()
        n_cards = await page.locator('.modal .news-chef').count()
        check('bakery' in title.lower() and n_cards == 7, f'returning players hear about the bakery ({title}, {n_cards} cards)')
        check(await page.evaluate("Profile.news === NEWS"), 'and only once')
        await page.screenshot(path=str(OUT / '01-news.png'))
        # the quests
        await page.click('.modal .btn-primary')
        await page.wait_for_timeout(500)
        rows = await page.locator('.modal .qst').count()
        texts = await page.locator('.modal .qst-body b').all_inner_texts()
        check(rows == 3 and len(set(texts)) == 3, f'the Daily modal lists today’s three quests ({texts})')
        await page.screenshot(path=str(OUT / '02-quests.png'))
        swaps = await page.locator('.modal .qst-swap').count()
        await page.click('.modal .qst-swap >> nth=1')
        await page.wait_for_timeout(400)
        texts2 = await page.locator('.modal .qst-body b').all_inner_texts()
        check(swaps == 3 and texts2[1] != texts[1] and texts2[0] == texts[0] and await page.locator('.modal .qst-swap').count() == 0, f'one quest swapped for another, once ({texts[1]} → {texts2[1]})')
        # a quest done pays at once
        d0 = await page.evaluate("Profile.dough")
        got = await page.evaluate("(() => { const Q = questState(), q = QUEST_BY_ID[Q.ids[0]]; Profile.stats[q.stat] = (Profile.stats[q.stat] || 0) + q.goal; return checkQuests(false).length; })()")
        await page.wait_for_timeout(300)
        d1 = await page.evaluate("Profile.dough")
        check(got == 1 and d1 > d0, f'finishing a quest pays its Dough (+{d1 - d0})')
        await page.keyboard.press('Escape')
        # the Rolling Pin on Bakery Counter
        await start(page, 3)
        check(await page.evaluate("G.mapId") == 'bakery', 'Bakery Counter starts')
        card = page.locator('.card[data-type="pin"]')
        check(await card.count() == 1 and (await card.locator('.hk').inner_text()) == '}', 'the Rolling Pin is in the shop, key }')
        await page.evaluate('''() => { Admin.maxMastery(); G.admin.infCash = true; G.cash = 1e7; ''' + PUT + '''
          put('pin', 330, 200, [0,0,0]); put('pin', 520, 420, [3,0,2]); put('pin', 760, 300, [0,4,2]); put('pin', 960, 450, [2,0,4]);
          G.lives = 1e6; startRound(); const P = G.paths[0];
          for (let i = 0; i < 40; i++) spawnEnemy(['roach', 'rat', 'mouse', 'housefly'][i % 4], { path: 0, d: P.len * (0.03 + i * 0.022), hpMul: 25 }); }''')
        seen = {'rolls': 0, 'sheets': 0, 'flat': 0}
        for i in range(10):
            await page.wait_for_timeout(300)
            s = await page.evaluate("({ rolls: G.rolls.filter(r => !r.done).length, sheets: G.sheets.length, flat: G.enemies.filter(e => e.flatT > 0).length })")
            for k in seen: seen[k] = max(seen[k], s[k])
            if i == 5: await page.screenshot(path=str(OUT / '03-pins.png'))
        check(seen['rolls'] > 0 and seen['sheets'] > 0 and seen['flat'] > 0, f'pins roll down the trail, leave dough and flatten pests ({seen})')
        # its panel, and Pinfall from the ability bar
        await page.evaluate("(() => { const t = G.towers.find(o => o.type === 'pin' && o.up[2] === 4); select(t); updatePanel(true); })()")
        await page.wait_for_timeout(300)
        txt = await page.locator('#tpanel').inner_text()
        line = await page.evaluate("(() => { const t = UI.sel; return attackLine('pin', 'main', t.s.atk.main); })()")
        check('Pinfall' in txt and 'pins roll down every trail' in txt, 'the panel shows Pinfall and what it does')
        check(line['name'] == 'Rolling pins' and '4 pins at a time' in line['text'] and 'rolling' in line['text'] and 'bounces over flying pests' in line['text'], f"its stats describe the pins ({line['text'][:90]}…)")
        await page.screenshot(path=str(OUT / '04-panel.png'), clip={'x': 1000, 'y': 0, 'width': 366, 'height': 820})
        ab = page.locator('#abilities .ab[aria-label^="Pinfall"]')
        check(await ab.count() == 1, 'Pinfall is on the ability bar')
        await page.evaluate("UI.sel.ab.pinfall = 0")
        await ab.click()
        await page.wait_for_timeout(700)
        after = await page.evaluate("G.rolls.filter(r => r.air && r.d0 > pinTrailEnds(G.paths[r.path]).hi - 20).length")
        check(after > 0, f'Pinfall rolls pins down from the exit ({after})')
        await page.screenshot(path=str(OUT / '05-pinfall.png'))
        # Lamination on a Pâtisserie
        lam = await page.evaluate("(() => { " + PUT + " const t = put('pin', 200, 420, [0,5,2]); return t && t.s.abilities.some(a => a.id === 'laminate') ? runPinAbility(t, t.s.abilities.find(a => a.id === 'laminate')) : false; })()")
        await page.wait_for_timeout(900)
        check(lam and await page.evaluate("G.sheets.some(s => s.S.w > 0.9)"), 'Lamination rolls dough over every trail')
        await page.screenshot(path=str(OUT / '06-lamination.png'))
        # the paragon and its batch
        para = await page.evaluate("(() => { const t = G.towers.find(o => o.type === 'pin'); t.paragon = true; t.degree = 30; t.up = [5,5,5]; refreshTowers(); if (!t.sys) paraInit(t); select(t); updatePanel(true); return !!t.sys && t.sys.crushed != null; })()")
        await page.wait_for_timeout(1200)
        txt = await page.locator('#tpanel').inner_text()
        check(para and 'batch' in txt.lower(), 'the Grand Pâtisserie keeps a batch')
        await page.screenshot(path=str(OUT / '07-paragon.png'))
        # Wedding Cake
        await start(page, 13)
        check(await page.evaluate("G.mapId === 'wedding' && G.paths.length === 2"), 'Wedding Cake starts with two trails')
        await page.screenshot(path=str(OUT / '08-wedding.png'))
        # the Kitchen Editor's floor and props
        await page.evaluate("openKitchenEditor()")
        await page.wait_for_timeout(600)
        floors = await page.evaluate("[...document.querySelectorAll('select[aria-label=Floor] option')].map(o => o.textContent)")
        check(any('Bakery' in f for f in floors), f'the Kitchen Editor offers the marble floor ({floors})')
        check(await page.evaluate("!!(KM_DECO.cake && KM_DECO.cupcakes && KM_DECO.macarons && KM_DECO_NAMES.cake)"), 'and the bakery props')
        check(not errors, 'no errors' + (': ' + ' | '.join(errors[:4]) if errors else ''))
        await b.close()
    print('ALL PASS' if not fails else f'{len(fails)} FAILED')
    sys.exit(1 if fails else 0)

asyncio.run(main())
