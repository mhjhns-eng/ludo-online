// Gemeinsame Hilfen für Kartenspiele (französisches Blatt)
export const SUITS = ['♣', '♠', '♥', '♦'];
export const SUIT_NAMES = ['Kreuz', 'Pik', 'Herz', 'Karo'];
export const RANK_LABEL = { 0: '★', 1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'B', 12: 'D', 13: 'K', 14: 'A' };
export const RANK_NAME = { 7: 'Sieben', 8: 'Acht', 9: 'Neun', 10: 'Zehn', 11: 'Bube', 12: 'Dame', 13: 'König', 14: 'Ass' };

let uid = 0;
export function makeDeck({ ranks = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], copies = 1, jokers = 0 } = {}) {
  const d = [];
  for (let c = 0; c < copies; c++)
    for (let s = 0; s < 4; s++)
      for (const r of ranks) d.push({ s, r, id: ++uid });
  for (let j = 0; j < jokers; j++) d.push({ s: -1, r: 0, id: ++uid });
  return shuffle(d);
}

export function rnd(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

export function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const isRed = c => c.s === 2 || c.s === 3;
export const cardName = c => c.r === 0 ? 'Joker' : SUITS[c.s] + RANK_LABEL[c.r];

export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// HTML für eine französische Karte. opts: {cls, data, back}
export function cardHTML(c, opts = {}) {
  const cls = opts.cls || '';
  const data = opts.data != null ? ` data-i="${opts.data}"` : '';
  if (!c || c.back) return `<div class="pc back ${cls}"${data}></div>`;
  if (c.r === 0) return `<div class="pc joker ${cls}"${data}><span class="cr">★</span><span class="cs">🃏</span></div>`;
  return `<div class="pc ${isRed(c) ? 'red' : ''} ${cls}"${data}><span class="cr">${RANK_LABEL[c.r]}<br>${SUITS[c.s]}</span><span class="cs">${SUITS[c.s]}</span></div>`;
}

export function backs(n, cls = 'small') {
  let h = '';
  for (let i = 0; i < Math.min(n, 12); i++) h += `<div class="pc back ${cls}"></div>`;
  return h;
}

export function sortHand(hand, { aceHigh = true } = {}) {
  const rv = r => (r === 0 ? 99 : r === 14 && !aceHigh ? 1 : r);
  return hand.sort((a, b) => (a.s - b.s) || (rv(a.r) - rv(b.r)));
}

export function pushLog(s, text) {
  s.log.push(text);
  if (s.log.length > 60) s.log.shift();
}
