// Run with: node --test
const test = require('node:test'), assert = require('node:assert'), B = require('../engine.js');
const R = o => ({ ...B.SETTINGS, ...o });

test('charts match the screenshots of the reference app (S17, DAS)', () => {
  const r = R(), row = (k, n) => B.UPS.map(u => B.code(k, n, u, r)).join(' ');
  const H = 'H H H H H H H H H H', S = H.replaceAll('H', 'S'), P = H.replaceAll('H', 'P');
  const want = {
    h8: H, h9: 'H Dh Dh Dh Dh H H H H H', h10: 'Dh Dh Dh Dh Dh Dh Dh Dh H H', h11: 'Dh Dh Dh Dh Dh Dh Dh Dh Dh H',
    h12: 'H H S S S H H H H H', h13: 'S S S S S H H H H H', h14: 'S S S S S H H H H H',
    s13: 'H H H Dh Dh H H H H H', s14: 'H H H Dh Dh H H H H H', s15: 'H H Dh Dh Dh H H H H H', s16: 'H H Dh Dh Dh H H H H H',
    s17: 'H Dh Dh Dh Dh H H H H H', s18: 'S Ds Ds Ds Ds S S H H H', s19: S, s20: S,
    p2: 'P P P P P P H H H H', p3: 'P P P P P P H H H H', p4: 'H H H P P H H H H H', p5: 'Dh Dh Dh Dh Dh Dh Dh Dh H H',
    p6: 'P P P P P H H H H H', p7: 'P P P P P P H H H H', p8: P, p9: 'P P P P P S P P S S', p10: S, p11: P
  };
  for (const k in want) assert.equal(row(k[0], +k.slice(1)), want[k], k);
});

// Independent check: work out the expected value of every option for a 6-deck shoe and
// see that the chart's choice is best, or within a hair of it.
function solver(rules, removed) {
  const n = {}; for (let v = 2; v <= 11; v++) n[v] = v === 10 ? 96 : 24;
  removed.forEach(v => n[v]--); const N = Object.values(n).reduce((a, b) => a + b), up = removed[2];
  const p = v => n[v] / N, add = (t, s, v) => { t += v; s += v === 11; while (t > 21 && s) { t -= 10; s--; } return [t, s]; };
  const memo = new Map();
  const dl = (t, s) => { // dealer totals 17..21, 22 = bust
    if (t > 21) return { 22: 1 }; if (t > 17 || (t === 17 && !(s && rules.h17))) return { [t]: 1 };
    const k = t + '/' + s; if (memo.has(k)) return memo.get(k);
    const o = {}; for (let v = 2; v <= 11; v++) { const q = dl(...add(t, s, v)); for (const x in q) o[x] = (o[x] || 0) + p(v) * q[x]; }
    memo.set(k, o); return o;
  };
  const D = {}; { // first draw conditioned on no dealer blackjack
    const bad = up === 10 ? 11 : up === 11 ? 10 : 0, z = bad ? 1 - p(bad) : 1;
    for (let v = 2; v <= 11; v++) if (v !== bad) { const q = dl(...add(up, +(up === 11), v)); for (const x in q) D[x] = (D[x] || 0) + p(v) / z * q[x]; }
  }
  const st = t => t > 21 ? -1 : Object.entries(D).reduce((a, [x, q]) => a + q * (x > 21 || x < t ? 1 : x > t ? -1 : 0), 0);
  const hm = new Map(), hit = (t, s) => { const k = t + '/' + s; if (hm.has(k)) return hm.get(k); let e = 0;
    for (let v = 2; v <= 11; v++) { const [a, b] = add(t, s, v); e += p(v) * (a > 21 ? -1 : Math.max(st(a), a < 21 ? hit(a, b) : -9)); } hm.set(k, e); return e; };
  const dbl = (t, s) => { let e = 0; for (let v = 2; v <= 11; v++) e += 2 * p(v) * st(add(t, s, v)[0]); return e; };
  const spl = x => { let e = 0; for (let v = 2; v <= 11; v++) { const [t, s] = add(x, +(x === 11), v);
    e += 2 * p(v) * (x === 11 ? st(t) : Math.max(st(t), t < 21 ? hit(t, s) : -9, rules.das && t < 21 ? dbl(t, s) : -9)); } return e; };
  return { S: st, H: hit, D: dbl, P: spl };
}
test('every chart cell is the best play by expected value, under all rule sets', () => {
  let worst = 0;
  for (const h17 of [false, true]) for (const das of [false, true]) for (const ls of [false, true]) {
    const r = R({ h17, das, ls });
    for (const k of 'hsp') for (const row of B.ROWS[k]) for (const up of B.UPS) {
      const combos = k === 'p' ? [[row, row]] : k === 's' ? [[11, row - 11]] : [];
      if (k === 'h') for (let a = 2; a < row / 2; a++) if (row - a <= 10) combos.push([a, row - a]);
      const ev = {}; let act;
      for (const [a, b] of combos) {
        const q = solver(r, [a, b, up]), t = a + b > 21 ? 12 : a + b, s = +(a === 11 || b === 11);
        const o = { S: q.S(t), H: q.H(t, s), D: q.D(t, s) }; if (k === 'p') o.P = q.P(a); if (ls) o.R = -.5;
        for (const x in o) ev[x] = (ev[x] || 0) + o[x] / combos.length;
      }
      act = B.resolve(B.code(k, row, up, r), { D: 1, R: ls });
      const loss = Math.max(...Object.values(ev)) - ev[act]; worst = Math.max(worst, loss);
      assert.ok(loss < 0.006, `${k}${row} v ${up} h17=${h17} das=${das} ls=${ls}: ${act} loses ${loss.toFixed(4)} ${JSON.stringify(ev)}`);
    }
  }
  console.log('largest gap to best play:', worst.toFixed(4));
});

