// Spielregeln (klassische Kreuz-Variante, 4 Farben, je 4 Figuren).
// Figurenposition (relativ zum eigenen Startfeld):
//   -1      = im Haus (Startbereich)
//   0..39   = auf der Laufbahn (0 = eigenes Startfeld)
//   40..43  = im Ziel

export const COLORS = [
  { name: 'Rot',  fill: '#e23b3b', light: '#f8c9c9', dark: '#8f1d1d' },
  { name: 'Blau', fill: '#2f6fe0', light: '#c6d8f8', dark: '#173f86' },
  { name: 'Grün', fill: '#21a35a', light: '#bfe8cf', dark: '#11633a' },
  { name: 'Gelb', fill: '#f2c314', light: '#fbecb4', dark: '#8e7000' },
];

// 40 Felder im Uhrzeigersinn auf einem 11x11-Raster [spalte, zeile]
export const TRACK = [
  [0,4],[1,4],[2,4],[3,4],[4,4],[4,3],[4,2],[4,1],[4,0],[5,0],
  [6,0],[6,1],[6,2],[6,3],[6,4],[7,4],[8,4],[9,4],[10,4],[10,5],
  [10,6],[9,6],[8,6],[7,6],[6,6],[6,7],[6,8],[6,9],[6,10],[5,10],
  [4,10],[4,9],[4,8],[4,7],[4,6],[3,6],[2,6],[1,6],[0,6],[0,5],
];
export const GOAL = [
  [[1,5],[2,5],[3,5],[4,5]],
  [[5,1],[5,2],[5,3],[5,4]],
  [[9,5],[8,5],[7,5],[6,5]],
  [[5,9],[5,8],[5,7],[5,6]],
];
export const BASE = [
  [[0,0],[1,0],[0,1],[1,1]],
  [[9,0],[10,0],[9,1],[10,1]],
  [[9,9],[10,9],[9,10],[10,10]],
  [[0,9],[1,9],[0,10],[1,10]],
];

export const absField = (p, rel) => (p * 10 + rel) % 40;

export function cellOf(p, i, rel) {
  if (rel < 0) return BASE[p][i];
  if (rel >= 40) return GOAL[p][rel - 40];
  return TRACK[absField(p, rel)];
}

function occupant(s, field) {
  for (let p = 0; p < 4; p++) {
    if (!s.players[p].active) continue;
    const pcs = s.pieces[p];
    for (let i = 0; i < 4; i++) {
      const r = pcs[i];
      if (r >= 0 && r < 40 && absField(p, r) === field) return { p, i };
    }
  }
  return null;
}

function tryMove(s, p, i, d) {
  const pcs = s.pieces[p];
  const from = pcs[i];
  let to;
  if (from === -1) {
    if (d !== 6) return null;
    to = 0;
  } else {
    to = from + d;
  }
  if (to > 43) return null;
  if (to >= 40) {
    // im Ziel darf keine eigene Figur übersprungen oder besetzt werden
    for (let k = Math.max(from + 1, 40); k <= to; k++) {
      if (pcs.includes(k)) return null;
    }
    return { piece: i, from, to, capture: null };
  }
  const occ = occupant(s, absField(p, to));
  if (occ && occ.p === p) return null;
  return { piece: i, from, to, capture: occ };
}

export function legalMoves(s, p, d) {
  const pcs = s.pieces[p];
  const all = [];
  let baseSeen = false;
  for (let i = 0; i < 4; i++) {
    const m = tryMove(s, p, i, d);
    if (!m) continue;
    if (pcs[i] === -1) {
      if (baseSeen) continue; // alle Hausfiguren sind gleichwertig
      baseSeen = true;
    }
    all.push(m);
  }
  const o = s.opts || {};
  // Schlagzwang (optional)
  if (o.captureForced) {
    const caps = all.filter(m => m.capture);
    if (caps.length) return caps;
  }
  // Bei einer 6 muss eine Figur aus dem Haus gesetzt werden, wenn möglich
  const exits = all.filter(m => m.from === -1);
  if (exits.length && o.exitForced !== false) return exits;
  // Das Startfeld muss geräumt werden, solange noch Figuren im Haus sind
  if (pcs.includes(-1) && o.clearStart !== false) {
    const si = pcs.indexOf(0);
    if (si >= 0) {
      const sm = all.filter(m => m.piece === si);
      if (sm.length) return sm;
    }
  }
  return all;
}

