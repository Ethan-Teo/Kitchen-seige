"""Shots with style and the upgrade path cards, in the browser.

Plays a kitchen full of upgraded appliances (up to tier 5 and a paragon) and checks that shots leave trails,
burst where they land and that every upgrade sends up its beam of light; then checks the path cards in the
panel: the ladder, the names, buying from the card and the ladder (with its celebration), the MAX banner
and the compact landscape layout. Screenshots go to the folder given (default /tmp/ks-shots-ui).
"""
import asyncio, sys, pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'dist' / 'test.html')
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ks-shots-ui')
OUT.mkdir(parents=True, exist_ok=True)
fails = []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: fails.append(msg)

SETUP = '''() => {
  Admin.maxMastery();
  G.admin.infCash = true; G.cash = 1e7;
  const put = (type, x, y) => { for (let r = 0; r < 260; r += 10) for (let an = 0; an < 6.28; an += 0.5){ const t = placeTower(type, x + Math.cos(an) * r, y + Math.sin(an) * r); if (t) return t; } };
  const spots = [['knife',228,210,[5,0,2]],['knife',192,444,[0,5,1]],['knife',330,420,[2,0,5]],['toaster',894,426,[4,2,0]],['grill',894,520,[5,0,2]],
    ['micro',678,400,[0,2,4]],['blender',156,390,[2,0,5]],['dish',420,300,[3,0,2]],['mixer',560,520,[0,4,2]],['gatling',520,160,[4,2,0]],
    ['toaster',800,200,[2,5,0]],['mandoline',300,600,[2,0,4]],['bot',100,300,[0,3,2]],['lobster',700,150,[3,0,2]],['oven',620,620,[3,2,0]],['fryer',980,300,[2,3,0]]];
  const out = [];
  for (const [type, x, y, up] of spots){
    if (!TOWERS[type]) continue;
    const t = put(type, x, y); if (!t) continue;
    for (let p = 0; p < 3; p++) for (let k = 0; k < up[p]; k++) upgradeTower(t, p);
    out.push(type + ' ' + t.up.join(''));
  }
  return out;
}'''

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await b.new_page(viewport={'width': 1366, 'height': 820}, device_scale_factor=1)
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(URL)
        await page.wait_for_timeout(1200)
        await page.click('#btn-play')
        await page.click('.map-card >> nth=0')
        await page.click('.modal .btn-primary')
        await page.wait_for_timeout(500)
        placed = await page.evaluate(SETUP)
        print('placed:', ', '.join(placed))
        check(len(placed) >= 12, 'a kitchen of upgraded appliances')
        beams = await page.evaluate("G.fx.filter(f => f.k === 'upbeam').length")
        check(beams >= 8, f'every upgraded appliance sent up a beam of light ({beams})')
        labels = await page.evaluate("G.fx.filter(f => f.k === 'upbeam').map(f => f.tier + ':' + f.name).slice(0, 4).join(' | ')")
        print('beams:', labels)
        await page.wait_for_timeout(350)
        await page.screenshot(path=str(OUT / '01-upbeams.png'))
        # play a busy round and watch the shots
        # tough pests strung along the trail, so every appliance gets to work
        await page.evaluate('''() => { Admin.setRound(30); G.lives = 1e6; startRound(); G.speed = 1;
          const P = G.paths[0]; for (let i = 0; i < 46; i++) spawnEnemy(['roach', 'rat', 'pillbug', 'mouse'][i % 4], { path: 0, d: P.len * (0.04 + i * 0.02), hpMul: 220 }); }''')
        try: await page.wait_for_function("G.projs.length > 10", timeout=20000)
        except Exception: print('(the kitchen stayed quiet)')
        seen = {'impact': 0, 'trail': 0, 'gold': 0, 'para': 0}
        for i in range(14):
            await page.wait_for_timeout(250)
            s = await page.evaluate('''() => ({ impact: G.fx.filter(f => f.k === 'impact').length, trail: G.projs.filter(p => p._tr && p._tr.length >= 8).length,
              gold: G.projs.filter(p => shotTier(p.tw) === 5 && p._tr && p._tr.length >= 6).length })''')
            for k in ('impact', 'trail', 'gold'): seen[k] = max(seen[k], s[k])
            if i == 6: await page.screenshot(path=str(OUT / '02-shots.png'))
        check(seen['impact'] > 0, f"shots burst where they land ({seen['impact']} bursts at once)")
        check(seen['trail'] > 0, f"shots leave trails ({seen['trail']} trailing at once)")
        check(seen['gold'] > 0, f"tier 5 shots trail too ({seen['gold']})")
        # zoom in on the action: around where most shots are
        box = await page.evaluate('''() => { const r = document.querySelector('#cv').getBoundingClientRect(), sx = r.width / W, sy = r.height / H;
          const ps = G.projs.length ? G.projs : G.towers; let x = 0, y = 0; for (const p of ps){ x += p.x; y += p.y; } x /= ps.length; y /= ps.length;
          return { x: Math.max(r.left, Math.min(r.right - 480, r.left + x * sx - 240)), y: Math.max(r.top, Math.min(r.bottom - 340, r.top + y * sy - 170)) }; }''')
        await page.screenshot(path=str(OUT / '03-zoom.png'), clip={'x': box['x'], 'y': box['y'], 'width': 480, 'height': 340})
        # a paragon: rainbow trails and its own beam
        made = await page.evaluate('''() => { const k = G.towers.find(t => t.type === 'knife'); const ok = makeParagon(k); return ok ? G.fx.filter(f => f.k === 'upbeam' && f.tier === 6).length : -1; }''')
        check(made == 1, f'building a paragon sends up its own beam ({made})')
        for i in range(8):
            await page.wait_for_timeout(250)
            n = await page.evaluate("G.projs.filter(p => p.tw && p.tw.paragon && p._tr && p._tr.length >= 4).length")
            seen['para'] = max(seen['para'], n)
        check(seen['para'] > 0, f"a paragon's shots trail ({seen['para']})")
        await page.screenshot(path=str(OUT / '04-paragon.png'))
        # a parade of every kind of shot at every tier, with blasts, beams, lightning and lobs
        await page.evaluate('''() => { Admin.killAll(); G.enemies = []; G.projs = []; G.fx = []; G.roundActive = false;
          const kinds = Object.keys(ShotFx.LOOK).concat(['shape']);
          kinds.forEach((sp, i) => { const col = i % 10, row = Math.floor(i / 10), tier = i % 7;
            const tw = tier === 6 ? { paragon: true, up: [5, 5, 5] } : { up: [tier, 0, 0] };
            pushProj(40 + col * 4, 90 + row * 74 + col * 7, 0, 150 + col * 6, 4, { sprite: sp, size: 6, dmg: 1, pierce: 1, color: sp === 'shape' ? '#7b5cff' : undefined, shape: 'star', glow: true }, tw, null); });
          for (let i = 0; i < 4; i++) G.fx.push({ k:'boom', x: 860, y: 140 + i * 130, r: 30 + i * 14, t: -i * 0.15, life: 0.6, c: ['#ff9a3d', '#7ab648', '#4f86c6', '#ff5a4e'][i] });
          G.fx.push({ k:'beam', x1: 700, y1: 600, x2: 1040, y2: 520, w: 6, t: 0, life: 2, c: '#ff6050', laser: true });
          G.fx.push({ k:'beam', x1: 700, y1: 640, x2: 1040, y2: 600, w: 5, t: 0, life: 2, c: '#9ff3ff', bolt: true, seed: 3 });
          G.fx.push({ k:'beam', x1: 700, y1: 560, x2: 1040, y2: 470, w: 6, t: 0, life: 2, c: '#ffb067' });
          G.fx.push({ k:'beam', x1: 700, y1: 520, x2: 1040, y2: 420, w: 6, t: 0, life: 2, water: true });
          G.fx.push({ k:'zap', segs: [[600, 90, 680, 130], [680, 130, 760, 100], [680, 130, 720, 200]], t: 0, life: 2, c: '#ffe066' });
          const kn = G.towers.find(t => t.paragon) || G.towers[0];
          for (let i = 0; i < 3; i++) G.lobs.push({ x0: 520 + i * 40, y0: 640, x1: 620 + i * 60, y1: 560, t: 0.3 + i * 0.25, dur: 1.4, spec: { sprite: ['bagel', 'coal', 'iceball'][i], size: 8, dmg: 1 }, tw: { up: [i * 2 + 1, 0, 0] }, h: 120, spin: 0 }); }''')
        await page.wait_for_timeout(1500)
        await page.screenshot(path=str(OUT / '05-parade.png'))
        await page.screenshot(path=str(OUT / '05b-parade-zoom.png'), clip={'x': 20, 'y': 100, 'width': 520, 'height': 380})
        check(await page.evaluate("G.projs.filter(p => p._tr && p._tr.length >= 12).length") >= 40, 'every kind of shot draws its trail')
        # low effects: no bursts, and nothing breaks
        await page.evaluate("Profile.settings.fx = 'low'; G.fx = G.fx.filter(f => f.k !== 'impact')")
        await page.wait_for_timeout(800)
        n = await page.evaluate("G.fx.filter(f => f.k === 'impact').length")
        check(n == 0, 'low effects make no bursts')
        await page.evaluate("Profile.settings.fx = 'high'")
        # ---- the path cards ----
        await page.evaluate('''() => { Admin.killAll(); G.enemies = []; G.roundActive = false; G.paused = true;
          const put = (type, x, y) => { for (let r = 0; r < 400; r += 8) for (let an = 0; an < 6.28; an += 0.4){ const t = placeTower(type, x + Math.cos(an) * r, y + Math.sin(an) * r); if (t) return t; } };
          const t = put('knife', 640, 120); upgradeTower(t, 0); select(t); updatePanel(true); }''')
        await page.wait_for_timeout(300)
        n_cards = await page.locator('#tpanel .path.pc').count()
        n_pips = await page.locator('#tpanel .pc-ladder .pips button').count()
        n_names = await page.locator('#tpanel .pc-names span:not(.pc-sep)').count()
        check(n_cards == 3 and n_pips == 15 and n_names == 15, f'three path cards with five tiers and names each ({n_cards}, {n_pips}, {n_names})')
        tiers = await page.locator('#tpanel .pc-tier').all_inner_texts()
        check([t.upper() for t in tiers] == ['TIER I', 'BASE', 'BASE'], f'each card shows its tier ({tiers})')
        nxt = await page.locator('#tpanel .pips[data-p="0"] button.next').get_attribute('data-tier')
        check(nxt == '2', f'the next tier is marked ({nxt})')
        em = await page.locator('#tpanel .upg[data-p="0"] .upg-txt em').inner_text()
        check('TIER II' in em.upper(), f'the offer says which tier it buys ({em})')
        await page.screenshot(path=str(OUT / '06-cards.png'), clip={'x': 1000, 'y': 0, 'width': 366, 'height': 820})
        # hover a pip: preview the climb
        await page.hover('#tpanel .pips[data-p="1"] button[data-tier="3"]')
        prev = await page.evaluate("(() => { const r = document.querySelector('#tpanel .path.pc[data-path=\"1\"]'); return [r.classList.contains('previewing'), r.querySelector('.path-cur').textContent, r.querySelector('.pc-sub').textContent]; })()")
        check(prev[0] and prev[1] == await page.evaluate("TOWERS.knife.paths[1].ups[2].name") and '$' in prev[2], f'hovering a tier previews it ({prev})')
        await page.screenshot(path=str(OUT / '07-hover.png'), clip={'x': 1000, 'y': 0, 'width': 366, 'height': 820})
        await page.mouse.move(400, 400)
        # buy from the card: it celebrates
        await page.click('#tpanel .upg[data-p="1"]')
        await page.wait_for_timeout(120)
        cel = await page.evaluate("(() => { const r = document.querySelector('#tpanel .path.pc[data-path=\"1\"]'); return { just: r.classList.contains('just'), bits: r.querySelectorAll('.pc-bit').length, pop: r.querySelectorAll('.pips button.pop').length, up: UI.sel.up.join('') }; })()")
        check(cel['just'] and cel['bits'] > 0 and cel['pop'] == 1 and cel['up'] == '110', f'buying from the card celebrates ({cel})')
        await page.screenshot(path=str(OUT / '08-bought.png'), clip={'x': 1000, 'y': 0, 'width': 366, 'height': 820})
        # buy straight to tier 5 from the ladder
        await page.click('#tpanel .pips[data-p="0"] button[data-tier="5"]')
        await page.wait_for_timeout(200)
        mx = await page.evaluate("(() => { const r = document.querySelector('#tpanel .path.pc[data-path=\"0\"]'); return { t5: r.classList.contains('t5'), just5: r.classList.contains('just5'), max: !!r.querySelector('.upg.max'), pops: r.querySelectorAll('.pips button.pop').length, up: UI.sel.up.join(''), beam: G.fx.filter(f => f.k === 'upbeam' && f.id === UI.sel.id).map(f => f.tier).join(',') }; })()")
        check(mx['t5'] and mx['just5'] and mx['max'] and mx['pops'] == 4 and mx['up'] == '510', f'buying to tier 5 from the ladder goes gold with the MAX banner ({mx})')
        check(mx['beam'] == '5', f'buying several tiers at once shows one beam, the last ({mx["beam"]})')
        await page.wait_for_timeout(250)
        await page.screenshot(path=str(OUT / '09-max.png'), clip={'x': 1000, 'y': 0, 'width': 366, 'height': 820})
        await page.evaluate("G.paused = false")
        await page.wait_for_timeout(500)
        await page.screenshot(path=str(OUT / '10-max-beam.png'), clip={'x': 420, 'y': 0, 'width': 520, 'height': 380})
        await page.evaluate("G.paused = true")
        # a closed path
        shut = await page.evaluate("document.querySelector('#tpanel .path.pc[data-path=\"2\"]').classList.contains('shut')")
        check(shut, 'the third path closes once two are chosen')
        # rebuilding the panel later does not celebrate again
        await page.wait_for_timeout(1600)
        await page.evaluate("updatePanel(true)")
        again = await page.locator('#tpanel .path.pc.just').count()
        check(again == 0, 'a rebuilt panel does not celebrate again')
        # a locked tier (no mastery)
        lock = await page.evaluate('''() => { const m = Profile.mastery.toaster; Profile.mastery.toaster = 0; const put = (type, x, y) => { for (let r = 0; r < 400; r += 8) for (let an = 0; an < 6.28; an += 0.4){ const t = placeTower(type, x + Math.cos(an) * r, y + Math.sin(an) * r); if (t) return t; } };
          const t = put('toaster', 700, 600);
          for (let i = 0; i < 3; i++) upgradeTower(t, 0); select(t); updatePanel(true); const pr = document.querySelector('#tpanel .upg[data-p="0"] .price').textContent;
          const em = document.querySelector('#tpanel .upg[data-p="0"] .upg-txt em').textContent; Profile.mastery.toaster = m; return pr + ' / ' + em; }''')
        check('Locked' in lock, f'a tier that needs mastery shows its lock ({lock})')
        await page.screenshot(path=str(OUT / '11-locked.png'), clip={'x': 1000, 'y': 0, 'width': 366, 'height': 820})
        # compact landscape
        await page.set_viewport_size({'width': 960, 'height': 500})
        await page.evaluate("(() => { const t = G.towers.find(o => o.type === 'knife' && !o.paragon && o.up[0] === 5); select(t); updatePanel(true); })()")
        await page.wait_for_timeout(300)
        pip = await page.evaluate("document.querySelector('#tpanel .pc-ladder .pips button').getBoundingClientRect().width")
        names_shown = await page.evaluate("getComputedStyle(document.querySelector('#tpanel .pc-names')).display")
        check(pip <= 21 and names_shown == 'none', f'compact landscape cards are tighter (tiers {pip:.0f}px wide, names {names_shown})')
        await page.screenshot(path=str(OUT / '12-compact.png'))
        # phone portrait
        await page.set_viewport_size({'width': 390, 'height': 844})
        await page.wait_for_timeout(300)
        over = await page.evaluate("document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('#tpanel .path.pc')].some(r => r.scrollWidth > r.clientWidth + 1)")
        check(not over, 'no sideways overflow on a phone')
        await page.screenshot(path=str(OUT / '13-phone.png'), full_page=True)
        check(not errors, 'no errors' + (': ' + ' | '.join(errors[:5]) if errors else ''))
        await b.close()
    print('ALL PASS' if not fails else f'{len(fails)} FAILED')
    sys.exit(1 if fails else 0)

asyncio.run(main())