test('shuffle is a complete shoe and unbiased', () => {
  const s = B.newShoe(6), c = Array(52).fill(0); s.forEach(x => c[x]++); assert.ok(c.every(x => x === 6));
  const n = Array(52).fill(0), T = 4000; let chi = 0; // card in position 0 and last position
  for (let i = 0; i < T; i++) { const q = B.newShoe(1); n[q[0]]++; n[q[51]]++; }
  n.forEach(x => chi += (x - T / 26) ** 2 / (T / 26)); assert.ok(chi < 110, 'chi2 ' + chi);
});

test('perfect play returns about the known house edge; cards and money add up', () => {
  const r = R(), g = B.table(r); let net = 0, bj = 0; const N = 600000;
  for (let i = 0; i < N; i++) {
    B.sweep(g, r); B.deal(g, 10);
    if (g.phase === 'ins') B.insure(g, false);
    let guard = 0; while (g.phase === 'play') { B.act(g, B.ideal(g.hands[g.cur].c, B.val(g.dealer[0]), B.legal(g), r).act); assert.ok(guard++ < 40); }
    const onTable = g.dealer.length + g.hands.reduce((a, h) => a + h.c.length, 0);
    assert.equal(g.pos - g.tray, onTable); assert.ok(g.pos <= g.shoe.length);
    net += g.net; bj += g.hands[0].bj ? 1 : 0;
  }
  const edge = net / N / 10; console.log('edge', (edge * 100).toFixed(2) + '%', 'naturals', (bj / N * 100).toFixed(2) + '%');
  assert.ok(edge > -.011 && edge < .003); assert.ok(Math.abs(bj / N - .0475) < .0015);
});

test('count, deviations and true count grading', () => {
  assert.equal(Array.from({ length: 52 }, (_, i) => B.hilo(i)).reduce((a, b) => a + b), 0);
  const L = { D: true, P: false, R: false }, r = R({ dev: true });
  const h16 = [9, 5]; assert.equal(B.ideal(h16, 10, L, r, 0).act, 'H'); assert.equal(B.ideal(h16, 10, L, r, .3).act, 'S');
  assert.equal(B.ideal([9, 2], 2, L, r, -1).act, 'S'); assert.equal(B.ideal([9, 2], 2, L, r, -1.5).act, 'H');
  assert.equal(B.ideal([9, 10], 6, { D: 1, P: 1 }, r, 4).act, 'P'); assert.equal(B.ideal([4, 4], 10, { D: 1, P: 1 }, r, 4).act, 'D');
  assert.ok(B.tcOk(3, 10, 2.5, 2.56) && B.tcOk(4, 10, 2.5, 2.56) && !B.tcOk(5, 10, 2.5, 2.56)); assert.equal(B.half(78), 1.5);
  for (const k in B.DEV(r)) assert.ok(B.rule('x_' + k, r), k);
});

test('record: misses rank, then clear after 8 clean answers; events replay', () => {
  const s = B.blank(), e = pick => ({ t: 'dec', d: 'x', key: 's18-9', pick, want: 'H' });
  B.apply(s, e('S')); assert.equal(B.weak(s)[0].picks.S, 1);
  for (let i = 0; i < 8; i++) B.apply(s, e('H')); assert.equal(B.weak(s).length, 0); assert.equal(s.cells['s18-9'].x, 1);
  for (const [k, row] of [['h', 8], ['h', 18], ['h', 17], ['s', 20], ['p', 11], ['h', 12]]) for (let i = 0; i < 50; i++) {
    const c = B.cardsFor([k, row]), pair = B.val(c[0]) === B.val(c[1]);
    assert.ok(B.ideal(c, 5, { D: 1, P: pair }, R()).key.startsWith(k + row + '-'), k + row + c);
  }
  assert.equal(B.rule('h9-2', R()), 'Hard 9: double against 3 to 6, otherwise hit.');
});

