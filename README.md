# Last Spark

A couch co-op dungeon game for 1 to 4 players, designed by Topher and Thoren.

**Play it:** https://tophurian.github.io/last-spark/

## How to play

- Open the link in Chrome or Edge on a computer, plug in or pair PS5 or Xbox controllers, and press a button on each one to join.
- Left stick moves, right stick aims and attacks, ○ / B jumps, R1 / RB uses your Dash or Laser, △ / Y picks up loot.
- No controller? Keyboard works for one player: WASD to move, arrow keys to attack, K to jump.
- Press F or click the game for full screen.

Your progress saves in your own browser.

## Live updates

The game updates itself while you play. Every open copy checks `version.json`
every 10 seconds. When the rules change, the new `game.js` takes over between
frames and your run, health, loot and controllers stay as they are. New art
loads the same way. If an update is broken, the game keeps the old version and
shows a red note instead of freezing.

Changes to `engine.js` or `index.html` still need a page reload.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | Page shell. Loads `engine.js`. |
| `engine.js` | Canvas, controllers, sound, sprite loading, main loop, live updates and rollback. |
| `game.js` | All rules and content: rooms, enemies, attacks, weapons, power-ups, drawing. Swappable mid-run. |
| `sprites/` | PNG art. `sheet_<name>.png` sheets are 4×4: rows face down, left, right, up; columns are 4 frames. |
| `version.json` | Written by `tools/deploy.py`. Hashes of `game.js` and every sprite. |
| `tools/deploy.py` | Stamp a new version after editing: `python tools/deploy.py "note players will see"`. |
| `tools/check_sheet.py` | Check new sprite sheets before adding them. |
| `tools/playtest.js` | Headless bot playthrough with fake controllers (needs Playwright). |
| `tools/hotswap_test.js` | Proves an update lands mid-run and that bad updates roll back. |

## Making a change

1. Edit `game.js` and/or add sprites.
2. Run `python tools/deploy.py "what changed"`.
3. Commit and push. Players see it within about a minute.

## Controls (since Dec 10)
Left stick moves, right stick aims. **L2 swings your melee weapon, R2 fires your ranged one** (✕ / A does both).
Every button can be remapped per controller in Options → Menu (remembered next time).
D-pad left/right switches between up to 3 equipped melee weapons, up/down between 3 ranged ones. Everything you find
goes in the backpack. Tap △ / Y to take loot, hold it to throw your current weapon on the floor. Select opens the 3D map.
Options opens the pause screen on **Equipment**: backpack on the left, loadout and workbench on the right
(pick with ✕ / A, choose a slot, ✕ / A to place, ○ / B to cancel). Stats and Menu (Save, controls, End run) are one tab away.

## Heroes and sprites
Hero sheets can be 4 rows (down, left, right, up) or 8 rows (down, down-left, left, up-left, up, up-right, right,
down-right); the game detects which from the image height. New hero art should be 8-direction (256x512).
`tools/check_sheet.py` checks 1-, 4- and 8-row sheets.

## Workbench parts
Split Barrel, Rail Barrel, Ricochet Coil and Fire / Frost / Acid / Storm cores. Up to 3 are bolted on at once and they
stack; they change every ranged attack you make. Cores drop from elemental Guardians, any part can be a room reward.

## Phones and tablets
Touch controls appear on the first touch: thumb sticks, on-screen buttons, tappable menus, auto-jump at ledges, and
tapping the phone's top corners for R1 / L1 (motion sensor; settings are in Options -> Menu).

## Online play
In hero select press Select (M on a keyboard, or tap PLAY ONLINE). One player hosts and gets a 5-digit code and a link
(`?join=12345`); the others join with it. The host's device runs the whole game. Guests only send their buttons, and the
host sends the game state back about 20 times a second (compressed), which each guest draws and smooths. Each screen shows
"Your connection" in ms (the time a tiny request to the game's web host takes): the lowest should host.
Devices find each other through the free public PeerJS service (`peerjs.min.js`, MIT licence), then talk directly.
`?peer=host:port` points the game at your own PeerServer instead. The code for all of this is `tools/patches/net_online.js`.
