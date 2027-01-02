// Train 21 interface. State: S = record (saved), G = the table, U = what's on screen.
{
const $ = q => document.querySelector(q), main = $('#main'), { val, total, ACT } = BJ;
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('t21.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('t21.' + k, JSON.stringify(v)); } catch {} } };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmt = n => (n < 0 ? '\u2212' : '') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const usd = n => (n < 0 ? '\u2212' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const sg = n => n > 0 ? '+' + fmt(n) : fmt(n);
const frac = n => { const w = Math.floor(n); return n % 1 ? (w || '') + '\u00bd' : '' + w; };
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '\u2013';

// ---------- saving ----------
let S = LS.get('S') || BJ.blank(), pend = LS.get('pend') || [], dev = LS.get('dev'), ref = null, ready = false, busy = false, cloud = 'wait';
S.set = { ...BJ.SETTINGS, ...S.set, ...window.T21_SET }; BJ.rebase(S);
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
      if (r && r.rev > S.rev) { const had = r.seen?.[dev] || 0; r.set = { ...BJ.SETTINGS, ...r.set }; S = BJ.rebase(r); pend = pend.filter(e => e.seq > had); pend.forEach(e => BJ.apply(S, e)); seq = Math.max(seq, had); keep(); draw(); }
      if (!ready) { ready = true; cloud = 'ok'; if (U.tab === 'rules') draw(); }
      flush();
    }, () => { cloud = 'err'; });
  } catch { cloud = 'local'; if (U.tab === 'rules') draw(); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

// ---------- screen state ----------
let G = LS.get('G'), U = { tab: 'play', bet: 10, chips: [], show: false, sheet: null, quiz: null, since: 0, judged: false, note: '', scope: 'today', rv: 'miss', f: { p: 'any', c: 'any' }, sel: null, dr: 'hands', ...LS.get('U') };
U.bet = Math.min(U.bet, BJ.ladder(S.set.unit).at(-1)); // the chips stop at your top bet
if (U.quiz && !(U.quiz.left % 1 === 0 && U.quiz.k.left % 1 === 0)) U.quiz = null; // a check left open in an older version
let shown = new Set(), D = null, T = null, C = { st: 'idle', n: 20, ms: 700, by: 1 }, toastT;
if (!G || !G.shoe) G = BJ.table(S.set);
const snap = () => { LS.set('G', G); const { tab, left, ch, bet, chips, show, since, judged, quiz, scope, rv, f, dr } = U; LS.set('U', { tab, left, ch, bet, chips, show, since, judged, quiz, scope, rv, f, dr }); };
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
// One flat path, so the lattice looks the same however the browser lands it on the pixels.
const BACK = `<rect x="5" y="5" width="90" height="130" rx="3" fill="#c9202a"/><path d="${(() => { let d = ''; for (let k = -70; k <= 110; k += 15) { const a = Math.max(12, 12 - k), b = Math.min(88, 128 - k); if (b > a) d += `M${a} ${a + k}L${b} ${b + k}M${100 - a} ${a + k}L${100 - b} ${b + k}`; } return d; })()}" stroke="#ef9a96" stroke-width="2.4" fill="none"/><rect x="11" y="11" width="78" height="118" rx="3" fill="none" stroke="#fbf7ee" stroke-width="2.4"/>`;
function card(c, delay = null) {
  if (c === null) return `<div class="card back ${delay != null ? 'in' : ''}" style="animation-delay:${delay ?? 0}ms" role="img" aria-label="Face-down card"><svg viewBox="0 0 100 140">${BACK}</svg></div>`;
  const r = c % 13, s = c / 13 | 0, n = NM[r], face = r > 9;
  const corner = `<text x="12.5" y="21" text-anchor="middle" font-size="${n === '10' ? 19 : 23}" font-weight="700" letter-spacing="${n === '10' ? -2 : 0}">${n}</text>` + pip(s, 12.5, 33, 15);
  const body = face ? `<rect x="25" y="13" width="50" height="114" rx="4" fill="${s % 2 ? '#f7dcd2' : '#d8e2ea'}" stroke="currentColor" stroke-width="1.5"/><path d="M33 48V30l9 8 8-13 8 13 9-8v18Z"/><text x="50" y="93" text-anchor="middle" font-size="46" font-weight="700" font-family="Georgia,serif">${n}</text>` + pip(s, 50, 111, 19)
    : r === 0 ? pip(s, 50, 70, 46) : PIP[r + 1].map(([x, y]) => pip(s, x, y, 21, y > 70)).join('');
  return `<div class="card ${s % 2 ? 'r' : ''} ${delay != null ? 'in' : ''}" style="animation-delay:${delay ?? 0}ms" role="img" aria-label="${RN[n] || n} of ${SN[s]}"><svg viewBox="0 0 100 140" fill="currentColor">${corner}<g transform="rotate(180 50 70)">${corner}</g>${body}</svg></div>`;
}
function tray(cards, decks, mode) {
  let m = ''; if (mode !== 'bare') for (let d = .5; d < decks; d += .5) m += `<i class="mark ${d % 1 ? '' : 'w'}" style="bottom:${d / decks * 100}%">${mode === 'num' && d % 1 === 0 ? `<b style="font-style:normal">${d}</b>` : ''}</i>`;
  return `<div class="tray" role="img" aria-label="Discard tray"><div class="stack" style="height:${cards / (decks * 52) * 100}%;${cards ? '' : 'display:none'}"></div>${m}</div>`;
}

// ---------- play ----------
const tcNow = () => S.set.dev && G.r.dev ? BJ.count(G).tc : null;
const best = () => G.phase === 'ins' ? { act: G.r.dev && BJ.count(G).tc >= 3 ? 'I' : 'N', key: 'i0-11' } : BJ.ideal(G.hands[G.cur].c, val(G.dealer[0]), BJ.legal(G), G.r, tcNow());
const DID = { H: 'hit', S: 'stood', D: 'doubled', P: 'split', R: 'surrendered', I: 'took insurance', N: 'skipped insurance', '?': 'asked for the answer' };
// Buttons sit under the right thumb: rarely used ones at the top, the ones for every hand at the bottom.
const thumb = (util, todo) => `<div class="thumb"><div class="util">${util}</div><div class="todo">${todo}</div></div>`;
const acts = (a, ok) => [...(S.set.ls ? ['R'] : []), 'P', 'H', 'S', 'D'].map(v => `<button class="go" data-a="${a}" data-v="${v}" ${ok[v] ? '' : 'disabled'}>${v === 'R' ? 'Give up' : ACT[v]}</button>`).join('');
// Milliseconds between cards: the opening deal, then each card on the dealer's turn.
const PACE = { slow: [600, 1300], normal: [380, 850], fast: [150, 300] };
let hurry = {}, grab = {}, due = {}, rest = 0, landed = 0;
// End of a round, in order: cards go to the tray, a count check if one is due, a shuffle if the cut card is out, then betting.
const cleared = () => G.phase === 'done' && G.tray === G.pos;
function clearTable() { if (G.phase !== 'done' || U.quiz || cleared()) return; G.tray = G.pos; if (S.set.every && U.since >= S.set.every) ask(false); else shuffleIfDue(); }
function shuffleIfDue() { if (BJ.cutReached(G)) { BJ.sweep(G, S.set); U.since = 0; toast('New shoe. The count is back to 0.'); } }
function pickUp() { grab = {}; clearTable(); draw(); }
// Updates only what changed on the table, so cards already down are left alone.
function paint(html) {
  if (!main.firstElementChild?.matches('.table')) { main.innerHTML = html; return; }
  const t = document.createElement('template'); t.innerHTML = html; kids(main, t.content);
}
function kids(a, b) {
  const x = [...a.childNodes], y = [...b.childNodes];
  y.forEach((n, i) => { const o = x[i]; if (!o) a.append(n); else same(o, n); }); x.slice(y.length).forEach(n => n.remove());
}
function same(o, n) {
  if (o.nodeName !== n.nodeName || o.dataset?.id !== n.dataset?.id || o.classList?.contains('late') || n.classList?.contains('late')) return o.replaceWith(n);
  if (o.nodeType !== 1) { if (o.data !== n.data) o.data = n.data; return; }
  if (o.dataset.id) return;
  for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && name !== 'style') o.removeAttribute(name); // fit() owns the other styles
  for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
  kids(o, n);
}
// Chips come in 1, 2 and 4 times the table minimum. The bet sits on the table as a small stack, biggest chips first.
const CHIPS = [[4, '#1d7a4a'], [2, '#b3222a'], [1, '#2f6f8c']];
function spot(amt, bare) {
  let left = amt; const d = []; for (const [m, c] of CHIPS) for (const v = m * S.set.unit; left >= v; left -= v) d.push(c); if (!d.length) d.push(CHIPS[2][1]);
  return `<span class="bet" role="img" aria-label="Your bet: ${usd(amt)}"><span class="pile">${d.slice(0, 4).map(c => `<i style="--c:${c}"></i>`).join('')}</span>${bare ? '' : `<b>${usd(amt)}</b>`}</span>`;
}
function viewPlay() {
  const phase = G.phase, q = U.quiz, done = phase === 'done', live = phase === 'play' || phase === 'ins', set = S.set;
  // Each new card gets a landing time, kept across redraws, so nothing jumps ahead of the dealer.
  const now = performance.now(), [gap, turn] = window.T21_PACE || PACE[set.pace] || PACE.normal; if (!shown.size) due = {};
  let next = Math.max(now, ...Object.values(due).map(t => t + gap)), unseen = 0, soon = Infinity; const ids = [];
  const one = (c, id, dealer) => { ids.push(id); if (!shown.has(id)) { if (dealer) next += turn - gap; due[id] = next; next += gap; }
    const wait = due[id] - now; if (wait > 0 && c !== null) unseen += BJ.hilo(c);
    if (dealer && id[1] > 1 && wait > 10) { soon = Math.min(soon, wait); return ''; } // not on the table yet, and the row must not hint at it
    const turning = id === 'd1false' && due.d1true, tag = (h, k) => h.replace('<div', `<div data-id="${G.tray}-${k}"`);
    if (turning && wait > 10) { soon = Math.min(soon, wait); const w = due.d1true - now; return tag(card(null, w > -200 ? Math.round(w) : null), 'd1true-null'); } // the hole card isn't touched until it turns over
    return tag(card(c, wait > -200 && !turning ? Math.round(wait) : null), `${id}-${c}`); };
  const hv = G.hands.map(() => []); let dv = [];
  const first = G.hands.length === 1 && !shown.size; // opening deal goes round the table
  const dc = i => dv[i] = one(G.hole && i === 1 ? null : G.dealer[i], `d${i}${i === 1 ? G.hole : ''}`, done && i > 0), pc = (h, i) => hv[h][i] = one(G.hands[h].c[i], `${G.hands[h].c[i]}-${h}-${i}`);
  if (first) { pc(0, 0); dc(0); pc(0, 1); dc(1); }
  G.hands.forEach((h, j) => h.c.forEach((_, i) => hv[j][i] ?? pc(j, i))); G.dealer.forEach((_, i) => dv[i] ?? dc(i));
  shown = new Set(ids); rest = Math.max(0, ...ids.map(id => due[id] ? due[id] - now + 220 : 0));
  clearTimeout(landed); if (rest && (done || U.show)) landed = setTimeout(() => { if (U.tab === 'play') draw(); }, Math.min(soon, rest + 20));
  const late = x => rest && done ? `<span class="late" style="animation-delay:${Math.round(rest)}ms">${x}</span>` : x;
  const tot = c => { const t = total(c); return (t.soft && t.t < 21 && !done ? 'soft ' : '') + t.t + (t.t > 21 ? ' Bust' : t.t === 21 && c.length === 2 && (c === G.dealer || G.hands.length === 1) ? ' Blackjack' : ''); };
  // Your total runs as you play, dimmed until the hand is finished. It waits only for the opening cards to land.
  const mine = (h, j) => { const w = h.c.length === 2 ? due[`${h.c[1]}-${j}-1`] - now + 220 : 0; return `<b class="${done || j < G.cur ? '' : 'run'} ${w > 0 ? 'late' : ''}" ${w > 0 ? `style="animation-delay:${Math.round(w)}ms"` : ''}>${tot(h.c)}</b>`; };
  const hands = G.hands.map((h, j) => {
    const end = done ? total(h.c).t > 21 ? '' : late(h.net ? (h.net > 0 ? '+' : '\u2212') + usd(Math.abs(h.net)) : 'push') : '';
    if (G.hands.length === 1) return `<div class="hand"><div class="cards">${hv[j].join('')}</div></div>`;
    return `<div class="hand ${phase === 'play' && G.hands.length > 1 && j === G.cur ? 'on' : ''}"><span>${mine(h, j)} ${h.dbl && !done ? '2\u00d7' : ''}${end}</span><div class="cards">${hv[j].join('')}</div></div>`; }).join('');
  // A reminder when a decision drags on. The clock starts once the cards are down, and stops for a pop-up or count check.
  const turnKey = live && !q && !U.sheet ? [G.pos, G.cur, phase].join() : '', nag = set.nag ?? BJ.SETTINGS.nag;
  if (hurry.key !== turnKey) { clearTimeout(hurry.t); hurry = { key: turnKey }; if (turnKey && nag) hurry.t = setTimeout(() => { hurry.on = true; if (U.tab === 'play') draw(); }, rest + nag * 1000); }
  const gone = cleared();
  if (grab.pos !== G.pos || !done || gone) { clearTimeout(grab.t); grab = {}; }
  if (done && !gone && !q && set.grab && !grab.t) grab = { pos: G.pos, t: setTimeout(pickUp, rest + set.grab * 1000) };
  const res = done && `<span class="res${rest ? ' late' : ''}" style="animation-delay:${Math.round(rest)}ms">${G.net > 0 ? `You win ${usd(G.net)}` : G.net < 0 ? `You lose ${usd(-G.net)}` : 'Push'}</span>`;
  const lone = G.hands.length === 1, youT = lone ? mine(G.hands[0], 0) : '', dealT = done ? tot(G.dealer) : '';
  const k = BJ.count(G), mode = q && set.tray === 'num' && !q.done ? 'lines' : set.tray;
  let todo;
  if (phase === 'ins') todo = '<button class="go" data-a="act" data-v="I">Insurance</button><button class="go" data-a="act" data-v="N">No insurance</button>';
  else if (phase === 'play') todo = acts('act', BJ.legal(G));
  else if (done && !cleared()) todo = rest ? '' : '<button class="go deal" data-a="sweep">Clear cards</button>'; // nothing to press while the dealer is still drawing
  else todo = `<div class="chips">${[...CHIPS].reverse().map(([m, c]) => [m * S.set.unit, c]).map(([v, c]) => `<button class="chip" style="--c:${c}" data-a="chip" data-v="${v}" aria-label="Add $${v} to bet">${v}</button>`).join('')}<button class="chip clr" data-a="clear">Clear</button></div><button class="go deal" data-a="deal">Deal</button>`;
  if (live) todo = `<button class="alt" data-a="hint">Hint</button>` + todo;
  // In the spot above your cards: the bet you are building, then the one riding on the hand. A count check comes before the next bet.
  const hurryT = hurry.on ? '<span class="hurry" role="status">Time to decide</span>' : '', betting = !live && (gone || !G.hands.length);
  const mid = betting && !q ? (U.bet ? spot(U.bet) : 'Place your bet') : betting ? res || '' : spot(G.hands.reduce((a, h) => a + h.bet, 0), !!(res || hurryT)) + (res || hurryT);
  const util = `<button class="alt" data-a="leave">Leave table</button><button class="alt" data-a="quiz">Quiz me</button><button class="alt" data-a="count" aria-pressed="${U.show}">${U.show ? `RC ${sg(k.rc - unseen)}<br>TC ${sg(Math.round((k.rc - unseen) / k.left * 10) / 10)}` : 'Count'}</button>`;
  paint(`<div class="table"><aside class="traybox"><button class="alt flip" data-a="flip" aria-label="Move the buttons to the ${U.left ? 'right' : 'left'}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h16M16 4l4 4-4 4M20 16H4M8 12l-4 4 4 4"/></svg>Flip</button>${tray(G.tray, G.decks, mode)}<div class="read">${mode === 'num' ? `<b>${frac(k.tray)}</b>${k.tray === 1 ? 'deck' : 'decks'} out` : 'Discards'}</div></aside>
  <section class="felt"><div class="play"><div class="seat"><div class="cards" id="dc">${gone ? '' : dv.join('')}</div>${gone || !G.hands.length ? '' : `<div class="who">Dealer<b>${late(dealT)}</b></div>`}</div>
  <div class="mid"><span>${mid}</span></div>
  <div class="seat">${lone && !gone ? `<div class="who">You${youT}</div>` : ''}<div class="hands ${G.hands.length > 1 ? 'multi' : ''}" id="pc">${gone ? '' : hands}</div></div></div></section>${q ? `<div class="bar">${quizBar(q)}</div>` : thumb(util, todo)}</div>` + (q?.done && U.replay ? replay(q) : sheet()));
}
// Card size depends only on the space and the number of hands, never on how many cards are out,
// so hitting never shrinks anything. Cards overlap down to the corner index, tighter only if a long hand would not fit.
function fit() {
  const p = $('.play'); if (!p) return;
  const W = p.clientWidth - 12, half = (p.clientHeight - 12 - 36 - 8) / 2 - 26, pc = $('#pc'), hs = [...pc.querySelectorAll('.cards')], n = hs.length;
  const lay = (el, w, cw) => { const k = el.children.length, on = x => { x.style.transition = x.row === el && el.was === cw + '/' + w ? 'padding-left .25s,margin-left .25s' : 'none'; };
    on(el); for (const c of el.children) on(c); // only cards already lying in this row may slide; a new one goes straight to its place
    el.style.setProperty('--cw', cw + 'px'); el.style.setProperty('--st', (k > 1 ? Math.min(cw * .25, (w - cw) / (k - 1)) : cw) + 'px');
    // Placed as if it were two cards, and more are added to the right, so a new card doesn't move the others until space runs out.
    const st = Math.min(cw * .25, (w - cw) / Math.max(1, k - 1)); el.style.width = w + 'px'; el.style.paddingLeft = Math.max(0, Math.min((w - cw * 1.25) / 2, w - cw - st * (k - 1))) + 'px'; el.was = cw + '/' + w; el.row = el; for (const c of el.children) c.row = el; };
  const one = Math.max(40, Math.min(150, W / 1.9, half / 1.4 * .88)); lay($('#dc'), W, one);
  pc.style.gridTemplateColumns = ''; if (n < 2) return hs.forEach(h => lay(h, W, one));
  let best = 0, cols = n, colW = 0;
  for (const c of new Set([n, Math.ceil(n / 2)])) { const r = Math.ceil(n / c), w = (W - 8 * (c - 1)) / c - 10, x = Math.max(34, Math.min(one, w / 1.55, ((half + 26 - 4 * (r - 1)) / r - 24) / 1.4)); if (x > best) { best = x; cols = c; colW = w; } }
  pc.style.gridTemplateColumns = `repeat(${cols},${colW + 10}px)`; hs.forEach(h => lay(h, colW, best));
}
function sheet() {
  const s = U.sheet; if (!s) return '';
  if (s.bet) { const t = `${usd(s.bet)} is too ${s.bet < s.to ? 'small' : 'big'}`; return `<div class="sheet" role="dialog" aria-modal="true" aria-label="${t}"><div><h2>${t}</h2><p>The true count is ${sg(Math.round(s.tc * 10) / 10)}, so the right bet is ${usd(s.to)}. This one goes on your record.</p><div class="row"><button class="alt" data-a="betkeep">Bet ${usd(s.bet)} anyway</button><button class="pri" data-a="betfix" id="back">Bet ${usd(s.to)}</button></div></div></div>`; }
  const what = s.key[0] === 'i' ? 'the insurance bet' : BJ.name(s.key).replace(/^(Hard|Pair|Soft)/, m => m.toLowerCase());
  const title = s.pick === '?' ? `${ACT[s.want]}` : s.why ? `The play is ${ACT[s.want].toLowerCase()}` : `${ACT[s.pick]}? Not the right play`;
  return `<div class="sheet" role="dialog" aria-modal="true" aria-label="${title}"><div><h2>${title}</h2><p>${s.why ? BJ.rule(s.key, G.r) : `That's a mistake on ${what}. It's saved to your record.`}</p><div class="row">${s.why && (s.pick !== '?' || s.key[0] === 'i') ? '' : `<button class="alt" data-a="why">${s.why ? 'See the chart' : 'Show me'}</button>`}${s.pick !== '?' ? `<button class="alt" data-a="force">${ACT[s.pick]} anyway</button>` : ''}<button class="pri" data-a="back" id="back">Go back</button></div></div></div>`;
}
function judge(pick) { // first answer on each decision is the one that counts
  const b = best(); if (!U.judged) { rec({ t: 'dec', d: today(), key: b.key, pick, want: b.act }); U.judged = true; } return b;
}
function play(a) {
  if (a !== best().act) G.bad = true;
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
  (G.past ||= []).push(seen()); // every hand of this shoe, for going back over a missed count
  const cs = G.shoe.slice(G.tray, G.pos);
  rec({ t: 'hand', d: today(), net: G.net, nets: G.hands.map(h => h.net), tc: G.tc0, bad: !!G.bad, right: !!G.right, bet: G.bet, aud: [cs.length, cs.filter(c => val(c) === 10).length, cs.filter(c => val(c) === 11).length, G.hands[0].bj ? 1 : 0] }); U.since++;
}
// Grade what is in view: every face-up card so far, and the tray as drawn. Asked for mid-hand, the hand waits.
const seen = () => ({ d: G.dealer.filter((_, i) => !(G.hole && i === 1)), h: G.hands.map(h => [...h.c]) });
const mid = () => G.phase === 'play' || G.phase === 'ins';
// Every card since the last count check, hand by hand, with what each one did to the count.
function replay(q) {
  const from = q.from, rows = (G.past || []).slice(from?.n || 0); if (mid()) rows.push(seen());
  const sum = cs => cs.reduce((a, c) => a + BJ.hilo(c), 0), net = r => sum(r.d) + sum(r.h.flat()), start = q.k.rc - rows.reduce((a, r) => a + net(r), 0), off = q.rc - q.k.rc;
  const chip = c => { const v = BJ.hilo(c), s = c / 13 | 0; return `<span class="mc ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}"><b class="${s % 2 ? 'r' : ''}">${NM[c % 13]}${'\u2660\u2665\u2663\u2666'[s]}\ufe0e</b><i>${sg(v)}</i></span>`; };
  const line = (n, cs) => `<div class="ln"><small>${n}</small><div>${cs.map(chip).join('')}</div></div>`, fit = rows.filter(r => net(r) === -off);
  let run = start; const early = [];
  if (!from && start) { // hands from before the app kept them: list every card since the shuffle, ten at a time
    const known = rows.reduce((a, r) => a + r.d.length + r.h.flat().length, 0), old = G.shoe.slice(0, G.pos - (G.hole && mid() ? 1 : 0) - known);
    if (sum(old) === start) { run = 0; for (let i = 0; i < old.length; i += 10) { const cs = old.slice(i, i + 10); run += sum(cs); early.push(`<section><div class="st"><span>Cards ${i + 1} to ${i + cs.length}: ${sg(sum(cs))}</span><span>count <b>${sg(run)}</b></span></div><div class="ln all"><div>${cs.map(chip).join('')}</div></div></section>`); } }
  }
  return `<div class="sheet"><div class="replay" role="dialog" aria-modal="true" aria-label="Cards since your last count check"><div class="scroll"><h2>You said ${sg(q.rc)}. It was ${sg(q.k.rc)}.</h2><p>You were ${Math.abs(off)} too ${off > 0 ? 'high' : 'low'}.${fit.length === 1 && rows.length > 1 ? ` Skipping hand ${rows.indexOf(fit[0]) + 1} would do exactly that, so look there first.` : ''}</p>
  <div class="st"><span>${!from ? (start && !early.length ? 'Before these hands' : 'New shoe') : from.mid ? 'Before the hand you were last checked on' : 'Last count check'}</span><b>${sg(early.length ? 0 : start)}</b></div>
  ${early.join('')}  ${rows.map((r, i) => { const n = net(r); run += n; return `<section><div class="st"><span>Hand ${i + 1}: ${sg(n)}</span><span>count <b>${sg(run)}</b></span></div>${line('Dealer', r.d)}${r.h.map(h => line('You', h)).join('')}</section>`; }).join('')}</div><button class="pri" data-a="unreplay">Got it</button></div></div>`;
}
function ask(mine) { U.since = 0; U.quiz = { rc: 0, left: G.decks, tc: 0, mine, k: BJ.count(G) }; }
function endQuiz() { const m = U.quiz.mine; U.quiz = null; U.replay = false; if (!m) shuffleIfDue(); }
function deal(keep) {
  if (U.bet < 5) return toast('Add chips to bet first.');
  const fresh = BJ.sweep(G, S.set); if (fresh) { U.since = 0; toast('New shoe. The count is back to 0.'); }
  // As with plays, your first answer is the one that goes on the record.
  const tc = BJ.count(G).tc, unit = S.set.unit, ok = BJ.betOk(U.bet, tc, unit); U.right ??= ok;
  if (!ok && S.set.bets === 'before' && keep !== true) { U.sheet = { bet: U.bet, to: BJ.betFor(tc, unit), tc }; return; }
  if (S.bal < U.bet) { rec({ t: 'chips', v: BJ.BUYIN }); toast(`You were short, so you bought in for another ${usd(BJ.BUYIN)}.`); }
  shown = new Set(); U.judged = false; G.bad = false; G.right = U.right; U.right = null; G.tc0 = Math.round(tc * 10) / 10; BJ.deal(G, U.bet); if (G.phase === 'done') settle();
}
const STEPS = { rc: [5, 1], left: [1], tc: [5, 1] };
const stepper = (k, label, v, f) => { const [b, s] = STEPS[k]; const bt = (d, t) => `<button data-a="step" data-k="${k}" data-v="${d}" aria-label="${label} ${t}">${t}</button>`;
  const t = x => x === .5 ? '\u00bd' : x; return `<div class="step ${s ? '' : 'two'}"><span>${label}</span><output>${f(v)}</output>${s ? [bt(-b, '\u2212' + t(b)), bt(-s, '\u2212' + t(s)), bt(s, '+' + t(s)), bt(b, '+' + t(b))].join('') : bt(-b, '\u2212' + b) + bt(b, '+' + b)}</div>`; };
