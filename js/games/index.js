import ludo from './ludo.js';
import chess from './chess.js';
import dame from './dame.js';
import farbenblitz from './farbenblitz.js';
import maumau from './maumau.js';
import poker from './poker.js';
import blackjack from './blackjack.js';
import schwimmen from './schwimmen.js';
import romme from './romme.js';
import stichrater from './stichrater.js';

export const GAMES = {};
for (const g of [ludo, chess, dame, farbenblitz, maumau, poker, blackjack, schwimmen, romme, stichrater]) GAMES[g.id] = g;

export const CATEGORIES = [
  { name: 'Brettspiele', icon: '♟️', games: ['ludo', 'chess', 'dame'] },
  { name: 'Kartenspiele', icon: '🃏', games: ['farbenblitz', 'maumau', 'poker', 'blackjack', 'schwimmen', 'romme', 'stichrater'] },
];
