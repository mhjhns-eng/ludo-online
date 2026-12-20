// Stadtbaron – eigenes Grundstücks-Handelsspiel: kaufen, Miete kassieren, bauen, handeln
import { rnd, shuffle, esc, pushLog } from '../core/cards.js';

const PCOL = ['#e23b3b', '#2f6fe0', '#21a35a', '#e0a800', '#8e44c9', '#ef7d22'];
const GROUPS = [
  { name: 'Altstadt', color: '#9b6b43', house: 50 },
  { name: 'Hafen', color: '#4fb3d9', house: 50 },
  { name: 'Uni-Viertel', color: '#d65db1', house: 100 },
  { name: 'Kulturmeile', color: '#f08c2e', house: 100 },
  { name: 'Neustadt', color: '#3bb273', house: 150 },
  { name: 'Villenhügel', color: '#3a4fb8', house: 150 },
];
const P = (name, group, price) => ({ name, type: 'prop', group, price });
const T = name => ({ name, type: 'transport', price: 200 });
const U = name => ({ name, type: 'utility', price: 150 });
const E = { name: 'Ereignis', type: 'event' };
export const FIELDS = [
  { name: 'Start', type: 'start' },
  P('Mühlgasse', 0, 60), E, P('Fischerweg', 0, 60), P('Glockenhof', 0, 80), T('Fähre'), P('Kranstraße', 1, 100), P('Ankerplatz', 1, 100),
  { name: 'Abschleppplatz', type: 'jail' },
  P('Leuchtturmweg', 1, 120), U('Stromwerk'), P('Bibliotheksweg', 2, 140), P('Campusallee', 2, 140), T('Seilbahn'), E, P('Laborstraße', 2, 160),
  { name: 'Stadtfest', type: 'free' },
  P('Theaterplatz', 3, 180), P('Museumsufer', 3, 180), E, P('Opernring', 3, 200), T('S-Bahn'), P('Turmallee', 4, 220), U('Wasserwerk'),
  { name: 'Abgeschleppt!', type: 'gotojail' },
  P('Glaspalast', 4, 220), P('Skyline-Promenade', 4, 240), T('Flughafen-Shuttle'), P('Rosenhang', 5, 280), { name: 'Steuerbescheid', type: 'tax', amount: 100 }, P('Seeblick', 5, 280), P('Sonnenterrasse', 5, 320),
];
const N = FIELDS.length; // 32
const JAIL = 8, FREE = 16;
const MULT = [1, 4, 12, 28, 38, 48];
const base = f => Math.round(FIELDS[f].price * 0.08);
export const rentTable = f => MULT.map(m => base(f) * m);
const groupFields = g => FIELDS.map((x, i) => (x.group === g && x.type === 'prop' ? i : -1)).filter(i => i >= 0);
const isOwnable = f => ['prop', 'transport', 'utility'].includes(FIELDS[f].type);

const CARDS = [
  ['Dein Flohmarktstand war ein Erfolg. Erhalte 50.', { cash: 50 }],
  ['Du hast beim Stadtlauf gewonnen! Erhalte 100.', { cash: 100 }],
  ['Strafzettel fürs Falschparken. Zahle 20.', { cash: -20 }],
  ['Zahnarztrechnung. Zahle 60.', { cash: -60 }],
  ['Fahr zum Start.', { goto: 0 }],
  ['Ab zum Stadtfest!', { goto: FREE }],
  ['Abgeschleppt! Direkt zum Abschleppplatz.', { jail: true }],
  ['Du hast dich verlaufen. Geh 3 Felder zurück.', { back: 3 }],
  ['Abschlepp-Joker: Du kommst einmal kostenlos vom Abschleppplatz.', { card: true }],
  ['Du hast Geburtstag! Jeder Mitspieler schenkt dir 20.', { each: 20 }],
  ['Du spendierst eine Runde Eis: Zahle jedem Mitspieler 15.', { each: -15 }],
  ['Fassadensanierung: Zahle 30 pro Haus und 100 pro Hotel.', { repair: [30, 100] }],
  ['Nimm das nächste Verkehrsmittel. Gehört es jemandem, zahlst du doppelte Miete.', { transport: true }],
  ['Steuererstattung vom Finanzamt. Erhalte 75.', { cash: 75 }],
  ['Kulturabend: Fahr zum Opernring.', { goto: 20 }],
  ['Dein Fahrrad musste repariert werden. Zahle 40.', { cash: -40 }],
];

