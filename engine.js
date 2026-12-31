// Train 21 engine: fair shoe, round logic, strategy, record keeping. No DOM in here.
// Cards are 0..51: rank = c % 13 (0 = ace, 9..12 = ten-values), suit = c / 13 | 0.
const BJ = (() => {
  // ---------- shoe ----------
  // Unbiased integer in [0, n) from the system's cryptographic generator.
  function rand(n) {
    const lim = Math.floor(4294967296 / n) * n, b = new Uint32Array(1);
    do crypto.getRandomValues(b); while (b[0] >= lim);
    return b[0] % n;
  }
  function newShoe(decks) {
    const s = Array.from({ length: decks * 52 }, (_, i) => i % 52);
    for (let i = s.length - 1; i > 0; i--) { const j = rand(i + 1); [s[i], s[j]] = [s[j], s[i]]; }
    return s;
  }
  const val = c => { const r = c % 13; return r === 0 ? 11 : Math.min(r + 1, 10); };
  const hilo = c => { const v = val(c); return v <= 6 ? 1 : v >= 10 ? -1 : 0; };
  function total(cards) {
    let t = 0, a = 0;
    for (const c of cards) { const v = val(c); t += v; if (v === 11) a++; }
    while (t > 21 && a) { t -= 10; a--; }
    return { t, soft: a > 0 };
  }
  const half = cards => Math.round(cards / 26) / 2; // cards -> decks, nearest half

  // ---------- strategy (4 to 8 decks, dealer peeks) ----------
  // Codes: H, S, P, Dh / Ds = double else hit / stand, Rh / Rs / Rp = surrender else hit / stand / split.
  const UPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const ROWS = {
    h: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
    s: [13, 14, 15, 16, 17, 18, 19, 20],
    p: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  };
  const btw = (x, a, b) => x >= a && x <= b;
  function code(kind, row, up, r) {
    if (kind === 'p') {
      const das = r.das;
      if (row === 2 || row === 3) return btw(up, das ? 2 : 4, 7) ? 'P' : 'H';
      if (row === 4) return das && btw(up, 5, 6) ? 'P' : 'H';
      if (row === 5) return code('h', 10, up, r);
      if (row === 6) return btw(up, das ? 2 : 3, 6) ? 'P' : 'H';
      if (row === 7) return btw(up, 2, 7) ? 'P' : 'H';
      if (row === 8) return r.ls && r.h17 && up === 11 ? 'Rp' : 'P';
      if (row === 9) return up === 7 || up >= 10 ? 'S' : 'P';
      return row === 10 ? 'S' : 'P';
    }
    if (kind === 's') {
      if (row <= 12) return 'H';
      if (row <= 14) return btw(up, 5, 6) ? 'Dh' : 'H';
      if (row <= 16) return btw(up, 4, 6) ? 'Dh' : 'H';
      if (row === 17) return btw(up, 3, 6) ? 'Dh' : 'H';
      if (row === 18) return btw(up, r.h17 ? 2 : 3, 6) ? 'Ds' : up <= 8 ? 'S' : 'H';
      if (row === 19) return r.h17 && up === 6 ? 'Ds' : 'S';
      return 'S';
    }
    if (r.ls) {
      if (row === 16 && up >= 9) return 'Rh';
      if (row === 15 && (up === 10 || (r.h17 && up === 11))) return 'Rh';
      if (row === 17 && r.h17 && up === 11) return 'Rs';
    }
    if (row <= 8) return 'H';
    if (row === 9) return btw(up, 3, 6) ? 'Dh' : 'H';
    if (row === 10) return up <= 9 ? 'Dh' : 'H';
    if (row === 11) return up <= 10 || r.h17 ? 'Dh' : 'H';
    if (row === 12) return btw(up, 4, 6) ? 'S' : 'H';
    if (row <= 16) return up <= 6 ? 'S' : 'H';
    return 'S';
  }
  function resolve(c, legal) {
    if (c[0] === 'D') return legal.D ? 'D' : c[1].toUpperCase();
    if (c[0] === 'R') return legal.R ? 'R' : c[1].toUpperCase();
    return c;
  }
  // Illustrious 18, Hi-Lo true count. Each entry: [play, when(tc)].
  const DEV = r => ({
    'h16-10': ['S', t => t > 0], 'h15-10': ['S', t => t >= 4], 'h16-9': ['S', t => t >= 5],
    'p10-5': ['P', t => t >= 5], 'p10-6': ['P', t => t >= 4],
    'h10-10': ['D', t => t >= 4], 'h10-11': ['D', t => t >= (r.h17 ? 3 : 4)],
    'h11-11': ['D', t => t >= 1], 'h9-2': ['D', t => t >= 1], 'h9-7': ['D', t => t >= 3],
    'h12-3': ['S', t => t >= 2], 'h12-2': ['S', t => t >= 3],
    'h13-2': ['H', t => t < -1], 'h13-3': ['H', t => t < -2],
    'h12-4': ['H', t => t < 0], 'h12-5': ['H', t => t < -2], 'h12-6': ['H', t => t < (r.h17 ? -3 : -1)]
  });
  // What to play. tc = null ignores the count.
  function ideal(cards, up, legal, r, tc = null) {
    const { t, soft } = total(cards);
    let kind = 'h', row = Math.min(Math.max(t, 8), 18);
    if (legal.P) { kind = 'p'; row = val(cards[0]); }
    else if (soft) { kind = 's'; row = Math.min(t, 20); }
    const key = kind + row + '-' + up;
    let act = resolve(code(kind, row, up, r), legal);
    if (tc !== null && act !== 'R') {
      const d = DEV(r)[key === 'p5-' + up ? 'h10-' + up : key];
      if (d && d[1](tc) && d[0] !== act && (d[0] !== 'D' || legal.D)) return { act: d[0], key: 'x_' + key, dev: true };
    }
    return { act, key, dev: false };
  }

  // ---------- one round ----------
  const cutReached = g => g.shoe.length - g.pos <= g.cut * 52;
  function table(r) { return { shoe: newShoe(r.decks), decks: r.decks, cut: r.cut, pos: 0, tray: 0, hands: [], dealer: [], hole: false, phase: 'bet', cur: 0, ins: 0, net: 0, r }; }
  const draw = g => g.shoe[g.pos++];
  // Clear the table into the tray. Returns true when a fresh shoe was needed.
  function sweep(g, r) {
    g.tray = g.pos; g.hands = []; g.dealer = []; g.hole = false; g.phase = 'bet'; g.net = 0; g.ins = 0; g.cur = 0;
    const fresh = cutReached(g) || g.decks !== r.decks;
    if (fresh) Object.assign(g, { shoe: newShoe(r.decks), decks: r.decks, pos: 0, tray: 0, past: [], base: null });
    g.r = { ...r }; g.cut = r.cut;
    return fresh;
  }
  const isBJ = (g, h) => g.hands.length === 1 && !h.split && h.c.length === 2 && total(h.c).t === 21;
  function deal(g, bet) {
    const h = { c: [], bet }; g.hands = [h]; g.bet = bet; g.hole = true;
    h.c.push(draw(g)); g.dealer.push(draw(g)); h.c.push(draw(g)); g.dealer.push(draw(g));
    g.phase = 'play';
    // Insurance only pays at high counts, so it is offered only when count-based plays are on.
    if (val(g.dealer[0]) === 11 && g.r.dev) g.phase = 'ins'; else peek(g);
  }
  function peek(g) {
    if (total(g.dealer).t === 21 || isBJ(g, g.hands[0])) finish(g); else g.phase = 'play';
  }
  function insure(g, yes) { g.ins = yes ? g.bet / 2 : 0; peek(g); }
  function legal(g) {
    const h = g.hands[g.cur], two = h.c.length === 2;
    return { H: true, S: true,
      D: two && (g.hands.length === 1 || g.r.das),
      P: two && val(h.c[0]) === val(h.c[1]) && g.hands.length < 4,
      R: !!g.r.ls && two && g.hands.length === 1 };
  }
  function act(g, a) {
    const h = g.hands[g.cur];
    if (a === 'H') h.c.push(draw(g));
    if (a === 'S') h.done = true;
    if (a === 'D') { h.bet *= 2; h.dbl = true; h.c.push(draw(g)); h.done = true; }
    if (a === 'R') { h.surr = true; h.done = true; }
    if (a === 'P') {
      const aces = val(h.c[0]) === 11;
      g.hands.splice(g.cur + 1, 0, { c: [h.c.pop()], bet: h.bet, split: true, aces });
      h.split = true; h.aces = aces; h.c.push(draw(g));
    }
    advance(g);
  }
  function advance(g) {
    for (; g.cur < g.hands.length; g.cur++) {
      const h = g.hands[g.cur];
      if (h.c.length === 1) h.c.push(draw(g));
      if (h.aces || total(h.c).t >= 21) h.done = true; // split aces get one card
      if (!h.done) return;
    }
    finish(g);
  }
  function finish(g) {
    const live = g.hands.some(h => !h.surr && total(h.c).t <= 21 && !isBJ(g, h));
    g.hole = false; g.phase = 'done';
    if (live) for (let d = total(g.dealer); d.t < 17 || (d.t === 17 && d.soft && g.r.h17); d = total(g.dealer)) g.dealer.push(draw(g));
    const d = total(g.dealer).t, dbj = g.dealer.length === 2 && d === 21;
    g.net = g.ins ? (dbj ? 2 * g.ins : -g.ins) : 0;
    for (const h of g.hands) {
      const t = total(h.c).t, bj = isBJ(g, h);
      h.net = h.surr ? -h.bet / 2 : t > 21 ? -h.bet
        : bj ? (dbj ? 0 : h.bet * g.r.pay) : dbj || (d <= 21 && d > t) ? -h.bet : d === t ? 0 : h.bet;
      h.bj = bj; g.net += h.net;
    }
  }
  // Decks left, to the nearest full deck. Near the middle, either neighbour is a fair read.
  const full = exact => Math.max(1, Math.round(exact)), leftOk = (v, exact) => Math.abs(v - exact) <= .6;
  // A miss is close when it moves the true count by less than 1: the same slip matters more late in the shoe.
  const near = { rc: (you, is, left) => Math.abs(you - is) <= 2 && Math.abs(you - is) / left < 1,
    left: (you, exact, rc) => you > 0 && Math.abs(you - exact) <= 1.1 && Math.abs(rc / you - rc / exact) < 1,
    tc: (you, is) => Math.abs(you - is) <= 1.5 };
  // Count of every card the player can see.
  function count(g) {
    let n = 0; for (let i = 0; i < g.pos; i++) n += hilo(g.shoe[i]);
    if (g.hole) n -= hilo(g.dealer[1]);
    const exact = g.decks - g.tray / 52, left = full(exact);
    return { rc: n, tray: half(g.tray), left, exact, tc: n / left };
  }
  // A true count passes if it is a fair rounding of the running count over any of these decks left.
  function tcOk(x, rc, ...lefts) {
    return lefts.some(l => { const t = rc / l; return x === Math.round(t) || x === Math.floor(t) || x === Math.trunc(t); });
  }

  // ---------- record ----------
  const SETTINGS = { decks: 6, h17: false, das: true, ls: false, pay: 1.5, cut: 1.5, dev: false, warn: 'before', tray: 'num', every: 4, grab: 0, pace: 'normal', nag: 10, unit: 10, bets: 'before' };
  const BUYIN = 5000;
  // Bets by true count, in table minimums: Blackjack Apprenticeship's published 1 to 8 spread, 1 below +2, then +2 to +6.
  // Their page gives +2, +4, +5 and +6; the 3 at +3 is the step between.
  const ladder = unit => [1, 2, 3, 4, 6, 8].map(m => unit * m);
  const betFor = (tc, unit) => ladder(unit)[Math.max(0, Math.min(5, Math.floor(tc) - 1))];
  // What perfect play is worth, as a share of the bet: about -0.45% at a true count of 0 and +0.51% for each point, from
  // 5 to 11 million dealt rounds per rule set, moved by the usual published amounts when the table rules differ.
  const edge = (tc, r) => (-.45 + (r.h17 ? -.21 : 0) + (r.das ? 0 : -.14) + (r.ls ? .08 : 0) + (r.pay < 1.5 ? -1.38 : 0) + (r.dev ? .2 : 0) + (r.decks === 8 ? -.03 : r.decks === 4 ? .06 : 0) + .51 * Math.max(-7, Math.min(7, tc))) / 100;
  const evOf = (tc, r) => betFor(tc, r.unit) * edge(tc, r); // average result of one round at this count with the right bet
  // For each step of the bet ladder: the average count there, and its share of all rounds with 6 decks and 1 1/2 cut off.
  const STEP = [[-.72, .839], [2.45, .071], [3.45, .04], [4.45, .023], [5.45, .013], [7, .014]];
  const longRun = r => STEP.reduce((a, [tc, share]) => a + share * evOf(tc, r), 0);
  const betOk = (bet, tc, unit) => bet >= betFor(tc - .5, unit) && bet <= betFor(tc + .5, unit); // half a point of slack for estimating
  const band = tc => tc >= 4 ? 'vhi' : tc >= 2 ? 'hi' : tc <= -3 ? 'vlo' : tc <= -1 ? 'lo' : 'mid';
  // Records from when the buy-in was $5,000 keep their winnings on top of the new one.
  const rebase = s => { if (s.buy === 2000) s.bal += BUYIN - 2000; s.buy = BUYIN; return s; };
  const blank = set => ({ v: 1, rev: 0, seen: {}, set: { ...SETTINGS, ...set }, bal: BUYIN, buy: BUYIN, cells: {}, days: {},
    line: [0], step: 1, log: [], chk: { n: 0, rc: 0, tray: 0, tc: 0, close: 0 }, drill: { trayN: 0, trayOk: 0, cntN: 0, cntOk: 0 }, aud: { c: 0, t: 0, a: 0, r: 0, bj: 0 } });
  // Every change is an event, so progress made offline can be replayed on top of the saved copy.
  function apply(s, e) {
    const day = () => s.days[e.d] ||= { h: 0, w: 0, l: 0, p: 0, net: 0, won: 0, lost: 0, n: 0, x: 0 };
    if (e.t === 'dec') {
      const ok = e.pick === e.want, c = s.cells[e.key] ||= { n: 0, x: 0, re: '', picks: {} };
      c.n++; c.re = (c.re + (ok ? '1' : '0')).slice(-8); c.want = e.want;
      if (!ok) { c.x++; c.picks[e.pick] = (c.picks[e.pick] || 0) + 1; }
      const d = day(); d.n++; if (!ok) d.x++;
    } else if (e.t === 'hand') {
      const d = day();
      for (const n of e.nets) { d.h++; d[n > 0 ? 'w' : n < 0 ? 'l' : 'p']++; if (n > 0) d.won += n; else d.lost -= n; }
      d.net += e.net; s.bal += e.net; s.total = (s.total || 0) + 1;
      // Kept per round: day, true count, flags (1 wrong play, 2 right bet, plus 4 times the bet), net, then each hand's net.
      if (e.tc !== undefined) { (s.log ||= []).push([Date.parse(e.d) / 864e5, e.tc, (e.bad ? 1 : 0) + (e.right ? 2 : 0) + 4 * (e.bet || 0), e.net, ...e.nets]); if (s.log.length > 5000) s.log.shift(); }
      if (s.total % s.step === 0) s.line.push(e.net + (s.run || 0));
      s.run = (s.run || 0) + e.net;
      if (s.line.length > 240) { s.line = s.line.filter((_, i) => i % 2 === 0); s.step *= 2; }
      const a = s.aud; a.r++; a.c += e.aud[0]; a.t += e.aud[1]; a.a += e.aud[2]; a.bj += e.aud[3];
    } else if (e.t === 'chk') { s.chk.n++; for (const k of ['rc', 'tray', 'tc']) if (e[k]) s.chk[k]++; if (e.close) s.chk.close = (s.chk.close || 0) + 1; }
    else if (e.t === 'drill') { s.drill[e.k + 'N']++; if (e.ok) s.drill[e.k + 'Ok']++; }
    else if (e.t === 'set') s.set[e.k] = e.v;
    else if (e.t === 'chips') s.bal += e.v;
    else if (e.t === 'reset' && e.only === 'money') { // results start over; mistakes, accuracy, count checks and settings stay
      const n = blank(); for (const k of ['bal', 'buy', 'line', 'step', 'log', 'aud']) s[k] = n[k]; s.total = s.run = 0;
      for (const [d, x] of Object.entries(s.days)) if (x.n) s.days[d] = { h: 0, w: 0, l: 0, p: 0, net: 0, won: 0, lost: 0, n: x.n, x: x.x }; else delete s.days[d];
    } else if (e.t === 'reset' && e.only === 'miss') { // the other half: results and bankroll stay
      const n = blank(); for (const k of ['cells', 'chk', 'drill']) s[k] = n[k];
      for (const [d, x] of Object.entries(s.days)) if (x.h) x.n = x.x = 0; else delete s.days[d];
    } else if (e.t === 'reset') { const n = blank(s.set); n.rev = s.rev; n.seen = s.seen; Object.assign(s, n, { total: 0, run: 0 }); }
    else if (e.t === 'load') Object.assign(s, e.s, { rev: s.rev, seen: s.seen });
    if (e.dev) s.seen[e.dev] = e.seq;
    return s;
  }
  // Record as a line of text, to carry between devices. Reading one keeps only values of the expected shape.
  const pack = s => 'T21:' + btoa(JSON.stringify({ ...s, seen: {}, rev: 0 }));
  function unpack(text) {
    let r; try { r = JSON.parse(atob(text.trim().replace(/^T21:/, ''))); } catch { return null; }
    if (!r || r.v !== 1 || typeof r.cells !== 'object' || typeof r.days !== 'object') return null;
    const b = blank(), num = (x, d = 0) => Number.isFinite(x) ? x : d, nums = (o, like) => Object.fromEntries(Object.keys(like).map(k => [k, num(o?.[k], like[k])]));
    const plays = 'HSDPRIN?';
    for (const [k, c] of Object.entries(r.cells)) if (/^(x_)?[hspi]\d{1,2}-\d{1,2}$/.test(k) && /^[01]{1,8}$/.test(c.re) && c.want?.length === 1 && plays.includes(c.want))
      b.cells[k] = { n: num(c.n), x: num(c.x), re: c.re, want: c.want, picks: Object.fromEntries(Object.entries(c.picks || {}).filter(([p, n]) => p.length === 1 && plays.includes(p) && Number.isFinite(n))) };
    for (const [d, x] of Object.entries(r.days)) if (/^\d{4}-\d\d-\d\d$/.test(d)) b.days[d] = nums(x, { h: 0, w: 0, l: 0, p: 0, net: 0, won: 0, lost: 0, n: 0, x: 0 });
    for (const k in SETTINGS) if (typeof r.set?.[k] === typeof SETTINGS[k] && /^[\w.]+$/.test(r.set[k])) b.set[k] = r.set[k];
    for (const k of ['chk', 'drill', 'aud']) b[k] = nums(r[k], b[k]);
    if (Array.isArray(r.line) && r.line.length && r.line.every(Number.isFinite)) b.line = r.line.slice(-240);
    if (Array.isArray(r.log)) b.log = r.log.filter(x => Array.isArray(x) && x.length > 4 && x.length < 12 && x.every(Number.isFinite)).slice(-5000);
    b.bal = num(r.bal, BUYIN); b.buy = num(r.buy); rebase(b); b.step = Math.max(1, num(r.step, 1)); b.total = num(r.total); b.run = num(r.run);
    return b;
  }
  const misses = c => (c.re.match(/0/g) || []).length;
  // Cells still being missed, worst first. A cell leaves after 8 clean answers in a row.
  const weak = s => Object.entries(s.cells).filter(([key, c]) => misses(c) && (key[0] !== 'i' || s.set.dev)).map(([key, c]) => ({ key, ...c, m: misses(c) }))
    .sort((a, b) => b.m / b.re.length * Math.sqrt(b.m) - a.m / a.re.length * Math.sqrt(a.m) || b.x - a.x);

  // ---------- hand drill ----------
  const ALL = ['h', 's', 'p'].flatMap(k => ROWS[k].flatMap(row => UPS.map(up => [k, row, up])));
  function pickCell(s, onlyWeak, last) {
    const w = ALL.map(([k, row, up]) => {
      const key = k + row + '-' + up, c = s.cells[key], m = c ? misses(c) : 0;
      if (key === last) return 0;
      if (onlyWeak) return m;
      const dull = (k === 'h' && (row <= 8 || row >= 17)) || (k === 's' && row === 20) || (k === 'p' && row === 10);
      return (dull ? 1 : c && c.n >= 4 && !m ? 3 : 6) + m * 14;
    });
    let sum = w.reduce((a, b) => a + b, 0);
    if (!sum) return onlyWeak ? null : ALL[0];
    let x = rand(sum), i = 0; while (x >= w[i]) x -= w[i++];
    return ALL[i];
  }
  const ofVal = v => (v === 11 ? 0 : v === 10 ? 9 + rand(4) : v - 1) + 13 * rand(4);
  function cardsFor([k, row]) {
    if (k === 'p') return [ofVal(row), ofVal(row)];
    if (k === 's') return rand(2) ? [ofVal(11), ofVal(row - 11)] : [ofVal(row - 11), ofVal(11)];
    const t = row === 8 ? 5 + rand(4) : row === 18 ? 18 + rand(2) : row, opts = [];
    for (let a = 2; a <= 10; a++) { const b = t - a; if (btw(b, 2, 10) && a !== b) opts.push([a, b]); }
    const o = opts[rand(opts.length)]; return o.map(ofVal);
  }

  // ---------- words ----------
  const upName = u => u === 11 ? 'ace' : '' + u;
  const ACT = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split', R: 'Surrender', I: 'Take insurance', N: 'No insurance' };
  const pn = v => v === 11 ? 'A' : v;
  const rowName = (k, row) => k === 'p' ? `${pn(row)},${pn(row)}` : k === 's' ? `A,${row - 11}` : row === 8 ? '8 or less' : row === 18 ? '18 or more' : '' + row;
  const parse = key => { const m = /^(x_)?([hspi])(\d+)-(\d+)$/.exec(key); return { dev: !!m[1], k: m[2], row: +m[3], up: +m[4] }; };
  function name(key) {
    const { k, row, up } = parse(key);
    if (k === 'i') return 'Insurance';
    return (k === 'h' ? 'Hard ' : '') + (k === 's' ? `Soft ${row} (A,${row - 11})` : k === 'p' ? 'Pair ' + rowName(k, row) : rowName(k, row)) + ' against ' + upName(up);
  }
  // One sentence for a whole chart row, built from the chart so it always fits the rules in force.
  function rule(key, r) {
    const { dev, k, row, up } = parse(key);
    if (k === 'i') return r.dev ? 'Take insurance only at a true count of +3 or more.' : 'Never take insurance.';
    if (dev) return DEVTXT(r)[(k === 'p' && row === 5 ? 'h10' : k + row) + '-' + up];
    const W = { H: 'hit', S: 'stand', P: 'split', Dh: 'double', Ds: 'double (stand if you can\u2019t)', Rh: 'surrender (or hit)', Rs: 'surrender (or stand)', Rp: 'surrender (or split)' };
    const by = new Map(); for (const u of UPS) { const c = code(k, row, u, r); by.set(c, [...(by.get(c) || []), u]); }
    const span = us => { const out = []; let a = us[0], b = a; const f = () => out.push(a === b ? upName(a) : b === a + 1 ? upName(a) + ' or ' + upName(b) : upName(a) + ' to ' + upName(b));
      for (const u of us.slice(1)) { if (u === b + 1) b = u; else { f(); a = b = u; } } f(); return out.join(' and '); };
    const g = [...by].sort((a, b) => a[1].length - b[1].length), last = g.pop(), nm = k === 'h' ? 'Hard ' + rowName(k, row) : rowName(k, row);
    if (!g.length) return `${nm}: always ${W[last[0]]}.`;
    return `${nm}: ${g.map(([c, us]) => `${W[c]} against ${span(us)}`).join(', ')}, otherwise ${W[last[0]]}.`;
  }
  const DEVTXT = r => ({ 'h16-10': 'Stand on 16 against 10 at any positive count.', 'h15-10': 'Stand on 15 against 10 at +4 or more.', 'h16-9': 'Stand on 16 against 9 at +5 or more.',
    'p10-5': 'Split tens against 5 at +5 or more.', 'p10-6': 'Split tens against 6 at +4 or more.', 'h10-10': 'Double 10 against 10 at +4 or more.',
    'h10-11': `Double 10 against an ace at +${r.h17 ? 3 : 4} or more.`, 'h11-11': 'Double 11 against an ace at +1 or more.', 'h9-2': 'Double 9 against 2 at +1 or more.',
    'h9-7': 'Double 9 against 7 at +3 or more.', 'h12-3': 'Stand on 12 against 3 at +2 or more.', 'h12-2': 'Stand on 12 against 2 at +3 or more.',
    'h13-2': 'Hit 13 against 2 below \u22121.', 'h13-3': 'Hit 13 against 3 below \u22122.', 'h12-4': 'Hit 12 against 4 at any negative count.',
    'h12-5': 'Hit 12 against 5 below \u22122.', 'h12-6': `Hit 12 against 6 below ${r.h17 ? '\u22123' : '\u22121'}.` });

  return { rand, newShoe, val, hilo, total, half, UPS, ROWS, code, resolve, ideal, table, sweep, deal, insure, legal, act, count, tcOk, full, leftOk, near, cutReached,
    SETTINGS, BUYIN, edge, evOf, STEP, longRun, ladder, betFor, betOk, band, rebase, blank, apply, pack, unpack, misses, weak, pickCell, cardsFor, ofVal, ACT, rowName, parse, name, rule, DEV };
})();
if (typeof module !== 'undefined') module.exports = BJ;
