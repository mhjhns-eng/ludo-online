// Schwimmen (31) – mit Leben, Klopfen, Feuer
import { makeDeck, cardHTML, esc, pushLog, backs, SUITS } from '../core/cards.js';

const val = c => (c.r === 14 ? 11 : c.r >= 10 ? 10 : c.r);
export function score(h, o) {
  if (h.length < 3) return 0;
  if (o.feuer && h.every(c => c.r === 14)) return 33;
  if (o.threeKind && h.every(c => c.r === h[0].r)) return 30.5;
  let best = 0;
  for (let s = 0; s < 4; s++) best = Math.max(best, h.filter(c => c.s === s).reduce((a, c) => a + val(c), 0));
  return best;
}
const alive = s => s.lives.map((_, i) => i).filter(i => !s.out[i]);
function nextAlive(s, i) {
  const n = s.lives.length;
  for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (!s.out[j]) return j; }
  return i;
}

function newRound(s) {
  s.deck = makeDeck({ ranks: [7, 8, 9, 10, 11, 12, 13, 14] });
  s.hands = s.lives.map(() => []);
  for (const i of alive(s)) s.hands[i] = [s.deck.pop(), s.deck.pop(), s.deck.pop()];
  s.middle = [s.deck.pop(), s.deck.pop(), s.deck.pop()];
  s.dealer = nextAlive(s, s.dealer);
  s.turn = nextAlive(s, s.dealer);
  s.knocker = -1;
  s.passes = 0;
  s.moves = 0;
  s.phase = 'play';
  s.reveal = null;
  s.roundNo++;
  pushLog(s, `— Runde ${s.roundNo}: ${s.names[s.turn]} beginnt —`);
  checkInstant(s);
}

function checkInstant(s) {
  for (const i of alive(s)) {
    const sc = score(s.hands[i], s.o);
    if (sc >= 31) { pushLog(s, `${s.names[i]} hat ${sc === 33 ? 'FEUER (drei Asse)' : '31'}! 🔥`); endRound(s, i, sc === 33); return true; }
  }
  return false;
}

function endRound(s, instant = -1, feuer = false) {
  const scores = {};
  for (const i of alive(s)) scores[i] = score(s.hands[i], s.o);
  let losers;
  if (feuer) losers = alive(s).filter(i => i !== instant);
  else {
    const min = Math.min(...Object.values(scores));
    losers = alive(s).filter(i => scores[i] === min);
    if (s.o.knockPenalty && s.knocker >= 0 && losers.includes(s.knocker)) losers = [s.knocker];
  }
  for (const i of losers) {
    if (s.lives[i] > 0) { s.lives[i]--; pushLog(s, `${s.names[i]} verliert ein Leben (${scores[i]} Punkte).${s.lives[i] === 0 && s.o.swim ? ' Jetzt schwimmt er! 🏊' : ''}`); }
    else { s.lives[i] = -1; }
    if (s.lives[i] < 0 || (s.lives[i] === 0 && !s.o.swim)) { s.out[i] = true; s.elim.push(i); pushLog(s, `${s.names[i]} ist raus.`); }
  }
  s.reveal = { scores, losers };
  s.phase = alive(s).length <= 1 ? 'over' : 'reveal';
  s.revealAt = Date.now();
  if (s.phase === 'over') s.ranking = alive(s).concat(s.elim.slice().reverse());
}

function afterAction(s, p) {
  if (checkInstant(s)) return;
  s.moves++;
  s.turn = nextAlive(s, p);
  if (s.knocker >= 0 && s.turn === s.knocker) { endRound(s); return; }
  if (s.passes >= alive(s).length) {
    if (s.deck.length >= 3 && s.o.newMiddle) {
      s.middle = [s.deck.pop(), s.deck.pop(), s.deck.pop()];
      pushLog(s, 'Alle haben geschoben – neue Karten in die Mitte.');
    } else if (!s.o.newMiddle || s.deck.length < 3) {
      pushLog(s, 'Alle haben geschoben – Runde endet.');
      endRound(s); return;
    }
    s.passes = 0;
  }
}

function bestOption(s, p) {
  const h = s.hands[p], m = s.middle;
  let best = { type: 'pass', sc: score(h, s.o) };
  const all = score(m, s.o);
  if (all > best.sc) best = { type: 'swapAll', sc: all };
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const nh = h.slice(); nh[i] = m[j];
    const sc = score(nh, s.o);
    if (sc > best.sc + 0.01) best = { type: 'swap', h: i, m: j, sc };
  }
  return best;
}