function quizBar(q) {
  const k = q.k;
  if (!q.done) return `<div class="ask"><b>Count check</b>${stepper('rc', 'Running count', q.rc, sg)}${stepper('left', 'Decks left', q.left, frac)}${stepper('tc', 'True count', q.tc, sg)}<div class="acts"><button class="alt" data-a="qskip">Skip</button><button class="go" data-a="qgo">Check</button></div></div>`;
  const ln = (n, ok, near, you, is) => `<div class="step"><span>${n}</span><i>${ok ? `<span class="good">\u2713 ${is}</span>` : near ? `<span class="near">\u25b2 Close. You said ${you}, it's ${is}</span>` : `<span class="bad">\u2717 You said ${you}. It's ${is}</span>`}</i></div>`;
  const tc = sg(Math.round(k.rc / q.use * 10) / 10), live = G.phase === 'play' || G.phase === 'ins';
  return `<div class="ask">${ln('Running count', q.ok.rc, q.near?.rc, sg(q.rc), sg(k.rc))}${ln('Decks left', q.ok.tray, q.near?.left, q.left, q.use)}${ln('True count', q.ok.tc, q.near?.tc, sg(q.tc), tc)}<small>${sg(k.rc)} \u00f7 ${q.use} ${q.use === 1 ? 'deck' : 'decks'} left = ${tc}</small><div class="acts after">${live ? '' : '<button class="alt" data-a="leave">Leave table</button>'}${q.ok.rc ? '' : '<button class="alt" data-a="replay">What did I miss?</button>'}<button class="go" data-a="qnext">${live ? 'Back to the hand' : q.mine ? 'Done' : 'Place your bet'}</button></div></div>`;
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
  let mid, bar, felt = '', side = '';
  if (U.dr === 'hands') {
    if (!D || (D.none && !U.weak)) nextHand();
    if (D.none) { mid = `<h2>Nothing left to fix</h2><p>Every hand you've missed has had 8 right answers in a row, or you haven't missed one yet.</p>`; bar = `<button class="go" data-a="allhands">Drill the whole chart</button>`; }
    else { const l = dLegal();
      felt = `<div class="play"><div class="seat"><div class="cards" id="dc">${card(D.up)}</div><div class="who">Dealer</div></div><div class="mid"><span>${D.run} right in a row</span></div><div class="seat"><div class="who">You</div><div class="hands" id="pc"><div class="cards">${D.cards.map(c => card(c)).join('')}</div></div></div></div>`;
      side = thumb(seg('weak', [['0', 'Whole chart'], ['1', 'Only my mistakes']], U.weak ? '1' : '0'), D.fb ? '<button class="alt" data-a="dwhy">Show me</button><button class="go deal" data-a="dnext">Next hand</button>' : acts('dans', l)); }
  } else if (U.dr === 'tray') {
    const N = S.set.decks; if (!T || T.decks !== N) T = { decks: N, c: 13 + BJ.rand(N * 52 - 38) };
    const exact = N - T.c / 52, ok = BJ.leftOk(T.got, exact), say = ok ? T.got : BJ.full(exact), pr = S.drill;
    mid = tray(T.c, N, T.got || U.lines ? 'num' : 'bare') + (T.got ? `<h2 role="status">${ok ? 'Right:' : `You said ${T.got}. It's`} ${say} ${say === 1 ? 'deck' : 'decks'} left</h2><small>${exact.toFixed(1)} before rounding</small>` : `<h2>How many decks are left to deal?</h2><small>${N}-deck shoe, nearest full deck${pr.trayN ? `. ${pct(pr.trayOk, pr.trayN)} right so far` : ''}</small>`);
    let b = ''; for (let d = 1; d <= N; d++) b += `<button class="alt" style="padding:0" data-a="tans" data-v="${d}">${d}</button>`;
    bar = T.got ? '<button class="go" data-a="tnext">Next tray</button>' : `<div class="pick">${b}</div><div class="row"><button class="alt" data-a="lines" aria-pressed="${!!U.lines}">Show half-deck lines</button></div>`;
  } else {
    if (C.st === 'run') { mid = `<div class="cards" style="gap:12px">${C.cards.slice(C.i, C.i + C.by).map(c => card(c).replace('class="card', 'style="margin:0" class="card')).join('')}</div>`; bar = '<button class="alt" data-a="cstop">Stop</button>'; }
    else if (C.st === 'ask') { mid = `<h2>What's the running count?</h2><small>${C.n} cards</small>`; bar = `<div class="ask">${stepper('rc', 'Count', C.v, sg)}<button class="go" data-a="cans">Check</button></div>`; }
    else { const pr = S.drill; mid = C.st === 'res' ? `<h2 role="status">${C.v === C.is ? `Right: ${sg(C.is)}` : `You said ${sg(C.v)}. It was ${sg(C.is)}`}</h2>` : `<h2>Keep the running count</h2><p>2 to 6 are +1, 7 to 9 are 0, tens and aces are \u22121.</p>`;
      if (pr.cntN) mid += `<small>${pct(pr.cntOk, pr.cntN)} right over ${pr.cntN} ${pr.cntN === 1 ? 'run' : 'runs'}</small>`;
      bar = `<div class="row">${seg('cn', [['10', '10 cards'], ['20', '20'], ['40', '40']], '' + C.n)}</div><div class="row">${seg('cms', [['1100', 'Slow'], ['700', 'Medium'], ['400', 'Fast']], '' + C.ms)}${seg('cby', [['1', 'Singles'], ['2', 'Pairs']], '' + C.by)}</div><button class="go" data-a="cgo">Start</button>`; }
  }
  main.innerHTML = `<div class="drill"><div class="dtop">${felt && D.fb ? `<div class="fb" role="status"><b>${ACT[D.fb.act]}, not ${ACT[D.fb.pick].toLowerCase()}</b>${BJ.rule(D.fb.key, S.set)}</div>` : seg('dr', [['hands', 'Hands'], ['tray', 'Discard tray'], ['count', 'Count']], U.dr)}</div>${felt ? `<div class="dhand">${felt}${side}</div>` : `<div class="dmid">${mid}</div><div class="bar">${bar}</div>`}</div>`;
}
function tick() { C.i += C.by; if (C.i >= C.n) { C.st = 'ask'; C.v = 0; } else C.t = setTimeout(tick, C.ms); if (U.tab === 'drill' && U.dr === 'count') draw(); }

// ---------- record ----------
const heat = c => { const m = BJ.misses(c); return m ? `background:color-mix(in srgb,var(--hot) ${Math.round(35 + 65 * Math.min(1, m / Math.min(c.re.length, 4)))}%,var(--deep))` : `background:color-mix(in srgb,var(--ok) ${[0, 45, 65, 82, 100][Math.min(4, c.re.length)]}%,var(--deep))`; }; // red for misses, green for right every time, deeper with more tries
const picks = c => Object.entries(c.picks).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${DID[p]}${n > 1 ? ` ${n} times` : ''}`).join(', ');
// ---------- results ----------
const SPAN = { today: 1, week: 7, month: 30 };
function pickRounds() { // the rounds that match the filters, and their totals
  const f = U.f, day = Date.parse(today()) / 864e5, from = SPAN[U.scope] ? day - SPAN[U.scope] + 1 : -Infinity, plain = f.p === 'any' && f.c === 'any', timed = (S.log || []).filter(r => r[0] >= from);
  const log = timed.filter(([, tc, fl]) => (f.p === 'any' || !!(fl & 1) === (f.p === 'bad')) && (f.c === 'any' || BJ.band(tc) === f.c));
  const all = { h: 0, w: 0, l: 0, p: 0, net: 0, won: 0, lost: 0 };
  if (plain) for (const [d, x] of Object.entries(S.days)) { if (Date.parse(d) / 864e5 >= from) for (const k in all) all[k] += x[k]; }
  else for (const [, , , net, ...ns] of log) { all.net += net; for (const n of ns) { all.h++; all[n > 0 ? 'w' : n < 0 ? 'l' : 'p']++; if (n > 0) all.won += n; else all.lost -= n; } }
  let run = 0; const whole = plain && U.scope === 'all', v = whole ? [...S.line] : [0, ...log.map(r => run += r[3])];
  // EV for the same rounds at the same counts. Rounds from before counts were saved get the long-run average.
  const step = whole ? S.step : 1, old = whole ? Math.max(0, (S.total || 0) - log.length) : 0, avg = BJ.longRun(S.set), cum = [old * avg]; for (const r of log) cum.push(cum.at(-1) + BJ.evOf(r[1], S.set));
  const ev = v.map((_, i) => i * step <= old ? i * step * avg : cum[Math.min(cum.length - 1, i * step - old)]);
  return { all, timed, v, ev, step: whole ? S.step : 1, part: !whole && (S.total || 0) > (S.log || []).length };
}
const resetBox = (name, what, act) => `<section class="reset">${U.sure ? `<h2>Are you sure?</h2><p class="dim">${what} You can\u2019t undo this.</p><button class="go" data-a="nowipe">Keep them</button><button class="alt" data-a="${act}">${name}</button>` : `<button class="alt" data-a="sure">${name}</button>`}</section>`;
const BANDS = { vhi: ['Really high', '+4 or more'], hi: ['High', '+2 or +3'], mid: ['Neutral', 'around 0'], lo: ['Low', '\u22121 or less'], vlo: ['Really low', '\u22123 or less'] };
const rightBet = k => { const l = BJ.ladder(S.set.unit); return k === 'vhi' ? `${usd(l[3])} to ${usd(l[5])}` : k === 'hi' ? `${usd(l[1])} to ${usd(l[2])}` : usd(l[0]); };
function betBox(rounds) { // average bet at each level of the count, against what it should be
  const by = {}; let n = 0, ok = 0; for (const [, tc, fl] of rounds) if (fl > 3) { const x = by[BJ.band(tc)] ||= [0, 0]; x[0]++; x[1] += fl >> 2; n++; if (fl & 2) ok++; }
  return `<section><h2>Bet sizing</h2><p class="dim">${n ? `Your first bet was the right size ${pct(ok, n)} of the time, over ${fmt(n)} ${n === 1 ? 'round' : 'rounds'}.` : 'Your average bet at each count will show here once you deal a hand.'}</p>
  <table class="bets"><thead><tr><th>True count</th><th>Right bet</th><th>Your average</th><th>Rounds</th></tr></thead><tbody>${Object.entries(BANDS).map(([k, [name, at]]) => `<tr><td>${name}<br><small>${at}</small></td><td>${rightBet(k)}</td><td><b>${by[k] ? usd(Math.round(by[k][1] / by[k][0])) : '\u2013'}</b></td><td>${by[k]?.[0] || 0}</td></tr>`).join('')}</tbody></table></section>`;
}
function viewResults() {
  const { timed, all, v, step, part } = pickRounds(), a = S.aud, dk = S.set.decks;
  const nat = 2 * (4 * dk * 16 * dk) / (52 * dk * (52 * dk - 1)), fair = [['Ten-value cards', a.t, a.c, 16 / 52], ['Aces', a.a, a.c, 4 / 52], ['Your blackjacks', a.bj, a.r, nat]];
  return `<section class="money"><div class="four">${seg('scope', [['today', 'Today'], ['week', '7 days'], ['month', '30 days'], ['all', 'All time']], U.scope)}</div>
  <div class="hero"><b>${all.net > 0 ? '+' : ''}${usd(all.net)}</b><small id="tip"></small></div>
  ${v.length > 1 ? '<svg id="line" role="img" aria-label="Money won or lost, round by round, with expected value as a dashed line"></svg><p class="lg"><span><i></i>You</span><span><i class="ev"></i>EV: what perfect play with the right bets averages at the counts you had</span></p>' : `<p class="none">${all.h ? 'The graph starts with your next hand.' : 'No hands match yet.'}</p>`}
  <h3>How you played</h3><div class="three">${seg('fp', [['any', 'All hands'], ['ok', 'No mistakes'], ['bad', 'With a mistake']], U.f.p)}</div>
  <h3>True count when you bet</h3><div class="three">${seg('fc', [['any', 'Any'], ...Object.entries(BANDS).map(([k, [n]]) => [k, n])], U.f.c)}</div><small>${U.f.c === 'any' ? 'Pick one to see only those hands.' : `${BANDS[U.f.c][0]} means ${BANDS[U.f.c][1]}.`}</small>
  ${part ? `<p class="dim">The graph and the filters only cover your last ${fmt(S.log?.length || 0)} rounds. Earlier ones were saved as totals.</p>` : ''}
  ${all.h ? `<div class="wl" aria-hidden="true"><i style="flex:${all.w};background:var(--card)"></i><i style="flex:${all.p};background:#6f94a7"></i><i style="flex:${all.l};background:var(--red)"></i></div><small>${fmt(all.h)} hands: won ${all.w} (${pct(all.w, all.h)}), pushed ${all.p} (${pct(all.p, all.h)}), lost ${all.l} (${pct(all.l, all.h)})</small>` : ''}
  <div class="stats"><div><b>${usd(all.won)}</b><small>won</small></div><div><b>${usd(all.lost)}</b><small>lost</small></div></div></section>
  ${betBox(timed)}
  <section><h2>Is the deal fair?</h2><p class="dim">Each shoe is ${dk} full decks, shuffled once by your device\u2019s secure random generator and dealt in order to the cut card. Here is what you\u2019ve been dealt against what the math expects.</p>
  <table><thead><tr><th>Table play only</th><th>Dealt</th><th>Expected</th><th>Verdict</th></tr></thead><tbody>${fair.map(([n, x, of, p]) => { const sd = Math.sqrt(p * (1 - p) / of), z = Math.abs(x / of - p) / sd; return `<tr><td>${n}</td><td>${of ? (x / of * 100).toFixed(1) + '%' : '\u2013'}</td><td>${(p * 100).toFixed(1)}%</td><td>${of * p < 10 ? 'Too few yet' : z < 2 ? 'Normal' : z < 3 ? 'Unusual' : 'Very unusual'}</td></tr>`; }).join('')}</tbody></table></section>
  ${resetBox('Reset results', 'Your graph and totals start over at zero and your bankroll goes back to $5,000. Your mistakes stay.', 'fresh')}`;
}
function viewRecord() {
  const top = `<div class="duo">${seg('rv', [['money', 'Results'], ['miss', 'Mistakes']], U.rv)}</div>`;
  if (U.rv === 'money') { main.innerHTML = `<div class="page">${top}${viewResults()}</div>`; return line(); }
  const w = BJ.weak(S), days = Object.entries(S.days);
  const life = days.reduce((a, [, x]) => [a[0] + x.n, a[1] + x.x], [0, 0]), k = S.chk;
  const map = (kd, title) => `<div><h2>${title}</h2><div class="map"><span class="rn">Dealer</span>${BJ.UPS.map(u => `<span>${u === 11 ? 'A' : u}</span>`).join('')}${BJ.ROWS[kd].map(r => `<span class="rn">${BJ.rowName(kd, r)}</span>` + BJ.UPS.map(u => { const key = `${kd}${r}-${u}`, c = S.cells[key], cd = BJ.code(kd, r, u, S.set); return `<button data-a="cell" data-v="${key}" aria-pressed="${U.sel === key}" class="${!c ? 'no' : BJ.misses(c) ? 'x' : ''}" style="${c ? heat(c) : ''}" aria-label="${BJ.name(key)}: ${cd}${c ? `, missed ${c.x} of ${c.n}` : ''}">${cd}</button>`; }).join('')).join('')}</div>${U.sel && U.sel[0] === kd ? cellInfo() : ''}</div>`;
  main.innerHTML = `<div class="page">${top}<section><h2>${w.length ? 'Memorize these' : life[0] ? 'Nothing to fix right now' : 'Your mistakes will collect here'}</h2>
  <p class="dim">${w.length ? 'Worst first. A hand drops off after 8 right answers in a row.' : life[0] ? 'Hands you miss show up here, worst first.' : 'Play or drill some hands. Each wrong first answer is saved with the hand, the dealer\u2019s card and what you chose.'}</p>
  ${w.length ? `<ul class="miss">${w.slice(0, U.more ? 99 : 6).map(c => `<li><b>${BJ.name(c.key)}</b><span class="pl">${ACT[c.want]}</span><p>You ${picks(c)}. Missed ${c.x} of ${c.n}. ${BJ.rule(c.key, S.set)}</p></li>`).join('')}</ul><div class="row" style="justify-content:flex-start"><button class="go" data-a="fix">Drill my mistakes</button>${w.length > 6 ? `<button class="alt" data-a="more">${U.more ? 'Show fewer' : `Show all ${w.length}`}</button>` : ''}</div>` : ''}</section>
  <section class="stats" aria-label="Accuracy"><div><b>${pct(life[0] - life[1], life[0])}</b><small>right first time, ${fmt(life[0])} decisions</small></div><div><b>${pct(k.rc, k.n)}</b><small>running count, ${k.n} checks${k.close ? `. Another ${pct(k.close, k.n)} close` : ''}</small></div><div><b>${pct(k.tray, k.n)}</b><small>decks left</small></div><div><b>${pct(k.tc, k.n)}</b><small>true count</small></div></section>
  <section class="maps"><p class="dim">The full chart for your rules. Green means you\u2019ve been getting it right, and it gets deeper up to 4 in a row. Red with a \u2715 means you\u2019ve missed it in your last 8 tries. Greyed letters haven\u2019t come up yet. H hit, S stand, P split, Dh double or hit, Ds double or stand${S.set.ls ? ', R surrender first' : ''}. Tap a square for details.</p>${map('h', 'Hard hands')}${map('s', 'Soft hands')}${map('p', 'Pairs')}</section>${resetBox('Reset mistakes', 'Your mistakes list, chart colors and accuracy start over, including count checks and drills. Your results and bankroll stay.', 'freshm')}</div>`;
}
function cellInfo() { const c = S.cells[U.sel]; return `<p style="margin:12px 0 0" role="status"><b>${BJ.name(U.sel)}.</b> ${BJ.rule(U.sel, S.set)} ${c ? (c.x ? `Missed ${c.x} of ${c.n}: you ${picks(c)}.` : `Right all ${c.n} times.`) : 'Not seen yet.'}</p>`; }
const cents = n => { const a = Math.abs(n), t = a >= 10 ? Math.round(a).toLocaleString('en-US') : a.toFixed(2); return (+t === 0 ? '' : n > 0 ? '+' : '\u2212') + '$' + t; };
function line() {
  const s = $('#line'); if (!s) return; const W = s.clientWidth, H = 190, { v, ev, step } = pickRounds(), lo = Math.min(0, ...v, ...ev), hi = Math.max(0, ...v, ...ev), r = hi - lo || 1;
  const x = i => 4 + i / (v.length - 1) * (W - 12), y = n => 18 + (hi - n) / r * (H - 36), end = v.length - 1;
  s.innerHTML = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#4f86a3"/><polyline class="evl" points="${ev.map((n, i) => x(i) + ',' + y(n)).join(' ')}" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="6 4"/><polyline points="${v.map((n, i) => x(i) + ',' + y(n)).join(' ')}" fill="none" stroke="#fbf7ee" stroke-width="2" stroke-linejoin="round"/>${hi >= 1 ? `<text x="4" y="11">+${usd(Math.round(hi))}</text>` : ''}${lo <= -1 ? `<text x="4" y="${H - 2}">${usd(Math.round(lo))}</text>` : ''}<g id="cur"><line y1="0" y2="${H}" stroke="#a9c6d5" stroke-width="1"/><circle r="5" fill="#fbf7ee" stroke="#0d4a6b" stroke-width="2"/></g>`;
  const at = i => { const [l, c] = $('#cur').children; l.setAttribute('x1', x(i)); l.setAttribute('x2', x(i)); c.setAttribute('cx', x(i)); c.setAttribute('cy', y(v[i])); $('#tip').textContent = `${v[i] > 0 ? '+' : ''}${usd(v[i])} after ${fmt(i * step)} ${i * step === 1 ? 'round' : 'rounds'}. EV ${cents(ev[i])}`; };
  at(end); s.onpointermove = e => at(Math.max(0, Math.min(end, Math.round((e.offsetX - 4) / (W - 12) * end)))); s.onpointerleave = () => at(end);
}

