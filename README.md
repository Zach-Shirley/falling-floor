# Falling Floor

A quick last-one-standing game against bots. You're a spinning top on a tower of glazed hex tiles, and every tile drops moments after it's touched. Be the last of ten still spinning.

**Play:** https://zach-shirley.github.io/falling-floor/

![Tops spinning across a honey-coloured floor full of holes](docs/screenshot.png)

## How it plays

- Four floors. Run out of tiles and you drop to the next one; fall off the last and you're out.
- **Mended tiles:** a tile that drops lands on the floor below. If there's a hole under it, it patches the hole with gold. So players above you are rebuilding your floor. Mended tiles are brittle: they drop faster, and patch nothing.
- **Charms** appear on untouched tiles, and the first to reach one carries it, bots included, and picks the moment to use it. You carry one at a time; picking up another sets off the first. A feather floats you for 3 seconds, so tiles hold and holes don't matter, and it can catch you as you start to fall. A hammer cracks the floor under the three nearest rivals, who have just time to run clear. The mender makes the holes near you good as new. A charm on a dropping tile rides it down a floor.
- **Hop** to clear about two tiles. It needs a couple of seconds to recover.
- Tops bump each other, and landing beside someone knocks them back.
- From 50 seconds the edges start dropping, so a round always ends.
- Easy, Normal and Hard change how well the bots look ahead and how often they freeze when holes close in. They never get extra speed or different rules. A first visit starts on Easy, and the win screen points to the next level.

**Controls:** drag anywhere plus the Hop and charm buttons on a phone; mouse, arrow keys or WASD plus Space or click to hop and E or right click for a charm on desktop. P or Esc pauses.

Wins, streaks and settings stay on your device. It installs as an app and works offline. There are no accounts and no server.

## Development

Vite and TypeScript on a 2D canvas, with no runtime dependencies. All art and sound is made in code.

- `npm ci`, then `npm run dev`, `npm test` or `npm run build`.
- `src/game.ts` holds the rules, `src/bot.ts` the bots, `src/render.ts` the drawing.
- `scripts/sim.ts` simulates rounds to check bot levels. `scripts/play.mjs` plays the real page in a browser.

## License

All rights reserved; source is public to read.