// "Festgefahren": keine Figur auf der Bahn und im Ziel nichts mehr beweglich -> 3 Würfe
export function stuck(s, p) {
  if (s.opts && s.opts.threeTries === false) return false;
  const pcs = s.pieces[p];
  if (pcs.some(r => r >= 0 && r < 40)) return false;
  for (let i = 0; i < 4; i++) {
    if (pcs[i] < 40) continue;
    for (let d = 1; d <= 3; d++) if (tryMove(s, p, i, d)) return false;
  }
  return true;
}

export const finished = (s, p) => s.pieces[p].every(r => r >= 40);

function log(s, text) {
  s.log.push(text);
  if (s.log.length > 40) s.log.shift();
}

export function newGame(players, opts = {}) {
  const s = {
    opts,
    players: players.map(pl => ({ ...pl })),
    pieces: [0, 1, 2, 3].map(p => [opts.startOut && players[p].active ? 0 : -1, -1, -1, -1]),
    turn: 0,
    phase: 'roll',
    dice: null,
    rollId: 0,
    tries: 3,
    legal: [],
    ranking: [],
    log: [],
    lastMove: null,
  };
  const first = s.players.findIndex(pl => pl.active);
  s.turn = first;
  s.tries = stuck(s, first) ? 3 : 1;
  log(s, 'Spiel gestartet.');
  return s;
}

function nextTurn(s) {
  let p = s.turn;
  do { p = (p + 1) % 4; } while (!s.players[p].active || s.ranking.includes(p));
  s.turn = p;
  s.phase = 'roll';
  s.legal = [];
  s.tries = stuck(s, p) ? 3 : 1;
}

export function doRoll(s, d) {
  if (s.phase !== 'roll') return false;
  const p = s.turn;
  s.dice = d;
  s.rollId++;
  s.tries--;
  const moves = legalMoves(s, p, d);
  if (moves.length) {
    s.phase = 'move';
    s.legal = moves;
  } else {
    s.legal = [];
    if (s.tries <= 0) {
      log(s, `${s.players[p].name} würfelt ${d} – kein Zug möglich.`);
      nextTurn(s);
    }
  }
  return true;
}

export function doMove(s, piece) {
  if (s.phase !== 'move') return false;
  const m = s.legal.find(x => x.piece === piece);
  if (!m) return false;
  const p = s.turn;
  const name = s.players[p].name;
  if (m.capture) {
    s.pieces[m.capture.p][m.capture.i] = -1;
    log(s, `${name} schlägt ${s.players[m.capture.p].name}! 💥`);
  } else if (m.from === -1) {
    log(s, `${name} setzt eine Figur ins Spiel.`);
  } else if (m.to >= 40 && m.from < 40) {
    log(s, `${name} bringt eine Figur ins Ziel.`);
  }
  s.pieces[p][piece] = m.to;
  s.lastMove = { p, piece, from: m.from, to: m.to, capture: m.capture };
  s.legal = [];

  if (finished(s, p)) {
    s.ranking.push(p);
    log(s, `🏆 ${name} ist fertig (Platz ${s.ranking.length})!`);
    const left = [0, 1, 2, 3].filter(q => s.players[q].active && !s.ranking.includes(q));
    if (left.length <= 1) {
      if (left.length) s.ranking.push(left[0]);
      s.phase = 'over';
      log(s, 'Spiel beendet.');
      return true;
    }
    nextTurn(s);
    return true;
  }
  if (s.dice === 6 && s.opts.sixAgain !== false) {
    s.phase = 'roll';
    s.tries = stuck(s, p) ? 3 : 1;
  } else {
    nextTurn(s);
  }
  return true;
}

// Einfache Bot-Heuristik
export function botChoose(s) {
  const p = s.turn;
  let best = null, bestScore = -Infinity;
  for (const m of s.legal) {
    let sc = Math.random() * 2;
    if (m.capture) sc += 50 + s.pieces[m.capture.p][m.capture.i] * 0.5;
    if (m.from === -1) sc += 30;
    if (m.to >= 40 && m.from < 40) sc += 40;
    if (m.from === 0) sc += 8;
    sc += m.to * 0.4;
    if (m.from >= 0 && m.from < 40 && threatened(s, p, absField(p, m.from))) sc += 12;
    if (m.to < 40 && threatened(s, p, absField(p, m.to))) sc -= 15;
    if (sc > bestScore) { bestScore = sc; best = m; }
  }
  return best ? best.piece : null;
}

function threatened(s, p, field) {
  for (let q = 0; q < 4; q++) {
    if (q === p || !s.players[q].active) continue;
    for (const r of s.pieces[q]) {
      if (r < 0 || r >= 40) continue;
      const dist = (field - absField(q, r) + 40) % 40;
      if (dist >= 1 && dist <= 6 && r + dist < 40) return true;
    }
  }
  return false;
}