export default {
  id: 'schwimmen',
  name: 'Schwimmen (31)',
  icon: '🏊',
  category: 'card',
  minPlayers: 2,
  maxPlayers: 8,
  defaultPlayers: 4,
  hidden: true,
  botDelay: 1000,
  description: 'Sammle 31 Punkte in einer Farbe! Tausche mit der Mitte, schiebe oder klopfe. Wer am wenigsten hat, verliert ein Leben – bei null schwimmst du.',
  options: [
    { key: 'lives', label: 'Leben pro Spieler', type: 'select', default: 3, choices: [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']] },
    { key: 'swim', label: 'Bei 0 Leben „schwimmen“ (eine Extra-Chance)', type: 'bool', default: true },
    { key: 'threeKind', label: 'Drei Gleiche zählen 30½', type: 'bool', default: true },
    { key: 'feuer', label: 'Feuer: drei Asse = alle anderen verlieren', type: 'bool', default: true },
    { key: 'knockFirst', label: 'Klopfen schon in der ersten Runde erlaubt', type: 'bool', default: false },
    { key: 'newMiddle', label: 'Schieben alle: neue Karten in die Mitte', type: 'bool', default: true },
    { key: 'knockPenalty', label: 'Klopfer verliert allein, wenn er Letzter ist', type: 'bool', default: false },
  ],

  setup(players, o) {
    const s = {
      o, names: players.map(p => p.name), lives: players.map(() => o.lives), out: players.map(() => false),
      dealer: Math.floor(Math.random() * players.length), elim: [], log: [], roundNo: 0,
    };
    newRound(s);
    return s;
  },
  current(s) { return s.phase === 'play' ? s.turn : -1; },
  isOver(s) { return s.phase === 'over'; },
  autoDelay(s) { return s.phase === 'reveal' ? Math.max(50, 5000 - (Date.now() - s.revealAt)) : 0; },
  advance(s) { if (s.phase !== 'reveal') return false; newRound(s); return true; },

  act(s, p, a) {
    if (s.phase !== 'play') return 'Gerade nicht.';
    if (p !== s.turn) return 'Du bist nicht dran.';
    const nm = s.names[p];
    const h = s.hands[p];
    if (a.type === 'swap') {
      const i = a.h | 0, j = a.m | 0;
      if (i < 0 || i > 2 || j < 0 || j > 2) return 'Ungültig';
      [h[i], s.middle[j]] = [s.middle[j], h[i]];
      s.passes = 0;
      pushLog(s, `${nm} tauscht eine Karte.`);
    } else if (a.type === 'swapAll') {
      [s.hands[p], s.middle] = [s.middle, h];
      s.passes = 0;
      pushLog(s, `${nm} tauscht alle drei Karten.`);
    } else if (a.type === 'pass') {
      s.passes++;
      pushLog(s, `${nm} schiebt.`);
    } else if (a.type === 'knock') {
      if (s.knocker >= 0) return 'Es wurde schon geklopft.';
      if (!s.o.knockFirst && s.moves < alive(s).length) return 'Klopfen erst ab der zweiten Runde.';
      s.knocker = p;
      pushLog(s, `${nm} klopft! ✊ Jeder darf noch einmal.`);
    } else return 'Unbekannte Aktion';
    afterAction(s, p);
    return true;
  },

  bot(s, p) {
    const cur = score(s.hands[p], s.o);
    const canKnock = s.knocker < 0 && (s.o.knockFirst || s.moves >= alive(s).length);
    const b = bestOption(s, p);
    if (canKnock && cur >= 27 && b.sc - cur < 3) return { type: 'knock' };
    if (b.type !== 'pass') return b;
    // ohne Verbesserung: niedrigste Karte gegen höchste Mitte tauschen, um Farben zu sammeln
    if (cur < 20 && Math.random() < 0.6) {
      const h = s.hands[p];
      const lo = h.reduce((bi, c, i) => (val(c) < val(h[bi]) ? i : bi), 0);
      const hi = s.middle.reduce((bi, c, i) => (val(c) > val(s.middle[bi]) ? i : bi), 0);
      return { type: 'swap', h: lo, m: hi };
    }
    return { type: 'pass' };
  },

  view(s, p) {
    const showAll = s.phase !== 'play';
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (s.phase === 'reveal') status = 'Runde vorbei – Karten auf den Tisch!';
    else if (s.turn === p) status = 'Du bist dran: tauschen, schieben oder klopfen';
    else status = `${s.names[s.turn]} ist dran …`;
    const heart = l => (l < 0 ? '💀' : l === 0 ? '🏊' : '❤️'.repeat(l));
    return {
      g: {
        me: p, names: s.names, turn: s.turn, phase: s.phase, middle: s.middle, lives: s.lives, out: s.out,
        hand: p >= 0 ? s.hands[p] : [], myScore: p >= 0 ? score(s.hands[p], s.o) : 0,
        others: s.hands.map((h, i) => (showAll || i === p ? h : h.map(() => ({ back: true })))),
        reveal: s.reveal, knocker: s.knocker, dealer: s.dealer,
        canKnock: s.knocker < 0 && (s.o.knockFirst || s.moves >= alive(s).length),
      },
      status,
      log: s.log,
      players: s.names.map((nm, i) => ({ name: nm, turn: i === s.turn && s.phase === 'play', out: s.out[i], info: (s.knocker === i ? '✊ ' : '') + heart(s.lives[i]) })),
      over: s.phase === 'over' ? { title: `🏆 ${s.names[s.ranking[0]]} gewinnt!`, lines: s.ranking.map(i => s.names[i]) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    if (!el._sw) {
      el.innerHTML = `<div class="felt sw">
        <div class="opps"></div>
        <div class="center"><div class="lbl">Mitte</div><div class="middle"></div></div>
        <div class="myrow"><div class="myhand"></div><div class="myscore"></div></div>
        <div class="actions sw-actions"></div>
      </div>`;
      el._sw = { sel: -1 };
    }
    const st = el._sw;
    const n = g.names.length;
    const mine = ctx.canAct && g.phase === 'play' && g.turn === g.me;
    if (!mine) st.sel = -1;
    let oh = '';
    for (let k = 1; k < n; k++) {
      const i = ((g.me < 0 ? 0 : g.me) + k) % n;
      const rv = g.reveal && g.reveal.scores[i] != null;
      oh += `<div class="opp ${i === g.turn && g.phase === 'play' ? 'turn' : ''} ${g.out[i] ? 'out' : ''} ${g.reveal && g.reveal.losers.includes(i) ? 'lost' : ''}">
        <div class="on">${i === g.knocker ? '✊ ' : ''}${esc(g.names[i])}</div>
        <div class="fan">${g.out[i] ? '' : g.others[i].map(c => cardHTML(c, { cls: 'small' })).join('')}</div>
        <div class="oc">${rv ? g.reveal.scores[i] + ' Pkt' : ''}</div></div>`;
    }
    el.querySelector('.opps').innerHTML = oh;
    const mid = el.querySelector('.middle');
    mid.innerHTML = g.middle.map((c, j) => cardHTML(c, { cls: 'big ' + (mine && st.sel >= 0 ? 'playable' : ''), data: j })).join('');
    const hand = el.querySelector('.myhand');
    hand.innerHTML = g.hand.map((c, i) => cardHTML(c, { cls: 'big ' + (st.sel === i ? 'sel' : mine ? 'playable' : ''), data: i })).join('');
    el.querySelector('.myscore').innerHTML = g.me >= 0 && !g.out[g.me] ? `<b>${g.myScore}</b> Punkte${g.reveal && g.reveal.losers.includes(g.me) ? ' · <span class="lose">Leben verloren!</span>' : ''}` : (g.me >= 0 ? 'Du bist raus' : '');
    hand.onclick = e => {
      const c = e.target.closest('[data-i]'); if (!c || !mine) return;
      st.sel = st.sel === +c.dataset.i ? -1 : +c.dataset.i;
      this.render(el, v, ctx);
      if (st.sel >= 0) ctx.toast('Jetzt eine Karte aus der Mitte wählen');
    };
    mid.onclick = e => {
      const c = e.target.closest('[data-i]'); if (!c || !mine || st.sel < 0) return;
      const h = st.sel; st.sel = -1;
      ctx.send({ type: 'swap', h, m: +c.dataset.i });
    };
    const act = el.querySelector('.sw-actions');
    act.innerHTML = mine ? `<button class="btn" data-a="swapAll">Alle tauschen</button><button class="btn" data-a="pass">Schieben</button>${g.canKnock ? '<button class="btn primary" data-a="knock">✊ Klopfen</button>' : ''}<span class="hint">Tipp: erst eigene Karte, dann Mittelkarte antippen zum Tauschen</span>` : '';
    act.onclick = e => { const b = e.target.closest('[data-a]'); if (b) ctx.send({ type: b.dataset.a }); };
  },
};
