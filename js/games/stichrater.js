// Stichrater – Stiche ansagen und genau treffen (Wizard-artig, mit Zauberern und Narren)
import { shuffle, esc, pushLog } from '../core/cards.js';

const COL = ['Rot', 'Gelb', 'Grün', 'Blau'];
const CSS = ['#e5383b', '#e9b100', '#2bb24c', '#2d7be5'];
let uid = 0;

function makeDeck(o) {
  const d = [];
  for (let c = 0; c < 4; c++) for (let v = 1; v <= 13; v++) d.push({ c, v, id: ++uid });
  if (o.specials) for (let k = 0; k < 4; k++) { d.push({ c: 4, v: 'Z', id: ++uid }); d.push({ c: 4, v: 'N', id: ++uid }); }
  return shuffle(d);
}
const isZ = c => c.v === 'Z', isN = c => c.v === 'N';
const cname = c => (isZ(c) ? 'Zauberer' : isN(c) ? 'Narr' : `${COL[c.c]} ${c.v}`);

function cardHTML(c, opts = {}) {
  const data = opts.data != null ? ` data-i="${opts.data}"` : '';
  const cls = opts.cls || '';
  if (!c || c.back) return `<div class="wc back ${cls}"${data}></div>`;
  if (isZ(c)) return `<div class="wc wiz ${cls}"${data}><span class="wv">Z</span><span class="wi">🧙</span></div>`;
  if (isN(c)) return `<div class="wc fool ${cls}"${data}><span class="wv">N</span><span class="wi">🤡</span></div>`;
  return `<div class="wc ${cls}"${data} style="--wc:${CSS[c.c]}"><span class="wv">${c.v}</span><span class="wi">${c.v}</span></div>`;
}

function leadColor(trick) {
  for (const t of trick) { if (isZ(t.card)) return -1; if (!isN(t.card)) return t.card.c; }
  return -1;
}
function trickWinner(trick, trump) {
  const z = trick.find(t => isZ(t.card));
  if (z) return z.p;
  if (trick.every(t => isN(t.card))) return trick[0].p;
  const lead = leadColor(trick);
  let best = null;
  for (const t of trick) {
    if (isN(t.card)) continue;
    const c = t.card;
    const score = (c.c === trump ? 100 : c.c === lead ? 0 : -100) + c.v;
    if (!best || score > best.score) best = { p: t.p, score };
  }
  return best.p;
}
function legalIdx(s, p) {
  const h = s.hands[p];
  const lead = leadColor(s.trick);
  if (lead < 0 || !s.trick.length) return h.map((_, i) => i);
  const has = h.some(c => !isZ(c) && !isN(c) && c.c === lead);
  return h.map((c, i) => (!has || isZ(c) || isN(c) || c.c === lead ? i : -1)).filter(i => i >= 0);
}

function startRound(s) {
  s.round++;
  const n = s.names.length;
  s.deck = makeDeck(s.o);
  s.hands = s.names.map(() => s.deck.splice(0, s.round));
  s.dealer = (s.dealer + 1) % n;
  s.trumpCard = s.deck.length ? s.deck.pop() : null;
  s.trump = -1;
  s.bids = s.names.map(() => null);
  s.tricks = s.names.map(() => 0);
  s.trick = [];
  s.lastTrick = null;
  s.roundRes = null;
  pushLog(s, `— Runde ${s.round} von ${s.maxRounds}: ${s.round} Karte${s.round > 1 ? 'n' : ''} —`);
  if (!s.trumpCard) pushLog(s, 'Kein Trumpf in dieser Runde.');
  else if (isN(s.trumpCard)) pushLog(s, 'Narr aufgedeckt – kein Trumpf.');
  else if (isZ(s.trumpCard)) {
    s.phase = 'trump'; s.turn = s.dealer;
    pushLog(s, `Zauberer aufgedeckt – ${s.names[s.dealer]} wählt Trumpf.`);
    return;
  } else { s.trump = s.trumpCard.c; pushLog(s, `Trumpf ist ${COL[s.trump]}.`); }
  startBidding(s);
}
function startBidding(s) {
  s.phase = 'bid';
  s.turn = (s.dealer + 1) % s.names.length;
  s.bidCount = 0;
}
function forbiddenBid(s, p) {
  if (!s.o.noEven || s.bidCount !== s.names.length - 1) return -1;
  const sum = s.bids.reduce((a, b) => a + (b || 0), 0);
  const f = s.round - sum;
  return f >= 0 ? f : -1;
}

