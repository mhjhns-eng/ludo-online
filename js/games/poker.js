// Texas Hold'em (No Limit) mit Nebentöpfen
import { makeDeck, cardHTML, esc, pushLog, rnd } from '../core/cards.js';

const CAT = ['Höchste Karte', 'Paar', 'Zwei Paare', 'Drilling', 'Straße', 'Flush', 'Full House', 'Vierling', 'Straight Flush'];

function eval5(cs) {
  const rs = cs.map(c => c.r).sort((a, b) => b - a);
  const flush = cs.every(c => c.s === cs[0].s);
  let uniq = [...new Set(rs)];
  let straight = 0;
  if (uniq.length === 5) {
    if (rs[0] - rs[4] === 4) straight = rs[0];
    else if (rs[0] === 14 && rs[1] === 5) straight = 5;
  }
  const cnt = {};
  rs.forEach(r => cnt[r] = (cnt[r] || 0) + 1);
  const groups = Object.entries(cnt).map(([r, n]) => [n, +r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const kick = groups.map(g => g[1]);
  if (straight && flush) return [8, straight];
  if (groups[0][0] === 4) return [7, ...kick];
  if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...kick];
  if (flush) return [5, ...rs];
  if (straight) return [4, straight];
  if (groups[0][0] === 3) return [3, ...kick];
  if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...kick];
  if (groups[0][0] === 2) return [1, ...kick];
  return [0, ...rs];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
export function best7(cards) {
  let best = null;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const five = cards.filter((_, i) => i !== a && i !== b);
    if (n === 6 && b !== n - 1) continue;
    const v = eval5(n === 5 ? cards : five);
    if (!best || cmp(v, best) > 0) best = v;
    if (n === 5) return best;
  }
  return best;
}
function bestOf(cards) {
  if (cards.length <= 5) return eval5(cards.slice(0, 5));
  let best = null;
  const idx = [];
  const rec = (start) => {
    if (idx.length === 5) { const v = eval5(idx.map(i => cards[i])); if (!best || cmp(v, best) > 0) best = v; return; }
    for (let i = start; i < cards.length; i++) { idx.push(i); rec(i + 1); idx.pop(); }
  };
  rec(0);
  return best;
}

const live = s => s.chips.map((_, i) => i).filter(i => !s.out[i]);
const inHand = s => live(s).filter(i => !s.folded[i]);
const canAct = (s, i) => !s.out[i] && !s.folded[i] && s.chips[i] > 0;

function nextLive(s, i, pred = j => !s.out[j]) {
  const n = s.chips.length;
  for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (pred(j)) return j; }
  return -1;
}

function post(s, p, amt) {
  const a = Math.min(amt, s.chips[p]);
  s.chips[p] -= a; s.bet[p] += a; s.total[p] += a;
  return a;
}

function startHand(s) {
  const n = s.chips.length;
  s.handNo++;
  if (s.o.blindUp && s.handNo > 1 && (s.handNo - 1) % s.o.blindUp === 0) {
    s.bb *= 2;
    pushLog(s, `Die Blinds steigen auf ${s.bb / 2}/${s.bb}.`);
  }
  s.deck = makeDeck();
  s.board = [];
  s.hole = s.chips.map(() => []);
  s.bet = Array(n).fill(0);
  s.total = Array(n).fill(0);
  s.folded = s.out.slice();
  s.acted = Array(n).fill(false);
  s.shown = [];
  s.results = null;
  s.street = 0;
  s.dealer = nextLive(s, s.dealer);
  for (const i of live(s)) s.hole[i] = [s.deck.pop(), s.deck.pop()];
  const heads = live(s).length === 2;
  const sb = heads ? s.dealer : nextLive(s, s.dealer);
  const bb = nextLive(s, sb);
  post(s, sb, s.bb / 2);
  post(s, bb, s.bb);
  s.cur = s.bb;
  s.minRaise = s.bb;
  s.toAct = nextLive(s, bb, j => canAct(s, j));
  s.phase = 'bet';
  pushLog(s, `— Hand ${s.handNo}: ${s.names[s.dealer]} gibt. Blinds ${s.bb / 2}/${s.bb} —`);
  checkRoundDone(s);
}