// ---------- charts ----------
const KIND = { h: 'Hard', s: 'Soft', p: 'Pairs', b: 'Bets' };
const MEAN = { H: 'Hit', S: 'Stand', P: 'Split', Dh: 'Double, or hit if you can\u2019t', Ds: 'Double, or stand if you can\u2019t', Rh: 'Surrender, or hit if you can\u2019t', Rs: 'Surrender, or stand if you can\u2019t', Rp: 'Surrender, or split if you can\u2019t' };
// Opened from a mistake (U.why), the square in question blinks and the way back is one tap.
function viewChart() {
  if (U.ch === 'b') {
    const l = BJ.ladder(S.set.unit), hund = i => { const n = Math.round(BJ.evOf(BJ.STEP[i][0], S.set) * 100); return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + '$' + Math.abs(n); }, all = Math.round(BJ.longRun(S.set) * 100), usual = S.set.decks === 6 && S.set.cut === 1.5; main.innerHTML = `<div class="chart"><div class="kinds">${seg('ch', Object.entries(KIND), 'b')}</div><div class="say"><b>What to bet at each true count</b><small>For a ${usd(l[0])} table. Change that under Rules.</small></div><div class="betlist"><div class="hd"><span>True count</span><span></span><span>Bet</span><span>EV per 100 hands</span></div>${[['+6 or more', 5], ['+5', 4], ['+4', 3], ['+3', 2], ['+2', 1], ['+1 or less', 0]].map(([t, i]) => `<div><span>${t}</span><i style="width:${l[i] / l[5] * 100}%"></i><b>${usd(l[i])}</b><em>${hund(i)}</em></div>`).join('')}<p>EV is the average with perfect play and these bets${usual ? `. High counts are rare, so over all your hands it comes to about ${all < 0 ? '\u2212' : '+'}$${Math.abs(all)} per 100` : ''}.</p><p>Round the true count down, so +2.7 is a +2. Below +2 the casino has the edge or it\u2019s about even, so bet the minimum. At really low counts, card counters bet the minimum or leave the table. Based on Blackjack Apprenticeship\u2019s 1 to 8 spread.</p></div></div>`; return;
  }
  const w = U.why, kd = U.ch || 'h', r = w?.from === 'play' ? G.r : S.set, at = w ? BJ.parse(w.key) : U.pick && BJ.parse(U.pick), on = at && at.k === kd ? at : null, seen = new Set();
  const cells = BJ.ROWS[kd].map(row => `<span class="${on?.row === row ? 'hit' : ''}">${kd === 'h' && row === 8 ? '5\u20138' : kd === 'h' && row === 18 ? '18+' : BJ.rowName(kd, row)}</span>` + BJ.UPS.map(u => { const c = BJ.code(kd, row, u, r), me = on?.row === row && on.up === u; seen.add(c);
    return `<button data-a="sq" data-v="${kd}${row}-${u}" class="c${c[0]} ${me ? 'me' : w && on && on.row !== row && on.up !== u ? 'far' : ''}" aria-label="${BJ.name(`${kd}${row}-${u}`)}: ${MEAN[c]}">${c}</button>`; }).join('')).join('');
  const key = w ? w.key : on && U.pick, head = key ? `<b>${BJ.name(key)}: ${w ? ACT[w.want].toLowerCase() : MEAN[BJ.code(kd, at.row, at.up, r)].toLowerCase()}</b><small>${BJ.rule(key, r)}${at.dev ? ' The chart shows the play to make without counting.' : ''}</small>` : '<b>What to do with your first two cards</b><small>Find your hand on the left and the dealer\u2019s card along the top. Tap a square for its rule.</small>';
  main.innerHTML = `<div class="chart"><div class="kinds">${seg('ch', Object.entries(KIND), kd)}</div><div class="say" role="status">${head}</div><div class="gridwrap"><div class="grid" style="--n:${BJ.ROWS[kd].length}"><span class="you">You</span>${BJ.UPS.map(u => `<span class="${on?.up === u ? 'hit' : ''}">${u === 11 ? 'A' : u}</span>`).join('')}${cells}</div></div>
  <div class="key">${Object.keys(MEAN).filter(c => seen.has(c)).map(c => `<span><i class="c${c[0]}">${c}</i>${MEAN[c]}</span>`).join('')}</div>
  ${w ? `<div class="bar"><button class="go" data-a="unwhy">${w.from === 'play' ? 'Back to the hand' : 'Back to the drill'}</button></div>` : ''}</div>`;
  if (w) { const g = $('.gridwrap'), m = $('.grid .me'); if (m) g.scrollTop += m.getBoundingClientRect().top - g.getBoundingClientRect().top - (g.clientHeight - m.offsetHeight) / 2; } // on a short screen, bring the square into view
}
const showMe = (key, want, from) => { U.why = { key, want, from }; U.ch = BJ.parse(key).k; U.tab = 'chart'; };