function finishRound(s) {
  const res = s.names.map((_, i) => {
    const d = Math.abs(s.bids[i] - s.tricks[i]);
    const pts = d === 0 ? 20 + 10 * s.tricks[i] : -10 * d;
    s.score[i] += pts;
    return pts;
  });
  s.roundRes = res;
  res.forEach((pts, i) => pushLog(s, `${s.names[i]}: ${s.tricks[i]}/${s.bids[i]} Stiche → ${pts > 0 ? '+' : ''}${pts}`));
  s.phase = s.round >= s.maxRounds ? 'over' : 'roundEnd';
  s.at = Date.now();
  if (s.phase === 'over') s.ranking = s.names.map((_, i) => i).sort((a, b) => s.score[b] - s.score[a]);
}

function cardStrength(c, trump) {
  if (isZ(c)) return 1;
  if (isN(c)) return 0;
  if (c.c === trump) return 0.35 + c.v / 20;
  return c.v >= 12 ? 0.45 : c.v >= 10 ? 0.15 : 0.02;
}

export default {
  id: 'stichrater',
  name: 'Stichrater',
  icon: '🧙',
  category: 'card',
  minPlayers: 2,
  maxPlayers: 6,
  defaultPlayers: 4,
  hidden: true,
  botDelay: 900,
  description: 'Sag vorher an, wie viele Stiche du machst – und triff genau! Jede Runde eine Karte mehr. Zauberer gewinnen immer, Narren nie. (Spielprinzip wie „Wizard“.)',
  options: [
    { key: 'rounds', label: 'Rundenzahl', type: 'select', default: 'all', choices: [['all', 'Alle (60 ÷ Spieler)'], ['half', 'Die Hälfte'], [5, '5 Runden'], [10, '10 Runden']] },
    { key: 'specials', label: 'Mit Zauberern und Narren', type: 'bool', default: true },
    { key: 'noEven', label: 'Ansagen dürfen nicht aufgehen (Geber-Regel)', type: 'bool', default: false },
    { key: 'trickPause', label: 'Pause nach jedem Stich', type: 'select', default: 1500, choices: [[800, 'kurz'], [1500, 'normal'], [2500, 'lang']] },
  ],

  setup(players, o) {
    const n = players.length;
    const deckSize = o.specials ? 60 : 52;
    const all = Math.floor(deckSize / n);
    const maxRounds = Math.min(all, o.rounds === 'all' ? all : o.rounds === 'half' ? Math.max(1, Math.floor(all / 2)) : +o.rounds);
    const s = { o, names: players.map(p => p.name), score: players.map(() => 0), round: 0, maxRounds, dealer: Math.floor(Math.random() * n) - 1, log: [] };
    if (s.dealer < 0) s.dealer = n - 1;
    startRound(s);
    return s;
  },
  current(s) { return ['trump', 'bid', 'play'].includes(s.phase) ? s.turn : -1; },
  isOver(s) { return s.phase === 'over'; },
  autoDelay(s) {
    if (s.phase === 'trick') return Math.max(50, s.o.trickPause - (Date.now() - s.at));
    if (s.phase === 'roundEnd') return Math.max(50, 5000 - (Date.now() - s.at));
    return 0;
  },
  advance(s) {
    if (s.phase === 'trick') {
      const w = trickWinner(s.trick, s.trump);
      s.lastTrick = s.trick;
      s.trick = [];
      if (!s.hands.some(h => h.length)) finishRound(s);
      else { s.phase = 'play'; s.turn = w; }
      return true;
    }
    if (s.phase === 'roundEnd') { startRound(s); return true; }
    return false;
  },

  act(s, p, a) {
    if (p !== s.turn) return 'Du bist nicht dran.';
    if (s.phase === 'trump') {
      if (a.type !== 'trump' || !(a.c >= 0 && a.c < 4)) return 'Bitte Trumpffarbe wählen.';
      s.trump = a.c;
      pushLog(s, `${s.names[p]} wählt ${COL[a.c]} als Trumpf.`);
      startBidding(s);
      return true;
    }
    if (s.phase === 'bid') {
      const b = a.bid | 0;
      if (a.type !== 'bid' || b < 0 || b > s.round) return 'Ungültige Ansage.';
      if (b === forbiddenBid(s, p)) return `${b} geht nicht – die Ansagen dürfen nicht aufgehen.`;
      s.bids[p] = b;
      s.bidCount++;
      pushLog(s, `${s.names[p]} sagt ${b} an.`);
      if (s.bidCount === s.names.length) {
        s.phase = 'play';
        s.turn = (s.dealer + 1) % s.names.length;
        const sum = s.bids.reduce((x, y) => x + y, 0);
        pushLog(s, `Angesagt: ${sum} Stiche bei ${s.round} Karten.`);
      } else s.turn = (p + 1) % s.names.length;
      return true;
    }
    if (s.phase === 'play') {
      if (a.type !== 'play') return 'Bitte eine Karte spielen.';
      const i = a.i | 0;
      if (!legalIdx(s, p).includes(i)) return 'Du musst Farbe bedienen.';
      const card = s.hands[p].splice(i, 1)[0];
      s.trick.push({ p, card });
      if (s.trick.length === s.names.length) {
        const w = trickWinner(s.trick, s.trump);
        s.tricks[w]++;
        pushLog(s, `${s.names[w]} gewinnt den Stich.`);
        s.phase = 'trick';
        s.at = Date.now();
        s.turn = -1;
      } else s.turn = (p + 1) % s.names.length;
      return true;
    }
    return 'Gerade nicht.';
  },

  bot(s, p) {
    const h = s.hands[p];
    if (s.phase === 'trump') {
      const cnt = [0, 0, 0, 0];
      h.forEach(c => { if (c.c < 4) cnt[c.c] += c.v; });
      return { type: 'trump', c: cnt.indexOf(Math.max(...cnt)) };
    }
    if (s.phase === 'bid') {
      let est = Math.round(h.reduce((a, c) => a + cardStrength(c, s.trump), 0));
      est = Math.max(0, Math.min(s.round, est));
      if (est === forbiddenBid(s, p)) est = est > 0 ? est - 1 : est + 1;
      return { type: 'bid', bid: est };
    }
    const legal = legalIdx(s, p);
    const need = s.bids[p] - s.tricks[p];
    const wouldWin = i => trickWinner(s.trick.concat({ p, card: h[i] }), s.trump) === p;
    const strength = i => (isZ(h[i]) ? 200 : isN(h[i]) ? -1 : (h[i].c === s.trump ? 100 : 0) + h[i].v);
    const sorted = legal.slice().sort((a, b) => strength(a) - strength(b));
    if (need > 0) {
      const lastToPlay = s.trick.length === s.names.length - 1;
      const winners = sorted.filter(wouldWin);
      if (winners.length && (lastToPlay || s.trick.length > 0)) return { type: 'play', i: winners[0] };
      if (!s.trick.length) return { type: 'play', i: sorted[sorted.length - 1] };
      return { type: 'play', i: sorted[0] };
    }
    const losers = sorted.filter(i => !wouldWin(i));
    if (losers.length) return { type: 'play', i: losers[losers.length - 1] };
    return { type: 'play', i: sorted[0] };
  },

  view(s, p) {
    const n = s.names.length;
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (s.phase === 'roundEnd') status = 'Runde vorbei';
    else if (s.phase === 'trick') status = `${s.names[trickWinner(s.trick, s.trump)]} gewinnt den Stich`;
    else if (s.turn === p) status = s.phase === 'trump' ? 'Wähle die Trumpffarbe' : s.phase === 'bid' ? 'Wie viele Stiche machst du?' : 'Spiel eine Karte';
    else status = `${s.names[s.turn]} ist dran …`;
    return {
      g: {
        me: p, names: s.names, phase: s.phase, turn: s.turn, round: s.round, maxRounds: s.maxRounds,
        hand: p >= 0 ? s.hands[p] : [], legal: s.turn === p && s.phase === 'play' ? legalIdx(s, p) : [],
        counts: s.hands.map(h => h.length), trumpCard: s.trumpCard, trump: s.trump, bids: s.bids, tricks: s.tricks,
        trick: s.trick, score: s.score, dealer: s.dealer, forbidden: s.phase === 'bid' && s.turn === p ? forbiddenBid(s, p) : -1,
        roundRes: s.roundRes,
      },
      status,
      log: s.log,
      players: s.names.map((nm, i) => ({
        name: nm, turn: i === s.turn,
        info: `${s.score[i]} Pkt · ${s.bids[i] == null ? '–' : `${s.tricks[i]}/${s.bids[i]}`}`,
      })),
      over: s.phase === 'over' ? { title: `🏆 ${s.names[s.ranking[0]]} gewinnt!`, lines: s.ranking.map(i => `${s.names[i]} – ${s.score[i]} Punkte`) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    if (!el._wz) {
      el.innerHTML = `<div class="felt wz">
        <div class="opps"></div>
        <div class="center"><div class="trumpbox"></div><div class="trick"></div></div>
        <div class="actions wz-actions"></div>
        <div class="hand wz-hand"></div>
      </div>`;
      el._wz = {};
    }
    const n = g.names.length;
    let oh = '';
    for (let k = 1; k < n; k++) {
      const i = ((g.me < 0 ? 0 : g.me) + k) % n;
      oh += `<div class="opp ${i === g.turn ? 'turn' : ''}"><div class="on">${i === g.dealer ? '🎴 ' : ''}${esc(g.names[i])}</div>
        <div class="oc">${g.bids[i] == null ? 'sagt an …' : `Stiche ${g.tricks[i]} / ${g.bids[i]}`}</div><div class="oc small">${g.counts[i]} Karten · ${g.score[i]} Pkt</div></div>`;
    }
    el.querySelector('.opps').innerHTML = oh;
    el.querySelector('.trumpbox').innerHTML = `<div class="lbl">Runde ${g.round}/${g.maxRounds}</div>${g.trumpCard ? cardHTML(g.trumpCard, { cls: 'small' }) : ''}<div class="lbl">Trumpf: ${g.trump >= 0 ? `<b style="color:${CSS[g.trump]}">${COL[g.trump]}</b>` : 'keiner'}</div>`;
    el.querySelector('.trick').innerHTML = g.trick.map(t => `<div class="tcard">${cardHTML(t.card)}<div class="tn">${esc(g.names[t.p])}</div></div>`).join('') || '<div class="empty">Stich</div>';
    const mine = ctx.canAct && g.turn === g.me;
    const hand = el.querySelector('.wz-hand');
    hand.innerHTML = g.hand.map((c, i) => cardHTML(c, { cls: mine && g.phase === 'play' ? (g.legal.includes(i) ? 'playable' : 'dim') : '', data: i })).join('');
    hand.onclick = e => {
      const c = e.target.closest('[data-i]');
      if (!c || !mine || g.phase !== 'play') return;
      if (!g.legal.includes(+c.dataset.i)) { ctx.toast('Du musst Farbe bedienen.'); return; }
      ctx.send({ type: 'play', i: +c.dataset.i });
    };
    const act = el.querySelector('.wz-actions');
    let ah = g.me >= 0 && g.bids[g.me] != null ? `<span class="mybid">Deine Ansage: <b>${g.bids[g.me]}</b> · Stiche: <b>${g.tricks[g.me]}</b> · ${g.score[g.me]} Pkt</span>` : '';
    if (mine && g.phase === 'bid') {
      ah = '<span>Ansage:</span>' + Array.from({ length: g.round + 1 }, (_, b) => `<button class="btn small" data-b="${b}" ${b === g.forbidden ? 'disabled title="Ansagen dürfen nicht aufgehen"' : ''}>${b}</button>`).join('');
    }
    if (mine && g.phase === 'trump') ah = '<span>Trumpf wählen:</span>' + COL.map((c, k) => `<button class="btn small colbtn" data-t="${k}" style="background:${CSS[k]}">${c}</button>`).join('');
    act.innerHTML = ah;
    act.onclick = e => {
      const b = e.target.closest('[data-b]'); if (b && !b.disabled) ctx.send({ type: 'bid', bid: +b.dataset.b });
      const t = e.target.closest('[data-t]'); if (t) ctx.send({ type: 'trump', c: +t.dataset.t });
    };
  },
};
