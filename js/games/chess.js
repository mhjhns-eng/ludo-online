// Schach – vollständige Regeln, Uhr, Bot (Alpha-Beta)
import { rnd, esc } from '../core/cards.js';

// Eigene Figuren als SVG (sehen auf jedem Gerät gleich aus, unabhängig von Schriftarten)
const SHAPES = {
  p: '<path d="M22.5 9a4.5 4.5 0 0 0-3.6 7.2A6 6 0 0 0 16 21.5c0 2 .9 3.7 2.3 4.8C15.4 27.4 11 31.5 11 38.5h23c0-7-4.4-11.1-7.3-12.2A6 6 0 0 0 29 21.5a6 6 0 0 0-2.9-5.3A4.5 4.5 0 0 0 22.5 9z"/>',
  r: '<path d="M9 39h27v-3H9zM12 36v-4h21v4zM11 14V9h4v2h5V9h5v2h5V9h4v5zM34 14l-3 3H14l-3-3zM31 17v12.5H14V17zM31 29.5l1.5 2.5h-20l1.5-2.5z"/>',
  n: '<path d="M13 38.5h20v-4c0-9-2-17-8-22l-2-4-2 3.5c-4.5 1-8.5 5-10.5 10l-1 3.5 3 2.5 4.5-3.5 2.5.8c-4 4.5-6.5 8.5-6.5 13.2z"/><circle class="d" cx="18.5" cy="17.5" r="1.4"/>',
  b: '<path d="M14 38.5h17l-1.2-3.5H15.2zM17 35c-.8-3.5.3-6.5 2.3-8.5-3-1.8-4.3-4.6-4.3-7.6 0-4.3 3.7-8.2 7.5-10.4 3.8 2.2 7.5 6.1 7.5 10.4 0 3-1.3 5.8-4.3 7.6 2 2 3.1 5 2.3 8.5z"/><circle cx="22.5" cy="6.5" r="2.3"/><path class="d" d="M21 15.5l4 4.5M19 26.5h7" fill="none"/>',
  q: '<path d="M10 38.5h25l-2-5.5H12zM12 33l-2.2-16.5 6.2 8.5 3-12.5 3.5 11.5 3.5-11.5 3 12.5 6.2-8.5L33 33z"/><circle cx="9.5" cy="15" r="2.3"/><circle cx="19" cy="11" r="2.3"/><circle cx="26" cy="11" r="2.3"/><circle cx="35.5" cy="15" r="2.3"/>',
  k: '<path d="M11 38.5h23l-2-5.5H13zM13 33c-3.2-6-3-13.5 3-14.5 3 0 5 3 6.5 5 1.5-2 3.5-5 6.5-5 6 1 6.2 8.5 3 14.5z"/><path d="M22.5 6v9M18.5 9.5h8" fill="none" stroke-width="2.4"/>',
};
function pieceSVG(pc) {
  const w = isW(pc);
  return `<svg class="cp" viewBox="0 0 45 45" fill="${w ? '#fbfbf7' : '#262626'}" stroke="${w ? '#1d1d1d' : '#000'}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" style="--d:${w ? '#1d1d1d' : '#d8d8d8'}">${SHAPES[pc.toLowerCase()]}</svg>`;
}
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const NAMES = { q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' };
const FILES = 'abcdefgh';

const isW = pc => pc && pc === pc.toUpperCase();
const colorOf = pc => (pc ? (isW(pc) ? 'w' : 'b') : null);
const sqName = i => FILES[i % 8] + (8 - Math.floor(i / 8));

function initialBoard() {
  const b = Array(64).fill('');
  const back = 'rnbqkbnr';
  for (let c = 0; c < 8; c++) {
    b[c] = back[c]; b[8 + c] = 'p';
    b[48 + c] = 'P'; b[56 + c] = back[c].toUpperCase();
  }
  return b;
}

const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function attacked(b, sq, by) {
  const r = Math.floor(sq / 8), c = sq % 8;
  const own = by === 'w' ? x => x === x.toUpperCase() : x => x === x.toLowerCase();
  const pc = t => (b[t] && own(b[t]) ? b[t].toLowerCase() : null);
  // Bauern
  const pr = by === 'w' ? r + 1 : r - 1;
  for (const dc of [-1, 1]) {
    const cc = c + dc;
    if (pr >= 0 && pr < 8 && cc >= 0 && cc < 8 && pc(pr * 8 + cc) === 'p') return true;
  }
  for (const [dr, dc] of KN) {
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && pc(rr * 8 + cc) === 'n') return true;
  }
  for (const [dr, dc] of KG) {
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && pc(rr * 8 + cc) === 'k') return true;
  }
  for (const [dirs, kinds] of [[DIAG, 'bq'], [ORTH, 'rq']]) {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
        const t = rr * 8 + cc;
        if (b[t]) { const k = pc(t); if (k && kinds.includes(k)) return true; break; }
        rr += dr; cc += dc;
      }
    }
  }
  return false;
}