test('a record survives copy and paste, and junk is refused', () => {
  const s = B.blank({ h17: true }); B.apply(s, { t: 'dec', d: '2026-01-02', key: 's18-9', pick: 'S', want: 'H' });
  B.apply(s, { t: 'hand', d: '2026-01-02', net: -25, nets: [-25], tc: 1.5, bad: true, aud: [5, 2, 0, 0] });
  const u = B.unpack(B.pack(s)); for (const k of ['cells', 'days', 'set', 'bal', 'line', 'aud', 'run', 'total', 'log']) assert.deepEqual(u[k], s[k], k);
  assert.deepEqual(s.log, [[20455, 1.5, 1, -25, -25]]); const old = B.blank(); delete old.log; assert.deepEqual(B.unpack(B.pack(old)).log, []); B.apply(old, { t: 'hand', d: '2026-01-02', net: 25, nets: [25], tc: 0, aud: [4, 0, 0, 0] }); assert.equal(old.log.length, 1);
  for (const x of ['', 'hello', 'T21:' + btoa('{}'), 'T21:' + btoa('null')]) assert.equal(B.unpack(x), null);
  const evil = B.blank(); evil.cells['<img>'] = { n: 1, x: 1, re: '0', want: 'H', picks: {} }; evil.cells['h16-10'] = { n: '<b>', x: 1, re: '0', want: 'H', picks: { '<i>': 1 } };
  const c = B.unpack(B.pack(evil)).cells; assert.deepEqual(c, { 'h16-10': { n: 0, x: 1, re: '0', want: 'H', picks: {} } });
});

test('decks left is judged to the nearest full deck', () => {
  assert.deepEqual([5.7, 3.4, 1.2, .4].map(B.full), [6, 3, 1, 1]);
  assert.ok(B.leftOk(3, 3.4) && B.leftOk(3, 3.5) && B.leftOk(4, 3.5) && !B.leftOk(4, 3.3) && !B.leftOk(2, 3));
  const g = B.table({ ...B.SETTINGS }); g.pos = g.tray = 52 * 2 + 10; const k = B.count(g); assert.equal(k.left, 4); assert.equal(k.tc, k.rc / 4);
  for (let c = 13; c < 288; c++) assert.ok(B.leftOk(B.full(6 - c / 52), 6 - c / 52));
});

test('insurance is offered only with count-based plays on', () => {
  for (const dev of [false, true]) { const g = B.table({ ...B.SETTINGS, dev }); let aces = 0, asked = 0, bj = 0;
    for (let i = 0; i < 3000; i++) { B.sweep(g, { ...B.SETTINGS, dev }); B.deal(g, 10); if (B.val(g.dealer[0]) !== 11) continue;
      aces++; if (g.phase === 'ins') asked++; else if (B.total(g.dealer).t === 21) { bj++; assert.equal(g.phase, 'done'); assert.equal(g.ins, 0); } }
    assert.ok(aces > 100); assert.equal(asked, dev ? aces : 0); if (!dev) assert.ok(bj > 20); }
  const s = B.blank(); for (const key of ['i0-11', 'h16-10']) B.apply(s, { t: 'dec', d: '2026-01-02', key, pick: 'I', want: 'N' });
  assert.deepEqual(B.weak(s).map(x => x.key), ['h16-10']); s.set.dev = true; assert.equal(B.weak(s).length, 2);
});

test('a near miss on the count is one that barely moves the true count', () => {
  const n = B.near; assert.ok(n.rc(1, 0, 5.6) && n.rc(-2, 0, 5) && n.rc(5, 4, 1.5)); assert.ok(!n.rc(3, 0, 5) && !n.rc(2, 0, 2) && !n.rc(1, 0, 1));
  assert.ok(n.left(5, 5.7, 0) && !n.left(4, 5.7, 0) && !n.left(1, 2, 6) && !n.left(0, 1, 0));
  const s = B.blank(); delete s.chk.close; B.apply(s, { t: 'chk', rc: false, tray: true, tc: true, close: true }); assert.deepEqual(s.chk, { n: 1, rc: 0, tray: 1, tc: 1, close: 1 });
});

