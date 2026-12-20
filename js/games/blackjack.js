// Blackjack gegen die Bank – mehrere Spieler, Split, Verdoppeln, Aufgeben
import { makeDeck, cardHTML, esc, pushLog } from '../core/cards.js';

const cv = c => (c.r === 14 ? 11 : c.r >= 10 ? 10 : c.r);
export function total(cards) {
  let t = 0, aces = 0;
  for (const c of cards) { t += cv(c); if (c.r === 14) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { t, soft: aces > 0 };
}
const isBJ = h => h.cards.length === 2 && total(h.cards).t === 21 && !h.fromSplit;

function draw(s) {
  if (s.shoe.length < 15) { s.shoe = makeDeck({ copies: s.o.decks }); pushLog(s, 'Neuer Kartenschlitten wird gemischt.'); }
  return s.shoe.pop();
}

function active(s) { return s.chips.map((_, i) => i).filter(i => !s.out[i]); }

function newRound(s) {
  s.round++;
  s.phase = 'bet';
  s.hands = s.chips.map(() => []);
  s.dealer = [];
  s.result = null;
  s.betQueue = active(s);
  s.cur = s.betQueue[0];
  s.handIdx = 0;
  pushLog(s, `— Runde ${s.round}: Bitte Einsätze —`);
}

function deal(s) {
  for (const p of active(s)) s.hands[p][0].cards.push(draw(s), draw(s));
  s.dealer = [draw(s), draw(s)];
  s.phase = 'play';
  s.queue = [];
  for (const p of active(s)) s.queue.push([p, 0]);
  // Bank schaut bei Ass/10 auf Blackjack
  if ((s.dealer[0].r === 14 || cv(s.dealer[0]) === 10) && total(s.dealer).t === 21) {
    pushLog(s, 'Die Bank hat Blackjack!');
    s.queue = [];
    s.dealerBJ = true;
    return finishDealer(s);
  }
  s.dealerBJ = false;
  nextHand(s);
}

function nextHand(s) {
  while (s.queue.length) {
    const [p, h] = s.queue[0];
    const hand = s.hands[p][h];
    if (hand.done || isBJ(hand) || total(hand.cards).t >= 21) { hand.done = true; s.queue.shift(); continue; }
    s.cur = p; s.handIdx = h;
    return;
  }
  s.cur = -1;
  s.phase = 'dealer';
  s.stepAt = Date.now();
  // Niemand mehr im Spiel? Bank muss nicht ziehen
  const alive = s.hands.flat().some(h => !h.surrendered && total(h.cards).t <= 21 && !isBJ(h));
  if (!alive) finishDealer(s);
}

function dealerStep(s) {
  const { t, soft } = total(s.dealer);
  if (t < 17 || (t === 17 && soft && s.o.h17)) { s.dealer.push(draw(s)); s.stepAt = Date.now(); return; }
  finishDealer(s);
}

function finishDealer(s) {
  const d = total(s.dealer).t;
  const dBJ = s.dealer.length === 2 && d === 21;
  const pay = s.o.pays === '65' ? 1.2 : 1.5;
  s.result = {};
  for (const p of active(s)) {
    let net = 0;
    for (const h of s.hands[p]) {
      const t = total(h.cards).t;
      let r;
      if (h.surrendered) r = -h.bet / 2;
      else if (t > 21) r = -h.bet;
      else if (isBJ(h) && !dBJ) r = Math.floor(h.bet * pay);
      else if (dBJ && !isBJ(h)) r = -h.bet;
      else if (d > 21 || t > d) r = h.bet;
      else if (t < d) r = -h.bet;
      else r = 0;
      h.net = r;
      net += r;
      s.chips[p] += h.bet + r;
    }
    s.result[p] = net;
    pushLog(s, `${s.names[p]}: ${net > 0 ? '+' + net : net === 0 ? '±0' : net}`);
  }
  s.phase = 'settle';
  s.stepAt = Date.now();
}

function endRound(s) {
  for (const p of active(s)) if (s.chips[p] < s.o.minBet) { s.out[p] = true; pushLog(s, `${s.names[p]} ist pleite.`); }
  if (!active(s).length || (s.o.rounds && s.round >= s.o.rounds)) {
    s.phase = 'over';
    s.ranking = s.chips.map((_, i) => i).sort((a, b) => s.chips[b] - s.chips[a]);
    return;
  }
  newRound(s);
}

function legal(s, p) {
  if (s.phase !== 'play' || s.cur !== p) return [];
  const h = s.hands[p][s.handIdx];
  const t = total(h.cards).t;
  const two = h.cards.length === 2;
  const res = ['hit', 'stand'];
  const canPay = s.chips[p] >= h.bet;
  if (two && canPay && (s.o.double === 'any' || (t >= 9 && t <= 11)) && !(h.fromSplit && h.cards[0].r === 14)) res.push('double');
  if (two && canPay && s.o.split && cv(h.cards[0]) === cv(h.cards[1]) && s.hands[p].length < 4) res.push('split');
  if (two && s.o.surrender && !h.fromSplit && s.hands[p].length === 1) res.push('surrender');
  return res;
}

export default {
  id: 'blackjack',
  name: 'Blackjack',
  icon: '🂡',
  category: 'card',
  minPlayers: 1,
  maxPlayers: 6,
  defaultPlayers: 3,
  hidden: false,
  botDelay: 800,
  description: 'Komm so nah wie möglich an 21, ohne dich zu überkaufen – alle gegen die Bank. Mit Verdoppeln, Teilen und Aufgeben.',
  options: [
    { key: 'chips', label: 'Startchips', type: 'select', default: 1000, choices: [[500, '500'], [1000, '1.000'], [5000, '5.000']] },
    { key: 'minBet', label: 'Mindesteinsatz', type: 'select', default: 10, choices: [[5, '5'], [10, '10'], [25, '25'], [50, '50']] },
    { key: 'rounds', label: 'Anzahl Runden', type: 'select', default: 10, choices: [[5, '5'], [10, '10'], [20, '20'], [0, 'Endlos']] },
    { key: 'decks', label: 'Kartenspiele im Schlitten', type: 'select', default: 6, choices: [[1, '1'], [2, '2'], [6, '6'], [8, '8']] },
    { key: 'pays', label: 'Blackjack zahlt', type: 'select', default: '32', choices: [['32', '3 : 2'], ['65', '6 : 5']] },
    { key: 'h17', label: 'Bank zieht auf weiche 17', type: 'bool', default: false },
    { key: 'double', label: 'Verdoppeln erlaubt bei', type: 'select', default: 'any', choices: [['any', 'jeden zwei Karten'], ['911', 'nur 9, 10, 11']] },
    { key: 'split', label: 'Teilen (Split) erlaubt', type: 'bool', default: true },
    { key: 'surrender', label: 'Aufgeben erlaubt (halber Einsatz zurück)', type: 'bool', default: true },
  ],

  setup(players, o) {
    const s = {
      o, names: players.map(p => p.name), chips: players.map(() => o.chips), out: players.map(() => false),
      shoe: makeDeck({ copies: o.decks }), round: 0, log: [], phase: 'bet',
    };
    newRound(s);
    return s;
  },
  current(s) { return s.phase === 'bet' || s.phase === 'play' ? s.cur : -1; },
  isOver(s) { return s.phase === 'over'; },
  autoDelay(s) {
    if (s.phase === 'dealer') return Math.max(50, 800 - (Date.now() - s.stepAt));
    if (s.phase === 'settle') return Math.max(50, 3500 - (Date.now() - s.stepAt));
    return 0;
  },
  advance(s) {
    if (s.phase === 'dealer') { dealerStep(s); return true; }
    if (s.phase === 'settle') { endRound(s); return true; }
    return false;
  },

  act(s, p, a) {
    if (s.cur !== p) return 'Du bist nicht dran.';
    if (s.phase === 'bet') {
      if (a.type !== 'bet') return 'Bitte Einsatz wählen.';
      const amt = Math.floor(+a.amount);
      if (!(amt >= s.o.minBet)) return `Mindesteinsatz ist ${s.o.minBet}.`;
      if (amt > s.chips[p]) return 'So viele Chips hast du nicht.';
      s.chips[p] -= amt;
      s.hands[p] = [{ cards: [], bet: amt }];
      pushLog(s, `${s.names[p]} setzt ${amt}.`);
      s.betQueue.shift();
      if (s.betQueue.length) s.cur = s.betQueue[0];
      else deal(s);
      return true;
    }
    if (s.phase !== 'play') return 'Gerade nicht.';
    if (!legal(s, p).includes(a.type)) return 'Das geht gerade nicht.';
    const hands = s.hands[p];
    const h = hands[s.handIdx];
    const nm = s.names[p] + (hands.length > 1 ? ` (Hand ${s.handIdx + 1})` : '');
    if (a.type === 'hit') {
      h.cards.push(draw(s));
      const t = total(h.cards).t;
      if (t > 21) { pushLog(s, `${nm} überkauft sich (${t}).`); h.done = true; }
      else if (t === 21) h.done = true;
    } else if (a.type === 'stand') { h.done = true; pushLog(s, `${nm} bleibt bei ${total(h.cards).t}.`); }
    else if (a.type === 'double') {
      s.chips[p] -= h.bet; h.bet *= 2; h.doubled = true;
      h.cards.push(draw(s)); h.done = true;
      pushLog(s, `${nm} verdoppelt und hat ${total(h.cards).t}.`);
    } else if (a.type === 'split') {
      s.chips[p] -= h.bet;
      const nh = { cards: [h.cards.pop()], bet: h.bet, fromSplit: true };
      h.fromSplit = true;
      h.cards.push(draw(s)); nh.cards.push(draw(s));
      hands.splice(s.handIdx + 1, 0, nh);
      s.queue.splice(1, 0, [p, s.handIdx + 1]);
      for (let k = 2; k < s.queue.length; k++) if (s.queue[k][0] === p && s.queue[k][1] > s.handIdx) s.queue[k][1]++;
      pushLog(s, `${nm} teilt.`);
      if (h.cards[0].r === 14) { h.done = true; nh.done = true; }
    } else if (a.type === 'surrender') {
      h.surrendered = true; h.done = true; pushLog(s, `${nm} gibt auf.`);
    }
    nextHand(s);
    return true;
  },

  bot(s, p) {
    if (s.phase === 'bet') {
      const amt = Math.max(s.o.minBet, Math.min(s.chips[p], Math.round(s.chips[p] * 0.05 / s.o.minBet) * s.o.minBet));
      return { type: 'bet', amount: amt };
    }
    const L = legal(s, p);
    const h = s.hands[p][s.handIdx];
    const { t, soft } = total(h.cards);
    const up = cv(s.dealer[0]);
    if (L.includes('split')) {
      const r = cv(h.cards[0]);
      if (r === 11 || r === 8 || (r === 9 && up !== 7 && up < 10) || ([2, 3, 6, 7].includes(r) && up <= 7)) return { type: 'split' };
    }
    if (L.includes('surrender') && !soft && t === 16 && up >= 10) return { type: 'surrender' };
    if (soft) {
      if (t >= 19) return { type: 'stand' };
      if (t === 18) return { type: up <= 8 ? 'stand' : 'hit' };
      return { type: 'hit' };
    }
    if (L.includes('double') && (t === 11 || (t === 10 && up <= 9) || (t === 9 && up >= 3 && up <= 6))) return { type: 'double' };
    if (t >= 17) return { type: 'stand' };
    if (t >= 13) return { type: up <= 6 ? 'stand' : 'hit' };
    if (t === 12) return { type: up >= 4 && up <= 6 ? 'stand' : 'hit' };
    return { type: 'hit' };
  },
  fallback(s, p) { this.act(s, p, s.phase === 'bet' ? { type: 'bet', amount: s.o.minBet } : { type: 'stand' }); },

  view(s, p) {
    const hideHole = s.phase === 'bet' || s.phase === 'play';
    const dealerCards = s.dealer.map((c, i) => (i === 1 && hideHole ? { back: true } : c));
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (s.phase === 'bet') status = s.cur === p ? 'Dein Einsatz bitte!' : `${s.names[s.cur]} setzt …`;
    else if (s.phase === 'play') status = s.cur === p ? 'Du bist dran: Karte oder stehen bleiben?' : `${s.names[s.cur]} spielt …`;
    else if (s.phase === 'dealer') status = 'Die Bank zieht …';
    else status = 'Abrechnung';
    return {
      g: {
        me: p, names: s.names, chips: s.chips, out: s.out, phase: s.phase, cur: s.cur, handIdx: s.handIdx,
        hands: s.hands.map(hs => hs.map(h => ({ ...h, total: total(h.cards).t, bj: isBJ(h) }))),
        dealer: dealerCards, dealerTotal: hideHole ? (s.dealer.length ? cv(s.dealer[0]) : 0) : total(s.dealer).t,
        legal: legal(s, p), minBet: s.o.minBet, result: s.result, round: s.round, rounds: s.o.rounds,
      },
      status,
      log: s.log,
      players: s.names.map((nm, i) => ({ name: nm, turn: s.cur === i && (s.phase === 'bet' || s.phase === 'play'), out: s.out[i], info: `${s.chips[i]} Chips` })),
      over: s.phase === 'over' ? { title: `🏆 ${s.names[s.ranking[0]]} gewinnt!`, lines: s.ranking.map(i => `${s.names[i]} – ${s.chips[i]} Chips`) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    if (!el._bj) {
      el.innerHTML = `<div class="felt bj">
        <div class="dealer"><div class="lbl">Bank</div><div class="cards"></div><div class="tot"></div></div>
        <div class="bj-round"></div>
        <div class="bj-players"></div>
        <div class="actions bj-actions"></div>
      </div>`;
      el._bj = { bet: 0 };
    }
    el.querySelector('.dealer .cards').innerHTML = g.dealer.map(c => cardHTML(c)).join('');
    el.querySelector('.dealer .tot').textContent = g.dealer.length ? (g.phase === 'play' || g.phase === 'bet' ? `zeigt ${g.dealerTotal}` : g.dealerTotal > 21 ? `${g.dealerTotal} – überkauft!` : g.dealerTotal) : '';
    el.querySelector('.bj-round').textContent = `Runde ${g.round}${g.rounds ? ' / ' + g.rounds : ''}`;
    el.querySelector('.bj-players').innerHTML = g.names.map((nm, i) => {
      if (g.out[i]) return `<div class="bjp out"><div class="bjn">${esc(nm)}</div><div>pleite</div></div>`;
      const hs = g.hands[i].map((h, k) => `<div class="bjh ${g.cur === i && g.handIdx === k && g.phase === 'play' ? 'act' : ''}">
          <div class="cards">${h.cards.map(c => cardHTML(c, { cls: 'small' })).join('')}</div>
          <div class="bjt">${h.cards.length ? (h.bj ? 'Blackjack!' : h.total > 21 ? `${h.total} ✗` : h.total) : ''} · ${h.bet}${h.doubled ? ' ×2' : ''}${h.surrendered ? ' · aufgegeben' : ''}${h.net != null ? ` · <b class="${h.net > 0 ? 'win' : h.net < 0 ? 'lose' : ''}">${h.net > 0 ? '+' : ''}${h.net}</b>` : ''}</div></div>`).join('');
      return `<div class="bjp ${g.cur === i ? 'turn' : ''} ${i === g.me ? 'me' : ''}"><div class="bjn">${esc(nm)} · ${g.chips[i]}</div>${hs}</div>`;
    }).join('');
    const act = el.querySelector('.bj-actions');
    const mine = ctx.canAct && g.cur === g.me && g.me >= 0;
    if (!mine) { act.innerHTML = ''; el._bj.key = null; return; }
    const key = g.phase + g.round + '-' + g.handIdx + '-' + JSON.stringify(g.legal) + (g.hands[g.me][g.handIdx]?.cards.length || 0);
    if (el._bj.key === key) return;
    el._bj.key = key;
    if (g.phase === 'bet') {
      const max = g.chips[g.me];
      const st = el._bj;
      st.bet = Math.min(max, st.last || g.minBet * 5);
      const chipsBtns = [1, 5, 10, 25].map(m => m * g.minBet).filter(x => x <= max);
      act.innerHTML = `<div class="betbox">Einsatz: <b class="betv">${st.bet}</b>
        <div class="chipsrow">${chipsBtns.map(x => `<button class="chip" data-add="${x}">+${x}</button>`).join('')}<button class="btn small" data-clear>↺</button></div>
        <button class="btn primary" data-bet>Setzen</button></div>`;
      act.onclick = e => {
        const add = e.target.closest('[data-add]');
        if (add) { st.bet = Math.min(max, st.bet + +add.dataset.add); act.querySelector('.betv').textContent = st.bet; return; }
        if (e.target.closest('[data-clear]')) { st.bet = g.minBet; act.querySelector('.betv').textContent = st.bet; return; }
        if (e.target.closest('[data-bet]')) { st.last = st.bet; ctx.send({ type: 'bet', amount: Math.max(g.minBet, st.bet) }); }
      };
      return;
    }
    const L = { hit: 'Karte', stand: 'Stehen', double: 'Verdoppeln', split: 'Teilen', surrender: 'Aufgeben' };
    act.innerHTML = g.legal.map(a => `<button class="btn ${a === 'hit' ? 'primary' : ''}" data-a="${a}">${L[a]}</button>`).join('');
    act.onclick = e => { const b = e.target.closest('[data-a]'); if (b) ctx.send({ type: b.dataset.a }); };
  },
};
