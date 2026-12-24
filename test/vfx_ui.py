"""The effects layer (src/vfx.js), in the browser: light, smoke, floor marks, deaths, bosses, settings.
Screenshots go to the folder given (default /tmp/ks-vfx-ui)."""
import asyncio, base64, sys, pathlib
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ks-vfx-ui'); OUT.mkdir(parents=True, exist_ok=True)
KITCHENS = ['bakery', 'freezer', 'diner', 'pantry']
fails = []
def check(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1366, 'height': 820})
        err = []
        pg.on('pageerror', lambda e: err.append(str(e)))
        pg.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'Failed to load' not in m.text else None)
        await pg.goto('file://' + str(ROOT / 'dist' / 'test.html')); await pg.wait_for_timeout(700)
        await pg.evaluate("Profile.tut = 1; Vfx.V.lock = true")
        await pg.click('#btn-play'); await pg.click('.map-card >> nth=0'); await pg.click('.modal .btn-primary'); await pg.wait_for_timeout(300)
        # the test steps the clock itself
        await pg.evaluate('''() => { window.requestAnimationFrame = () => 0; window.V = Vfx.V; G.admin.infCash = true; G.cash = 1e7;
          window.adv = s => { for (let i = 0; i < Math.round(s * 60); i++){ step(1/60); if (i % 2) renderGame(); } renderGame(); };
          window.kinds = () => { const o = {}; for (const p of V.P) o[p.k + (p.fam ? ':' + p.fam : '')] = (o[p.k + (p.fam ? ':' + p.fam : '')] || 0) + 1; return o; };
          window.wipe = () => { Admin.killAll(); adv(0.1); G.enemies = []; G.bosses = []; G.fx = []; G.roundActive = false; Vfx.clear(); adv(0.1); };
          window.put = (type, x, y) => { for (let r = 0; r < 400; r += 8) for (let an = 0; an < 6.28; an += 0.4){ const t = placeTower(type, x + Math.cos(an) * r, y + Math.sin(an) * r); if (t) return t; } }; }''')
        async def shot(n):
            d = await pg.evaluate("document.querySelector('#cv').toDataURL('image/jpeg', 0.92)"); (OUT / (n + '.jpg')).write_bytes(base64.b64decode(d.split(',')[1]))
        r = await pg.evaluate("(() => { adv(0.2); V.P.length = 0; window.t0 = put('grill', 300, 300); adv(0.05); return kinds(); })()")
        check(r.get('puff:dust', 0) >= 5, f'setting an appliance down raises dust ({r})')
        r = await pg.evaluate("(() => { adv(1.5); V.P.length = 0; sellTower(t0); adv(0.05); return kinds(); })()")
        check(r.get('coin', 0) >= 3 and r.get('puff:dust', 0) >= 3, f'selling one leaves a puff and coins ({r})')
        for c, fam, mk in [('#ff9a3d', 'fire', 'scorch'), ('#a6dbf7', 'frost', 'frost'), ('#7ab648', 'toxic', 'sauce'), ('#ff5a4e', 'sauce', 'sauce'), ('#b07cff', 'arcane', 'scorch')]:
            r = await pg.evaluate("c => { wipe(); G.fx.push({ k:'boom', x: 420, y: 420, r: 50, t: 0, life: 0.6, c }); adv(0.05); return [kinds(), V.D.map(d => d.kind), V.F.length]; }", c)
            check(r[0].get('puff:' + fam, 0) >= 5 and mk in r[1] and r[2] > 0, f'a {fam} blast rolls, lights up and marks the floor with {mk}')
        r = await pg.evaluate("(() => { adv(10); return [V.D.length, V.P.length, V.F.length]; })()")
        check(r == [0, 0, 0], f'marks, smoke and light all fade away ({r})')
        for st, el, want in [("e.freezeT = 2", 'ice', 'shard'), ("e.burn = { dmg: 1, tick: 1, t: 3, acc: 0, o: {} }", 'fire', 'ember'), ("e.stunT = 2", 'shock', 'spark'), ("", 'plain', 'drop')]:
            r = await pg.evaluate("""([st, want]) => { wipe(); const e = spawnEnemy('roach', { path: 0, d: G.paths[0].len * 0.4 }); adv(0.05); new Function('e', st)(e); kill(e); const el = G.fx.find(f => f.k === 'cooked').el; renderGame(); step(1/60); renderGame(); return [el, V.P.some(p => p.k === want)]; }""", [st, want])
            check(r == [el, True], f'a pest that goes out {el} leaves {want}s ({r})')
        r = await pg.evaluate("(() => { wipe(); window.B = spawnEnemy('queen', { path: 0, d: G.paths[0].len * 0.25 }); adv(0.8); return [!!V.boss, V.boss && V.boss.hit, V.dim, V.D.some(d => d.kind === 'crack')]; })()")
        check(r[0] and r[1] and r[2] > 0.25 and r[3], f'a boss makes an entrance ({r})'); await shot('boss')
        r = await pg.evaluate("(() => { adv(3.5); return [!!V.boss, V.dim]; })()")
        check(not r[0] and r[1] < 0.02, f'and the light comes back ({r})')
        r = await pg.evaluate("(() => { kill(B); adv(0.1); const q = V.Q.length; adv(1.2); return [q, kinds().bit || 0]; })()")
        check(r[0] >= 6 and r[1] > 20, f'a boss comes apart in stages, then confetti ({r})'); await shot('bossdie')
        r = await pg.evaluate("(() => { wipe(); const t = put('knife', 300, 300); Vfx.ability(t); renderGame(); return [V.S.length, V.dimTo]; })()")
        check(r[0] == 1 and r[1] > 0.2, f'an ability sends out a shockwave ({r})')
        # settings
        r = await pg.evaluate("(() => { wipe(); Profile.settings.shake = false; G.shake = 1; let n = 0; const c = document.querySelector('#cv').getContext('2d'), o = c.rotate; c.rotate = function(){ n++; return o.apply(this, arguments); }; Vfx.shake(c); c.rotate = o; Vfx.shock(300, 300, 200); const d = [n, V.S.length]; Profile.settings.shake = true; G.shake = 0; return d; })()")
        check(r == [0, 0], f'with shake off nothing shakes or ripples ({r})')
        r = await pg.evaluate("(() => { Profile.settings.fx = 'low'; G.fx.push({ k:'boom', x: 420, y: 420, r: 50, t: 0, life: 0.6, c:'#ff9a3d' }); adv(0.2); const n = [V.P.length, V.D.length, V.F.length]; Profile.settings.fx = 'high'; adv(0.1); return n.concat(V.P.length); })()")
        check(r == [0, 0, 0, 0], f'low effects draw none of it, and old blasts do not replay when it comes back ({r})')
        # a busy kitchen keeps within its limits
        r = await pg.evaluate("(() => { wipe(); let m = [0, 0, 0]; for (let k = 0; k < 60; k++){ for (let i = 0; i < 12; i++) G.fx.push({ k:'boom', x: 60 + Math.random() * 980, y: 60 + Math.random() * 560, r: 60, t: 0, life: 0.5, c:'#ff9a3d' }); adv(1/30); m = [Math.max(m[0], V.P.length), Math.max(m[1], V.D.length), Math.max(m[2], V.S.length)]; } return m; })()")
        check(r[0] <= 520 and r[1] <= 70 and r[2] <= 2, f'a storm of blasts stays within limits ({r})')
        # every kind of kitchen has its air
        for m in KITCHENS:
            r = await pg.evaluate("m => { newGame(m, 'easy'); layoutStage(); adv(0.3); G.fx.push({ k:'boom', x: 420, y: 420, r: 60, t: 0, life: 0.6, c:'#ff9a3d' }); adv(0.14); return [G.mapId, V.motes.length]; }", m)
            check(r[0] == m and r[1] > 10, f'{m} has drifting air ({r[1]} motes)'); await shot('kitchen-' + m)
        check(not err, 'no errors ' + ' | '.join(err[:4]))
        await b.close()
    print('ALL PASS' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
asyncio.run(main())
