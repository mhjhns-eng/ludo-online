// Rommé – Sätze und Reihen auslegen, anlegen, Joker tauschen
import { makeDeck, cardHTML, esc, pushLog, shuffle, sortHand, SUITS, RANK_LABEL } from '../core/cards.js';

const pen = c => (c.r === 0 ? 20 : c.r === 14 ? 11 : c.r >= 10 ? 10 : c.r);
const posVal = p => (p === 1 ? 1 : p === 14 ? 11 : p >= 10 ? 10 : p);

// Prüft eine Kartengruppe. Ergebnis: {type, value, layout} oder null
export function analyze(cards) {
  if (cards.length < 3) return null;
  const jok = cards.filter(c => c.r === 0);
  const nat = cards.filter(c => c.r !== 0);
  if (!nat.length) return null;
  // Satz
  if (cards.length <= 4 && nat.every(c => c.r === nat[0].r) && new Set(nat.map(c => c.s)).size === nat.length) {
    return { type: 'set', value: posVal(nat[0].r) * cards.length, layout: nat.concat(jok) };
  }
  // Reihe
  if (cards.length > 14 || !nat.every(c => c.s === nat[0].s)) return null;
  let best = null;
  for (const aceLow of [false, true]) {
    const rs = nat.map(c => (c.r === 14 && aceLow ? 1 : c.r)).sort((a, b) => a - b);
    if (new Set(rs).size !== rs.length) continue;
    const lo = rs[0], hi = rs[rs.length - 1];
    const gaps = hi - lo + 1 - rs.length;
    if (gaps > jok.length) continue;
    let extra = jok.length - gaps;
    let start = lo, end = hi;
    while (extra > 0 && end < 14) { end++; extra--; }
    while (extra > 0 && start > 1) { start--; extra--; }
    if (extra > 0) continue;
    if (start < 1 || end > 14 || (aceLow ? false : start < 2)) continue;
    let value = 0;
    const layout = [];
    const js = jok.slice();
    for (let p = start; p <= end; p++) {
      value += posVal(p);
      const c = nat.find(x => (x.r === 14 && aceLow ? 1 : x.r) === p);
      layout.push(c || js.pop());
    }
    if (!best || value > best.value) best = { type: 'run', value, layout };
  }
  return best;
}

function newRound(s) {
  s.deck = makeDeck({ copies: 2, jokers: s.o.jokers });
  s.hands = s.names.map(() => s.deck.splice(0, 13));
  s.pile = [s.deck.pop()];
  s.melds = [];
  s.out = s.names.map(() => false);
  s.turn = s.starter;
  s.phase = 'draw';
  s.took = null;
  s.roundOver = null;
  s.reshuffles = 0;
  pushLog(s, `— Runde ${s.round}: ${s.names[s.turn]} beginnt —`);
}

function stagedSum(s, p) { return s.melds.filter(m => m.staged && m.owner === p).reduce((a, m) => a + analyze(m.cards).value, 0); }

function findCards(hand, ids) {
  if (!Array.isArray(ids)) return null;
  const set = new Set(ids);
  if (set.size !== ids.length) return null;
  const cs = hand.filter(c => set.has(c.id));
  return cs.length === ids.length ? cs : null;
}
const removeIds = (hand, ids) => { const set = new Set(ids); return hand.filter(c => !set.has(c.id)); };

function finishRound(s, w) {
  const handRomme = !s.everOut[w];
  const pts = s.hands.map((h, i) => (i === w ? 0 : h.reduce((a, c) => a + pen(c), 0) * (handRomme && s.o.handRomme ? 2 : 1)));
  pts.forEach((x, i) => { s.score[i] += x; });
  pushLog(s, `🏆 ${s.names[w]} ist fertig${handRomme ? ' – Handrommé!' : ''}!`);
  s.roundOver = { winner: w, pts };
  s.phase = s.round >= s.o.rounds ? 'over' : 'roundEnd';
  s.endAt = Date.now();
  if (s.phase === 'over') s.ranking = s.names.map((_, i) => i).sort((a, b) => s.score[a] - s.score[b]);
}

