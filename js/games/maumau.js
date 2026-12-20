// Mau-Mau mit einstellbaren Sonderkarten
import { createShedding } from './shedding.js';
import { makeDeck, cardHTML, backs, SUITS, SUIT_NAMES, RANK_NAME } from '../core/cards.js';

const r = c => c.r;

export default createShedding({
  id: 'maumau',
  name: 'Mau-Mau',
  icon: '🃏',
  maxPlayers: 6,
  description: 'Der Klassiker mit Skatblatt: Farbe oder Wert bedienen, 7 heißt zwei ziehen, 8 aussetzen, Bube wünscht sich eine Farbe – alles nach euren Hausregeln.',
  callWord: 'Mau',
  wishTitle: 'Welche Farbe wünschst du dir?',
  colorNames: SUIT_NAMES.map((n, i) => SUITS[i] + ' ' + n),
  colorCss: ['#222', '#222', '#d22', '#d22'],
  backClass: 'pc back',
  reverseSkipsWith2: false,
  options: [
    { key: 'deck', label: 'Kartenspiel', type: 'select', default: 32, choices: [[32, '32 Karten (Skat)'], [52, '52 Karten (Rommé)']] },
    { key: 'hand', label: 'Startkarten', type: 'select', default: 6, choices: [[5, '5'], [6, '6'], [7, '7']] },
    { key: 'seven', label: '7 = zwei Karten ziehen', type: 'bool', default: true },
    { key: 'stack', label: '7er stapeln erlaubt', type: 'bool', default: true },
    { key: 'skipCard', label: 'Aussetzen mit', type: 'select', default: 8, choices: [[8, 'Acht'], [14, 'Ass'], [0, 'keine Karte']] },
    { key: 'jack', label: 'Bube = Wunschkarte (passt immer)', type: 'bool', default: true },
    { key: 'jackOnJack', label: 'Bube auf Bube erlaubt', type: 'bool', default: false },
    { key: 'nine', label: '9 = Richtungswechsel', type: 'bool', default: false },
    { key: 'aceAgain', label: 'Ass = nochmal legen', type: 'bool', default: false },
    { key: 'playAfterDraw', label: 'Gezogene Karte sofort legen', type: 'bool', default: true },
    { key: 'drawUntil', label: 'Ziehen, bis eine Karte passt', type: 'bool', default: false },
    { key: 'callRule', label: '„Mau!“ rufen bei der letzten Karte (sonst +2)', type: 'bool', default: true },
    { key: 'playOn', label: 'Weiterspielen um alle Plätze', type: 'bool', default: false },
  ],
  makeDeck: o => makeDeck({ ranks: o.deck === 52 ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] : [7, 8, 9, 10, 11, 12, 13, 14] }),
  props(c, o) {
    return {
      color: c.s,
      value: c.r,
      wild: !!o.jack && c.r === 11,
      draw: o.seven && c.r === 7 ? 2 : 0,
      skip: o.skipCard && c.r === +o.skipCard,
      reverse: !!o.nine && c.r === 9,
      again: !!o.aceAgain && c.r === 14 && +o.skipCard !== 14,
    };
  },
  forbid: (c, top, o) => o.jack && !o.jackOnJack && c.r === 11 && top && top.r === 11,
  stackOk: (c) => c.r === 7,
  isWild: c => c.r === 11,
  points: c => (c.r === 11 ? 20 : c.r === 14 ? 11 : c.r >= 12 ? 10 : c.r),
  cardName: c => `${SUITS[c.s]} ${RANK_NAME[c.r] || c.r}`,
  cardHTML: (c, opts) => cardHTML(c, opts),
  backs: n => backs(n, 'small'),
});