// ---------- Hilfen ----------
const alive = s => s.names.map((_, i) => i).filter(i => !s.out[i]);
const ownsGroup = (s, p, g) => groupFields(g).every(f => s.own[f] === p);
function rent(s, f, sum) {
  const o = s.own[f], F = FIELDS[f];
  if (o < 0 || s.mort[f]) return 0;
  if (F.type === 'prop') {
    if (s.houses[f] > 0) return rentTable(f)[s.houses[f]];
    return base(f) * (ownsGroup(s, o, F.group) ? 2 : 1);
  }
  if (F.type === 'transport') {
    const c = FIELDS.filter((x, i) => x.type === 'transport' && s.own[i] === o).length;
    return 25 * 2 ** (c - 1);
  }
  const c = FIELDS.filter((x, i) => x.type === 'utility' && s.own[i] === o).length;
  return sum * (c === 2 ? 10 : 4);
}
function worth(s, p) {
  let w = s.cash[p];
  s.own.forEach((o, f) => {
    if (o !== p) return;
    w += s.mort[f] ? FIELDS[f].price / 2 : FIELDS[f].price;
    if (FIELDS[f].type === 'prop') w += s.houses[f] * GROUPS[FIELDS[f].group].house;
  });
  return w;
}
const canBuildMore = (s, p, f) => {
  const F = FIELDS[f];
  if (F.type !== 'prop' || s.own[f] !== p || s.houses[f] >= 5) return false;
  if (!ownsGroup(s, p, F.group) || groupFields(F.group).some(x => s.mort[x])) return false;
  if (s.o.evenBuild && s.houses[f] > Math.min(...groupFields(F.group).map(x => s.houses[x]))) return false;
  return s.cash[p] >= GROUPS[F.group].house;
};
const canSell = (s, p, f) => s.own[f] === p && s.houses[f] > 0 && (!s.o.evenBuild || s.houses[f] >= Math.max(...groupFields(FIELDS[f].group).map(x => s.houses[x])));
const groupHasHouses = (s, f) => FIELDS[f].type === 'prop' && groupFields(FIELDS[f].group).some(x => s.houses[x] > 0);
const canMortgage = (s, p, f) => s.own[f] === p && !s.mort[f] && !groupHasHouses(s, f);
const unmortCost = f => Math.ceil(FIELDS[f].price * 0.55);

// Geld beschaffen: Häuser verkaufen, Hypotheken aufnehmen
function liquidate(s, p, need) {
  let guard = 0;
  while (s.cash[p] < need && guard++ < 200) {
    const withHouse = s.own.map((o, f) => (o === p && s.houses[f] > 0 ? f : -1)).filter(f => f >= 0)
      .sort((a, b) => s.houses[b] - s.houses[a]);
    if (withHouse.length) {
      const f = withHouse[0];
      s.houses[f]--; s.cash[p] += GROUPS[FIELDS[f].group].house / 2;
      pushLog(s, `${s.names[p]} verkauft ein Haus (${FIELDS[f].name}).`);
      continue;
    }
    const m = s.own.map((o, f) => (o === p && !s.mort[f] ? f : -1)).filter(f => f >= 0).sort((a, b) => FIELDS[a].price - FIELDS[b].price);
    if (!m.length) break;
    s.mort[m[0]] = true; s.cash[p] += FIELDS[m[0]].price / 2;
    pushLog(s, `${s.names[p]} nimmt eine Hypothek auf ${FIELDS[m[0]].name} auf.`);
  }
  return s.cash[p] >= need;
}

// to: Spielerindex, -1 = Bank, -2 = Stadtfest-Kasse
function pay(s, from, to, amt, why) {
  if (amt <= 0 || s.out[from]) return true;
  if (s.cash[from] < amt && !liquidate(s, from, amt)) { bankrupt(s, from, to); return false; }
  s.cash[from] -= amt;
  if (to >= 0) s.cash[to] += amt;
  else if (to === -2 && s.o.jackpot) s.pot += amt;
  if (why) pushLog(s, why);
  return true;
}

function bankrupt(s, p, creditor) {
  pushLog(s, `💸 ${s.names[p]} ist pleite!`);
  const toPlayer = creditor >= 0 && !s.out[creditor];
  if (toPlayer) s.cash[creditor] += Math.max(0, s.cash[p]);
  s.cash[p] = 0;
  s.own.forEach((o, f) => {
    if (o !== p) return;
    s.houses[f] = 0;
    if (toPlayer) s.own[f] = creditor;
    else { s.own[f] = -1; s.mort[f] = false; }
  });
  if (toPlayer) pushLog(s, `Alle Grundstücke gehen an ${s.names[creditor]}.`);
  s.out[p] = true;
  s.elim.push(p);
  s.jailCards[p] = 0;
  if (alive(s).length <= 1) finish(s);
}

function finish(s) {
  s.phase = 'over';
  s.ranking = alive(s).sort((a, b) => worth(s, b) - worth(s, a)).concat(s.elim.slice().reverse());
}

function sendJail(s, p) {
  s.pos[p] = JAIL;
  s.jail[p] = 1;
  s.dbl = 0;
  s.phase = 'done';
  pushLog(s, `🚓 ${s.names[p]} wird zum Abschleppplatz gebracht.`);
}

function moveTo(s, p, target, collect = true) {
  if (collect && target < s.pos[p]) passStart(s, p, target === 0);
  s.pos[p] = target;
  land(s, p);
}
function passStart(s, p, exact) {
  const amt = s.o.salary * (exact && s.o.doubleStart ? 2 : 1);
  s.cash[p] += amt;
  pushLog(s, `${s.names[p]} kommt über Start: +${amt}.`);
}