function checkEmpty(s, p) {
  if (s.hands[p].length) return false;
  if (!s.out[p] && stagedSum(s, p) < s.o.first) return false;
  s.melds.forEach(m => { if (m.owner === p) m.staged = false; });
  s.out[p] = true;
  finishRound(s, p);
  return true;
}

// ---------- Bot-Hilfen ----------
function findMelds(hand) {
  let rest = hand.slice();
  const melds = [];
  // Reihen
  for (let su = 0; su < 4; su++) {
    let cs = rest.filter(c => c.s === su).sort((a, b) => a.r - b.r);
    const uniq = [];
    cs.forEach(c => { if (!uniq.some(u => u.r === c.r)) uniq.push(c); });
    let run = [];
    const flush = () => { if (run.length >= 3) { melds.push(run); rest = removeIds(rest, run.map(c => c.id)); } run = []; };
    for (const c of uniq) {
      if (run.length && c.r !== run[run.length - 1].r + 1) flush();
      run.push(c);
    }
    flush();
  }
  // Sätze
  const byRank = {};
  rest.forEach(c => { if (c.r) (byRank[c.r] = byRank[c.r] || []).push(c); });
  for (const r in byRank) {
    const seen = new Set(), grp = [];
    byRank[r].forEach(c => { if (!seen.has(c.s)) { seen.add(c.s); grp.push(c); } });
    if (grp.length >= 3) { melds.push(grp.slice(0, 4)); rest = removeIds(rest, grp.slice(0, 4).map(c => c.id)); }
  }
  // Joker für Paare / Lücken
  let jokers = rest.filter(c => c.r === 0);
  if (jokers.length) {
    for (const r in byRank) {
      if (!jokers.length) break;
      const grp = rest.filter(c => c.r === +r);
      const suits = new Set(grp.map(c => c.s));
      if (grp.length === 2 && suits.size === 2) {
        const m = grp.concat(jokers.pop());
        melds.push(m); rest = removeIds(rest, m.map(c => c.id));
      }
    }
    jokers = rest.filter(c => c.r === 0);
    for (const m of melds) {
      if (!jokers.length) break;
      const t = analyze(m.concat(jokers[0]));
      if (t && m.length < 13) { m.push(jokers[0]); rest = removeIds(rest, [jokers[0].id]); jokers.shift(); }
    }
  }
  return { melds: melds.filter(m => analyze(m)), rest };
}

function discardChoice(hand, avoidId) {
  let best = null, bestSc = -1e9;
  for (const c of hand) {
    if (c.r === 0 && hand.length > 1) continue;
    if (c.id === avoidId && hand.length > 1) continue;
    let sc = pen(c);
    for (const o of hand) {
      if (o === c || !o.r) continue;
      if (o.r === c.r && o.s !== c.s) sc -= 8;
      if (o.s === c.s && Math.abs(o.r - c.r) <= 2 && o.r !== c.r) sc -= 6;
    }
    if (sc > bestSc) { bestSc = sc; best = c; }
  }
  return best || hand[0];
}

