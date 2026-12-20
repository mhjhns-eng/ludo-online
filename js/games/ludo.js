import * as R from './ludo-rules.js';
import { rnd } from '../core/cards.js';

const SVG = 'http://www.w3.org/2000/svg';
const CORNERS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(SVG, tag);
  for (const k in attrs) if (attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
  if (parent) parent.append(e);
  return e;
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

export default {
  id: 'ludo',
  name: 'Ludo',
  icon: '🎲',
  category: 'board',
  minPlayers: 2,
  maxPlayers: 4,
  description: 'Das klassische Würfel-Rennen: Bring alle vier Figuren ins Ziel und wirf gegnerische Figuren raus.',
  botDelay: 650,
  options: [
    { key: 'exitForced', label: 'Bei einer 6 muss rausgesetzt werden', type: 'bool', default: true },
    { key: 'clearStart', label: 'Startfeld muss geräumt werden', type: 'bool', default: true },
    { key: 'threeTries', label: '3 Versuche ohne Figur auf dem Feld', type: 'bool', default: true },
    { key: 'sixAgain', label: 'Nach einer 6 nochmal würfeln', type: 'bool', default: true },
    { key: 'captureForced', label: 'Schlagzwang', type: 'bool', default: false },
    { key: 'startOut', label: 'Jeder startet mit einer Figur draußen', type: 'bool', default: false },
  ],

  setup(players, opts) {
    const n = players.length;
    const corners = CORNERS[n];
    const four = [0, 1, 2, 3].map(c => {
      const pi = corners.indexOf(c);
      return pi >= 0 ? { name: players[pi].name, active: true } : { name: '', active: false };
    });
    const s = R.newGame(four, opts);
    s.corners = corners;
    return s;
  },

  current(s) { return s.phase === 'over' ? -1 : s.corners.indexOf(s.turn); },
  isOver(s) { return s.phase === 'over'; },

  act(s, p, a) {
    const corner = s.corners[p];
    if (s.turn !== corner) return 'Du bist nicht dran.';
    if (a.type === 'roll') return R.doRoll(s, rnd(6) + 1) || 'Jetzt nicht würfeln.';
    if (a.type === 'move') return R.doMove(s, a.piece | 0) || 'Dieser Zug geht nicht.';
    return 'Unbekannte Aktion';
  },

  bot(s) {
    if (s.phase === 'roll') return { type: 'roll' };
    return { type: 'move', piece: R.botChoose(s) };
  },

  view(s, p) {
    const curP = s.corners.indexOf(s.turn);
    const cur = s.players[s.turn];
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (curP === p) status = s.phase === 'roll' ? 'Du bist dran – würfle!' : `${s.dice} gewürfelt – wähle eine Figur`;
    else status = s.phase === 'roll' ? `${cur.name} würfelt …` : `${cur.name} zieht …`;
    let tries = '';
    if (s.phase === 'roll' && R.stuck(s, s.turn)) tries = s.tries === 3 ? '3 Versuche für eine 6' : `noch ${s.tries} ${s.tries === 1 ? 'Versuch' : 'Versuche'}`;
    else if (s.phase === 'roll' && s.dice === 6 && s.lastMove && s.lastMove.p === s.turn) tries = '6 – nochmal würfeln!';
    return {
      g: { pieces: s.pieces, active: s.players.map(x => x.active), turn: s.turn, phase: s.phase, dice: s.dice, rollId: s.rollId, legal: s.legal, lastMove: s.lastMove, myCorner: s.corners[p] ?? -1, tries },
      status,
      log: s.log,
      players: s.corners.map((c, i) => ({
        name: s.players[c].name,
        color: R.COLORS[c].fill,
        turn: s.turn === c && s.phase !== 'over',
        info: (s.ranking.includes(c) ? ['🥇', '🥈', '🥉', '4.'][s.ranking.indexOf(c)] + ' ' : '') + '🏁' + s.pieces[c].filter(r => r >= 40).length,
      })),
      over: s.phase === 'over' ? { title: `🏆 ${s.players[s.ranking[0]].name} gewinnt!`, lines: s.ranking.map(c => s.players[c].name) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    if (!el._ludo) {
      el.innerHTML = `<div class="ludo-wrap"><svg class="ludo-board" viewBox="-0.3 -0.3 11.6 11.6"></svg>
        <div class="dice-row"><button class="dice" aria-label="Würfeln"></button><div class="tries"></div></div></div>`;
      el._ludo = build(el.querySelector('svg'));
      el._ludo.rollId = -1;
      el.querySelector('.dice').onclick = () => el._ludo.onDice && el._ludo.onDice();
    }
    const B = el._ludo;
    const mine = ctx.canAct && g.turn === g.myCorner && g.phase !== 'over';
    B.onPiece = (p, i) => {
      if (mine && g.phase === 'move' && p === g.turn && g.legal.some(m => m.piece === i)) { B.ghost.setAttribute('visibility', 'hidden'); ctx.send({ type: 'move', piece: i }); }
    };
    B.onHover = (p, i) => {
      if (!(mine && g.phase === 'move' && p === g.turn)) return;
      const m = g.legal.find(x => x.piece === i);
      if (!m) return;
      const [c, r] = R.cellOf(p, i, m.to);
      B.ghost.setAttribute('cx', c + 0.5); B.ghost.setAttribute('cy', r + 0.5);
      B.ghost.setAttribute('fill', R.COLORS[p].fill); B.ghost.setAttribute('visibility', 'visible');
    };
    B.onDice = () => { if (mine && g.phase === 'roll') ctx.send({ type: 'roll' }); };

    B.pieces.querySelectorAll('.piece').forEach(pe => {
      const p = +pe.dataset.p, i = +pe.dataset.i;
      if (!g.active[p]) { pe.style.display = 'none'; return; }
      pe.style.display = '';
      const [c, r] = R.cellOf(p, i, g.pieces[p][i]);
      pe.style.transform = `translate(${c + 0.5}px, ${r + 0.5}px)`;
      pe.classList.toggle('legal', mine && g.phase === 'move' && p === g.turn && g.legal.some(m => m.piece === i));
    });
    B.pieces.querySelectorAll('.piece.legal').forEach(pe => B.pieces.append(pe));
    B.marks.innerHTML = '';
    if (g.lastMove && g.lastMove.from >= 0) {
      const [c, r] = R.cellOf(g.lastMove.p, g.lastMove.piece, g.lastMove.from);
      svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.33, class: 'lastfrom' }, B.marks);
    }
    const dice = el.querySelector('.dice');
    if (g.rollId !== B.rollId) {
      dice.innerHTML = '';
      for (let k = 0; k < 9; k++) {
        const s = document.createElement('span');
        if (g.dice && PIPS[g.dice].includes(k)) s.className = 'pip';
        dice.append(s);
      }
      if (B.rollId !== -1 && g.dice) { dice.classList.remove('rolling'); void dice.offsetWidth; dice.classList.add('rolling'); }
      B.rollId = g.rollId;
    }
    const canRoll = mine && g.phase === 'roll';
    dice.disabled = !canRoll;
    dice.classList.toggle('ready', canRoll);
    dice.style.borderColor = R.COLORS[g.turn].fill;
    el.querySelector('.tries').textContent = g.tries;
  },
};

function build(board) {
  // Hausbereiche
  R.BASE.forEach((cells, p) => {
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    svgEl('rect', { x: Math.min(...xs) - 0.05, y: Math.min(...ys) - 0.05, width: 2.1, height: 2.1, rx: 0.5, fill: R.COLORS[p].light, stroke: R.COLORS[p].fill, 'stroke-width': 0.06 }, board);
  });
  const pts = R.TRACK.map(([c, r]) => `${c + 0.5},${r + 0.5}`).join(' ');
  svgEl('polygon', { points: pts, fill: 'none', stroke: '#8a6d42', 'stroke-width': 0.12, 'stroke-linejoin': 'round' }, board);
  R.TRACK.forEach(([c, r], idx) => {
    const startOf = idx % 10 === 0 ? idx / 10 : -1;
    svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.4, class: 'cell' + (startOf < 0 ? ' track' : ''), fill: startOf >= 0 ? R.COLORS[startOf].fill : undefined }, board);
    if (startOf >= 0) {
      const t = svgEl('text', { x: c + 0.5, y: r + 0.62, 'text-anchor': 'middle', 'font-size': 0.36, fill: '#fff', 'font-weight': 700, 'pointer-events': 'none' }, board);
      t.textContent = 'A';
    }
  });
  R.GOAL.forEach((cells, p) => cells.forEach(([c, r]) => svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.4, class: 'cell', fill: R.COLORS[p].light }, board)));
  R.BASE.forEach(cells => cells.forEach(([c, r]) => svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.38, class: 'cell', fill: '#fffdf7' }, board)));
  const mid = svgEl('text', { x: 5.5, y: 5.78, 'text-anchor': 'middle', 'font-size': 0.8 }, board);
  mid.textContent = '🎲';
  const B = {};
  B.marks = svgEl('g', {}, board);
  B.ghost = svgEl('circle', { r: 0.3, class: 'target-ghost', visibility: 'hidden' }, board);
  B.pieces = svgEl('g', {}, board);
  for (let p = 0; p < 4; p++) for (let i = 0; i < 4; i++) {
    const g = svgEl('g', { class: 'piece', 'data-p': p, 'data-i': i }, B.pieces);
    svgEl('ellipse', { cx: 0.04, cy: 0.1, rx: 0.32, ry: 0.24, fill: 'rgba(0,0,0,.25)' }, g);
    svgEl('circle', { r: 0.31, class: 'body', fill: R.COLORS[p].fill }, g);
    svgEl('circle', { r: 0.16, fill: R.COLORS[p].dark, opacity: 0.35 }, g);
    svgEl('circle', { cx: -0.1, cy: -0.11, r: 0.08, fill: '#fff', opacity: 0.6 }, g);
    svgEl('circle', { r: 0.42, class: 'ring' }, g);
    g.addEventListener('click', () => B.onPiece && B.onPiece(p, i));
    g.addEventListener('mouseenter', () => B.onHover && B.onHover(p, i));
    g.addEventListener('mouseleave', () => B.ghost.setAttribute('visibility', 'hidden'));
  }
  return B;
}
