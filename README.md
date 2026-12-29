# train21

A blackjack basic strategy and Hi-Lo counting trainer. Open `index.html` in a browser; there is no build step.

- `engine.js`: shoe, round logic, strategy charts, count, mistake record (no DOM)
- `app.js`, `index.html`: the interface
- `test/`: run with `node --test`. Checks every chart cell against computed expected value, the shuffle, and the house edge over 600,000 rounds.