export default {
  id: 'romme',
  name: 'Rommé',
  icon: '🀄',
  category: 'card',
  minPlayers: 2,
  maxPlayers: 6,
  defaultPlayers: 3,
  hidden: true,
  botDelay: 900,
  description: 'Sätze (gleiche Werte) und Reihen (gleiche Farbe) auslegen, bei anderen anlegen, Joker tauschen. Wer zuerst alle Karten los ist, gewinnt. Erstauslage, Joker und Rundenzahl einstellbar.',
  options: [
    { key: 'first', label: 'Erstauslage mindestens', type: 'select', default: 30, choices: [[0, 'egal'], [30, '30 Punkte'], [40, '40 Punkte'], [60, '60 Punkte']] },
    { key: 'jokers', label: 'Joker im Spiel', type: 'select', default: 6, choices: [[0, 'keine'], [3, '3'], [6, '6']] },
    { key: 'rounds', label: 'Runden', type: 'select', default: 1, choices: [[1, '1'], [3, '3'], [5, '5']] },
    { key: 'takeMustMeld', label: 'Ablagekarte nur nehmen, wenn sie gleich ausgelegt wird', type: 'bool', default: false },
    { key: 'jokerSwap', label: 'Joker vom Tisch austauschen erlaubt', type: 'bool', default: true },
    { key: 'handRomme', label: 'Handrommé zählt doppelt', type: 'bool', default: true },
  ],

  setup(players, o) {
    const s = {
      o, names: players.map(p => p.name), score: players.map(() => 0), everOut: players.map(() => false),
      round: 1, starter: Math.floor(Math.random() * players.length), log: [],
    };
    newRound(s);
    return s;
  },
  current(s) { return s.phase === 'draw' || s.phase === 'play' ? s.turn : -1; },
  isOver(s) { return s.phase === 'over'; },
  autoDelay(s) { return s.phase === 'roundEnd' ? Math.max(50, 6000 - (Date.now() - s.endAt)) : 0; },
  advance(s) {
    if (s.phase !== 'roundEnd') return false;
    s.round++;
    s.starter = (s.starter + 1) % s.names.length;
    newRound(s);
    return true;
  },

  act(s, p, a) {
    if (p !== s.turn || (s.phase !== 'draw' && s.phase !== 'play')) return 'Du bist nicht dran.';
    const hand = s.hands[p];
    const nm = s.names[p];
    if (s.phase === 'draw') {
      if (a.type === 'drawDeck') {
        if (!s.deck.length) { const t = s.pile.pop(); s.deck = shuffle(s.pile); s.pile = [t]; s.reshuffles = (s.reshuffles || 0) + 1; pushLog(s, 'Ablage wird neu gemischt.'); }
        if (!s.deck.length || s.reshuffles > 2) {
          const w = s.hands.map((h, i) => [h.reduce((a, c) => a + pen(c), 0), i]).sort((a, b) => a[0] - b[0])[0][1];
          pushLog(s, 'Keine Karten mehr – wer am wenigsten auf der Hand hat, gewinnt die Runde.');
          finishRound(s, w);
          return true;
        }
        hand.push(s.deck.pop());
        s.took = null;
        pushLog(s, `${nm} zieht vom Stapel.`);
      } else if (a.type === 'drawPile') {
        if (!s.pile.length) return 'Ablage ist leer.';
        const c = s.pile.pop();
        hand.push(c);
        s.took = c.id;
        pushLog(s, `${nm} nimmt ${c.r ? SUITS[c.s] + RANK_LABEL[c.r] : 'Joker'} von der Ablage.`);
      } else return 'Erst eine Karte ziehen.';
      s.phase = 'play';
      return true;
    }
    if (a.type === 'meld') {
      const cs = findCards(hand, a.ids);
      if (!cs) return 'Karten nicht gefunden.';
      const an = analyze(cs);
      if (!an) return 'Das ist kein gültiger Satz und keine Reihe.';
      if (cs.length === hand.length && !s.out[p] && stagedSum(s, p) + an.value < s.o.first) return 'Dann hättest du keine Karte mehr – und die Erstauslage reicht nicht.';
      s.hands[p] = removeIds(hand, a.ids);
      s.melds.push({ cards: an.layout, owner: p, staged: !s.out[p] });
      pushLog(s, `${nm} legt ${an.type === 'set' ? 'einen Satz' : 'eine Reihe'} aus (${an.value} Punkte).`);
      checkEmpty(s, p);
      return true;
    }
    if (a.type === 'layoff') {
      const m = s.melds[a.meld | 0];
      if (!m) return 'Unbekannte Auslage.';
      if (!s.out[p] && !(m.staged && m.owner === p)) return 'Anlegen erst nach deiner Erstauslage.';
      const cs = findCards(hand, a.ids);
      if (!cs || !cs.length) return 'Karten nicht gefunden.';
      const an = analyze(m.cards.concat(cs));
      if (!an) return 'Passt nicht an diese Auslage.';
      if (cs.length === hand.length && !s.out[p] && stagedSum(s, p) - analyze(m.cards).value + an.value < s.o.first) return 'Die Erstauslage reicht noch nicht.';
      m.cards = an.layout;
      s.hands[p] = removeIds(hand, a.ids);
      pushLog(s, `${nm} legt ${cs.length} Karte${cs.length > 1 ? 'n' : ''} an.`);
      checkEmpty(s, p);
      return true;
    }
    if (a.type === 'swapJoker') {
      if (!s.o.jokerSwap) return 'Joker tauschen ist ausgeschaltet.';
      if (!s.out[p]) return 'Erst nach der Erstauslage.';
      const m = s.melds[a.meld | 0];
      const cs = findCards(hand, a.ids);
      if (!m || !cs || cs.length !== 1 || cs[0].r === 0) return 'Wähle eine passende Karte.';
      for (const j of m.cards.filter(c => c.r === 0)) {
        const trial = m.cards.filter(c => c !== j).concat(cs[0]);
        const an = analyze(trial);
        const before = analyze(m.cards);
        if (an && an.type === before.type && (an.type === 'run' ? an.value === before.value : true)) {
          m.cards = an.layout;
          s.hands[p] = removeIds(hand, a.ids).concat(j);
          pushLog(s, `${nm} tauscht einen Joker vom Tisch.`);
          return true;
        }
      }
      return 'Diese Karte ersetzt keinen Joker dort.';
    }
    if (a.type === 'undo') {
      const mine = s.melds.filter(m => m.staged && m.owner === p);
      mine.forEach(m => { s.hands[p].push(...m.cards); });
      s.melds = s.melds.filter(m => !(m.staged && m.owner === p));
      if (s.took != null && s.o.takeMustMeld) {
        const c = s.hands[p].find(x => x.id === s.took);
        if (c) { s.hands[p] = removeIds(s.hands[p], [c.id]); s.pile.push(c); s.took = null; s.phase = 'draw'; }
      }
      pushLog(s, `${nm} nimmt die Auslage zurück.`);
      return true;
    }
    if (a.type === 'discard') {
      const cs = findCards(hand, [a.id]);
      if (!cs) return 'Karte nicht gefunden.';
      if (s.o.takeMustMeld && s.took != null && hand.some(c => c.id === s.took)) return 'Die aufgenommene Karte musst du auslegen (oder „Zurücknehmen“).';
      const staged = stagedSum(s, p);
      if (!s.out[p] && staged > 0 && staged < s.o.first) return `Erstauslage braucht mindestens ${s.o.first} Punkte (du hast ${staged}).`;
      if (!s.out[p] && staged >= s.o.first && staged > 0) { s.out[p] = true; s.everOut[p] = true; }
      s.melds.forEach(m => { if (m.owner === p) m.staged = false; });
      s.hands[p] = removeIds(hand, [a.id]);
      s.pile.push(cs[0]);
      pushLog(s, `${nm} wirft ${cs[0].r ? SUITS[cs[0].s] + RANK_LABEL[cs[0].r] : 'Joker'} ab.`);
      if (!s.hands[p].length) { finishRound(s, p); return true; }
      s.turn = (p + 1) % s.names.length;
      s.phase = 'draw';
      s.took = null;
      return true;
    }
    return 'Unbekannte Aktion';
  },

  bot(s, p) {
    const hand = s.hands[p];
    if (s.phase === 'draw') {
      const top = s.pile[s.pile.length - 1];
      if (top && !s.o.takeMustMeld) {
        const withC = findMelds(hand.concat(top));
        if (withC.melds.some(m => m.includes(top)) && (s.out[p] || withC.melds.reduce((a, m) => a + analyze(m).value, 0) >= s.o.first)) return { type: 'drawPile' };
      }
      return { type: 'drawDeck' };
    }
    const { melds } = findMelds(hand);
    const sum = melds.reduce((a, m) => a + analyze(m).value, 0);
    const staged = stagedSum(s, p);
    if (melds.length && (s.out[p] || staged + sum >= s.o.first)) {
      return { type: 'meld', ids: melds[0].map(c => c.id) };
    }
    if (s.out[p]) {
      for (const c of hand) {
        for (let mi = 0; mi < s.melds.length; mi++) {
          if (analyze(s.melds[mi].cards.concat(c)) && (c.r !== 0 || hand.length === 1)) return { type: 'layoff', meld: mi, ids: [c.id] };
        }
      }
    }
    if (!s.out[p] && staged > 0 && staged < s.o.first) return { type: 'undo' };
    return { type: 'discard', id: discardChoice(hand, s.took).id };
  },
  fallback(s, p) {
    if (s.phase === 'draw') return this.act(s, p, { type: 'drawDeck' });
    this.act(s, p, { type: 'undo' });
    const h = s.hands[p];
    if (s.phase === 'play' && h.length) {
      const prev = s.o.takeMustMeld; s.o.takeMustMeld = false;
      this.act(s, p, { type: 'discard', id: discardChoice(h, null).id });
      s.o.takeMustMeld = prev;
    }
  },

  view(s, p) {
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (s.phase === 'roundEnd') status = 'Runde vorbei – gleich geht es weiter';
    else if (s.turn === p) status = s.phase === 'draw' ? 'Du bist dran: zieh vom Stapel oder nimm die Ablage' : 'Auslegen, anlegen – dann eine Karte abwerfen';
    else status = `${s.names[s.turn]} ist dran …`;
    return {
      g: {
        me: p, names: s.names, turn: s.turn, phase: s.phase, hand: p >= 0 ? s.hands[p] : [],
        counts: s.hands.map(h => h.length), melds: s.melds.map(m => ({ cards: m.cards, owner: m.owner, staged: m.staged })),
        top: s.pile[s.pile.length - 1] || null, deck: s.deck.length, out: s.out, first: s.o.first,
        staged: p >= 0 ? stagedSum(s, p) : 0, score: s.score, round: s.round, rounds: s.o.rounds, roundOver: s.roundOver,
        took: s.took, jokerSwap: s.o.jokerSwap,
      },
      status,
      log: s.log,
      players: s.names.map((nm, i) => ({ name: nm, turn: i === s.turn && (s.phase === 'draw' || s.phase === 'play'), info: `${s.hands[i].length} Karten${s.o.rounds > 1 ? ` · ${s.score[i]} Pkt` : ''}${s.out[i] ? ' · ausgelegt' : ''}` })),
      over: s.phase === 'over' ? { title: `🏆 ${s.names[s.ranking[0]]} gewinnt!`, lines: s.ranking.map(i => `${s.names[i]} – ${s.score[i]} Minuspunkte`) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    if (!el._rm) {
      el.innerHTML = `<div class="felt romme">
        <div class="opps"></div>
        <div class="rm-top"><div class="pilebox"><div class="deck"></div><div class="deckn"></div></div><div class="pilebox"><div class="pile"></div><div class="lbl">Ablage</div></div><div class="rm-info"></div></div>
        <div class="melds"></div>
        <div class="actions rm-actions"></div>
        <div class="hand rm-hand"></div>
      </div>`;
      el._rm = { sel: new Set(), sort: 'suit' };
    }
    const st = el._rm;
    const mine = ctx.canAct && g.turn === g.me && (g.phase === 'draw' || g.phase === 'play');
    const handIds = new Set(g.hand.map(c => c.id));
    st.sel.forEach(id => { if (!handIds.has(id)) st.sel.delete(id); });
    if (!mine) st.sel.clear();
    const n = g.names.length;
    let oh = '';
    for (let k = 1; k < n; k++) {
      const i = ((g.me < 0 ? 0 : g.me) + k) % n;
      oh += `<div class="opp ${i === g.turn ? 'turn' : ''}"><div class="on">${esc(g.names[i])}</div><div class="oc">${g.counts[i]} 🂠${g.out[i] ? ' ✓' : ''}</div></div>`;
    }
    el.querySelector('.opps').innerHTML = oh;
    el.querySelector('.deck').innerHTML = '<div class="pc back"></div>';
    el.querySelector('.deckn').textContent = `${g.deck} Karten`;
    el.querySelector('.pile').innerHTML = g.top ? cardHTML(g.top) : '<div class="pc slot"></div>';
    el.querySelector('.deck').classList.toggle('active', mine && g.phase === 'draw');
    el.querySelector('.pile').classList.toggle('active', mine && g.phase === 'draw' && !!g.top);
    el.querySelector('.deck').onclick = () => { if (mine && g.phase === 'draw') ctx.send({ type: 'drawDeck' }); };
    el.querySelector('.pile').onclick = () => { if (mine && g.phase === 'draw' && g.top) ctx.send({ type: 'drawPile' }); };
    el.querySelector('.rm-info').innerHTML = `Runde ${g.round}/${g.rounds}${g.me >= 0 && !g.out[g.me] && g.first ? `<br>Erstauslage: <b>${g.staged}</b> / ${g.first}` : ''}`;
    // Auslagen
    const ml = el.querySelector('.melds');
    ml.innerHTML = g.melds.length ? g.melds.map((m, mi) => `<div class="meld ${m.staged ? 'staged' : ''} ${mine && g.phase === 'play' && st.sel.size ? 'target' : ''}" data-m="${mi}" title="${esc(g.names[m.owner])}">${m.cards.map(c => cardHTML(c, { cls: 'small' })).join('')}</div>`).join('') : '<div class="empty">Noch nichts ausgelegt</div>';
    ml.onclick = e => {
      const me = e.target.closest('[data-m]');
      if (!me || !mine || g.phase !== 'play' || !st.sel.size) return;
      const ids = [...st.sel];
      const mi = +me.dataset.m;
      const sel = g.hand.filter(c => st.sel.has(c.id));
      const hasJoker = g.melds[mi].cards.some(c => c.r === 0);
      if (g.jokerSwap && hasJoker && sel.length === 1 && sel[0].r !== 0 && g.out[g.me] && confirm('Joker gegen diese Karte tauschen? (Abbrechen = normal anlegen)')) {
        ctx.send({ type: 'swapJoker', meld: mi, ids });
      } else ctx.send({ type: 'layoff', meld: mi, ids });
      st.sel.clear();
    };
    // Hand
    const sorted = g.hand.slice();
    if (st.sort === 'suit') sortHand(sorted); else sorted.sort((a, b) => (a.r || 99) - (b.r || 99) || a.s - b.s);
    const handEl = el.querySelector('.rm-hand');
    handEl.innerHTML = sorted.map(c => cardHTML(c, { cls: (st.sel.has(c.id) ? 'sel' : '') + (c.id === g.took ? ' took' : ''), data: c.id })).join('');
    handEl.onclick = e => {
      const ce = e.target.closest('[data-i]'); if (!ce || !mine) return;
      const id = +ce.dataset.i;
      st.sel.has(id) ? st.sel.delete(id) : st.sel.add(id);
      this.render(el, v, ctx);
    };
    const act = el.querySelector('.rm-actions');
    const staged = g.melds.some(m => m.staged && m.owner === g.me);
    act.innerHTML = `<button class="btn small" data-a="sort">⇅ ${st.sort === 'suit' ? 'nach Farbe' : 'nach Wert'}</button>` + (mine && g.phase === 'play' ? `
      <button class="btn primary" data-a="meld" ${st.sel.size >= 3 ? '' : 'disabled'}>Auslegen (${st.sel.size})</button>
      <button class="btn" data-a="discard" ${st.sel.size === 1 ? '' : 'disabled'}>Abwerfen</button>
      ${staged || (g.took != null) ? '<button class="btn ghost" data-a="undo">Zurücknehmen</button>' : ''}
      <span class="hint">Zum Anlegen: Karten wählen, dann auf eine Auslage tippen</span>` : '');
    act.onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
      const t = b.dataset.a;
      if (t === 'sort') { st.sort = st.sort === 'suit' ? 'rank' : 'suit'; this.render(el, v, ctx); return; }
      if (t === 'meld') ctx.send({ type: 'meld', ids: [...st.sel] });
      if (t === 'discard') ctx.send({ type: 'discard', id: [...st.sel][0] });
      if (t === 'undo') ctx.send({ type: 'undo' });
      st.sel.clear();
    };
  },
};