function pseudoMoves(P) {
  const { b, turn, castle, ep } = P;
  const moves = [];
  const mine = turn === 'w' ? isW : x => x && !isW(x);
  for (let sq = 0; sq < 64; sq++) {
    const pc = b[sq];
    if (!pc || !mine(pc)) continue;
    const r = Math.floor(sq / 8), c = sq % 8, k = pc.toLowerCase();
    const add = (to, extra = {}) => {
      if (k === 'p' && (to < 8 || to >= 56)) for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from: sq, to, promo: pr, ...extra });
      else moves.push({ from: sq, to, ...extra });
    };
    if (k === 'p') {
      const dir = turn === 'w' ? -1 : 1, start = turn === 'w' ? 6 : 1;
      const one = sq + dir * 8;
      if (!b[one]) {
        add(one);
        if (r === start && !b[one + dir * 8]) moves.push({ from: sq, to: one + dir * 8, double: true });
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc; if (cc < 0 || cc > 7) continue;
        const t = (r + dir) * 8 + cc;
        if (b[t] && colorOf(b[t]) !== turn) add(t);
        else if (t === ep) moves.push({ from: sq, to: t, ep: true });
      }
    } else if (k === 'n' || k === 'k') {
      for (const [dr, dc] of k === 'n' ? KN : KG) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        const t = rr * 8 + cc;
        if (!b[t] || colorOf(b[t]) !== turn) add(t);
      }
      if (k === 'k') {
        const opp = turn === 'w' ? 'b' : 'w';
        const row = turn === 'w' ? 56 : 0;
        if (sq === row + 4 && !attacked(b, sq, opp)) {
          if (castle[turn === 'w' ? 'K' : 'k'] && !b[row + 5] && !b[row + 6] && !attacked(b, row + 5, opp) && !attacked(b, row + 6, opp))
            moves.push({ from: sq, to: row + 6, castle: 'k' });
          if (castle[turn === 'w' ? 'Q' : 'q'] && !b[row + 3] && !b[row + 2] && !b[row + 1] && !attacked(b, row + 3, opp) && !attacked(b, row + 2, opp))
            moves.push({ from: sq, to: row + 2, castle: 'q' });
        }
      }
    } else {
      const dirs = k === 'b' ? DIAG : k === 'r' ? ORTH : DIAG.concat(ORTH);
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const t = rr * 8 + cc;
          if (b[t]) { if (colorOf(b[t]) !== turn) add(t); break; }
          add(t);
          rr += dr; cc += dc;
        }
      }
    }
  }
  return moves;
}

