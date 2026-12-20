// Dame (8x8) mit einstellbaren Regeln
import { rnd } from '../core/cards.js';

const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const own = (pc, side) => pc && pc.toLowerCase() === side;
const isKing = pc => pc === 'W' || pc === 'B';
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

function initial() {
  const b = Array(64).fill('');
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if ((r + c) % 2 !== 1) continue;
    if (r < 3) b[r * 8 + c] = 'b';
    if (r > 4) b[r * 8 + c] = 'w';
  }
  return b;
}

function captureSeqs(b, from, side, o, pc) {
  const res = [];
  const king = isKing(pc);
  const fwd = side === 'w' ? -1 : 1;
  const dfs = (sq, path, caps) => {
    const r = Math.floor(sq / 8), c = sq % 8;
    let found = false;
    for (const [dr, dc] of DIRS) {
      if (!king && !o.backCapture && dr !== fwd) continue;
      if (king && o.flying) {
        let rr = r + dr, cc = c + dc;
        while (on(rr, cc) && !b[rr * 8 + cc]) { rr += dr; cc += dc; }
        if (!on(rr, cc)) continue;
        const over = rr * 8 + cc;
        if (own(b[over], side) || caps.includes(over) || !b[over]) continue;
        rr += dr; cc += dc;
        while (on(rr, cc) && !b[rr * 8 + cc]) {
          const land = rr * 8 + cc;
          found = true;
          dfs(land, path.concat(land), caps.concat(over));
          rr += dr; cc += dc;
        }
      } else {
        const r1 = r + dr, c1 = c + dc, r2 = r + 2 * dr, c2 = c + 2 * dc;
        if (!on(r2, c2)) continue;
        const over = r1 * 8 + c1, land = r2 * 8 + c2;
        if (!b[over] || own(b[over], side) || caps.includes(over) || b[land]) continue;
        found = true;
        dfs(land, path.concat(land), caps.concat(over));
      }
    }
    if (!found && caps.length) res.push({ path, caps });
  };
  const saved = b[from];
  b[from] = '';
  dfs(from, [from], []);
  b[from] = saved;
  return res;
}

function allMoves(b, side, o) {
  let caps = [], simple = [];
  const fwd = side === 'w' ? -1 : 1;
  for (let sq = 0; sq < 64; sq++) {
    const pc = b[sq];
    if (!own(pc, side)) continue;
    caps = caps.concat(captureSeqs(b, sq, side, o, pc));
    const r = Math.floor(sq / 8), c = sq % 8;
    for (const [dr, dc] of DIRS) {
      if (!isKing(pc) && dr !== fwd) continue;
      let rr = r + dr, cc = c + dc;
      while (on(rr, cc) && !b[rr * 8 + cc]) {
        simple.push({ path: [sq, rr * 8 + cc], caps: [] });
        if (!(isKing(pc) && o.flying)) break;
        rr += dr; cc += dc;
      }
    }
  }
  if (caps.length && o.majority) {
    const mx = Math.max(...caps.map(m => m.caps.length));
    caps = caps.filter(m => m.caps.length === mx);
  }
  if (caps.length && o.forced) return caps;
  return caps.concat(simple);
}

function apply(b, m) {
  const n = b.slice();
  const from = m.path[0], to = m.path[m.path.length - 1];
  let pc = n[from];
  n[from] = '';
  for (const c of m.caps) n[c] = '';
  const r = Math.floor(to / 8);
  if (pc === 'w' && r === 0) pc = 'W';
  if (pc === 'b' && r === 7) pc = 'B';
  n[to] = pc;
  return n;
}

function evaluate(b) {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const pc = b[i]; if (!pc) continue;
    const r = Math.floor(i / 8);
    const v = pc === 'w' ? 100 + (7 - r) * 4 : pc === 'b' ? 100 + r * 4 : 320;
    s += pc.toLowerCase() === 'w' ? v : -v;
  }
  return s;
}