test('results can be reset without losing the mistakes list', () => {
  const s = B.blank({ h17: true }), d = '2026-01-02'; B.apply(s, { t: 'dec', d, key: 's18-9', pick: 'S', want: 'H' }); B.apply(s, { t: 'chk', rc: 1 });
  for (const day of [d, '2026-01-03']) B.apply(s, { t: 'hand', d: day, net: -25, nets: [-25], tc: 1, aud: [5, 2, 0, 0] });
  const cells = JSON.stringify(s.cells), chk = JSON.stringify(s.chk); B.apply(s, { t: 'reset', only: 'money' });
  assert.equal(s.bal, 5000); assert.deepEqual([s.line, s.log, s.total, s.run, s.aud.c], [[0], [], 0, 0, 0]);
  assert.deepEqual(s.days, { [d]: { h: 0, w: 0, l: 0, p: 0, net: 0, won: 0, lost: 0, n: 1, x: 1 } });
  assert.equal(JSON.stringify(s.cells), cells); assert.equal(JSON.stringify(s.chk), chk); assert.equal(s.set.h17, true);
  B.apply(s, { t: 'hand', d, net: 25, nets: [25], tc: 1, aud: [5, 2, 0, 0] }); assert.equal(s.log.length, 1); assert.deepEqual(s.line, [0, 25]);
});

test('mistakes can be reset without losing results', () => {
  const s = B.blank(), d = '2026-01-02'; B.apply(s, { t: 'dec', d, key: 's18-9', pick: 'S', want: 'H' }); B.apply(s, { t: 'dec', d: '2026-01-05', key: 's18-9', pick: 'S', want: 'H' }); B.apply(s, { t: 'chk', rc: 1 });
  B.apply(s, { t: 'hand', d, net: -25, nets: [-25], tc: 1, aud: [5, 2, 0, 0] }); const keep = JSON.stringify([s.bal, s.line, s.log, s.total, s.aud]); B.apply(s, { t: 'reset', only: 'miss' });
  assert.equal(JSON.stringify([s.bal, s.line, s.log, s.total, s.aud]), keep); assert.deepEqual(s.cells, {}); assert.equal(s.chk.n, 0); assert.deepEqual(Object.keys(s.days), [d]); assert.deepEqual([s.days[d].h, s.days[d].n, s.days[d].x], [1, 0, 0]);
});

test('bets step up with the true count, with slack for estimating', () => {
  assert.deepEqual([-5, 0, 1.9, 2, 3.4, 4, 5, 6, 9].map(tc => B.betFor(tc, 10)), [10, 10, 10, 20, 30, 40, 60, 80, 80]);
  for (const u of [5, 10, 15, 25]) { const l = B.ladder(u); assert.equal(l[0], u); l.forEach((x, i) => assert.ok(x % 5 === 0 && (!i || x > l[i - 1]))); }
  assert.ok(B.betOk(20, 1.6, 10) && B.betOk(10, 1.6, 10) && !B.betOk(10, 2.6, 10) && !B.betOk(25, 0, 10) && !B.betOk(200, 9, 10));
  assert.deepEqual([4, 2, 1.9, -0.9, -1, -3].map(B.band), ['vhi', 'hi', 'mid', 'mid', 'lo', 'vlo']);
  const s = B.blank(); B.apply(s, { t: 'hand', d: '2026-01-02', net: 25, nets: [25], tc: 2, bet: 25, right: true, bad: true, aud: [4, 0, 0, 0] }); assert.equal(s.log[0][2], 103);
  // records from the short time the app started at $2,000 move up once; all others stay as they are
  assert.equal(B.rebase({ bal: 4987.5 }).bal, 4987.5); assert.equal(B.rebase({ bal: 1720, buy: 2000 }).bal, 4720); assert.equal(B.rebase(B.rebase({ bal: 1720, buy: 2000 })).bal, 4720);
  const old = B.blank(); old.buy = 2000; old.bal = 1720; assert.equal(B.unpack(B.pack(old)).bal, 4720); assert.equal(B.unpack(B.pack(s)).bal, 5025);
});

test('expected value follows the count, the bets and the table rules', () => {
  const r = B.SETTINGS;
  assert.ok(B.edge(0, r) < 0 && B.edge(1, r) > 0 && B.edge(2, r) > .005);
  assert.equal(B.evOf(-3, r), 10 * B.edge(-3, r)); assert.equal(B.evOf(4.2, r), 40 * B.edge(4.2, r));
  assert.ok(B.edge(0, { ...r, h17: true }) < B.edge(0, r) && B.edge(0, { ...r, pay: 1.2 }) < -.015);
  assert.ok(Math.abs(B.STEP.reduce((a, [, p]) => a + p, 0) - 1) < 1e-9);
  assert.ok(B.longRun(r) * 100 > 2 && B.longRun(r) * 100 < 4.5, 'matches the 2.7 to 3.5 dollars per 100 hands found by dealing 11.6 million rounds');
});