function land(s, p) {
  const f = s.pos[p], F = FIELDS[f];
  s.phase = 'done';
  const dr = s.doubleRent;
  s.doubleRent = false;
  if (isOwnable(f)) {
    const o = s.own[f];
    if (o < 0) { s.phase = 'buy'; s.pendingBuy = f; return; }
    if (o !== p && !s.mort[f] && !(s.jail[o] && !s.o.jailRent)) {
      let r = rent(s, f, s.dice[0] + s.dice[1]);
      if (dr) r *= 2;
      pay(s, p, o, r, `${s.names[p]} zahlt ${r} Miete an ${s.names[o]} (${F.name}).`);
    }
  } else if (F.type === 'event') drawCard(s, p);
  else if (F.type === 'tax') pay(s, p, -2, F.amount, `${s.names[p]} zahlt ${F.amount} Steuern.`);
  else if (F.type === 'free' && s.o.jackpot && s.pot > 0) {
    pushLog(s, `🎉 ${s.names[p]} gewinnt die Stadtfest-Kasse: ${s.pot}!`);
    s.cash[p] += s.pot; s.pot = 0;
  } else if (F.type === 'gotojail') { sendJail(s, p); return; }
  if (s.phase === 'done' && !s.out[p] && s.dbl > 0 && !s.jail[p]) s.phase = 'roll';
}

function drawCard(s, p) {
  if (!s.deck.length) s.deck = shuffle(CARDS.map((_, i) => i));
  const [text, e] = CARDS[s.deck.pop()];
  s.card = { p, text };
  pushLog(s, `🃏 ${s.names[p]}: ${text}`);
  if (e.cash > 0) s.cash[p] += e.cash;
  if (e.cash < 0) pay(s, p, -2, -e.cash);
  if (e.goto != null) moveTo(s, p, e.goto);
  if (e.jail) sendJail(s, p);
  if (e.back) { s.pos[p] = (s.pos[p] - e.back + N) % N; land(s, p); }
  if (e.card) s.jailCards[p]++;
  if (e.each) for (const q of alive(s)) if (q !== p) { if (e.each > 0) pay(s, q, p, e.each); else pay(s, p, q, -e.each); }
  if (e.repair) {
    let cost = 0;
    s.own.forEach((o, f) => { if (o === p) cost += s.houses[f] === 5 ? e.repair[1] : s.houses[f] * e.repair[0]; });
    if (cost) pay(s, p, -2, cost, `${s.names[p]} zahlt ${cost} für die Sanierung.`);
  }
  if (e.transport) {
    let f = s.pos[p];
    do { f = (f + 1) % N; } while (FIELDS[f].type !== 'transport');
    s.doubleRent = true;
    moveTo(s, p, f);
  }
}

function nextTurn(s) {
  const prev = s.turn;
  let i = s.turn;
  do { i = (i + 1) % s.names.length; } while (s.out[i]);
  if (i <= prev) {
    s.round++;
    if (s.o.rounds && s.round > s.o.rounds) { pushLog(s, 'Die letzte Runde ist gespielt – das größte Vermögen gewinnt.'); finish(s); return; }
  }
  s.turn = i;
  s.dbl = 0;
  s.phase = 'roll';
  s.card = null;
}

function tradeValue(s, p, give, get, giveCash, getCash) {
  // aus Sicht von p: was bekommt p, was gibt p ab
  const val = (fs, holder) => fs.reduce((a, f) => {
    let v = FIELDS[f].price * (s.mort[f] ? 0.5 : 1);
    if (FIELDS[f].type === 'prop') {
      const g = FIELDS[f].group, gf = groupFields(g);
      const after = gf.filter(x => (s.own[x] === holder) || fs.includes(x)).length;
      if (after === gf.length) v += 250;
    }
    return a + v;
  }, 0);
  return val(get, p) + getCash - val(give, -99) - giveCash;
}

