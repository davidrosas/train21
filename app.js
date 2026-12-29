// Train 21 interface. State: S = record (saved), G = the table, U = what's on screen.
{
const $ = q => document.querySelector(q), main = $('#main'), { val, total, ACT } = BJ;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('t21.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('t21.' + k, JSON.stringify(v)); } catch {} } };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmt = n => (n < 0 ? '\u2212' : '') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const sg = n => n > 0 ? '+' + fmt(n) : fmt(n);
const frac = n => { const w = Math.floor(n); return n % 1 ? (w || '') + '\u00bd' : '' + w; };
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '\u2013';

// ---------- saving ----------
let S = LS.get('S') || BJ.blank(), pend = LS.get('pend') || [], dev = LS.get('dev'), ref = null, ready = false, busy = false, cloud = 'wait';
S.set = { ...BJ.SETTINGS, ...S.set };
if (!dev) LS.set('dev', dev = 'd' + BJ.rand(1e9));
let seq = Math.max(S.seen[dev] || 0, 0, ...pend.map(e => e.seq));
function rec(e) { e = { ...e, dev, seq: ++seq }; BJ.apply(S, e); pend.push(e); keep(); later(); }
// Uploads are batched to save data: at most one a minute, plus one on leaving the page. This browser always has the latest.
let timer = 0;
function later(ms = 60000) { timer ||= setTimeout(() => { timer = 0; flush(); }, ms); }
function keep() { LS.set('S', S); LS.set('pend', pend); }
async function flush() {
  if (!ready || busy || !pend.length) return; busy = true;
  const upto = seq, out = JSON.parse(JSON.stringify(S)); out.rev = (S.rev || 0) + 1;
  try { await ref.set(out); S.rev = Math.max(S.rev, out.rev); pend = pend.filter(e => e.seq > upto); cloud = 'ok'; keep(); }
  catch { cloud = 'err'; }
  busy = false; if (pend.length) later();
}
async function connect() {
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), id = db && user && await user.id();
    if (!id) throw 0;
    ref = db.doc(`data/users/${id}/trainer`);
    ref.onSnapshot(sn => {
      if (sn.metadata?.fromCache) return;
      const r = sn.exists ? JSON.parse(JSON.stringify(sn.data())) : null;
      // Newer copy elsewhere: take it, then replay whatever it has not seen from this device.
      if (r && r.rev > S.rev) { const had = r.seen?.[dev] || 0; r.set = { ...BJ.SETTINGS, ...r.set }; S = r; pend = pend.filter(e => e.seq > had); pend.forEach(e => BJ.apply(S, e)); seq = Math.max(seq, had); keep(); draw(); }
      if (!ready) { ready = true; cloud = 'ok'; if (U.tab === 'rules') draw(); }
      flush();
    }, () => { cloud = 'err'; });
  } catch { cloud = 'local'; if (U.tab === 'rules') draw(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// ---------- screen state ----------
let G = LS.get('G'), U = { tab: 'play', bet: 25, chips: [], show: false, sheet: null, quiz: null, since: 0, judged: false, note: '', scope: 'today', sel: null, dr: 'hands', ...LS.get('U') };
let shown = new Set(), D = null, T = null, C = { st: 'idle', n: 20, ms: 700, by: 1 }, toastT;
if (!G || !G.shoe) G = BJ.table(S.set);
const snap = () => { LS.set('G', G); const { tab, bet, chips, show, since, judged, quiz, scope, dr } = U; LS.set('U', { tab, bet, chips, show, since, judged, quiz, scope, dr }); };
function toast(t, ms = 2600) { $('#toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => $('#toast').textContent = '', ms); }

// ---------- cards ----------
const SUIT = ['M50 5C40 25 10 42 10 64a20 20 0 0 0 34 14c0 8-4 14-10 17h32c-6-3-10-9-10-17a20 20 0 0 0 34-14C90 42 60 25 50 5Z',
  'M50 93C30 72 8 56 8 33A21 21 0 0 1 50 25 21 21 0 0 1 92 33C92 56 70 72 50 93Z',
  'M50 5a20 20 0 0 1 17 31 20 20 0 1 1-11 37c0 10 4 17 10 22H34c6-5 10-12 10-22a20 20 0 1 1-11-37A20 20 0 0 1 50 5Z', 'M50 4 86 50 50 96 14 50Z'];
const NM = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], SN = ['spades', 'hearts', 'clubs', 'diamonds'], RN = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };
const L = 33, M = 50, Rr = 67, PIP = { 2: [[M, 26], [M, 114]], 3: [[M, 26], [M, 70], [M, 114]], 4: [[L, 26], [Rr, 26], [L, 114], [Rr, 114]] };
PIP[5] = [...PIP[4], [M, 70]]; PIP[6] = [...PIP[4], [L, 70], [Rr, 70]]; PIP[7] = [...PIP[6], [M, 48]]; PIP[8] = [...PIP[7], [M, 92]];
const four = [26, 55, 85, 114].flatMap(y => [[L, y], [Rr, y]]); PIP[9] = [...four, [M, 70]]; PIP[10] = [...four, [M, 40], [M, 100]];
const pip = (s, x, y, z, turn) => `<path d="${SUIT[s]}" transform="translate(${x} ${y})${turn ? ' rotate(180)' : ''} scale(${z / 100}) translate(-50 -50)"/>`;
function card(c, id = '', delay = 0) {
  if (c === null) return `<div class="card back ${id && !shown.has(id) ? 'in' : ''}" style="animation-delay:${delay}ms" role="img" aria-label="Face-down card"></div>`;
  const r = c % 13, s = c / 13 | 0, n = NM[r], face = r > 9;
  const corner = `<text x="12.5" y="21" text-anchor="middle" font-size="${n === '10' ? 19 : 23}" font-weight="700" letter-spacing="${n === '10' ? -2 : 0}">${n}</text>` + pip(s, 12.5, 33, 15);
  const body = face ? `<rect x="25" y="13" width="50" height="114" rx="4" fill="${s % 2 ? '#f7dcd2' : '#d8e2ea'}" stroke="currentColor" stroke-width="1.5"/><path d="M33 48V30l9 8 8-13 8 13 9-8v18Z"/><text x="50" y="93" text-anchor="middle" font-size="46" font-weight="700" font-family="Georgia,serif">${n}</text>` + pip(s, 50, 111, 19)
    : r === 0 ? pip(s, 50, 70, 46) : PIP[r + 1].map(([x, y]) => pip(s, x, y, 21, y > 70)).join('');
  return `<div class="card ${s % 2 ? 'r' : ''} ${id && !shown.has(id) ? 'in' : ''}" style="animation-delay:${delay}ms" role="img" aria-label="${RN[n] || n} of ${SN[s]}"><svg viewBox="0 0 100 140" fill="currentColor">${corner}<g transform="rotate(180 50 70)">${corner}</g>${body}</svg></div>`;
}
function tray(cards, decks, mode) {
  let m = ''; if (mode !== 'bare') for (let d = .5; d < decks; d += .5) m += `<i class="mark ${d % 1 ? '' : 'w'}" style="bottom:${d / decks * 100}%">${mode === 'num' && d % 1 === 0 ? `<b style="font-style:normal">${d}</b>` : ''}</i>`;
  return `<div class="tray" role="img" aria-label="Discard tray"><div class="stack" style="height:${cards / (decks * 52) * 100}%;${cards ? '' : 'display:none'}"></div>${m}</div>`;
}

// ---------- play ----------
const tcNow = () => S.set.dev && G.r.dev ? BJ.count(G).tc : null;
const best = () => G.phase === 'ins' ? { act: G.r.dev && BJ.count(G).tc >= 3 ? 'I' : 'N', key: 'i0-11' } : BJ.ideal(G.hands[G.cur].c, val(G.dealer[0]), BJ.legal(G), G.r, tcNow());
const DID = { H: 'hit', S: 'stood', D: 'doubled', P: 'split', R: 'surrendered', I: 'took insurance', N: 'skipped insurance', '?': 'asked for the answer' };
function viewPlay() {
  const phase = G.phase, q = U.quiz, done = phase === 'done', live = phase === 'play' || phase === 'ins', set = S.set;
  let delay = 0; const ids = [], one = (c, id) => { ids.push(id); const h = card(c, id, shown.has(id) ? 0 : delay); if (!shown.has(id)) delay += 170; return h; };
  const hv = G.hands.map(() => []); let dv = [];
  const first = G.hands.length === 1 && !shown.size; // opening deal goes round the table
  const dc = i => dv[i] = one(G.hole && i === 1 ? null : G.dealer[i], `d${i}${i === 1 ? G.hole : ''}`), pc = (h, i) => hv[h][i] = one(G.hands[h].c[i], `${G.hands[h].c[i]}-${h}-${i}`);
  if (first) { pc(0, 0); dc(0); pc(0, 1); dc(1); }
  G.hands.forEach((h, j) => h.c.forEach((_, i) => hv[j][i] ?? pc(j, i))); G.dealer.forEach((_, i) => dv[i] ?? dc(i));
  shown = new Set(ids);
  const tot = c => { const t = total(c); return (t.soft && t.t < 21 ? 'soft ' : '') + t.t; }, showT = set.totals || done;
  const hands = G.hands.map((h, j) => { const t = total(h.c).t;
    const lab = done && G.hands.length > 1 ? `${tot(h.c)}, ${h.net > 0 ? 'won' : h.net < 0 ? 'lost' : 'push'} ${h.net ? fmt(Math.abs(h.net)) : ''}` : showT ? tot(h.c) : t > 21 ? 'Bust' : '';
    if (G.hands.length === 1) return `<div class="hand"><div class="cards ${h.c.length > 5 ? 'many' : ''}">${hv[j].join('')}</div></div>`;
    return `<div class="hand ${phase === 'play' && G.hands.length > 1 && j === G.cur ? 'on' : ''}"><div class="cards ${h.c.length > 5 ? 'many' : ''}">${hv[j].join('')}</div><span>${lab}${h.dbl ? (lab ? ', ' : '') + 'doubled' : ''}</span></div>`; }).join('');
  const h0 = G.hands[0], res = done && (() => { const dt = total(G.dealer).t, w = G.net > 0 ? `You win ${fmt(G.net)}` : G.net < 0 ? `You lose ${fmt(-G.net)}` : 'Push';
    const why = h0.bj ? 'Blackjack' : G.dealer.length === 2 && dt === 21 ? 'Dealer has blackjack' : h0.surr ? 'Surrendered' : G.hands.every(h => total(h.c).t > 21) ? 'Bust' : dt > 21 ? 'Dealer busts with ' + dt : 'Dealer has ' + dt;
    return `<div class="res" style="animation-delay:${delay}ms">${w}<small>${why}</small></div>`; })();
  const lone = G.hands.length === 1 ? h0 : null, youT = lone ? (showT ? tot(lone.c) : '') + (lone.dbl ? ' <small>doubled</small>' : '') : '', dealT = done || (set.totals && G.dealer.length) ? tot(G.hole ? [G.dealer[0]] : G.dealer) : '';
  const felt = `<svg viewBox="0 0 320 58" role="img" aria-label="Table rules"><path id="ar" d="M10 14Q160 44 310 14" fill="none"/><path id="ar2" d="M30 36Q160 62 290 36" fill="none"/><text text-anchor="middle"><textPath href="#ar" startOffset="50%">Blackjack pays ${set.pay === 1.5 ? '3 to 2' : '6 to 5'}</textPath></text><text text-anchor="middle" style="font-size:12px"><textPath href="#ar2" startOffset="50%">Dealer ${set.h17 ? 'hits soft 17' : 'stands on all 17s'}</textPath></text></svg>`;
  const k = BJ.count(G), mode = q && set.tray === 'num' && !q.done ? 'lines' : set.tray;
  let bar;
  if (q) bar = quizBar(q);
  else if (phase === 'ins') bar = `<div class="acts"><button class="go" data-a="act" data-v="N">No insurance</button><button class="go" data-a="act" data-v="I">Insurance</button></div>`;
  else if (phase === 'play') { const l = BJ.legal(G); bar = `<div class="acts">${['H', 'S', 'D', 'P', ...(set.ls ? ['R'] : [])].map(a => `<button class="go" data-a="act" data-v="${a}" ${l[a] ? '' : 'disabled'}>${a === 'R' ? 'Give up' : ACT[a]}</button>`).join('')}</div>`; }
  else bar = `<button class="go" data-a="deal">${S.bal < U.bet ? 'Add 5,000 chips and deal ' : 'Deal '}${U.bet}</button><div class="row">${[[5, '#b3222a'], [10, '#2f6f8c'], [25, '#1d7a4a'], [50, '#b07a12'], [100, '#26292c']].map(([v, c]) => `<button class="chip" style="--c:${c}" data-a="chip" data-v="${v}" aria-label="Add ${v} to bet">${v}</button>`).join('')}<button class="alt" data-a="clear">Clear</button></div>`;
  if (live && !q) bar += `<div class="row"><button class="alt" data-a="hint">Hint</button><small>Bet ${fmt(G.hands.reduce((a, h) => a + h.bet, 0))}</small></div>`;
  const peek = U.show && !q ? `<div class="count"><span><b>${sg(k.rc)}</b> running</span><span><b>${frac(k.left)}</b> decks left</span><span><b>${sg(Math.round(k.tc * 10) / 10)}</b> true</span></div>` : '';
  main.innerHTML = `<div class="table"><aside class="traybox ${q ? 'q' : ''}">${tray(G.tray, G.decks, mode)}<div class="read">${mode === 'num' ? `<b>${frac(k.tray)}</b>${k.tray === 1 ? 'deck' : 'decks'} out` : 'Discards'}</div><button class="alt" data-a="quiz">Quiz me</button><button class="alt" data-a="count" aria-pressed="${U.show}">Count</button></aside>
  <section class="felt"><div class="play"><div class="seat"><div class="side">Dealer<b>${dealT}</b></div><div class="cards" id="dc">${dv.join('')}</div></div>
  <div class="arc"><div>${res || (peek ? '' : felt)}${peek}</div></div><div class="seat">${G.hands.length > 1 ? '' : `<div class="side">You<b>${youT}</b></div>`}<div class="hands ${G.hands.length > 1 ? 'multi' : ''}" id="pc">${hands}</div></div></div><div class="bar">${bar}</div></section></div>` + sheet();
}
// Make the cards as large as the felt allows, whatever the screen, the number of hands or the bar below.
function fit() {
  const p = $('.play'); if (!p) return;
  const W = p.clientWidth - 12, half = (p.clientHeight - 12 - p.querySelector('.arc').offsetHeight - 8) / 2;
  const wide = n => 1 + (n > 5 ? .24 : .28) * (Math.max(n, 3) - 1), size = (n, w, h) => Math.max(38, Math.min(w / wide(n), h / 1.4, 240));
  const d = $('#dc'), hs = [...$('#pc').querySelectorAll('.cards')], most = Math.max(0, ...hs.map(h => h.children.length)), n = hs.length;
  let cw = size(Math.max(d.children.length, n < 2 ? most : 0), W - 94, half);
  d.style.setProperty('--cw', cw + 'px');
  if (n > 1) { let cols = n; cw = 0; for (const c of new Set([n, Math.ceil(n / 2)])) { const r = Math.ceil(n / c), x = size(most, (W - 8 * (c - 1)) / c - 10, (half - 4 * (r - 1)) / r - 24); if (x > cw) { cw = x; cols = c; } }
    $('#pc').style.gridTemplateColumns = `repeat(${cols},auto)`; }
  $('#pc').style.setProperty('--cw', cw + 'px');
}
function sheet() {
  const s = U.sheet; if (!s) return '';
  const what = s.key[0] === 'i' ? 'the insurance bet' : BJ.name(s.key).replace(/^(Hard|Pair|Soft)/, m => m.toLowerCase());
  const title = s.pick === '?' ? `${ACT[s.want]}` : s.why ? `The play is ${ACT[s.want].toLowerCase()}` : `${ACT[s.pick]}? Not the right play`;
  return `<div class="sheet" role="dialog" aria-modal="true" aria-label="${title}"><div><h2>${title}</h2><p>${s.why ? BJ.rule(s.key, G.r) : `That's a mistake on ${what}. It's saved to your record.`}</p><div class="row">${s.why ? '' : '<button class="alt" data-a="why">Show me</button>'}${s.pick !== '?' ? `<button class="alt" data-a="force">${ACT[s.pick]} anyway</button>` : ''}<button class="pri" data-a="back" id="back">Go back</button></div></div></div>`;
}
function judge(pick) { // first answer on each decision is the one that counts
  const b = best(); if (!U.judged) { rec({ t: 'dec', d: today(), key: b.key, pick, want: b.act }); U.judged = true; } return b;
}
function play(a) {
  if (a === 'I' || a === 'N') BJ.insure(G, a === 'I'); else BJ.act(G, a);
  U.judged = false; U.sheet = null; if (G.phase === 'done') settle();
}
function choose(a) {
  if (G.phase === 'ins' ? !'IN'.includes(a) : G.phase !== 'play' || !BJ.legal(G)[a]) return;
  const b = judge(a);
  if (b.act !== a) { if (S.set.warn === 'before') { U.sheet = { ...b, want: b.act, pick: a }; return; } toast(`${ACT[b.act]} was the play. ${BJ.rule(b.key, G.r)}`, 6000); }
  play(a);
}
function settle() {
  const cs = G.shoe.slice(G.tray, G.pos);
  rec({ t: 'hand', d: today(), net: G.net, nets: G.hands.map(h => h.net), aud: [cs.length, cs.filter(c => val(c) === 10).length, cs.filter(c => val(c) === 11).length, G.hands[0].bj ? 1 : 0] }); U.since++;
}
// Grade what is in view: every face-up card so far, and the tray as drawn. Asked for mid-hand, the hand waits.
function ask(mine) { U.since = 0; U.quiz = { rc: 0, tray: 0, tc: 0, mine, k: { ...BJ.count(G), exact: G.decks - G.tray / 52 } }; }
function endQuiz() { const m = U.quiz.mine; U.quiz = null; if (!m) deal(true); }
function deal(checked) {
  if (U.bet < 5) return toast('Add chips to bet first.');
  if (!checked) {
    // Ask before the sweep, which may reshuffle. The finished round stays in view.
    if (S.set.every && U.since >= S.set.every && G.hands.length) return ask(false);
  }
  const fresh = BJ.sweep(G, S.set); if (fresh) { U.since = 0; toast('New shoe. The count is back to 0.'); }
  if (S.bal < U.bet) rec({ t: 'chips', v: 5000 });
  shown = new Set(); U.judged = false; BJ.deal(G, U.bet); if (G.phase === 'done') settle();
}
const STEPS = { rc: [5, 1], tray: [1, .5], tc: [5, 1] };
const stepper = (k, label, v, f) => { const [b, s] = STEPS[k]; const bt = (d, t) => `<button data-a="step" data-k="${k}" data-v="${d}" aria-label="${label} ${t}">${t}</button>`;
  const t = x => x === .5 ? '\u00bd' : x; return `<div class="step"><span>${label}</span>${bt(-b, '\u2212' + t(b))}${bt(-s, '\u2212' + t(s))}<output>${f(v)}</output>${bt(s, '+' + t(s))}${bt(b, '+' + t(b))}</div>`; };
function quizBar(q) {
  const k = q.k;
  if (!q.done) return `<div class="ask"><b>Count check</b>${stepper('rc', 'Running count', q.rc, sg)}${stepper('tray', 'Decks in tray', q.tray, frac)}${stepper('tc', 'True count', q.tc, sg)}<div class="acts"><button class="alt" data-a="qskip">Skip</button><button class="go" data-a="qgo">Check</button></div></div>`;
  const ln = (n, ok, you, is) => `<div class="step"><span>${n}</span><i>${ok ? `<span class="good">\u2713 ${is}</span>` : `<span class="bad">\u2717 You said ${you}. It's ${is}</span>`}</i></div>`;
  return `<div class="ask">${ln('Running count', q.ok.rc, sg(q.rc), sg(k.rc))}${ln('Decks in tray', q.ok.tray, frac(q.tray), frac(k.tray))}${ln('True count', q.ok.tc, sg(q.tc), sg(Math.round(k.tc * 10) / 10))}<small>${sg(k.rc)} \u00f7 ${frac(k.left)} decks left = ${sg(Math.round(k.tc * 10) / 10)}</small><button class="go" data-a="qnext">${q.mine ? (G.phase === 'done' ? 'Done' : 'Back to the hand') : 'Deal'}</button></div>`;
}

// ---------- drills ----------
const seg = (a, opts, cur) => opts.map(([v, t]) => `<button class="alt" data-a="${a}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('');
function nextHand() { const c = BJ.pickCell(S, U.weak, D?.key); const keep = { run: D?.run || 0, n: D?.n || 0 };
  if (!c) { D = { none: true, ...keep }; return; }
  D = { cards: BJ.cardsFor(c), up: BJ.ofVal(c[2]), key: c[0] + c[1] + '-' + c[2], ...keep }; }
const dLegal = () => ({ H: 1, S: 1, D: 1, P: val(D.cards[0]) === val(D.cards[1]), R: S.set.ls });
function answerHand(a) {
  if (!D?.cards || D.fb || !dLegal()[a]) return; const b = BJ.ideal(D.cards, val(D.up), dLegal(), S.set), ok = a === b.act;
  rec({ t: 'dec', d: today(), key: b.key, pick: a, want: b.act }); D.n++;
  if (ok) { D.run++; nextHand(); toast('Right: ' + ACT[a].toLowerCase(), 900); } else { D.run = 0; D.fb = { ...b, pick: a }; }
}
function viewDrill() {
  let mid, bar, felt = '';
  if (U.dr === 'hands') {
    if (!D || (D.none && !U.weak)) nextHand();
    if (D.none) { mid = `<h2>Nothing left to fix</h2><p>Every hand you've missed has had 8 right answers in a row, or you haven't missed one yet.</p>`; bar = `<button class="go" data-a="allhands">Drill the whole chart</button>`; }
    else { const l = dLegal();
      felt = `<div class="play"><div class="seat"><div class="side">Dealer</div><div class="cards" id="dc">${card(D.up)}</div></div><div class="arc">${D.fb ? `<div role="status"><h2>${ACT[D.fb.act]}, not ${ACT[D.fb.pick].toLowerCase()}</h2><p style="margin:0">${BJ.rule(D.fb.key, S.set)}</p></div>` : `<small>${D.run} right in a row</small>`}</div><div class="seat"><div class="side">You</div><div class="hands" id="pc"><div class="cards">${D.cards.map(c => card(c)).join('')}</div></div></div></div>`;
      bar = D.fb ? '<button class="go" data-a="dnext">Next hand</button>' : `<div class="acts">${['H', 'S', 'D', 'P', ...(S.set.ls ? ['R'] : [])].map(a => `<button class="go" data-a="dans" data-v="${a}" ${l[a] ? '' : 'disabled'}>${a === 'R' ? 'Give up' : ACT[a]}</button>`).join('')}</div>`; }
    bar += `<div class="row">${seg('weak', [['0', 'Whole chart'], ['1', 'Only my mistakes']], U.weak ? '1' : '0')}</div>`;
  } else if (U.dr === 'tray') {
    const N = S.set.decks; if (!T || T.decks !== N) T = { decks: N, c: 13 + BJ.rand(N * 52 - 38) };
    const is = Math.min(Math.max(BJ.half(T.c), .5), N - .5), pr = S.drill;
    mid = tray(T.c, N, T.got || U.lines ? 'num' : 'bare') + (T.got ? `<h2 role="status">${T.got === is ? 'Right' : `You said ${frac(T.got)}`}: ${frac(is)} ${is <= 1 ? 'deck' : 'decks'} out, ${frac(N - is)} left</h2>` : `<h2>How many decks are in the tray?</h2><small>${N}-deck shoe${pr.trayN ? `. ${pct(pr.trayOk, pr.trayN)} right so far` : ''}</small>`);
    let b = ''; for (let d = .5; d < N; d += .5) b += `<button class="alt" style="padding:0" data-a="tans" data-v="${d}">${frac(d)}</button>`;
    bar = T.got ? '<button class="go" data-a="tnext">Next tray</button>' : `<div class="pick">${b}</div><div class="row"><button class="alt" data-a="lines" aria-pressed="${!!U.lines}">Show half-deck lines</button></div>`;
  } else {
    if (C.st === 'run') { mid = `<div class="cards" style="gap:12px">${C.cards.slice(C.i, C.i + C.by).map(c => card(c).replace('class="card', 'style="margin:0" class="card')).join('')}</div>`; bar = '<button class="alt" data-a="cstop">Stop</button>'; }
    else if (C.st === 'ask') { mid = `<h2>What's the running count?</h2><small>${C.n} cards</small>`; bar = `<div class="ask">${stepper('rc', 'Count', C.v, sg)}<button class="go" data-a="cans">Check</button></div>`; }
    else { const pr = S.drill; mid = C.st === 'res' ? `<h2 role="status">${C.v === C.is ? `Right: ${sg(C.is)}` : `You said ${sg(C.v)}. It was ${sg(C.is)}`}</h2>` : `<h2>Keep the running count</h2><p>2 to 6 are +1, 7 to 9 are 0, tens and aces are \u22121.</p>`;
      if (pr.cntN) mid += `<small>${pct(pr.cntOk, pr.cntN)} right over ${pr.cntN} ${pr.cntN === 1 ? 'run' : 'runs'}</small>`;
      bar = `<div class="row">${seg('cn', [['10', '10 cards'], ['20', '20'], ['40', '40']], '' + C.n)}</div><div class="row">${seg('cms', [['1100', 'Slow'], ['700', 'Medium'], ['400', 'Fast']], '' + C.ms)}${seg('cby', [['1', 'Singles'], ['2', 'Pairs']], '' + C.by)}</div><button class="go" data-a="cgo">Start</button>`; }
  }
  main.innerHTML = `<div class="drill"><div class="dtop">${seg('dr', [['hands', 'Hands'], ['tray', 'Discard tray'], ['count', 'Count']], U.dr)}</div>${felt || `<div class="dmid">${mid}</div>`}<div class="bar">${bar}</div></div>`;
}
function tick() { C.i += C.by; if (C.i >= C.n) { C.st = 'ask'; C.v = 0; } else C.t = setTimeout(tick, C.ms); if (U.tab === 'drill' && U.dr === 'count') draw(); }

// ---------- record ----------
const heat = c => { const m = BJ.misses(c); return m ? `background:color-mix(in srgb,var(--hot) ${Math.round(35 + 65 * Math.min(1, m / Math.min(c.re.length, 4)))}%,var(--deep))` : ''; };
const picks = c => Object.entries(c.picks).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${DID[p]}${n > 1 ? ` ${n} times` : ''}`).join(', ');
function viewRecord() {
  const w = BJ.weak(S), days = Object.entries(S.days), all = {}; for (const [d, x] of days) if (U.scope === 'all' || d === today()) for (const k in x) all[k] = (all[k] || 0) + x[k];
  const life = days.reduce((a, [, x]) => [a[0] + x.n, a[1] + x.x], [0, 0]), k = S.chk, a = S.aud, dk = S.set.decks;
  const map = (kd, title) => `<div><h2>${title}</h2><div class="map"><span class="rn">Dealer</span>${BJ.UPS.map(u => `<span>${u === 11 ? 'A' : u}</span>`).join('')}${BJ.ROWS[kd].map(r => `<span class="rn">${BJ.rowName(kd, r)}</span>` + BJ.UPS.map(u => { const key = `${kd}${r}-${u}`, c = S.cells[key], cd = BJ.code(kd, r, u, S.set); return `<button data-a="cell" data-v="${key}" aria-pressed="${U.sel === key}" class="${c ? '' : 'no'}" style="${c ? heat(c) : ''}" aria-label="${BJ.name(key)}: ${cd}${c ? `, missed ${c.x} of ${c.n}` : ''}">${cd}</button>`; }).join('')).join('')}</div>${U.sel && U.sel[0] === kd ? cellInfo() : ''}</div>`;
  const nat = 2 * (4 * dk * 16 * dk) / (52 * dk * (52 * dk - 1)), fair = [['Ten-value cards', a.t, a.c, 16 / 52], ['Aces', a.a, a.c, 4 / 52], ['Your blackjacks', a.bj, a.r, nat]];
  main.innerHTML = `<div class="page"><section><h2>${w.length ? 'Memorize these' : life[0] ? 'Nothing to fix right now' : 'Your mistakes will collect here'}</h2>
  <p class="dim">${w.length ? 'Worst first. A hand drops off after 8 right answers in a row.' : life[0] ? 'Hands you miss show up here, worst first.' : 'Play or drill some hands. Each wrong first answer is saved with the hand, the dealer\u2019s card and what you chose.'}</p>
  ${w.length ? `<ul class="miss">${w.slice(0, U.more ? 99 : 6).map(c => `<li><b>${BJ.name(c.key)}</b><span class="pl">${ACT[c.want]}</span><p>You ${picks(c)}. Missed ${c.x} of ${c.n}. ${BJ.rule(c.key, S.set)}</p></li>`).join('')}</ul><div class="row" style="justify-content:flex-start"><button class="go" data-a="fix">Drill my mistakes</button>${w.length > 6 ? `<button class="alt" data-a="more">${U.more ? 'Show fewer' : `Show all ${w.length}`}</button>` : ''}</div>` : ''}</section>
  <section class="stats" aria-label="Accuracy"><div><b>${pct(life[0] - life[1], life[0])}</b><small>right first time, ${fmt(life[0])} decisions</small></div><div><b>${pct(k.rc, k.n)}</b><small>running count, ${k.n} checks</small></div><div><b>${pct(k.tray, k.n)}</b><small>decks in tray</small></div><div><b>${pct(k.tc, k.n)}</b><small>true count</small></div></section>
  <section class="maps"><p class="dim">The full chart for your rules. Redder means more misses in your last 8 tries. Greyed letters haven\u2019t come up yet. H hit, S stand, P split, Dh double or hit, Ds double or stand${S.set.ls ? ', R surrender first' : ''}. Tap a square for details.</p>${map('h', 'Hard hands')}${map('s', 'Soft hands')}${map('p', 'Pairs')}</section>
  <section><h2>Results</h2><div class="row" style="justify-content:flex-start">${seg('scope', [['today', 'Today'], ['all', 'All time']], U.scope)}</div>
  <div class="stats"><div><b>${sg(all.net || 0)}</b><small>chips</small></div><div><b>${fmt(all.h || 0)}</b><small>hands</small></div><div><b>${fmt(all.won || 0)}</b><small>won</small></div><div><b>${fmt(all.lost || 0)}</b><small>lost</small></div></div>
  ${all.h ? `<div class="wl" aria-hidden="true"><i style="flex:${all.w || 0};background:var(--card)"></i><i style="flex:${all.p || 0};background:#6f94a7"></i><i style="flex:${all.l || 0};background:var(--red)"></i></div><small>Won ${all.w || 0} (${pct(all.w, all.h)}), pushed ${all.p || 0} (${pct(all.p, all.h)}), lost ${all.l || 0} (${pct(all.l, all.h)})</small>` : ''}
  ${S.line.length > 2 ? '<p style="margin:18px 0 4px">Chips won or lost, all time <small id="tip"></small></p><svg id="line" role="img" aria-label="Running profit over all rounds played"></svg>' : ''}</section>
  <section><h2>Is the deal fair?</h2><p class="dim">Each shoe is ${dk} full decks, shuffled once by your device\u2019s secure random generator and dealt in order to the cut card. Here is what you\u2019ve been dealt against what the math expects.</p>
  <table><thead><tr><th>Table play only</th><th>Dealt</th><th>Expected</th><th>Verdict</th></tr></thead><tbody>${fair.map(([n, x, of, p]) => { const sd = Math.sqrt(p * (1 - p) / of), z = Math.abs(x / of - p) / sd; return `<tr><td>${n}</td><td>${of ? (x / of * 100).toFixed(1) + '%' : '\u2013'}</td><td>${(p * 100).toFixed(1)}%</td><td>${of * p < 10 ? 'Too few yet' : z < 2 ? 'Normal' : z < 3 ? 'Unusual' : 'Very unusual'}</td></tr>`; }).join('')}</tbody></table></section></div>`;
  line();
}
function cellInfo() { const c = S.cells[U.sel]; return `<p style="margin:12px 0 0" role="status"><b>${BJ.name(U.sel)}.</b> ${BJ.rule(U.sel, S.set)} ${c ? (c.x ? `Missed ${c.x} of ${c.n}: you ${picks(c)}.` : `Right all ${c.n} times.`) : 'Not seen yet.'}</p>`; }
function line() {
  const s = $('#line'); if (!s) return; const W = s.clientWidth, H = 170, v = S.line, lo = Math.min(0, ...v), hi = Math.max(0, ...v), r = hi - lo || 1;
  const x = i => 4 + i / (v.length - 1) * (W - 12), y = n => 12 + (hi - n) / r * (H - 24), end = v.length - 1;
  s.innerHTML = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#4f86a3"/><polyline points="${v.map((n, i) => x(i) + ',' + y(n)).join(' ')}" fill="none" stroke="#fbf7ee" stroke-width="2" stroke-linejoin="round"/><g id="cur"><line y1="0" y2="${H}" stroke="#a9c6d5" stroke-width="1"/><circle r="5" fill="#fbf7ee" stroke="#0d4a6b" stroke-width="2"/></g>`;
  const at = i => { const [l, c] = $('#cur').children; l.setAttribute('x1', x(i)); l.setAttribute('x2', x(i)); c.setAttribute('cx', x(i)); c.setAttribute('cy', y(v[i])); $('#tip').textContent = `${sg(v[i])} after ${fmt(i * S.step)} rounds`; };
  at(end); s.onpointermove = e => at(Math.max(0, Math.min(end, Math.round((e.offsetX - 4) / (W - 12) * end)))); s.onpointerleave = () => at(end);
}

// ---------- rules ----------
function viewRules() {
  const opt = (k, title, note, opts) => `<div class="opt"><div><b>${title}</b>${note ? `<br><small>${note}</small>` : ''}</div><div class="row">${opts.map(([v, t]) => `<button class="alt" data-a="set" data-k="${k}" data-v='${JSON.stringify(v)}' aria-pressed="${S.set[k] === v}">${t}</button>`).join('')}</div></div>`;
  const yn = [[false, 'No'], [true, 'Yes']];
  main.innerHTML = `<div class="page"><section><h2>Training</h2>
  ${opt('warn', 'When you pick the wrong play', 'Either way it goes on your record.', [['before', 'Stop me first'], ['after', 'Play it, then tell me']])}
  ${opt('tray', 'Discard tray', 'Start with numbers, then take them away as your eye improves.', [['num', 'Numbers'], ['lines', 'Lines only'], ['bare', 'Bare']])}
  ${opt('every', 'Ask me the count', 'You can also press Quiz me at any point.', [[0, 'Never'], [2, 'Every 2 rounds'], [4, 'Every 4'], [8, 'Every 8']])}
  ${opt('dev', 'Count-based plays', 'Grades you on the 18 plays that change with the true count, such as standing on 16 against 10. Learn the chart first.', [[false, 'Off'], [true, 'On']])}
  ${opt('totals', 'Show hand totals', '', yn)}</section>
  <section><h2>Table</h2><p class="dim">These defaults match the chart in your current app. Changes start with the next deal, and the chart follows them.</p>
  ${opt('decks', 'Decks', '', [[4, '4'], [6, '6'], [8, '8']])}${opt('cut', 'Decks left behind the cut card', '', [[1, '1'], [1.5, '1\u00bd'], [2, '2']])}
  ${opt('h17', 'Dealer on soft 17', '', [[false, 'Stands'], [true, 'Hits']])}${opt('das', 'Double after a split', '', yn)}${opt('ls', 'Late surrender', '', yn)}${opt('pay', 'Blackjack pays', '', [[1.5, '3 to 2'], [1.2, '6 to 5']])}</section>
  <section><h2>Your record</h2><p>${{ ok: 'Saved to your Claude account, so it follows you between devices.', wait: 'Connecting to your saved record\u2026', local: 'Saved in this browser only. Sign in to Claude to carry it between devices.', err: 'Not reaching your Claude account right now. Progress is kept in this browser and will be sent later.' }[cloud]}</p>
  <div class="row" style="justify-content:flex-start">${U.sure ? '<button class="go" data-a="wipe">Erase everything</button><button class="alt" data-a="nowipe">Keep it</button>' : '<button class="alt" data-a="sure">Erase my record</button>'}<claude-share></claude-share></div></section>
  <section><h2>Keyboard</h2><p>H hit, S stand, D double, P split, R surrender, C count, Q quiz me, space or Enter to deal.</p></section></div>`;
}

// ---------- wiring ----------
function draw() {
  const f = document.activeElement?.dataset, sc = main.scrollTop, tab = main.dataset.tab;
  main.dataset.tab = U.tab; ({ play: viewPlay, drill: viewDrill, record: viewRecord, rules: viewRules })[U.tab](); fit();
  if (tab === U.tab) main.scrollTop = sc; else main.scrollTop = 0;
  document.querySelectorAll('nav button').forEach(b => b.dataset.v === U.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('#bal').textContent = fmt(S.bal);
  if (U.sheet && U.tab === 'play') $('#back').focus();
  else if (f?.a) [...document.querySelectorAll(`[data-a="${f.a}"]`)].find(b => b.dataset.v === f.v && b.dataset.k === f.k)?.focus({ preventScroll: true });
  snap();
}
const ON = {
  tab: v => { U.tab = v; U.sure = false; if (C.st === 'run') { clearTimeout(C.t); C.st = 'idle'; } },
  act: choose, deal: () => deal(false), chip: v => { U.bet += +v; }, clear: () => { U.bet = 0; }, count: () => { U.show = !U.show; },
  hint: () => { const b = judge('?'); U.sheet = { ...b, want: b.act, pick: '?', why: true }; },
  why: () => { U.sheet.why = true; }, back: () => { U.sheet = null; }, force: () => play(U.sheet.pick),
  step: (v, k) => { const o = U.tab === 'play' ? U.quiz : C, f = U.tab === 'play' ? k : 'v'; o[f] += +v; if (k === 'tray') o[f] = Math.min(Math.max(o[f], 0), G.decks); },
  qgo: () => { const q = U.quiz, k = q.k; q.ok = { rc: q.rc === k.rc, tray: Math.abs(q.tray - (G.decks - k.exact)) <= .3, tc: BJ.tcOk(q.tc, k.rc, k.left, k.exact) }; q.done = true; rec({ t: 'chk', ...q.ok }); },
  qskip: endQuiz, qnext: endQuiz, quiz: () => { if (!G.pos) toast('Deal a hand first, then I can quiz you.'); else ask(true); },
  dr: v => { clearTimeout(C.t); if (C.st === 'run') C.st = 'idle'; U.dr = v; }, weak: v => { U.weak = v === '1'; nextHand(); }, allhands: () => { U.weak = false; nextHand(); }, dans: answerHand, dnext: nextHand,
  lines: () => { U.lines = !U.lines; }, tans: v => { T.got = +v; rec({ t: 'drill', k: 'tray', ok: Math.abs(+v - T.c / 52) <= .3 || +v === Math.min(Math.max(BJ.half(T.c), .5), T.decks - .5) }); }, tnext: () => { T = null; },
  cn: v => { C.n = +v; }, cms: v => { C.ms = +v; }, cby: v => { C.by = +v; }, cstop: () => { clearTimeout(C.t); C.st = 'idle'; },
  cgo: () => { C.cards = BJ.newShoe(1).slice(0, C.n); C.is = C.cards.reduce((a, c) => a + BJ.hilo(c), 0); C.i = 0; C.st = 'run'; C.t = setTimeout(tick, C.ms + 300); },
  cans: () => { C.st = 'res'; rec({ t: 'drill', k: 'cnt', ok: C.v === C.is }); },
  cell: v => { U.sel = U.sel === v ? null : v; }, more: () => { U.more = !U.more; }, scope: v => { U.scope = v; }, fix: () => { U.tab = 'drill'; U.dr = 'hands'; U.weak = true; nextHand(); },
  set: (v, k) => { rec({ t: 'set', k, v: JSON.parse(v) }); D = null; T = null; }, sure: () => { U.sure = true; }, nowipe: () => { U.sure = false; }, wipe: () => { U.sure = false; rec({ t: 'reset' }); D = null; toast('Record erased.'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; ON[b.dataset.a](b.dataset.v, b.dataset.k); draw(); });
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; const k = e.key.toUpperCase();
  if (U.tab === 'play') {
    if (U.sheet) { if (e.key === 'Escape') { ON.back(); draw(); } return; }
    if (U.quiz) return;
    if (k === 'Q') { ON.quiz(); draw(); return; }
    if ('HSDPR'.includes(k) && G.phase === 'play') { choose(k); draw(); } else if (k === 'C') { ON.count(); draw(); }
    else if ((e.key === ' ' || e.key === 'Enter') && (document.activeElement === document.body || document.activeElement.dataset.a === 'act') && !U.quiz && (G.phase === 'bet' || G.phase === 'done')) { e.preventDefault(); deal(false); draw(); }
  } else if (U.tab === 'drill' && U.dr === 'hands') {
    if ('HSDPR'.includes(k) && !D?.fb) { answerHand(k); draw(); } else if ((e.key === ' ' || e.key === 'Enter') && D?.fb && document.activeElement.dataset.a !== 'dnext') { e.preventDefault(); nextHand(); draw(); }
  }
});
const sized = new ResizeObserver(() => { fit(); line(); }); sized.observe(main);
function start(d) { if (d?.G && !kept) { G = d.G; Object.assign(U, d.U); } G.hands.forEach((h, j) => h.c.forEach((c, i) => shown.add(`${c}-${j}-${i}`))); G.dealer.forEach((_, i) => shown.add(`d${i}${i === 1 ? G.hole : ''}`)); draw(); }
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ G, U }));
const kept = LS.get('G');
start(hot?.data); // draw now, wait for nothing
if (hot?.ready && !kept) hot.ready(d => { if (d?.G) { G = d.G; Object.assign(U, d.U); shown = new Set(); draw(); } });
if (window.claude?.use) connect(); else cloud = 'local';
}
