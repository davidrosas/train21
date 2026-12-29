# train21

Play it at https://davidrosas.github.io/train21/. GitHub Pages serves it from `docs/` on `main`.

A blackjack basic strategy and Hi-Lo counting trainer. Open `index.html` in a browser; no build is needed. `node build.js` makes the published versions: `docs/` for GitHub Pages (works offline) and `dist/index.html`.

- `engine.js`: shoe, round logic, strategy charts, count, mistake record (no DOM)
- `app.js`, `index.html`: the interface
- `test/`: run with `node --test`. Checks every chart cell against computed expected value, the shuffle, and the house edge over 600,000 rounds.