// ---------- rules ----------
function viewRules() {
  const opt = (k, title, note, opts) => `<div class="opt"><div><b>${title}</b>${note ? `<br><small>${note}</small>` : ''}</div><div class="row">${opts.map(([v, t]) => `<button class="alt" data-a="set" data-k="${k}" data-v='${JSON.stringify(v)}' aria-pressed="${(S.set[k] ?? BJ.SETTINGS[k]) === v}">${t}</button>`).join('')}</div></div>`;
  const yn = [[false, 'No'], [true, 'Yes']];
  main.innerHTML = `<div class="page"><section><h2>Training</h2>
  ${opt('warn', 'When you pick the wrong play', 'Either way it goes on your record.', [['before', 'Stop me first'], ['after', 'Play it, then tell me']])}
  ${opt('tray', 'Discard tray', 'Start with numbers, then take them away as your eye improves.', [['num', 'Numbers'], ['lines', 'Lines only'], ['bare', 'Bare']])}
  ${opt('nag', 'Nudge me when I\u2019m slow', 'Flashes a reminder if you haven\u2019t picked a play. It doesn\u2019t play for you or go on your record.', [[0, 'Off'], [10, 'After 10 seconds'], [5, 'After 5 seconds']])}
  ${opt('pace', 'Dealing speed', '', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])}
  ${opt('grab', 'Dealer picks up the cards', 'Counts from the dealer\u2019s last card. You bet once the cards are gone, and you can always clear them sooner.', [[0, 'When I tap'], [6, 'After 6 seconds'], [3, 'After 3 seconds']])}
  ${opt('every', 'Ask me the count', 'You can also press Quiz me at any point.', [[0, 'Never'], [2, 'Every 2 rounds'], [4, 'Every 4'], [8, 'Every 8']])}
  ${opt('unit', 'Smallest bet at your table', 'Your right bets are worked out from this. See them under Charts, Bets.', [[5, '$5'], [10, '$10'], [15, '$15'], [25, '$25']])}
  ${opt('bets', 'When your bet doesn\u2019t fit the count', 'Either way it goes on your record.', [['before', 'Tell me before the deal'], ['off', 'Just track it']])}
  ${opt('dev', 'Count-based plays', 'Grades you on the 18 plays that change with the true count, such as standing on 16 against 10, and offers insurance, which is right only at +3 or higher. Learn the chart first.', [[false, 'Off'], [true, 'On']])}</section>
  <section><h2>Table</h2><p class="dim">These defaults match the chart in your current app. Changes start with the next deal, and the chart follows them.</p>
  ${opt('decks', 'Decks', '', [[4, '4'], [6, '6'], [8, '8']])}${opt('cut', 'Decks left behind the cut card', '', [[1, '1'], [1.5, '1\u00bd'], [2, '2']])}
  ${opt('h17', 'Dealer on soft 17', '', [[false, 'Stands'], [true, 'Hits']])}${opt('das', 'Double after a split', '', yn)}${opt('ls', 'Late surrender', '', yn)}${opt('pay', 'Blackjack pays', '', [[1.5, '3 to 2'], [1.2, '6 to 5']])}</section>
  <section><h2>Your record</h2><p>${{ ok: 'Saved to your Claude account, so it follows you between devices.', wait: 'Connecting to your saved record\u2026', local: window.T21_HOSTED ? 'Saved on this device only. Clearing your browser data erases it, so copy it somewhere now and then.' : 'Saved in this browser only. Sign in to Claude to carry it between devices.', err: 'Not reaching your Claude account right now. Progress is kept in this browser and will be sent later.' }[cloud]}</p>
  <div class="opt"><div><b>Move my record</b><br><small>Copy it here, then paste it into Train 21 somewhere else. Loading replaces the record there.</small></div>
  <div class="row"><button class="alt" data-a="copy">Copy my record</button></div>
  <textarea id="code" rows="2" aria-label="Record to load" placeholder="Paste a copied record here">${U.code || ''}</textarea><div class="row"><button class="alt" data-a="load">Load this record</button></div></div>
  <div class="row" style="justify-content:flex-start">${U.sure ? '<button class="go" data-a="wipe">Erase everything</button><button class="alt" data-a="nowipe">Keep it</button>' : '<button class="alt" data-a="sure">Erase my record</button>'}<claude-share></claude-share></div></section>
  <section><h2>Keyboard</h2><p>H hit, S stand, D double, P split, R surrender, C count, Q quiz me, space or Enter to deal.</p></section></div>`;
}