function roundDone(s) {
  const actors = inHand(s).filter(i => s.chips[i] > 0);
  return actors.every(i => s.acted[i] && s.bet[i] === s.cur);
}

function checkRoundDone(s) {
  if (inHand(s).length === 1) { return award(s); }
  const actors = inHand(s).filter(i => s.chips[i] > 0);
  if (actors.length === 1 && s.bet[actors[0]] >= s.cur) {
    // alle anderen all-in: Board aufdecken
    while (s.board.length < 5) dealStreet(s);
    return showdown(s);
  }
  if (!roundDone(s)) return;
  if (s.board.length === 5) return showdown(s);
  dealStreet(s);
  s.bet = s.bet.map(() => 0);
  s.cur = 0;
  s.minRaise = s.bb;
  s.acted = s.acted.map(() => false);
  if (inHand(s).filter(i => s.chips[i] > 0).length <= 1) {
    while (s.board.length < 5) dealStreet(s);
    return showdown(s);
  }
  s.toAct = nextLive(s, s.dealer, j => canAct(s, j));
}

function dealStreet(s) {
  if (s.board.length === 0) { s.board.push(s.deck.pop(), s.deck.pop(), s.deck.pop()); pushLog(s, 'Flop.'); }
  else { s.board.push(s.deck.pop()); pushLog(s, s.board.length === 4 ? 'Turn.' : 'River.'); }
}

function award(s) {
  const w = inHand(s)[0];
  const pot = s.total.reduce((a, b) => a + b, 0);
  s.chips[w] += pot;
  pushLog(s, `${s.names[w]} gewinnt ${pot} (alle anderen haben gepasst).`);
  s.results = [{ p: w, won: pot, hand: null }];
  endHand(s);
}

function showdown(s) {
  const players = inHand(s);
  const vals = {};
  for (const p of players) vals[p] = bestOf(s.hole[p].concat(s.board));
  s.shown = players;
  const won = {};
  const levels = [...new Set(s.total.filter(x => x > 0))].sort((a, b) => a - b);
  let prev = 0;
  for (const lv of levels) {
    let pot = 0;
    s.total.forEach(t => { pot += Math.max(0, Math.min(t, lv) - prev); });
    const elig = players.filter(p => s.total[p] >= lv);
    if (!elig.length) { prev = lv; continue; }
    let best = null, winners = [];
    for (const p of elig) {
      const c = best ? cmp(vals[p], best) : 1;
      if (c > 0) { best = vals[p]; winners = [p]; } else if (c === 0) winners.push(p);
    }
    const share = Math.floor(pot / winners.length);
    winners.forEach(p => { won[p] = (won[p] || 0) + share; });
    let rest = pot - share * winners.length;
    for (let k = 1; rest > 0 && k <= s.chips.length; k++) { const j = (s.dealer + k) % s.chips.length; if (winners.includes(j)) { won[j] += rest; rest = 0; } }
    prev = lv;
  }
  s.results = players.map(p => ({ p, won: won[p] || 0, hand: CAT[vals[p][0]] })).sort((a, b) => b.won - a.won);
  for (const p in won) s.chips[p] += won[p];
  for (const r of s.results) if (r.won) pushLog(s, `${s.names[r.p]} gewinnt ${r.won} mit ${r.hand}.`);
  endHand(s);
}

function endHand(s) {
  s.phase = 'showdown';
  s.toAct = -1;
  s.endAt = Date.now();
  for (const i of live(s)) if (s.chips[i] <= 0) { s.out[i] = true; s.elim.push(i); pushLog(s, `${s.names[i]} ist ausgeschieden.`); }
  const left = live(s);
  if (left.length <= 1 || (s.o.hands && s.handNo >= s.o.hands)) {
    s.phase = 'over';
    s.ranking = left.sort((a, b) => s.chips[b] - s.chips[a]).concat(s.elim.slice().reverse());
  }
}