function makeMove(P, m) {
  const b = P.b.slice();
  const pc = b[m.from];
  const captured = m.ep ? b[m.to + (P.turn === 'w' ? 8 : -8)] : b[m.to];
  b[m.to] = m.promo ? (P.turn === 'w' ? m.promo.toUpperCase() : m.promo) : pc;
  b[m.from] = '';
  if (m.ep) b[m.to + (P.turn === 'w' ? 8 : -8)] = '';
  if (m.castle) {
    const row = P.turn === 'w' ? 56 : 0;
    if (m.castle === 'k') { b[row + 5] = b[row + 7]; b[row + 7] = ''; }
    else { b[row + 3] = b[row]; b[row] = ''; }
  }
  const castle = { ...P.castle };
  if (pc === 'K') castle.K = castle.Q = false;
  if (pc === 'k') castle.k = castle.q = false;
  for (const [sq, key] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']]) if (m.from === sq || m.to === sq) castle[key] = false;
  return {
    b, castle,
    turn: P.turn === 'w' ? 'b' : 'w',
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: pc.toLowerCase() === 'p' || captured ? 0 : P.half + 1,
    captured,
  };
}

const kingSq = (b, side) => b.indexOf(side === 'w' ? 'K' : 'k');
const inCheck = P => attacked(P.b, kingSq(P.b, P.turn), P.turn === 'w' ? 'b' : 'w');

function legalMoves(P) {
  return pseudoMoves(P).filter(m => {
    const N = makeMove(P, m);
    return !attacked(N.b, kingSq(N.b, P.turn), N.turn);
  });
}

const posKey = P => P.b.map(x => x || '.').join('') + P.turn + ['K', 'Q', 'k', 'q'].filter(k => P.castle[k]).join('') + P.ep;

function insufficient(b) {
  const pcs = b.filter(x => x && x.toLowerCase() !== 'k');
  if (pcs.length === 0) return true;
  if (pcs.length === 1 && 'nbNB'.includes(pcs[0])) return true;
  return false;
}

function san(P, m, legal) {
  const pc = P.b[m.from], k = pc.toLowerCase();
  if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
  let s = '';
  const cap = P.b[m.to] || m.ep;
  if (k === 'p') s = (cap ? FILES[m.from % 8] + 'x' : '') + sqName(m.to) + (m.promo ? '=' + m.promo.toUpperCase() : '');
  else {
    s = k.toUpperCase().replace('N', 'S').replace('B', 'L').replace('R', 'T').replace('Q', 'D');
    const others = legal.filter(o => o.to === m.to && o.from !== m.from && P.b[o.from] === pc);
    if (others.length) s += others.some(o => o.from % 8 === m.from % 8) ? sqName(m.from)[1] : FILES[m.from % 8];
    s += (cap ? 'x' : '') + sqName(m.to);
  }
  const N = makeMove(P, m);
  if (inCheck(N)) s += legalMoves(N).length ? '+' : '#';
  return s;
}

// ---------- Bot ----------
const PST_P = [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0];
const PST_N = [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50];
const PST_C = [-10, -5, 0, 0, 0, 0, -5, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 5, 10, 10, 10, 10, 5, 0, 0, 5, 10, 15, 15, 10, 5, 0, 0, 5, 10, 15, 15, 10, 5, 0, 0, 5, 10, 10, 10, 10, 5, 0, -5, 0, 5, 5, 5, 5, 0, -5, -10, -5, 0, 0, 0, 0, -5, -10];
const PST_K = [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20];

function evaluate(b) {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const pc = b[i]; if (!pc) continue;
    const k = pc.toLowerCase(), w = pc !== k;
    const idx = w ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8);
    const pst = k === 'p' ? PST_P[idx] : k === 'n' ? PST_N[idx] : k === 'k' ? PST_K[idx] : PST_C[idx] / 2;
    s += (w ? 1 : -1) * (VAL[k] + pst);
  }
  return s;
}