function negamax(b, side, depth, alpha, beta, o) {
  const moves = allMoves(b, side, o);
  if (!moves.length) return -100000 - depth;
  if (depth === 0) return (side === 'w' ? 1 : -1) * evaluate(b);
  moves.sort((x, y) => y.caps.length - x.caps.length);
  const other = side === 'w' ? 'b' : 'w';
  for (const m of moves) {
    const sc = -negamax(apply(b, m), other, depth - 1, -beta, -alpha, o);
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return alpha;
}

export default {
  id: 'dame',
  name: 'Dame',
  icon: '⛀',
  category: 'board',
  minPlayers: 2,
  maxPlayers: 2,
  defaultPlayers: 2,
  description: 'Schlagen, springen, Dame werden: Wer keine Steine oder Züge mehr hat, verliert. Regeln wie Schlagzwang oder lange Damenzüge sind einstellbar.',
  botDelay: 500,
  options: [
    { key: 'forced', label: 'Schlagzwang', type: 'bool', default: true },
    { key: 'backCapture', label: 'Steine dürfen rückwärts schlagen', type: 'bool', default: true },
    { key: 'flying', label: 'Damen ziehen beliebig weit', type: 'bool', default: true },
    { key: 'majority', label: 'Mehrheitsschlag (meiste Steine schlagen)', type: 'bool', default: false },
    { key: 'white', label: 'Weiß beginnt – Weiß spielt', type: 'select', default: 'random', choices: [['random', 'Zufällig'], ['first', 'Spieler 1'], ['second', 'Spieler 2']] },
    { key: 'level', label: 'Stärke des Bots', type: 'select', default: 2, choices: [[1, 'Leicht'], [2, 'Mittel'], [3, 'Stark']] },
  ],

  setup(players, o) {
    const white = o.white === 'first' ? 0 : o.white === 'second' ? 1 : rnd(2);
    return {
      b: initial(), turn: 'w', white, o,
      names: { w: players[white].name, b: players[1 - white].name },
      quiet: 0, last: null, result: null, reason: '',
      log: [`${players[white].name} spielt Weiß und beginnt.`],
    };
  },
  current(s) { return s.result ? -1 : (s.turn === 'w' ? s.white : 1 - s.white); },
  isOver(s) { return !!s.result; },

  act(s, p, a) {
    if (s.result) return 'Vorbei.';
    const side = s.white === p ? 'w' : 'b';
    if (a.type === 'resign') { s.result = side === 'w' ? 'b' : 'w'; s.reason = `${s.names[side]} gibt auf`; s.log.push(s.reason + '.'); return true; }
    if (side !== s.turn) return 'Du bist nicht am Zug.';
    if (a.type !== 'move' || !Array.isArray(a.path)) return 'Ungültig';
    const moves = allMoves(s.b, side, s.o);
    const m = moves.find(x => x.path.length === a.path.length && x.path.every((q, i) => q === a.path[i]));
    if (!m) return 'Ungültiger Zug.';
    const wasMan = !isKing(s.b[m.path[0]]);
    s.b = apply(s.b, m);
    s.last = m.path;
    if (m.caps.length) s.log.push(`${s.names[side]} schlägt ${m.caps.length} Stein${m.caps.length > 1 ? 'e' : ''}.`);
    const to = m.path[m.path.length - 1];
    if (wasMan && isKing(s.b[to])) s.log.push(`${s.names[side]} bekommt eine Dame! 👑`);
    s.quiet = m.caps.length || wasMan ? 0 : s.quiet + 1;
    s.turn = side === 'w' ? 'b' : 'w';
    if (!allMoves(s.b, s.turn, s.o).length) {
      s.result = side;
      s.reason = s.b.some(x => own(x, s.turn)) ? 'Gegner kann nicht mehr ziehen' : 'alle Steine geschlagen';
      s.log.push(`${s.names[side]} gewinnt – ${s.reason}.`);
    } else if (s.quiet >= 50) {
      s.result = 'draw'; s.reason = '50 Züge nur mit Damen ohne Schlagen'; s.log.push('Remis.');
    }
    return true;
  },

  bot(s, p) {
    const side = s.white === p ? 'w' : 'b';
    const moves = allMoves(s.b, side, s.o);
    const depth = [1, 1, 3, 6][s.o.level || 2];
    let best = moves[0], bestSc = -Infinity;
    for (const m of moves) {
      const sc = -negamax(apply(s.b, m), side === 'w' ? 'b' : 'w', depth - 1, -Infinity, -bestSc + 1, s.o) + Math.random() * 10;
      if (sc > bestSc) { bestSc = sc; best = m; }
    }
    return { type: 'move', path: best.path };
  },

  view(s, p) {
    const side = s.white === p ? 'w' : s.white === 1 - p ? 'b' : null;
    const moves = !s.result && side === s.turn ? allMoves(s.b, side, s.o) : [];
    const count = sd => s.b.filter(x => own(x, sd)).length;
    let status;
    if (s.result) status = s.result === 'draw' ? 'Remis' : `${s.names[s.result]} gewinnt`;
    else if (side === s.turn) status = moves.some(m => m.caps.length) && s.o.forced ? 'Du bist am Zug – Schlagzwang!' : 'Du bist am Zug.';
    else status = `${s.names[s.turn]} ist am Zug …`;
    return {
      g: { b: s.b, side, turn: s.turn, moves: moves.map(m => m.path), last: s.last, result: s.result },
      status,
      log: s.log,
      players: [0, 1].map(pi => pi === s.white ? 'w' : 'b').map(sd => ({ name: s.names[sd], color: sd === 'w' ? '#f4ead5' : '#3a2a1c', turn: !s.result && s.turn === sd, info: `${sd === 'w' ? 'Weiß' : 'Schwarz'} · ${count(sd)} Steine` })),
      over: s.result ? { title: s.result === 'draw' ? '🤝 Remis' : `🏆 ${s.names[s.result]} gewinnt!`, lines: [s.reason], plain: true } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    const flip = g.side === 'b';
    if (!el._dame) {
      el.innerHTML = `<div class="chess-wrap"><div class="chess-board dame-board"></div>
        <div class="chess-bar"><button class="btn small" data-a="resign">🏳 Aufgeben</button></div></div>`;
      el._dame = { sel: -1 };
      el.querySelector('[data-a="resign"]').onclick = () => { if (confirm('Wirklich aufgeben?')) el._dame.send({ type: 'resign' }); };
    }
    const st = el._dame;
    st.send = ctx.send;
    const mine = ctx.canAct && !g.result && g.side === g.turn;
    if (!mine) st.sel = -1;
    const dests = st.sel >= 0 ? g.moves.filter(m => m[0] === st.sel) : [];
    const movable = new Set(g.moves.map(m => m[0]));
    let h = '';
    for (let vi = 0; vi < 64; vi++) {
      const i = flip ? 63 - vi : vi;
      const r = Math.floor(i / 8), c = i % 8;
      const pc = g.b[i];
      const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
      if (g.last && g.last.includes(i)) cls.push('last');
      if (st.sel === i) cls.push('sel');
      if (dests.some(m => m[m.length - 1] === i)) cls.push('tgt');
      if (mine && movable.has(i) && st.sel < 0) cls.push('movable');
      h += `<div class="${cls.join(' ')}" data-sq="${i}">${pc ? `<span class="stone ${pc.toLowerCase()} ${isKing(pc) ? 'king' : ''}"></span>` : ''}</div>`;
    }
    const boardEl = el.querySelector('.dame-board');
    boardEl.innerHTML = h;
    boardEl.onclick = e => {
      const sqEl = e.target.closest('[data-sq]');
      if (!sqEl || !mine) return;
      const sq = +sqEl.dataset.sq;
      const opts = dests.filter(m => m[m.length - 1] === sq);
      if (opts.length) {
        opts.sort((a, b) => b.length - a.length);
        st.sel = -1;
        ctx.send({ type: 'move', path: opts[0] });
        return;
      }
      st.sel = movable.has(sq) && st.sel !== sq ? sq : -1;
      this.render(el, v, ctx);
    };
    el.querySelector('.chess-bar').style.display = g.side && !g.result && ctx.canAct ? '' : 'none';
  },
};