function equity(s, p, iters = 160) {
  const opps = inHand(s).length - 1;
  const known = new Set(s.hole[p].concat(s.board).map(c => c.s * 100 + c.r));
  const pool = [];
  for (let su = 0; su < 4; su++) for (let r = 2; r <= 14; r++) if (!known.has(su * 100 + r)) pool.push({ s: su, r });
  let wins = 0;
  for (let it = 0; it < iters; it++) {
    for (let i = pool.length - 1; i > pool.length - 1 - (opps * 2 + 5 - s.board.length) && i > 0; i--) {
      const j = rnd(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let k = pool.length - 1;
    const board = s.board.concat(Array.from({ length: 5 - s.board.length }, () => pool[k--]));
    const mine = bestOf(s.hole[p].concat(board));
    let lose = false, tie = false;
    for (let o = 0; o < opps; o++) {
      const v = bestOf([pool[k--], pool[k--]].concat(board));
      const c = cmp(v, mine);
      if (c > 0) { lose = true; break; } if (c === 0) tie = true;
    }
    if (!lose) wins += tie ? 0.5 : 1;
  }
  return wins / iters;
}

export default {
  id: 'poker',
  name: 'Poker',
  icon: '♠️',
  category: 'card',
  minPlayers: 2,
  maxPlayers: 8,
  defaultPlayers: 4,
  hidden: true,
  botDelay: 1000,
  description: "Texas Hold'em (No Limit): zwei eigene Karten, fünf Gemeinschaftskarten, bluffen erlaubt. Startchips, Blinds und Blind-Erhöhung einstellbar.",
  options: [
    { key: 'chips', label: 'Startchips', type: 'select', default: 1000, choices: [[500, '500'], [1000, '1.000'], [2000, '2.000'], [5000, '5.000']] },
    { key: 'bb', label: 'Big Blind', type: 'select', default: 20, choices: [[10, '10'], [20, '20'], [50, '50'], [100, '100']] },
    { key: 'blindUp', label: 'Blinds verdoppeln alle', type: 'select', default: 10, choices: [[0, 'nie'], [5, '5 Hände'], [10, '10 Hände'], [20, '20 Hände']] },
    { key: 'hands', label: 'Spielende', type: 'select', default: 0, choices: [[0, 'Bis einer alles hat'], [10, 'Nach 10 Händen'], [20, 'Nach 20 Händen'], [50, 'Nach 50 Händen']] },
    { key: 'pause', label: 'Pause nach jeder Hand', type: 'select', default: 5, choices: [[3, '3 Sekunden'], [5, '5 Sekunden'], [8, '8 Sekunden']] },
  ],

  setup(players, o) {
    const n = players.length;
    const s = {
      o, names: players.map(p => p.name), chips: Array(n).fill(o.chips), out: Array(n).fill(false),
      bb: o.bb, dealer: rnd(n), handNo: 0, elim: [], log: [], phase: 'bet',
    };
    startHand(s);
    return s;
  },
  current(s) { return s.phase === 'bet' ? s.toAct : -1; },
  isOver(s) { return s.phase === 'over'; },
  autoDelay(s) { return s.phase === 'showdown' ? Math.max(50, s.o.pause * 1000 - (Date.now() - s.endAt)) : 0; },
  advance(s, force) {
    if (s.phase !== 'showdown') return false;
    if (!force && Date.now() - s.endAt < s.o.pause * 1000 - 60) return false;
    startHand(s);
    return true;
  },

  act(s, p, a) {
    if (s.phase !== 'bet') return 'Gerade nicht.';
    if (p !== s.toAct) return 'Du bist nicht dran.';
    const need = s.cur - s.bet[p];
    const nm = s.names[p];
    if (a.type === 'fold') { s.folded[p] = true; pushLog(s, `${nm} passt.`); }
    else if (a.type === 'check') { if (need > 0) return 'Du musst mitgehen oder passen.'; pushLog(s, `${nm} schiebt.`); }
    else if (a.type === 'call') {
      if (need <= 0) return 'Nichts zu bezahlen.';
      const paid = post(s, p, need);
      pushLog(s, `${nm} geht mit (${paid})${s.chips[p] === 0 ? ' – All-in!' : ''}.`);
    } else if (a.type === 'raise' || a.type === 'allin') {
      const maxTo = s.bet[p] + s.chips[p];
      let to = a.type === 'allin' ? maxTo : Math.floor(+a.to);
      if (!(to > s.cur)) return 'Erhöhung zu klein.';
      if (to > maxTo) return 'So viele Chips hast du nicht.';
      if (to < s.cur + s.minRaise && to < maxTo) return `Mindestens auf ${s.cur + s.minRaise} erhöhen.`;
      const raise = to - s.cur;
      post(s, p, to - s.bet[p]);
      if (raise >= s.minRaise) { s.minRaise = raise; s.acted = s.acted.map(() => false); }
      s.cur = to;
      pushLog(s, `${nm} erhöht auf ${to}${s.chips[p] === 0 ? ' – All-in!' : ''}.`);
    } else return 'Unbekannte Aktion';
    s.acted[p] = true;
    const boardBefore = s.board.length;
    checkRoundDone(s);
    if (s.phase === 'bet' && s.board.length === boardBefore) {
      s.toAct = nextLive(s, p, j => canAct(s, j) && (!s.acted[j] || s.bet[j] < s.cur));
    }
    return true;
  },

  bot(s, p) {
    const need = s.cur - s.bet[p];
    const pot = s.total.reduce((a, b) => a + b, 0);
    let eq;
    if (!s.board.length) {
      const [a, b] = s.hole[p];
      const hi = Math.max(a.r, b.r), lo = Math.min(a.r, b.r);
      let sc = (hi + lo) / 28;
      if (a.r === b.r) sc += 0.35 + a.r / 40;
      if (a.s === b.s) sc += 0.06;
      if (hi - lo <= 2) sc += 0.04;
      eq = Math.min(0.95, sc * (2 / Math.max(2, inHand(s).length)) * 1.3);
    } else eq = equity(s, p);
    const odds = need / (pot + need || 1);
    const r = Math.random();
    const raiseTo = mult => Math.min(s.bet[p] + s.chips[p], Math.max(s.cur + s.minRaise, Math.round((s.cur + pot * mult) / s.bb) * s.bb));
    const R = mult => { const to = raiseTo(mult); return to > s.cur ? { type: 'raise', to } : need > 0 ? { type: 'call' } : { type: 'check' }; };
    if (eq > 0.75 && r < 0.7) return R(0.8);
    if (eq > 0.55 && r < 0.35) return R(0.5);
    if (need === 0) return r < 0.08 ? R(0.5) : { type: 'check' };
    if (eq >= odds * 1.1 || (r < 0.06 && need < s.chips[p] / 10)) return { type: 'call' };
    return { type: 'fold' };
  },
  fallback(s, p) { this.act(s, p, { type: s.cur > s.bet[p] ? 'fold' : 'check' }); },

  view(s, p) {
    const n = s.chips.length;
    const pot = s.total.reduce((a, b) => a + b, 0);
    const show = i => i === p || (s.shown.includes(i) && s.phase !== 'bet');
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (s.phase === 'showdown') status = 'Hand vorbei – nächste Hand gleich …';
    else if (s.toAct === p) status = s.cur > s.bet[p] ? `Du bist dran: ${s.cur - s.bet[p]} zum Mitgehen` : 'Du bist dran';
    else status = `${s.names[s.toAct]} ist dran …`;
    return {
      g: {
        n, me: p, names: s.names, chips: s.chips, bet: s.bet, folded: s.folded, out: s.out, dealer: s.dealer,
        hole: s.hole.map((h, i) => (h.length ? (show(i) ? h : [{ back: true }, { back: true }]) : [])),
        board: s.board, pot, cur: s.cur, minRaise: s.minRaise, toAct: s.toAct, phase: s.phase, bb: s.bb,
        results: s.results, handNo: s.handNo,
        myHand: p >= 0 && s.hole[p] && s.hole[p].length && s.board.length ? CAT[bestOf(s.hole[p].concat(s.board))[0]] : '',
      },
      status,
      log: s.log,
      players: s.names.map((nm, i) => ({ name: nm, turn: i === s.toAct && s.phase === 'bet', out: s.out[i], info: s.out[i] ? 'raus' : `${s.chips[i]} Chips` })),
      over: s.phase === 'over' ? { title: `🏆 ${s.names[s.ranking[0]]} gewinnt!`, lines: s.ranking.map(i => `${s.names[i]} – ${s.chips[i]} Chips`) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    if (!el._pk) {
      el.innerHTML = `<div class="felt poker">
        <div class="seats-ring"></div>
        <div class="center"><div class="board"></div><div class="pot"></div><div class="result"></div></div>
        <div class="myrow"><div class="myhand"></div><div class="myname"></div></div>
        <div class="actions pk-actions"></div>
      </div>`;
      el._pk = {};
    }
    const me = g.me;
    const n = g.n;
    // Sitzplätze rundherum (ich unten)
    let h = '';
    for (let k = 1; k < n; k++) {
      const i = ((me < 0 ? 0 : me) + k) % n;
      const ang = Math.PI + (k / n) * Math.PI;
      const x = 50 + Math.cos(ang) * 42, y = 52 + Math.sin(ang) * 40;
      h += `<div class="pseat ${g.folded[i] ? 'folded' : ''} ${g.out[i] ? 'out' : ''} ${g.toAct === i && g.phase === 'bet' ? 'turn' : ''}" style="left:${x}%;top:${y}%">
        <div class="pcards">${g.hole[i].map(c => cardHTML(c, { cls: 'small' })).join('')}</div>
        <div class="pname">${i === g.dealer ? '<span class="dbtn">D</span>' : ''}${esc(g.names[i])}</div>
        <div class="pchips">${g.out[i] ? 'raus' : g.chips[i]}</div>
        ${g.bet[i] ? `<div class="pbet">${g.bet[i]}</div>` : ''}</div>`;
    }
    el.querySelector('.seats-ring').innerHTML = h;
    el.querySelector('.board').innerHTML = g.board.map(c => cardHTML(c)).join('') + Array.from({ length: 5 - g.board.length }, () => '<div class="pc slot"></div>').join('');
    el.querySelector('.pot').textContent = `Pot: ${g.pot}`;
    el.querySelector('.result').innerHTML = g.phase !== 'bet' && g.results ? g.results.filter(r => r.won).map(r => `🏆 ${esc(g.names[r.p])} +${r.won}${r.hand ? ' · ' + r.hand : ''}`).join('<br>') : '';
    if (me >= 0) {
      el.querySelector('.myhand').innerHTML = g.hole[me].map(c => cardHTML(c, { cls: 'big' })).join('');
      el.querySelector('.myname').innerHTML = `${me === g.dealer ? '<span class="dbtn">D</span>' : ''}<b>${esc(g.names[me])}</b> · ${g.chips[me]} Chips${g.bet[me] ? ` · Einsatz ${g.bet[me]}` : ''}${g.myHand ? `<br><small>${g.myHand}</small>` : ''}`;
    }
    const act = el.querySelector('.pk-actions');
    const mine = ctx.canAct && g.phase === 'bet' && g.toAct === me;
    if (!mine) { act.innerHTML = ''; el._pk.key = null; return; }
    const key = `${g.handNo}-${g.board.length}-${g.cur}-${g.bet[me]}`;
    if (el._pk.key === key) return;
    el._pk.key = key;
    const need = g.cur - g.bet[me];
    const maxTo = g.bet[me] + g.chips[me];
    const minTo = Math.min(maxTo, g.cur + g.minRaise);
    act.innerHTML = `<button class="btn" data-a="fold">Passen</button>
      ${need > 0 ? `<button class="btn primary" data-a="call">Mitgehen ${Math.min(need, g.chips[me])}</button>` : '<button class="btn primary" data-a="check">Schieben</button>'}
      ${maxTo > g.cur ? `<span class="raise"><input type="range" min="${minTo}" max="${maxTo}" step="${g.bb / 2}" value="${minTo}"><button class="btn" data-a="raise">Erhöhen auf <b>${minTo}</b></button></span>
      <button class="btn" data-a="allin">All-in</button>` : ''}`;
    const rng = act.querySelector('input');
    if (rng) rng.oninput = () => { act.querySelector('[data-a="raise"] b').textContent = rng.value; };
    act.onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const t = b.dataset.a;
      if (t === 'raise') ctx.send({ type: +rng.value >= maxTo ? 'allin' : 'raise', to: +rng.value });
      else ctx.send({ type: t });
    };
  },
};