// ---------- wiring ----------
let look = '', turned = -1e4;
// Money on the table has left your bankroll until the hand is over and its last card is down.
function bank() {
  const out = G.hands.reduce((a, h) => a + h.bet, 0) + (G.ins || 0);
  return G.phase === 'play' || G.phase === 'ins' ? S.bal - out : U.tab === 'play' && G.phase === 'done' && rest ? S.bal - G.net - out : S.bal;
}
function draw() {
  const f = document.activeElement?.dataset, sc = main.scrollTop, tab = main.dataset.tab;
  if (U.tab !== 'play') { clearTimeout(hurry.t); hurry = {}; }
  document.body.classList.toggle('lefty', !!U.left);
  main.dataset.tab = U.tab; ({ play: viewPlay, drill: viewDrill, record: viewRecord, rules: viewRules, chart: viewChart })[U.tab](); fit();
  if (tab === U.tab) main.scrollTop = sc; else main.scrollTop = 0;
  document.querySelectorAll('nav button').forEach(b => b.dataset.v === U.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const now = U.tab + !!U.left + [...main.querySelectorAll('.todo [data-a],.sheet,.bar [data-a]')].map(e => e.dataset.a || 'sheet'); if (now !== look) { look = now; turned = performance.now(); }
  $('#bal').textContent = usd(bank());
  if (U.sheet && U.tab === 'play') $('#back').focus();
  else if (f?.a) [...document.querySelectorAll(`[data-a="${f.a}"]`)].find(b => b.dataset.v === f.v && b.dataset.k === f.k)?.focus({ preventScroll: true });
  snap();
}
const ON = {
  flip: () => { U.left = !U.left; },
  tab: v => { U.tab = v; U.sure = false; U.why = null; U.pick = null; if (C.st === 'run') { clearTimeout(C.t); C.st = 'idle'; } },
  betkeep: () => { U.sheet = null; deal(true); }, betfix: () => { U.bet = U.sheet.to; U.sheet = null; deal(true); },
  act: choose, deal: () => deal(), sweep: clearTable, chip: v => { const top = BJ.ladder(S.set.unit).at(-1), n = U.bet + +v; U.bet = Math.min(n, top); if (n > top) toast(`${usd(top)} is your top bet.`); }, clear: () => { U.bet = 0; }, leave: () => { if (G.phase === 'play' || G.phase === 'ins') return toast('Finish this hand first, then you can leave.'); G = BJ.table(S.set); shown = new Set(); U.since = 0; U.quiz = null; U.replay = false; U.right = null; toast('New table: fresh shoe, count at 0.'); }, count: () => { U.show = !U.show; },
  hint: () => { const b = judge('?'); U.sheet = { ...b, want: b.act, pick: '?', why: true }; },
  why: () => { const x = U.sheet; if (x.key[0] === 'i') { x.why = true; return; } U.sheet = null; showMe(x.key, x.want, 'play'); }, dwhy: () => showMe(D.fb.key, D.fb.act, 'drill'),
  ch: v => { U.ch = v; }, sq: v => { U.pick = v; if (U.why) U.why = null; }, unwhy: () => { U.tab = U.why.from; U.why = null; }, back: () => { U.sheet = null; }, force: () => play(U.sheet.pick),
  step: (v, k) => { const o = U.tab === 'play' ? U.quiz : C, f = U.tab === 'play' ? k : 'v'; o[f] += +v; if (k === 'left') o[f] = Math.min(Math.max(o[f], 0), G.decks); },
  qgo: () => { const q = U.quiz, k = q.k; q.ok = { rc: q.rc === k.rc, tray: BJ.leftOk(q.left, k.exact) }; q.use = q.ok.tray ? q.left : k.left; q.ok.tc = BJ.tcOk(q.tc, k.rc, q.use, k.left, k.exact); q.near = { rc: BJ.near.rc(q.rc, k.rc, k.exact), left: BJ.near.left(q.left, k.exact, k.rc), tc: BJ.near.tc(q.tc, k.rc / q.use) }; q.done = true; q.from = G.base || null; G.base = { n: (G.past ||= []).length, mid: mid() }; rec({ t: 'chk', ...q.ok, close: !q.ok.rc && q.near.rc }); },
  replay: () => { U.replay = true; }, unreplay: () => { U.replay = false; }, qskip: endQuiz, qnext: endQuiz, quiz: () => { if (!G.pos) toast('Deal a hand first, then I can quiz you.'); else ask(true); },
  dr: v => { clearTimeout(C.t); if (C.st === 'run') C.st = 'idle'; U.dr = v; }, weak: v => { U.weak = v === '1'; nextHand(); }, allhands: () => { U.weak = false; nextHand(); }, dans: answerHand, dnext: nextHand,
  lines: () => { U.lines = !U.lines; }, tans: v => { T.got = +v; rec({ t: 'drill', k: 'tray', ok: BJ.leftOk(+v, T.decks - T.c / 52) }); }, tnext: () => { T = null; },
  cn: v => { C.n = +v; }, cms: v => { C.ms = +v; }, cby: v => { C.by = +v; }, cstop: () => { clearTimeout(C.t); C.st = 'idle'; },
  cgo: () => { C.cards = BJ.newShoe(1).slice(0, C.n); C.is = C.cards.reduce((a, c) => a + BJ.hilo(c), 0); C.i = 0; C.st = 'run'; C.t = setTimeout(tick, C.ms + 300); },
  cans: () => { C.st = 'res'; rec({ t: 'drill', k: 'cnt', ok: C.v === C.is }); },
  cell: v => { U.sel = U.sel === v ? null : v; }, more: () => { U.more = !U.more; }, scope: v => { U.scope = v; }, rv: v => { U.rv = v; U.sure = false; }, fresh: () => { U.sure = false; U.bet = S.set.unit; rec({ t: 'reset', only: 'money' }); toast('Results reset. Your mistakes are still here.'); }, freshm: () => { U.sure = false; U.sel = null; D = null; rec({ t: 'reset', only: 'miss' }); toast('Mistakes reset. Your results are still here.'); }, fp: v => { U.f.p = v; }, fc: v => { U.f.c = v; }, money: () => { ON.tab('record'); U.rv = 'money'; }, fix: () => { U.tab = 'drill'; U.dr = 'hands'; U.weak = true; nextHand(); },
  set: (v, k) => { if (k === 'unit') U.bet = +v; rec({ t: 'set', k, v: JSON.parse(v) }); D = null; T = null; }, copy: () => { const t = BJ.pack(S), no = () => { U.code = t; draw(); $('#code').select(); toast('Select all of the text in the box and copy it.', 5000); };
    try { navigator.clipboard.writeText(t).then(() => toast('Copied. Paste it into the other Train 21.', 4000), no); } catch { no(); } },
  load: () => { const s = BJ.unpack($('#code').value); if (!s) { U.code = ''; return toast('That isn\u2019t a Train 21 record. Copy it again and paste all of it.', 5000); }
    rec({ t: 'load', s }); U.code = ''; D = T = null; toast('Record loaded.'); }, sure: () => { U.sure = true; }, nowipe: () => { U.sure = false; }, wipe: () => { U.sure = false; rec({ t: 'reset' }); D = null; toast('Record erased.'); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled || b.closest('.thumb,.sheet,.bar') && performance.now() - turned < (window.T21_TAP ?? 350)) return; ON[b.dataset.a](b.dataset.v, b.dataset.k); draw(); });
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; const k = e.key.toUpperCase();
  if (U.tab === 'play') {
    if (U.sheet) { if (e.key === 'Escape') { ON.back(); draw(); } return; }
    if (U.quiz) return;
    if (k === 'Q') { ON.quiz(); draw(); return; }
    if ('HSDPR'.includes(k) && G.phase === 'play') { choose(k); draw(); } else if (k === 'C') { ON.count(); draw(); }
    else if ((e.key === ' ' || e.key === 'Enter') && (document.activeElement === document.body || document.activeElement.dataset.a === 'act') && !U.quiz && (G.phase === 'bet' || G.phase === 'done')) { e.preventDefault(); if (G.phase === 'bet' || cleared()) deal(); else if (!rest) clearTable(); draw(); }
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