export default {
  id: 'stadtbaron',
  name: 'Stadtbaron',
  icon: '🏙️',
  category: 'board',
  minPlayers: 2,
  maxPlayers: 6,
  defaultPlayers: 4,
  botDelay: 750,
  description: 'Würfeln, Grundstücke kaufen, Miete kassieren, Häuser und Hotels bauen und mit den anderen handeln – wer zuletzt noch Geld hat, ist der Stadtbaron. Startkapital, Gehalt, Rundenzahl und Hausregeln einstellbar.',
  options: [
    { key: 'cash', label: 'Startkapital', type: 'select', default: 1500, choices: [[1000, '1.000'], [1500, '1.500'], [2000, '2.000'], [3000, '3.000']] },
    { key: 'salary', label: 'Geld über Start', type: 'select', default: 200, choices: [[100, '100'], [200, '200'], [300, '300']] },
    { key: 'rounds', label: 'Spielende', type: 'select', default: 25, choices: [[0, 'Bis alle anderen pleite sind'], [15, 'Nach 15 Runden'], [25, 'Nach 25 Runden'], [40, 'Nach 40 Runden']] },
    { key: 'doubleStart', label: 'Genau auf Start: doppeltes Geld', type: 'bool', default: false },
    { key: 'jackpot', label: 'Steuern & Strafen in die Stadtfest-Kasse', type: 'bool', default: false },
    { key: 'evenBuild', label: 'Gleichmäßig bauen (Haus für Haus im Viertel)', type: 'bool', default: true },
    { key: 'jailRent', label: 'Auf dem Abschleppplatz Miete kassieren', type: 'bool', default: true },
    { key: 'trade', label: 'Handeln zwischen Spielern erlaubt', type: 'bool', default: true },
    { key: 'fine', label: 'Auslöse vom Abschleppplatz', type: 'select', default: 50, choices: [[50, '50'], [100, '100']] },
  ],

  setup(players, o) {
    const n = players.length;
    const s = {
      o, names: players.map(p => p.name), pos: Array(n).fill(0), cash: Array(n).fill(o.cash), out: Array(n).fill(false),
      jail: Array(n).fill(0), jailCards: Array(n).fill(0), own: Array(N).fill(-1), houses: Array(N).fill(0), mort: Array(N).fill(false),
      turn: rnd(n), phase: 'roll', dice: [0, 0], rollId: 0, dbl: 0, pot: 0, deck: shuffle(CARDS.map((_, i) => i)),
      pendingBuy: -1, trade: null, card: null, doubleRent: false, round: 1, elim: [], log: [],
    };
    pushLog(s, `${s.names[s.turn]} beginnt. Jeder startet mit ${o.cash}.`);
    return s;
  },
  current(s) {
    if (s.phase === 'over') return -1;
    if (s.trade) return s.trade.to;
    return s.turn;
  },
  isOver(s) { return s.phase === 'over'; },

  act(s, p, a) {
    const res = this.actInner(s, p, a);
    if (res === true && s.phase !== 'over') {
      if (s.trade && (s.out[s.trade.to] || s.out[s.trade.from])) s.trade = null;
      if (s.out[s.turn]) { s.trade = null; nextTurn(s); }
    }
    return res;
  },

  actInner(s, p, a) {
    if (s.phase === 'over') return 'Vorbei.';
    // Antwort auf Handelsangebot
    if (s.trade) {
      if (a.type === 'cancelTrade' && p === s.trade.from) { s.trade = null; pushLog(s, 'Angebot zurückgezogen.'); return true; }
      if (p !== s.trade.to) return 'Warte auf die Antwort zum Angebot.';
      const t = s.trade;
      if (a.type === 'decline') { s.trade = null; pushLog(s, `${s.names[p]} lehnt das Angebot ab.`); return true; }
      if (a.type !== 'accept') return 'Bitte annehmen oder ablehnen.';
      if (s.cash[t.from] < t.giveCash || s.cash[t.to] < t.getCash) { s.trade = null; return 'Nicht genug Geld – Angebot verfällt.'; }
      t.give.forEach(f => { s.own[f] = t.to; });
      t.get.forEach(f => { s.own[f] = t.from; });
      s.cash[t.from] += t.getCash - t.giveCash;
      s.cash[t.to] += t.giveCash - t.getCash;
      pushLog(s, `🤝 ${s.names[t.from]} und ${s.names[t.to]} handeln.`);
      s.trade = null;
      return true;
    }
    if (p !== s.turn) return 'Du bist nicht dran.';
    const F = a.f != null ? FIELDS[a.f | 0] : null;
    const f = a.f | 0;
    switch (a.type) {
      case 'roll': {
        if (s.phase !== 'roll') return 'Jetzt nicht würfeln.';
        const d1 = rnd(6) + 1, d2 = rnd(6) + 1;
        s.dice = [d1, d2]; s.rollId++;
        s.card = null;
        const double = d1 === d2;
        pushLog(s, `${s.names[p]} würfelt ${d1} + ${d2}${double ? ' (Pasch!)' : ''}.`);
        if (s.jail[p]) {
          if (double) { s.jail[p] = 0; pushLog(s, `${s.names[p]} kommt mit einem Pasch frei.`); s.dbl = 0; }
          else if (s.jail[p] >= 3) {
            s.jail[p] = 0;
            if (!pay(s, p, -2, s.o.fine, `${s.names[p]} muss ${s.o.fine} Auslöse zahlen.`)) return true;
          } else { s.jail[p]++; s.phase = 'done'; return true; }
          const from = s.pos[p];
          s.pos[p] = (from + d1 + d2) % N;
          if (s.pos[p] < from) passStart(s, p, s.pos[p] === 0);
          land(s, p);
          if (s.phase === 'roll') s.phase = 'done';
          return true;
        }
        if (double) { s.dbl++; if (s.dbl >= 3) { sendJail(s, p); return true; } } else s.dbl = 0;
        const from = s.pos[p];
        s.pos[p] = (from + d1 + d2) % N;
        if (s.pos[p] < from) passStart(s, p, s.pos[p] === 0);
        land(s, p);
        return true;
      }
      case 'buy': {
        if (s.phase !== 'buy') return 'Hier gibt es nichts zu kaufen.';
        const bf = s.pendingBuy;
        if (s.cash[p] < FIELDS[bf].price) return 'Nicht genug Geld.';
        s.cash[p] -= FIELDS[bf].price;
        s.own[bf] = p;
        pushLog(s, `🏠 ${s.names[p]} kauft ${FIELDS[bf].name} für ${FIELDS[bf].price}.`);
        s.pendingBuy = -1;
        s.phase = s.dbl > 0 && !s.jail[p] ? 'roll' : 'done';
        return true;
      }
      case 'skip': {
        if (s.phase !== 'buy') return 'Ungültig.';
        pushLog(s, `${s.names[p]} kauft ${FIELDS[s.pendingBuy].name} nicht.`);
        s.pendingBuy = -1;
        s.phase = s.dbl > 0 && !s.jail[p] ? 'roll' : 'done';
        return true;
      }
      case 'end': {
        if (s.phase !== 'done') return s.phase === 'buy' ? 'Erst kaufen oder ablehnen.' : 'Du musst noch würfeln.';
        nextTurn(s);
        return true;
      }
      case 'payFine': {
        if (s.phase !== 'roll' || !s.jail[p]) return 'Ungültig.';
        if (s.cash[p] < s.o.fine) return 'Nicht genug Geld.';
        pay(s, p, -2, s.o.fine, `${s.names[p]} zahlt ${s.o.fine} und ist frei.`);
        s.jail[p] = 0;
        return true;
      }
      case 'useCard': {
        if (s.phase !== 'roll' || !s.jail[p] || !s.jailCards[p]) return 'Ungültig.';
        s.jailCards[p]--; s.jail[p] = 0;
        pushLog(s, `${s.names[p]} nutzt den Abschlepp-Joker.`);
        return true;
      }
      case 'build': {
        if (!F || s.phase === 'buy') return 'Ungültig.';
        if (!canBuildMore(s, p, f)) return 'Hier kannst du gerade nicht bauen.';
        s.cash[p] -= GROUPS[F.group].house;
        s.houses[f]++;
        pushLog(s, `${s.names[p]} baut ${s.houses[f] === 5 ? 'ein Hotel' : 'ein Haus'} auf ${F.name}.`);
        return true;
      }
      case 'sell': {
        if (!F || !canSell(s, p, f)) return 'Hier kannst du nichts verkaufen.';
        s.houses[f]--;
        s.cash[p] += GROUPS[F.group].house / 2;
        pushLog(s, `${s.names[p]} verkauft ein Haus auf ${F.name}.`);
        return true;
      }
      case 'mortgage': {
        if (!F || !canMortgage(s, p, f)) return 'Hypothek nicht möglich (erst Häuser verkaufen).';
        s.mort[f] = true; s.cash[p] += F.price / 2;
        pushLog(s, `${s.names[p]} nimmt eine Hypothek auf ${F.name} auf (+${F.price / 2}).`);
        return true;
      }
      case 'unmortgage': {
        if (!F || s.own[f] !== p || !s.mort[f]) return 'Ungültig.';
        if (s.cash[p] < unmortCost(f)) return 'Nicht genug Geld.';
        s.cash[p] -= unmortCost(f); s.mort[f] = false;
        pushLog(s, `${s.names[p]} löst die Hypothek auf ${F.name} ab.`);
        return true;
      }
      case 'offer': {
        if (!s.o.trade) return 'Handeln ist ausgeschaltet.';
        if (s.phase === 'buy') return 'Erst kaufen oder ablehnen.';
        const to = a.to | 0;
        if (to === p || to < 0 || to >= s.names.length || s.out[to]) return 'Ungültiger Partner.';
        const give = (a.give || []).map(x => x | 0), get = (a.get || []).map(x => x | 0);
        const giveCash = Math.max(0, Math.floor(+a.giveCash || 0)), getCash = Math.max(0, Math.floor(+a.getCash || 0));
        if (give.some(x => s.own[x] !== p) || get.some(x => s.own[x] !== to)) return 'Die Grundstücke gehören nicht euch.';
        if (give.concat(get).some(x => groupHasHouses(s, x))) return 'Grundstücke in Vierteln mit Häusern kann man nicht handeln.';
        if (!give.length && !get.length && !giveCash && !getCash) return 'Leeres Angebot.';
        if (giveCash > s.cash[p]) return 'So viel Geld hast du nicht.';
        s.trade = { from: p, to, give, get, giveCash, getCash };
        pushLog(s, `${s.names[p]} macht ${s.names[to]} ein Angebot.`);
        return true;
      }
    }
    return 'Unbekannte Aktion';
  },

  bot(s, p) {
    if (s.trade && s.trade.to === p) {
      const t = s.trade;
      const v = tradeValue(s, p, t.get, t.give, t.getCash, t.giveCash);
      // Gibt der Bot eine Straße ab, die dem anderen ein Viertel komplettiert, will er mehr
      const enables = t.get.some(f => FIELDS[f].type === 'prop' && groupFields(FIELDS[f].group).every(x => x === f || s.own[x] === t.from));
      const fair = v >= (enables ? 120 : 30) && s.cash[p] >= t.getCash;
      return { type: fair ? 'accept' : 'decline' };
    }
    const reserve = 150 + s.round * 5;
    if (s.phase === 'buy') {
      const f = s.pendingBuy, F = FIELDS[f];
      const completes = F.type === 'prop' && groupFields(F.group).every(x => x === f || s.own[x] === p);
      return { type: s.cash[p] >= F.price && (s.cash[p] - F.price >= reserve || completes) ? 'buy' : 'skip' };
    }
    // Hypotheken ablösen
    for (let f = 0; f < N; f++) if (s.own[f] === p && s.mort[f] && s.cash[p] - unmortCost(f) > reserve + 300) return { type: 'unmortgage', f };
    // Bauen
    const buildable = [];
    for (let f = 0; f < N; f++) if (canBuildMore(s, p, f) && s.cash[p] - GROUPS[FIELDS[f].group].house >= reserve) buildable.push(f);
    if (buildable.length) { buildable.sort((a, b) => s.houses[a] - s.houses[b] || FIELDS[b].price - FIELDS[a].price); return { type: 'build', f: buildable[0] }; }
    // Fehlende Straße eines Viertels kaufen wollen (einmal pro Zug)
    if (s.o.trade && s.phase === 'done' && s.botTradeTurn !== s.round * 10 + p) {
      s.botTradeTurn = s.round * 10 + p;
      for (let g = 0; g < GROUPS.length; g++) {
        const gf = groupFields(g);
        const missing = gf.filter(f => s.own[f] !== p);
        if (missing.length !== 1 || gf.some(f => s.own[f] < 0)) continue;
        const f = missing[0], o = s.own[f];
        if (o < 0 || s.out[o] || groupHasHouses(s, f)) continue;
        const offerCash = Math.round(FIELDS[f].price * 1.8);
        if (s.cash[p] - offerCash > reserve) return { type: 'offer', to: o, give: [], get: [f], giveCash: offerCash, getCash: 0 };
      }
    }
    if (s.phase === 'roll') {
      if (s.jail[p] && s.jailCards[p]) return { type: 'useCard' };
      if (s.jail[p] && s.round < 12 && s.cash[p] > 400) return { type: 'payFine' };
      return { type: 'roll' };
    }
    return { type: 'end' };
  },
  fallback(s, p) {
    if (s.trade) { s.trade = null; return; }
    if (s.phase === 'buy') this.act(s, p, { type: 'skip' });
    else if (s.phase === 'roll') this.act(s, p, { type: 'roll' });
    else nextTurn(s);
  },

  view(s, p) {
    const cur = s.turn;
    let status;
    if (s.phase === 'over') status = 'Spiel vorbei!';
    else if (s.trade) status = s.trade.to === p ? `${s.names[s.trade.from]} macht dir ein Angebot!` : `Warte auf ${s.names[s.trade.to]} (Angebot) …`;
    else if (cur === p) status = s.phase === 'roll' ? (s.jail[p] ? 'Abschleppplatz: Pasch würfeln, zahlen oder Joker' : 'Du bist dran – würfle!') : s.phase === 'buy' ? `${FIELDS[s.pendingBuy].name} kaufen für ${FIELDS[s.pendingBuy].price}?` : 'Bauen, handeln – oder Zug beenden';
    else status = `${s.names[cur]} ist dran …`;
    return {
      g: {
        me: p, names: s.names, pos: s.pos, cash: s.cash, out: s.out, jail: s.jail, jailCards: s.jailCards,
        own: s.own, houses: s.houses, mort: s.mort, turn: cur, phase: s.phase, dice: s.dice, rollId: s.rollId,
        pendingBuy: s.pendingBuy, trade: s.trade, card: s.card, pot: s.pot, round: s.round, o: s.o,
        canBuild: p >= 0 ? FIELDS.map((_, f) => canBuildMore(s, p, f)) : [],
        canSell: p >= 0 ? FIELDS.map((_, f) => canSell(s, p, f)) : [],
        canMort: p >= 0 ? FIELDS.map((_, f) => canMortgage(s, p, f)) : [],
        hasHouses: FIELDS.map((_, f) => groupHasHouses(s, f)),
        worth: s.names.map((_, i) => worth(s, i)),
      },
      status,
      log: s.log,
      players: s.names.map((nm, i) => ({ name: nm, color: PCOL[i], turn: i === cur && s.phase !== 'over', out: s.out[i], info: s.out[i] ? 'pleite' : `${s.cash[i]} €${s.jail[i] ? ' · 🚓' : ''}` })),
      over: s.phase === 'over' ? { title: `🏆 ${s.names[s.ranking[0]]} ist Stadtbaron!`, lines: s.ranking.map(i => `${s.names[i]} – Vermögen ${worth(s, i)}`) } : null,
    };
  },

  render(el, v, ctx) {
    const g = v.g;
    const me = g.me;
    const myTurn = ctx.canAct && g.turn === me && g.phase !== 'over' && !g.trade;
    if (!el._sb) {
      el.innerHTML = `<div class="sb-wrap"><div class="sb-board"></div><div class="sb-panel hidden"></div><div class="sb-trade hidden"></div></div>`;
      el._sb = { sel: -1, rollId: g.rollId };
      const board = el.querySelector('.sb-board');
      let h = '';
      FIELDS.forEach((F, f) => {
        const [r, c] = cellPos(f);
        const side = f > 0 && f < 8 ? 'b' : f > 8 && f < 16 ? 'l' : f > 16 && f < 24 ? 't' : f > 24 ? 'r' : 'corner';
        const band = F.type === 'prop' ? `<div class="band" style="background:${GROUPS[F.group].color}"></div>` : '';
        const icon = { start: '🏁', jail: '🚧', free: '🎪', gotojail: '🚓', event: '❓', tax: '🧾', transport: '🚋', utility: F.name === 'Stromwerk' ? '⚡' : '💧' }[F.type] || '';
        h += `<div class="sbc ${side} t-${F.type}" data-f="${f}" style="grid-row:${r + 1};grid-column:${c + 1}">${band}
          <div class="nm">${icon ? `<span class="ic">${icon}</span>` : ''}${esc(F.name)}</div>${F.price ? `<div class="pr">${F.price}</div>` : ''}
          <div class="hs"></div><div class="tk"></div></div>`;
      });
      h += `<div class="sb-center"><div class="sb-title">🏙️ Stadtbaron</div><div class="sb-dice"></div><div class="sb-card"></div><div class="sb-acts"></div><div class="sb-pot"></div></div>`;
      board.innerHTML = h;
    }
    const st = el._sb;
    st.ctx = ctx;
    // Felder aktualisieren
    el.querySelectorAll('.sbc').forEach(cell => {
      const f = +cell.dataset.f;
      const o = g.own[f];
      cell.style.boxShadow = o >= 0 ? `inset 0 0 0 3px ${PCOL[o]}` : '';
      cell.classList.toggle('mort', !!g.mort[f]);
      cell.classList.toggle('sel', st.sel === f);
      cell.querySelector('.hs').innerHTML = g.houses[f] === 5 ? '🏨' : '🏠'.repeat(g.houses[f]);
      cell.querySelector('.tk').innerHTML = g.pos.map((pp, i) => (pp === f && !g.out[i] ? `<span class="tok ${i === g.turn ? 'cur' : ''}" style="background:${PCOL[i]}" title="${esc(g.names[i])}"></span>` : '')).join('');
    });
    const board = el.querySelector('.sb-board');
    board.onclick = e => {
      const c = e.target.closest('[data-f]');
      if (!c) return;
      const f = +c.dataset.f;
      st.sel = st.sel === f ? -1 : f;
      this.render(el, v, ctx);
    };
    // Würfel
    const dz = el.querySelector('.sb-dice');
    const faces = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    dz.innerHTML = g.dice[0] ? `<span>${faces[g.dice[0]]}</span><span>${faces[g.dice[1]]}</span>` : '';
    if (st.rollId !== g.rollId) { dz.classList.remove('rolling'); void dz.offsetWidth; dz.classList.add('rolling'); st.rollId = g.rollId; }
    el.querySelector('.sb-card').innerHTML = g.card ? `<b>🃏 ${esc(g.names[g.card.p])}:</b> ${esc(g.card.text)}` : '';
    el.querySelector('.sb-pot').textContent = g.o.jackpot ? `Stadtfest-Kasse: ${g.pot}` : `Runde ${g.round}${g.o.rounds ? ' / ' + g.o.rounds : ''}`;
    // Aktionen
    const acts = el.querySelector('.sb-acts');
    let ah = '';
    if (myTurn) {
      if (g.phase === 'roll') {
        ah += `<button class="btn primary" data-a="roll">🎲 Würfeln</button>`;
        if (g.jail[me]) {
          ah += `<button class="btn" data-a="payFine" ${g.cash[me] < g.o.fine ? 'disabled' : ''}>${g.o.fine} zahlen</button>`;
          if (g.jailCards[me]) ah += `<button class="btn" data-a="useCard">Joker nutzen</button>`;
        }
      } else if (g.phase === 'buy') {
        const F = FIELDS[g.pendingBuy];
        ah += `<button class="btn primary" data-a="buy" ${g.cash[me] < F.price ? 'disabled' : ''}>Kaufen (${F.price})</button><button class="btn" data-a="skip">Nicht kaufen</button>`;
      } else ah += `<button class="btn primary" data-a="end">Zug beenden ➜</button>`;
      if (g.o.trade && g.phase !== 'buy') ah += `<button class="btn small" data-a="trade">🤝 Handeln</button>`;
    }
    if (g.trade && g.trade.to === me && ctx.canAct) {
      const t = g.trade;
      const lst = fs => fs.map(f => esc(FIELDS[f].name)).join(', ');
      ah = `<div class="sb-offer"><b>Angebot von ${esc(g.names[t.from])}</b><br>
        Du bekommst: ${lst(t.give) || '–'}${t.giveCash ? ` + ${t.giveCash} €` : ''}<br>
        Du gibst: ${lst(t.get) || '–'}${t.getCash ? ` + ${t.getCash} €` : ''}<br>
        <button class="btn primary small" data-a="accept">Annehmen</button> <button class="btn small" data-a="decline">Ablehnen</button></div>`;
    } else if (g.trade && g.trade.from === me) ah = `<div class="sb-offer">Warte auf ${esc(g.names[g.trade.to])} … <button class="btn small" data-a="cancelTrade">Zurückziehen</button></div>`;
    acts.innerHTML = ah;
    acts.onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
      if (b.dataset.a === 'trade') { openTrade(el, g, ctx); return; }
      ctx.send({ type: b.dataset.a });
    };
    // Detailfeld
    const panel = el.querySelector('.sb-panel');
    if (st.sel < 0) panel.classList.add('hidden');
    else {
      const f = st.sel, F = FIELDS[f];
      panel.classList.remove('hidden');
      let ph = `<div class="ph" style="${F.type === 'prop' ? `background:${GROUPS[F.group].color}` : ''}">${esc(F.name)}<button class="x">✕</button></div><div class="pb">`;
      if (F.type === 'prop') {
        const rt = rentTable(f);
        ph += `<div>${GROUPS[F.group].name} · Preis ${F.price}</div><table>
          <tr><td>Miete</td><td>${rt[0]} <small>(ganzes Viertel ${rt[0] * 2})</small></td></tr>
          ${[1, 2, 3, 4].map(k => `<tr><td>mit ${k} Haus${k > 1 ? 'häusern' : ''}</td><td>${rt[k]}</td></tr>`).join('').replace(/Haushäusern/g, 'Häusern')}
          <tr><td>mit Hotel</td><td>${rt[5]}</td></tr></table><div>Hauspreis ${GROUPS[F.group].house} · Hypothek ${F.price / 2}</div>`;
      } else if (F.type === 'transport') ph += `<div>Preis 200</div><div>Miete 25 / 50 / 100 / 200 – je nachdem, wie viele Verkehrsmittel der Besitzer hat.</div>`;
      else if (F.type === 'utility') ph += `<div>Preis 150</div><div>Miete: Augenzahl × 4, mit beiden Werken × 10.</div>`;
      else ph += `<div>${{ start: `Wer über Start kommt, erhält ${g.o.salary}.`, jail: 'Wer abgeschleppt wird, wartet hier. Raus mit Pasch, Auslöse oder Joker.', free: g.o.jackpot ? 'Hier gewinnst du die Stadtfest-Kasse!' : 'Einfach feiern – hier passiert nichts.', gotojail: 'Ab zum Abschleppplatz!', event: 'Zieh eine Ereigniskarte.', tax: 'Zahle 100 Steuern.' }[F.type]}</div>`;
      if (g.own[f] >= 0) ph += `<div>Besitzer: <b style="color:${PCOL[g.own[f]]}">${esc(g.names[g.own[f]])}</b>${g.mort[f] ? ' · mit Hypothek' : ''}</div>`;
      if (myTurn && g.own[f] === me && g.phase !== 'buy') {
        ph += '<div class="pa">';
        if (g.canBuild[f]) ph += `<button class="btn small primary" data-p="build">${g.houses[f] === 4 ? 'Hotel' : 'Haus'} bauen</button>`;
        if (g.canSell[f]) ph += '<button class="btn small" data-p="sell">Haus verkaufen</button>';
        if (g.canMort[f]) ph += '<button class="btn small" data-p="mortgage">Hypothek</button>';
        if (g.mort[f]) ph += `<button class="btn small" data-p="unmortgage">Hypothek ablösen (${Math.ceil(F.price * 0.55)})</button>`;
        ph += '</div>';
      }
      panel.innerHTML = ph + '</div>';
      panel.onclick = e => {
        if (e.target.classList.contains('x')) { st.sel = -1; panel.classList.add('hidden'); this.render(el, v, ctx); return; }
        const b = e.target.closest('[data-p]'); if (b) ctx.send({ type: b.dataset.p, f });
      };
    }
  },
};

