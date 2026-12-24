# Kitchen Siege

A kitchen tower defense: pests march along the trails of a kitchen and your appliances cook them before they reach the pantry.

**Play it:** open `index.html` in a browser, or turn on GitHub Pages for this repo (Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`) and play it at `https://<your-name>.github.io/Kitchen-seige/`.

The whole game is that one file. It needs no server and saves to your browser.

## What's in it
- 31 appliances with three upgrade paths each and a paragon, plus head chefs; the newest, the Rolling Pin, rolls pins down the trail into the pests
- Shots that streak, glow and burst where they land (gold from tier 5, rainbow from a paragon), upgrade paths shown as cards with a ladder of tiers, and a beam of light for every upgrade
- 14 kitchens, from the Butcher Block to the bakery's Wedding Cake
- Game modes on every difficulty, weekly events, Boss Battles, the Tasting Menu, Expeditions (five kitchens in a row), daily challenges, three daily quests and a Sandbox
- Every appliance is a real 3D model built in code, in brushed metal, enamel, wood, wicker and glass that light, shade and reflect as they turn, with parts that change at every upgrade
- A tower builder: design attacks, abilities and upgrade paths, draw your own projectiles and model your own 3D appliance bodies
- Inside Claude: the Inventor (describe an appliance and Claude designs a working, fairly priced one) and the Coach (advice on the game you are playing), both hidden elsewhere
- Saves to a file and pictures of your kitchen
- Co-op for two players: each with their own cash and appliances, sharing the lives
- A Kitchen Editor for kitchens of your own, a Mod Maker to change the game's rules, and a community Gallery to share what you make
- Game stats and a build replay after every game, colour-blind mode and larger text
- Effects with real weight: shots, blasts and hot appliances light the kitchen, fireballs roll into smoke, sauce, scorches and frost stay on the floor, bosses make an entrance and break up as they weaken, maxed appliances stand on rings of light, a win ends in fireworks, and every kitchen has its own air. Settings can turn them down or stop the shaking and flashing
- Six save slots, and save codes to move your progress between devices

## Co-op
Menu → **Co-op**. One player hosts and picks the kitchen; the other joins.

- On the website (or the file opened locally) the two of you connect directly: the host copies an **invite code** to the guest, the guest pastes it and sends back a **reply code**, and the game connects. It uses WebRTC with public STUN servers, so it works across most home networks; very strict networks (some school or office ones) can block it.
- Inside Claude, the host gets a four-letter **room code** instead.

The host's game is the real one and saves as usual; the guest sees it live and everything the guest does is sent to the host.

## The Gallery
The in-game Gallery shows the entries in `gallery/gallery.json`. To add one, either open a [Gallery submission issue](../../issues/new?template=gallery.md) (the game's **Share yours → Submit on GitHub** button fills one in), or send a pull request adding an entry to `gallery/gallery.json`:

```json
{ "id": "k-my-kitchen", "name": "My Kitchen", "by": "Your name", "blurb": "One line about it.", "code": "KSM1:...", "at": 1793145600000 }
```

`id` is short and unique, `code` is a share code from the game, and `at` is a timestamp. `node test/gallery.js` checks every entry. The live site reads the file directly, so new entries show without rebuilding; rebuilding also bakes them into `index.html` for offline play.

## Working on it
The source is in `src/`. `python3 build.py` puts every script and the stylesheet into one page:

- `dist/kitchen-siege-standalone.html` is the page to host. Copy it over `index.html` before you commit.
- `dist/test.html` is the same game for the browser tests.

Tests:
- `node test/<name>.js` runs a game test (no browser needed), for example `node test/rounds.js`.
- `python3 test/<name>.py` runs a browser test with Playwright and Chromium: `browser`, `flows`, `vfx_ui`, `new_towers`, `utensils_ui`, `spray_ui`, `models3d`, `kitchens_ui`, `expeditions_ui`, `polish_ui`, `gallery_ui`, `coop_ui`, `rice_ui`, `gamemods_ui`, `chess_ui`, `shots_ui`, `bakery_ui`, `ai_ui`.

GitHub Actions runs the game tests on every push (`.github/workflows/tests.yml`).