function search(P, depth, alpha, beta, ply) {
  const moves = legalMoves(P);
  if (!moves.length) return inCheck(P) ? -100000 + ply : 0;
  if (depth === 0) return (P.turn === 'w' ? 1 : -1) * evaluate(P.b);
  moves.sort((a, c) => (P.b[c.to] ? VAL[P.b[c.to].toLowerCase()] : 0) - (P.b[a.to] ? VAL[P.b[a.to].toLowerCase()] : 0));
  for (const m of moves) {
    const sc = -search(makeMove(P, m), depth - 1, -beta, -alpha, ply + 1);
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return alpha;
}

function bestMove(P, depth) {
  const moves = legalMoves(P);
  let best = [], bestSc = -Infinity;
  for (const m of moves) {
    const sc = -search(makeMove(P, m), depth - 1, -Infinity, -bestSc + 1, 1) + Math.random() * 12;
    if (sc > bestSc) { bestSc = sc; best = m; }
  }
  return best;
}

// ---------- Spielmodul ----------
function finish(s, result, reason) {
  s.result = result; // 'w' | 'b' | 'draw'
  s.reason = reason;
  s.log.push(result === 'draw' ? `Remis – ${reason}.` : `${s.names[result]} gewinnt – ${reason}.`);
}

function checkEnd(s) {
  const P = s.P;
  const moves = legalMoves(P);
  if (!moves.length) {
    if (inCheck(P)) finish(s, P.turn === 'w' ? 'b' : 'w', 'Schachmatt');
    else finish(s, 'draw', 'Patt');
  } else if (insufficient(P.b)) finish(s, 'draw', 'zu wenig Material');
  else if (P.half >= 100) finish(s, 'draw', '50-Züge-Regel');
  else if ((s.reps[posKey(P)] || 0) >= 3) finish(s, 'draw', 'dreifache Stellungswiederholung');
}

function sideOf(s, p) { return s.white === p ? 'w' : s.white === 1 - p ? 'b' : null; }

function chargeClock(s) {
  if (!s.timed) return true;
  const now = Date.now();
  const side = s.P.turn;
  s.clock[side] -= now - s.turnStart;
  s.turnStart = now;
  if (s.clock[side] <= 0) { s.clock[side] = 0; finish(s, side === 'w' ? 'b' : 'w', 'Zeit abgelaufen'); return false; }
  return true;
}

export default {
  id: 'chess',
  name: 'Schach',
  icon: '♞',
  category: 'board',
  minPlayers: 2,
  maxPlayers: 2,
  defaultPlayers: 2,
  description: 'Das königliche Spiel mit allen Regeln: Rochade, en passant, Bauernumwandlung, Patt und Remis. Mit Bedenkzeit und Computergegner in drei Stärken.',
  botDelay: 400,
  options: [
    { key: 'white', label: 'Weiß spielt', type: 'select', default: 'random', choices: [['random', 'Zufällig'], ['first', 'Spieler 1'], ['second', 'Spieler 2']] },
    { key: 'time', label: 'Bedenkzeit pro Spieler', type: 'select', default: 0, choices: [[0, 'Ohne Uhr'], [3, '3 Minuten'], [5, '5 Minuten'], [10, '10 Minuten'], [15, '15 Minuten'], [30, '30 Minuten']] },
    { key: 'inc', label: 'Zeitbonus pro Zug', type: 'select', default: 0, choices: [[0, 'keiner'], [2, '+2 Sekunden'], [5, '+5 Sekunden'], [10, '+10 Sekunden']] },
    { key: 'level', label: 'Stärke des Bots', type: 'select', default: 2, choices: [[1, 'Leicht'], [2, 'Mittel'], [3, 'Stark']] },
    { key: 'hints', label: 'Mögliche Züge anzeigen', type: 'bool', default: true },
  ],

  setup(players, o) {
    const white = o.white === 'first' ? 0 : o.white === 'second' ? 1 : rnd(2);
    const P = { b: initialBoard(), turn: 'w', castle: { K: true, Q: true, k: true, q: true }, ep: -1, half: 0 };
    const s = {
      P, white, o,
      names: { w: players[white].name, b: players[1 - white].name },
      moves: [], last: null, result: null, reason: '', drawOffer: null,
      reps: { [posKey(P)]: 1 },
      captured: { w: [], b: [] },
      log: [`${players[white].name} spielt Weiß.`],
      timed: o.time > 0,
      clock: { w: o.time * 60000, b: o.time * 60000 },
      turnStart: Date.now(),
    };
    return s;
  },

  current(s) { return s.result ? -1 : (s.P.turn === 'w' ? s.white : 1 - s.white); },
  isOver(s) { return !!s.result; },
  autoDelay(s) {
    if (!s.timed || s.result) return 0;
    return Math.max(50, s.clock[s.P.turn] - (Date.now() - s.turnStart) + 30);
  },
  advance(s) {
    if (!s.timed || s.result) return false;
    if (Date.now() - s.turnStart >= s.clock[s.P.turn]) { chargeClock(s); return true; }
    return false;
  },

  act(s, p, a) {
    if (s.result) return 'Das Spiel ist vorbei.';
    const side = sideOf(s, p);
    if (a.type === 'resign') { finish(s, side === 'w' ? 'b' : 'w', `${s.names[side]} gibt auf`); return true; }
    if (a.type === 'offer') {
      if (s.drawOffer) return 'Es gibt schon ein Remisangebot.';
      s.drawOffer = side; s.log.push(`${s.names[side]} bietet Remis an.`); return true;
    }
    if (a.type === 'accept') {
      if (!s.drawOffer || s.drawOffer === side) return 'Kein Angebot.';
      finish(s, 'draw', 'Remis vereinbart'); return true;
    }
    if (a.type === 'decline') {
      if (!s.drawOffer || s.drawOffer === side) return 'Kein Angebot.';
      s.drawOffer = null; s.log.push(`${s.names[side]} lehnt Remis ab.`); return true;
    }
    if (a.type !== 'move') return 'Unbekannte Aktion';
    if (side !== s.P.turn) return 'Du bist nicht am Zug.';
    const legal = legalMoves(s.P);
    const m = legal.find(x => x.from === a.from && x.to === a.to && (!x.promo || x.promo === (a.promo || 'q')));
    if (!m) return 'Ungültiger Zug.';
    if (!chargeClock(s)) return true;
    if (s.timed && s.o.inc) s.clock[side] += s.o.inc * 1000;
    const notation = san(s.P, m, legal);
    const N = makeMove(s.P, m);
    if (N.captured) s.captured[side].push(N.captured);
    delete N.captured;
    s.P = N;
    s.moves.push(notation);
    s.last = { from: m.from, to: m.to };
    if (s.drawOffer && s.drawOffer !== side) s.drawOffer = null;
    const k = posKey(N);
    s.reps[k] = (s.reps[k] || 0) + 1;
    checkEnd(s);
    return true;
  },

  bot(s, p) {
    const side = sideOf(s, p);
    if (s.drawOffer && s.drawOffer !== side) {
      const ev = evaluate(s.P.b) * (side === 'w' ? 1 : -1);
      return { type: ev < -150 ? 'accept' : 'decline' };
    }
    const m = bestMove(s.P, [1, 1, 2, 4][s.o.level || 2]);
    return { type: 'move', from: m.from, to: m.to, promo: m.promo };
  },
  botDelayFor: 400,

  view(s, p) {
    const side = sideOf(s, p);
    const turn = s.P.turn;
    const legal = !s.result && side === turn ? legalMoves(s.P).map(m => [m.from, m.to, m.promo || '']) : [];
    let status;
    if (s.result) status = s.result === 'draw' ? `Remis (${s.reason})` : `${s.names[s.result]} gewinnt (${s.reason})`;
    else if (side === turn) status = inCheck(s.P) ? 'Schach! Du bist am Zug.' : 'Du bist am Zug.';
    else status = `${s.names[turn]} (${turn === 'w' ? 'Weiß' : 'Schwarz'}) ist am Zug …`;
    const val = arr => arr.reduce((a, x) => a + VAL[x.toLowerCase()], 0) / 100;
    return {
      g: {
        b: s.P.b, turn, side, legal, last: s.last, check: inCheck(s.P) ? kingSq(s.P.b, turn) : -1,
        moves: s.moves, captured: s.captured, drawOffer: s.drawOffer, result: s.result, hints: s.o.hints !== false,
        timed: s.timed, clock: s.clock, turnStart: s.turnStart, names: s.names,
      },
      status,
      log: s.log,
      players: [0, 1].map(pi => {
        const sd = pi === s.white ? 'w' : 'b';
        return { name: s.names[sd], color: sd === 'w' ? '#fff' : '#222', turn: !s.result && turn === sd, info: (sd === 'w' ? 'Weiß' : 'Schwarz') + (val(s.captured[sd]) ? ` · +${val(s.captured[sd])}` : '') };
      }),
      over: s.result ? {
        title: s.result === 'draw' ? '🤝 Remis' : `🏆 ${s.names[s.result]} gewinnt!`,
        lines: [s.reason, `${s.moves.length} Halbzüge gespielt`], plain: true,
      } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    const flip = g.side === 'b';
    if (!el._chess) {
      el.innerHTML = `<div class="chess-wrap">
        <div class="clock top"></div>
        <div class="chess-board"></div>
        <div class="clock bottom"></div>
        <div class="chess-bar"><button class="btn small" data-a="offer">½ Remis anbieten</button><button class="btn small" data-a="resign">🏳 Aufgeben</button></div>
        <div class="chess-offer hidden">Remis angeboten: <button class="btn small primary" data-a="accept">Annehmen</button><button class="btn small" data-a="decline">Ablehnen</button></div>
        <div class="chess-moves"></div>
        <div class="promo hidden"></div>
      </div>`;
      el._chess = { sel: -1 };
      el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
        if (b.dataset.a === 'resign' && !confirm('Wirklich aufgeben?')) return;
        el._chess.send({ type: b.dataset.a });
      });
    }
    const st = el._chess;
    st.send = ctx.send;
    const boardEl = el.querySelector('.chess-board');
    const mine = ctx.canAct && !g.result && g.side === g.turn;
    if (!mine) st.sel = -1;
    const targets = st.sel >= 0 ? g.legal.filter(m => m[0] === st.sel) : [];
    let h = '';
    for (let vi = 0; vi < 64; vi++) {
      const i = flip ? 63 - vi : vi;
      const r = Math.floor(i / 8), c = i % 8;
      const pc = g.b[i];
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      if (g.last && (g.last.from === i || g.last.to === i)) cls.push('last');
      if (st.sel === i) cls.push('sel');
      if (g.check === i) cls.push('check');
      if (targets.some(m => m[1] === i)) cls.push(pc ? 'cap' : 'tgt');
      if (!g.hints) cls.push('nohint');
      let coord = '';
      if ((flip ? r === 0 : r === 7)) coord += `<span class="cf">${FILES[c]}</span>`;
      if ((flip ? c === 7 : c === 0)) coord += `<span class="cr">${8 - r}</span>`;
      h += `<div class="${cls.join(' ')}" data-sq="${i}">${pc ? pieceSVG(pc) : ''}${coord}</div>`;
    }
    boardEl.innerHTML = h;
    boardEl.onclick = e => {
      const sqEl = e.target.closest('[data-sq]');
      if (!sqEl || !mine) return;
      const sq = +sqEl.dataset.sq;
      const tg = g.legal.filter(m => m[0] === st.sel && m[1] === sq);
      if (st.sel >= 0 && tg.length) {
        const from = st.sel;
        st.sel = -1;
        if (tg.length > 1) {
          const pr = el.querySelector('.promo');
          const w = g.side === 'w';
          pr.innerHTML = 'Umwandeln in: ' + ['q', 'r', 'b', 'n'].map(k => `<button class="btn" data-p="${k}" title="${NAMES[k]}">${pieceSVG(w ? k.toUpperCase() : k)}</button>`).join('');
          pr.classList.remove('hidden');
          pr.onclick = ev => {
            const b = ev.target.closest('[data-p]'); if (!b) return;
            pr.classList.add('hidden');
            ctx.send({ type: 'move', from, to: sq, promo: b.dataset.p });
          };
          return;
        }
        ctx.send({ type: 'move', from, to: sq });
        return;
      }
      st.sel = g.legal.some(m => m[0] === sq) ? (st.sel === sq ? -1 : sq) : -1;
      this.render(el, v, ctx);
    };
    const offer = el.querySelector('.chess-offer');
    offer.classList.toggle('hidden', !(g.drawOffer && g.drawOffer !== g.side && g.side && !g.result));
    el.querySelector('.chess-bar').style.display = g.side && !g.result && ctx.canAct ? '' : 'none';
    el.querySelector('[data-a="offer"]').disabled = !!g.drawOffer;
    // Zugliste
    let ml = '';
    for (let i = 0; i < g.moves.length; i += 2) ml += `<span><b>${i / 2 + 1}.</b> ${esc(g.moves[i])} ${esc(g.moves[i + 1] || '')}</span> `;
    const mv = el.querySelector('.chess-moves');
    mv.innerHTML = ml || '<i>Noch keine Züge</i>';
    mv.scrollTop = mv.scrollHeight;
    this.tick(el, v, ctx);
  },

  tick(el, v, ctx) {
    const g = v.g;
    const flip = g.side === 'b';
    const fmt = ms => { ms = Math.max(0, ms); const t = Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
    for (const [pos, sd] of [['top', flip ? 'w' : 'b'], ['bottom', flip ? 'b' : 'w']]) {
      const c = el.querySelector('.clock.' + pos);
      if (!c) continue;
      let ms = g.clock[sd];
      if (g.timed && !g.result && g.turn === sd) ms -= ctx.now() - g.turnStart;
      c.innerHTML = `<span class="cn">${pieceSVG(sd === 'w' ? 'K' : 'k').replace('class="cp"', 'class="cp mini"')} ${esc(g.names[sd])}</span>${g.timed ? `<span class="ct ${ms < 20000 ? 'low' : ''}">${fmt(ms)}</span>` : ''}`;
      c.classList.toggle('active', !g.result && g.turn === sd);
    }
  },
};

export const _test = { legalMoves, makeMove, initialBoard, inCheck };