function cellPos(f) {
  if (f <= 8) return [8, 8 - f];
  if (f <= 16) return [16 - f, 0];
  if (f <= 24) return [0, f - 16];
  return [f - 24, 8];
}

function openTrade(el, g, ctx) {
  const box = el.querySelector('.sb-trade');
  const me = g.me;
  const partners = g.names.map((n, i) => i).filter(i => i !== me && !g.out[i]);
  let to = partners[0];
  const tradeable = p => g.own.map((o, f) => (o === p && !g.hasHouses[f] ? f : -1)).filter(f => f >= 0);
  const list = (p, cls) => tradeable(p).map(f => `<label><input type="checkbox" class="${cls}" value="${f}"> ${esc(FIELDS[f].name)}${g.mort[f] ? ' (H)' : ''}</label>`).join('') || '<i>nichts</i>';
  const draw = () => {
    box.innerHTML = `<div class="tr-card"><h3>🤝 Handeln</h3>
      <label>Mit: <select class="tp">${partners.map(i => `<option value="${i}" ${i === to ? 'selected' : ''}>${esc(g.names[i])}</option>`).join('')}</select></label>
      <div class="tcols"><div><b>Du gibst</b>${list(me, 'tg')}<label>+ Geld <input type="number" class="tr-give" min="0" max="${g.cash[me]}" value="0"></label></div>
      <div><b>Du bekommst</b>${list(to, 'tw')}<label>+ Geld <input type="number" class="tr-get" min="0" value="0"></label></div></div>
      <div class="row"><button class="btn ghost" data-x>Abbrechen</button><button class="btn primary" data-s>Angebot senden</button></div></div>`;
    box.querySelector('.tp').onchange = e => { to = +e.target.value; draw(); };
    box.querySelector('[data-x]').onclick = () => box.classList.add('hidden');
    box.querySelector('[data-s]').onclick = () => {
      const give = [...box.querySelectorAll('.tg:checked')].map(x => +x.value);
      const get = [...box.querySelectorAll('.tw:checked')].map(x => +x.value);
      ctx.send({ type: 'offer', to, give, get, giveCash: +box.querySelector('.tr-give').value || 0, getCash: +box.querySelector('.tr-get').value || 0 });
      box.classList.add('hidden');
    };
  };
  draw();
  box.classList.remove('hidden');
}
