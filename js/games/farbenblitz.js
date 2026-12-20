// Farbenblitz – Ablegespiel mit Farb- und Aktionskarten (UNO-artig), Hausregeln einstellbar
import { createShedding } from './shedding.js';
import { shuffle } from '../core/cards.js';

const COLORS = ['Rot', 'Gelb', 'Grün', 'Blau'];
const CSS = ['#e5383b', '#f4c20d', '#2bb24c', '#2d7be5'];
const SYM = { skip: '⊘', rev: '⇄', '+2': '+2', wild: '★', '+4': '+4' };
let uid = 0;

function makeDeck() {
  const d = [];
  for (let c = 0; c < 4; c++) {
    d.push({ c, v: '0', id: ++uid });
    for (let k = 0; k < 2; k++) {
      for (let n = 1; n <= 9; n++) d.push({ c, v: String(n), id: ++uid });
      for (const v of ['+2', 'skip', 'rev']) d.push({ c, v, id: ++uid });
    }
  }
  for (let k = 0; k < 4; k++) { d.push({ c: 4, v: 'wild', id: ++uid }); d.push({ c: 4, v: '+4', id: ++uid }); }
  return shuffle(d);
}

function cardHTML(c, opts = {}) {
  const data = opts.data != null ? ` data-i="${opts.data}"` : '';
  const cls = opts.cls || '';
  if (!c) return `<div class="uc back ${cls}"${data}></div>`;
  const sym = SYM[c.v] || c.v;
  const bg = c.c === 4 ? 'wild' : '';
  return `<div class="uc ${bg} ${cls}"${data} style="${c.c < 4 ? `--uc:${CSS[c.c]}` : ''}"><span class="uk">${sym}</span><span class="um">${sym}</span><span class="uk b">${sym}</span></div>`;
}

export default createShedding({
  id: 'farbenblitz',
  name: 'Farbenblitz',
  icon: '🌈',
  maxPlayers: 8,
  description: 'Das schnelle Ablegespiel mit Farb- und Aktionskarten: Aussetzen, Richtungswechsel, +2, +4 und Farbwünsche. Hausregeln wie Stapeln, Ziehen bis es passt oder 7-0 frei einstellbar.',
  callWord: 'Blitz',
  wishTitle: 'Welche Farbe wünschst du dir?',
  colorNames: COLORS,
  colorCss: CSS,
  backClass: 'uc back',
  reverseSkipsWith2: true,
  options: [
    { key: 'hand', label: 'Startkarten', type: 'select', default: 7, choices: [[5, '5'], [7, '7'], [10, '10']] },
    { key: 'stack', label: '+2 / +4 stapeln erlaubt', type: 'bool', default: true },
    { key: 'drawUntil', label: 'Ziehen, bis eine Karte passt', type: 'bool', default: false },
    { key: 'playAfterDraw', label: 'Gezogene Karte sofort legen', type: 'bool', default: true },
    { key: 'sevenZero', label: '7 = Karten tauschen, 0 = alle geben weiter', type: 'bool', default: false },
    { key: 'callRule', label: '„Blitz!“ rufen bei der letzten Karte (sonst +2)', type: 'bool', default: true },
    { key: 'playOn', label: 'Weiterspielen um alle Plätze', type: 'bool', default: false },
  ],
  makeDeck,
  props(c) {
    return {
      color: c.c < 4 ? c.c : -1,
      value: c.v,
      wild: c.c === 4,
      draw: c.v === '+2' ? 2 : c.v === '+4' ? 4 : 0,
      skip: c.v === 'skip',
      reverse: c.v === 'rev',
      swap: c.v === '7',
      rotate: c.v === '0',
    };
  },
  isWild: c => c.c === 4,
  isSwap: c => c.v === '7',
  points: c => (c.c === 4 ? 50 : /^\d$/.test(c.v) ? +c.v : 20),
  cardName: c => (c.c === 4 ? (c.v === '+4' ? 'Farbwahl +4' : 'Farbwahl') : `${COLORS[c.c]} ${c.v === 'skip' ? 'Aussetzen' : c.v === 'rev' ? 'Richtungswechsel' : c.v}`),
  cardHTML,
  backs: n => Array.from({ length: Math.min(n, 10) }, () => '<div class="uc back small"></div>').join(''),
});
