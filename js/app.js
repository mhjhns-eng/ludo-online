import * as R from './rules.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const ID_PREFIX = 'ludo-gh-';
const SVG = 'http://www.w3.org/2000/svg';

// ---------- Zustand ----------
let mode = null;        // 'local' | 'host' | 'client'
let lobby = null;       // { code, inGame, seats: [{type, name, token?, conn?}] }
let state = null;       // Spielzustand (siehe rules.js)
let mySeat = null;      // eigener Platz (online)
let peer = null;
let hostConn = null;
let botTimer = null;
let lastRollId = -1;

const myToken = localStorage.getItem('ludo-token') || (() => {
  const t = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('ludo-token', t);
  return t;
})();

// ---------- Hilfsfunktionen ----------
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}
function toast(text, ms = 2600) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}
function myName() {
  return ($('#name').value.trim() || 'Spieler').slice(0, 16);
}
function rollDie() {
  const a = new Uint32Array(1);
  do { crypto.getRandomValues(a); } while (a[0] >= 4294967292); // ohne Modulo-Bias
  return (a[0] % 6) + 1;
}
function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 5; i++) c += abc[Math.floor(Math.random() * abc.length)];
  return c;
}
function peerOptions() {
  const host = params.get('peerhost');
  if (!host) return { debug: 1 };
  return { host, port: +(params.get('peerport') || 9000), path: params.get('peerpath') || '/', secure: params.get('peersecure') === '1', debug: 1 };
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Menü ----------
$('#name').value = localStorage.getItem('ludo-name') || '';
$('#name').addEventListener('change', () => localStorage.setItem('ludo-name', $('#name').value.trim()));
if (params.get('join')) $('#join-code').value = params.get('join').toUpperCase();

$('#btn-local').onclick = () => {
  localStorage.setItem('ludo-name', $('#name').value.trim());
  mode = 'local';
  lobby = {
    code: null, inGame: false,
    seats: [
      { type: 'human', name: myName() },
      { type: 'bot', name: 'Bot Blau' },
      { type: 'bot', name: 'Bot Grün' },
      { type: 'bot', name: 'Bot Gelb' },
    ],
  };
  renderLobby();
  show('lobby');
};

$('#btn-host').onclick = () => startHost();
$('#btn-join').onclick = () => startClient($('#join-code').value);
$('#join-code').addEventListener('keydown', e => { if (e.key === 'Enter') startClient($('#join-code').value); });

function menuMsg(t) { $('#menu-msg').textContent = t || ''; }

function checkPeerLib() {
  if (typeof Peer === 'undefined') {
    menuMsg('Die Online-Bibliothek (PeerJS) konnte nicht geladen werden. Internetverbindung prüfen.');
    return false;
  }
  return true;
}

// ---------- Host ----------
function startHost(tries = 0) {
  if (!checkPeerLib()) return;
  localStorage.setItem('ludo-name', $('#name').value.trim());
  menuMsg('Erstelle Raum …');
  const code = makeCode();
  const p = new Peer(ID_PREFIX + code, peerOptions());
  p.on('open', () => {
    peer = p;
    mode = 'host';
    mySeat = 0;
    lobby = {
      code, inGame: false,
      seats: [
        { type: 'host', name: myName() },
        { type: 'open', name: '' },
        { type: 'open', name: '' },
        { type: 'open', name: '' },
      ],
    };
    menuMsg('');
    renderLobby();
    show('lobby');
  });
  p.on('connection', conn => {
    conn.on('data', msg => onHostMsg(conn, msg));
    conn.on('close', () => onHostClose(conn));
    conn.on('error', () => onHostClose(conn));
  });
  p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => !p.destroyed && p.reconnect(), 1000); });
  p.on('error', err => {
    if (err.type === 'unavailable-id' && tries < 4) { p.destroy(); startHost(tries + 1); return; }
    if (mode === 'host' && peer === p) { toast('Verbindungsproblem: ' + err.type); return; }
    menuMsg('Raum konnte nicht erstellt werden (' + err.type + ').');
  });
}

function seatOfConn(conn) {
  return lobby ? lobby.seats.findIndex(s => s.conn === conn) : -1;
}

function onHostMsg(conn, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'hello') {
    const name = String(msg.name || 'Spieler').slice(0, 16);
    const token = String(msg.token || '');
    // Wiederverbinden?
    let idx = lobby.seats.findIndex(s => s.type === 'remote' && s.token && s.token === token);
    if (idx >= 0) {
      const old = lobby.seats[idx].conn;
      if (old && old !== conn) { try { old.close(); } catch {} }
      lobby.seats[idx].conn = conn;
      lobby.seats[idx].name = name;
      if (state && state.players[idx].disconnected) {
        state.players[idx].type = 'human';
        state.players[idx].disconnected = false;
        state.players[idx].name = name;
        state.log.push(`${name} ist wieder da.`);
      }
      toast(`${name} ist wieder verbunden.`);
      changed();
      return;
    }
    if (lobby.inGame) {
      conn.send({ t: 'reject', reason: 'Das Spiel läuft bereits.' });
      setTimeout(() => conn.close(), 300);
      return;
    }
    idx = lobby.seats.findIndex(s => s.type === 'open');
    if (idx < 0) {
      conn.send({ t: 'reject', reason: 'Der Raum ist voll.' });
      setTimeout(() => conn.close(), 300);
      return;
    }
    lobby.seats[idx] = { type: 'remote', name, token, conn };
    toast(`${name} ist beigetreten.`);
    changed();
    return;
  }
  if (msg.t === 'act') {
    const idx = seatOfConn(conn);
    if (idx >= 0) handleAct(msg.a, idx);
  }
}

function onHostClose(conn) {
  const idx = seatOfConn(conn);
  if (idx < 0) return;
  const seat = lobby.seats[idx];
  seat.conn = null;
  if (lobby.inGame && state) {
    if (!state.players[idx].disconnected) {
      state.players[idx].type = 'bot';
      state.players[idx].disconnected = true;
      state.log.push(`${seat.name} hat die Verbindung verloren – ein Bot übernimmt.`);
      toast(`${seat.name} ist weg – ein Bot spielt weiter.`);
    }
  } else {
    lobby.seats[idx] = { type: 'open', name: '' };
    toast(`${seat.name} hat den Raum verlassen.`);
  }
  changed();
}

function publicLobby() {
  return {
    code: lobby.code,
    inGame: lobby.inGame,
    seats: lobby.seats.map(s => ({ type: s.type, name: s.name, online: s.type === 'remote' ? !!s.conn : undefined })),
  };
}

function broadcast() {
  if (mode !== 'host') return;
  const pub = publicLobby();
  lobby.seats.forEach((s, i) => {
    if (s.conn && s.conn.open) {
      try { s.conn.send({ t: 'sync', lobby: pub, state, you: i }); } catch {}
    }
  });
}

// ---------- Client ----------
function startClient(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(code)) { menuMsg('Bitte einen gültigen Raum-Code eingeben.'); return; }
  if (!checkPeerLib()) return;
  localStorage.setItem('ludo-name', $('#name').value.trim());
  menuMsg('Verbinde …');
  const p = new Peer(peerOptions());
  peer = p;
  let connected = false;
  p.on('open', () => {
    const conn = p.connect(ID_PREFIX + code, { reliable: true });
    hostConn = conn;
    const timeout = setTimeout(() => { if (!connected) { menuMsg('Raum nicht erreichbar.'); p.destroy(); } }, 15000);
    conn.on('open', () => {
      connected = true;
      clearTimeout(timeout);
      mode = 'client';
      conn.send({ t: 'hello', name: myName(), token: myToken });
    });
    conn.on('data', onClientMsg);
    conn.on('close', () => {
      if (peer !== p) return;
      if (connected) { toast('Verbindung zum Spielleiter verloren.', 4000); backToMenu(); }
    });
  });
  p.on('disconnected', () => { if (!p.destroyed) setTimeout(() => !p.destroyed && p.reconnect(), 1000); });
  p.on('error', err => {
    if (err.type === 'peer-unavailable') menuMsg('Raum „' + code + '“ nicht gefunden.');
    else menuMsg('Verbindungsfehler (' + err.type + ').');
    if (!connected) { p.destroy(); if (peer === p) peer = null; }
  });
}

function onClientMsg(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'reject') {
    menuMsg(msg.reason);
    backToMenu(true);
    return;
  }
  if (msg.t === 'sync') {
    lobby = msg.lobby;
    state = msg.state;
    mySeat = msg.you;
    menuMsg('');
    if (lobby.inGame && state) { renderGame(); show('game'); }
    else { renderLobby(); show('lobby'); }
  }
}

// ---------- Gemeinsame Logik ----------
function backToMenu(keepMsg) {
  clearTimeout(botTimer);
  if (peer) { try { peer.destroy(); } catch {} }
  peer = null; hostConn = null; mode = null; lobby = null; state = null; mySeat = null;
  if (!keepMsg) menuMsg('');
  $('#over').classList.add('hidden');
  history.replaceState(null, '', location.pathname + (params.get('peerhost') ? '?' + keepPeerParams() : ''));
  show('menu');
}
function keepPeerParams() {
  const q = new URLSearchParams();
  for (const k of ['peerhost', 'peerport', 'peerpath', 'peersecure']) if (params.get(k)) q.set(k, params.get(k));
  return q.toString();
}

function canAct(seat) {
  if (!state || state.phase === 'over') return false;
  if (mode === 'local') return state.players[seat].type === 'human';
  return seat === mySeat && state.players[seat].type === 'human';
}

function act(a) {
  if (mode === 'client') { hostConn && hostConn.open && hostConn.send({ t: 'act', a }); return; }
  handleAct(a, mode === 'host' ? mySeat : state.turn);
}

function handleAct(a, seat) {
  if (!state || !a || seat !== state.turn) return;
  if (state.players[seat].type !== 'human') return;
  let ok = false;
  if (a.type === 'roll') ok = R.doRoll(state, rollDie());
  else if (a.type === 'move') ok = R.doMove(state, a.piece | 0);
  if (ok) changed();
}

function changed() {
  if (lobby && lobby.inGame && state) { renderGame(); show('game'); }
  else if (lobby) renderLobby();
  broadcast();
  scheduleBot();
}

function scheduleBot() {
  clearTimeout(botTimer);
  if (mode === 'client' || !state || state.phase === 'over') return;
  const cur = state.players[state.turn];
  if (cur.type !== 'bot') return;
  const delay = state.phase === 'roll' ? 700 : 600;
  botTimer = setTimeout(() => {
    if (!state || state.players[state.turn].type !== 'bot') return;
    if (state.phase === 'roll') R.doRoll(state, rollDie());
    else if (state.phase === 'move') R.doMove(state, R.botChoose(state));
    changed();
  }, delay);
}

// ---------- Lobby ----------
function renderLobby() {
  const isHost = mode === 'host' || mode === 'local';
  $('#lobby-title').textContent = mode === 'local' ? 'Lokales Spiel' : 'Online-Lobby';
  $('#share').style.display = mode === 'local' ? 'none' : '';
  if (lobby.code) {
    $('#room-code').textContent = lobby.code;
    const url = location.origin + location.pathname + '?join=' + lobby.code + (keepPeerParams() ? '&' + keepPeerParams() : '');
    $('#share-link').textContent = url;
    $('#btn-copy').onclick = async () => {
      try {
        if (navigator.share && /Mobi/.test(navigator.userAgent)) await navigator.share({ title: 'Ludo Online', text: 'Spiel mit mir! Code: ' + lobby.code, url });
        else { await navigator.clipboard.writeText(url); toast('Link kopiert!'); }
      } catch { /* abgebrochen */ }
    };
    $('#btn-copy').style.display = mode === 'host' ? '' : 'none';
  }

  const box = $('#seats');
  box.innerHTML = '';
  lobby.seats.forEach((s, i) => {
    const c = R.COLORS[i];
    const row = document.createElement('div');
    row.className = 'seat';
    row.innerHTML = `<span class="dot" style="background:${c.fill}"></span>`;
    const who = document.createElement('div');
    who.className = 'who';

    if (mode === 'local') {
      if (s.type === 'human') {
        const inp = document.createElement('input');
        inp.value = s.name; inp.maxLength = 16;
        inp.oninput = () => { s.name = inp.value.trim() || c.name; };
        row.append(inp);
      } else {
        who.innerHTML = s.type === 'bot' ? `🤖 ${esc(s.name)}` : '<small>– frei –</small>';
        row.append(who);
      }
      const sel = document.createElement('select');
      sel.innerHTML = '<option value="human">Mensch</option><option value="bot">Bot</option><option value="off">Aus</option>';
      sel.value = s.type;
      sel.onchange = () => {
        s.type = sel.value;
        s.name = s.type === 'bot' ? 'Bot ' + c.name : s.type === 'human' ? (i === 0 ? myName() : c.name) : '';
        renderLobby();
      };
      row.append(sel);
    } else {
      const you = i === mySeat ? ' <small>(du)</small>' : '';
      if (s.type === 'host') who.innerHTML = `👑 ${esc(s.name)}${you}`;
      else if (s.type === 'remote') who.innerHTML = `🌐 ${esc(s.name)}${you}`;
      else if (s.type === 'bot') who.innerHTML = `🤖 Bot ${c.name}`;
      else if (s.type === 'open') who.innerHTML = '<small>⏳ wartet auf Mitspieler …</small>';
      else who.innerHTML = '<small>– leer –</small>';
      row.append(who);
      if (mode === 'host' && s.type !== 'host' && s.type !== 'remote') {
        const sel = document.createElement('select');
        sel.innerHTML = '<option value="open">Offen</option><option value="bot">Bot</option><option value="off">Aus</option>';
        sel.value = s.type;
        sel.onchange = () => { lobby.seats[i] = { type: sel.value, name: sel.value === 'bot' ? 'Bot ' + c.name : '' }; changed(); };
        row.append(sel);
      }
    }
    box.append(row);
  });

  const active = lobby.seats.filter(s => !['off', 'open'].includes(s.type)).length;
  $('#btn-start').style.display = isHost ? '' : 'none';
  $('#btn-start').disabled = active < 2;
  $('#lobby-msg').textContent = !isHost ? 'Warte, bis der Spielleiter das Spiel startet …'
    : active < 2 ? 'Mindestens 2 Spieler (oder Bots) nötig.'
    : mode === 'host' && lobby.seats.some(s => s.type === 'open') ? 'Offene Plätze bleiben beim Start leer.' : '';
}

$('#btn-start').onclick = () => {
  if (mode !== 'host' && mode !== 'local') return;
  const players = lobby.seats.map((s, i) => {
    const active = !['off', 'open'].includes(s.type);
    return {
      name: s.name || R.COLORS[i].name,
      type: s.type === 'bot' ? 'bot' : 'human',
      active,
      disconnected: false,
    };
  });
  if (players.filter(p => p.active).length < 2) return;
  // Getrennte Spieler sofort durch Bots ersetzen
  lobby.seats.forEach((s, i) => { if (s.type === 'remote' && !s.conn) { players[i].type = 'bot'; players[i].disconnected = true; } });
  lobby.inGame = true;
  state = R.newGame(players);
  lastRollId = -1;
  changed();
};

$('#btn-leave').onclick = () => backToMenu();
$('#btn-quit').onclick = () => {
  if (confirm(mode === 'host' ? 'Spiel wirklich beenden? Alle Mitspieler werden getrennt.' : 'Spiel wirklich verlassen?')) backToMenu();
};
$('#btn-menu').onclick = () => backToMenu();
$('#btn-again').onclick = () => {
  if (mode === 'client') return;
  lobby.inGame = false;
  state = null;
  lobby.seats.forEach((s, i) => { if (s.type === 'remote' && !s.conn) lobby.seats[i] = { type: 'open', name: '' }; });
  $('#over').classList.add('hidden');
  renderLobby();
  show('lobby');
  broadcast();
};

// ---------- Spielbrett ----------
const board = $('#board');
let piecesLayer, markLayer, ghost;

function svgEl(tag, attrs, parent) {
  const e = document.createElementNS(SVG, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.append(e);
  return e;
}

function buildBoard() {
  board.innerHTML = '';
  // Hausbereiche
  R.BASE.forEach((cells, p) => {
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    svgEl('rect', { x: Math.min(...xs) - 0.05, y: Math.min(...ys) - 0.05, width: 2.1, height: 2.1, rx: 0.5, fill: R.COLORS[p].light, stroke: R.COLORS[p].fill, 'stroke-width': 0.06 }, board);
  });
  // Laufbahn-Linie
  const pts = R.TRACK.map(([c, r]) => `${c + 0.5},${r + 0.5}`).join(' ');
  svgEl('polygon', { points: pts, fill: 'none', stroke: '#8a6d42', 'stroke-width': 0.12, 'stroke-linejoin': 'round' }, board);
  // Felder
  R.TRACK.forEach(([c, r], idx) => {
    const startOf = idx % 10 === 0 ? idx / 10 : -1;
    svgEl('circle', {
      cx: c + 0.5, cy: r + 0.5, r: 0.4,
      class: 'cell' + (startOf < 0 ? ' track' : ''),
      fill: startOf >= 0 ? R.COLORS[startOf].fill : undefined,
    }, board);
    if (startOf >= 0) {
      const t = svgEl('text', { x: c + 0.5, y: r + 0.62, 'text-anchor': 'middle', 'font-size': 0.36, fill: '#fff', 'font-weight': 700, 'pointer-events': 'none' }, board);
      t.textContent = 'A';
    }
  });
  R.GOAL.forEach((cells, p) => cells.forEach(([c, r]) =>
    svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.4, class: 'cell', fill: R.COLORS[p].light }, board)));
  R.BASE.forEach((cells, p) => cells.forEach(([c, r]) =>
    svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.38, class: 'cell', fill: '#fffdf7' }, board)));
  // Mitte
  const mid = svgEl('text', { x: 5.5, y: 5.78, 'text-anchor': 'middle', 'font-size': 0.8 }, board);
  mid.textContent = '🎲';

  markLayer = svgEl('g', {}, board);
  ghost = svgEl('circle', { r: 0.3, class: 'target-ghost', fill: '#000', visibility: 'hidden' }, board);
  piecesLayer = svgEl('g', {}, board);

  for (let p = 0; p < 4; p++) {
    for (let i = 0; i < 4; i++) {
      const g = svgEl('g', { class: 'piece', 'data-p': p, 'data-i': i }, piecesLayer);
      svgEl('ellipse', { cx: 0.04, cy: 0.1, rx: 0.32, ry: 0.24, fill: 'rgba(0,0,0,.25)' }, g);
      svgEl('circle', { r: 0.31, class: 'body', fill: R.COLORS[p].fill }, g);
      svgEl('circle', { r: 0.16, fill: R.COLORS[p].dark, opacity: 0.35 }, g);
      svgEl('circle', { cx: -0.1, cy: -0.11, r: 0.08, fill: '#fff', opacity: 0.6 }, g);
      svgEl('circle', { r: 0.42, class: 'ring' }, g);
      g.addEventListener('click', () => onPieceClick(p, i));
      g.addEventListener('mouseenter', () => showGhost(p, i));
      g.addEventListener('mouseleave', () => ghost.setAttribute('visibility', 'hidden'));
    }
  }
}
buildBoard();

function onPieceClick(p, i) {
  if (!state || state.phase !== 'move' || p !== state.turn || !canAct(p)) return;
  if (!state.legal.some(m => m.piece === i)) return;
  ghost.setAttribute('visibility', 'hidden');
  act({ type: 'move', piece: i });
}

function showGhost(p, i) {
  if (!state || state.phase !== 'move' || p !== state.turn || !canAct(p)) return;
  const m = state.legal.find(x => x.piece === i);
  if (!m) return;
  const [c, r] = R.cellOf(p, i, m.to);
  ghost.setAttribute('cx', c + 0.5);
  ghost.setAttribute('cy', r + 0.5);
  ghost.setAttribute('fill', R.COLORS[p].fill);
  ghost.setAttribute('visibility', 'visible');
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function renderDice(n) {
  const d = $('#dice');
  d.innerHTML = '';
  for (let k = 0; k < 9; k++) {
    const cell = document.createElement('span');
    if (n && PIPS[n].includes(k)) cell.className = 'pip';
    d.append(cell);
  }
}

function renderGame() {
  if (!state) return;
  const s = state;
  const cur = s.players[s.turn];
  const col = R.COLORS[s.turn];
  const mine = canAct(s.turn);

  // Figuren
  piecesLayer.querySelectorAll('.piece').forEach(g => {
    const p = +g.dataset.p, i = +g.dataset.i;
    if (!s.players[p].active) { g.style.display = 'none'; return; }
    g.style.display = '';
    const [c, r] = R.cellOf(p, i, s.pieces[p][i]);
    g.style.transform = `translate(${c + 0.5}px, ${r + 0.5}px)`;
    const legal = s.phase === 'move' && p === s.turn && mine && s.legal.some(m => m.piece === i);
    g.classList.toggle('legal', legal);
  });
  // aktuell ziehbare Figuren oben zeichnen
  piecesLayer.querySelectorAll('.piece.legal').forEach(g => piecesLayer.append(g));

  // Markierung des letzten Zugs
  markLayer.innerHTML = '';
  if (s.lastMove && s.lastMove.from >= 0) {
    const [c, r] = R.cellOf(s.lastMove.p, s.lastMove.piece, s.lastMove.from);
    svgEl('circle', { cx: c + 0.5, cy: r + 0.5, r: 0.33, class: 'lastfrom' }, markLayer);
  }

  // Würfel
  const dice = $('#dice');
  if (s.rollId !== lastRollId) {
    renderDice(s.dice);
    if (lastRollId !== -1 && s.dice) {
      dice.classList.remove('rolling'); void dice.offsetWidth; dice.classList.add('rolling');
    }
    lastRollId = s.rollId;
  }
  const canRoll = mine && s.phase === 'roll';
  dice.disabled = !canRoll;
  dice.classList.toggle('ready', canRoll);

  // Status
  let txt;
  const who = mode === 'local' || !mine ? esc(cur.name) : 'Du';
  if (s.phase === 'over') txt = 'Spiel vorbei!';
  else if (s.phase === 'roll') txt = mine ? (mode === 'local' ? `${who}, würfle!` : 'Du bist dran – würfle!') : `${who} ist dran …`;
  else txt = mine ? (s.legal.length > 1 ? `${s.dice} gewürfelt – wähle eine Figur` : `${s.dice} gewürfelt – tippe die Figur an`) : `${who} zieht …`;
  $('#status').innerHTML = txt;
  $('#status').style.borderLeftColor = col.fill;

  let tries = '';
  if (s.phase === 'roll' && R.stuck(s, s.turn)) {
    tries = s.tries === 3 ? '3 Versuche für eine 6' : `noch ${s.tries} ${s.tries === 1 ? 'Versuch' : 'Versuche'}`;
  } else if (s.phase === 'roll' && s.dice === 6 && s.lastMove && s.lastMove.p === s.turn) {
    tries = '6 – nochmal würfeln!';
  }
  $('#tries').textContent = tries;

  // Spielerliste
  const pl = $('#players');
  pl.innerHTML = '';
  s.players.forEach((p, i) => {
    if (!p.active) return;
    const rank = s.ranking.indexOf(i);
    const inGoal = s.pieces[i].filter(r => r >= 40).length;
    const tags = [];
    if (mode !== 'local' && i === mySeat) tags.push('du');
    if (p.disconnected) tags.push('getrennt · Bot');
    else if (p.type === 'bot') tags.push('Bot');
    const div = document.createElement('div');
    div.className = 'pl' + (i === s.turn && s.phase !== 'over' ? ' turn' : '');
    div.innerHTML = `<span class="dot" style="background:${R.COLORS[i].fill}"></span>
      <span class="nm">${rank >= 0 ? ['🥇', '🥈', '🥉', '4.'][rank] + ' ' : ''}${esc(p.name)}</span>
      <span class="tag">${tags.join(' · ')}</span><span class="prog">🏁${inGoal}</span>`;
    pl.append(div);
  });

  // Log
  const lg = $('#log');
  lg.innerHTML = s.log.slice(-12).map(l => `<div>${esc(l)}</div>`).join('');
  lg.scrollTop = lg.scrollHeight;

  // Ende
  if (s.phase === 'over') {
    $('#ranking').innerHTML = s.ranking.map(i => `<li><span style="color:${R.COLORS[i].fill}">●</span> ${esc(s.players[i].name)}</li>`).join('');
    $('#btn-again').style.display = mode === 'client' ? 'none' : '';
    $('#over-msg').textContent = mode === 'client' ? 'Der Spielleiter kann eine neue Runde starten.' : '';
    $('#over').classList.remove('hidden');
  } else {
    $('#over').classList.add('hidden');
  }
}

$('#dice').onclick = () => {
  if (state && state.phase === 'roll' && canAct(state.turn)) act({ type: 'roll' });
};
document.addEventListener('keydown', e => {
  if (e.key === ' ' && $('#game').classList.contains('active') && document.activeElement.tagName !== 'INPUT') {
    e.preventDefault();
    $('#dice').click();
  }
});

// Host warnt vor dem Schließen des Tabs
window.addEventListener('beforeunload', e => {
  if (mode === 'host' && lobby && lobby.seats.some(s => s.conn)) { e.preventDefault(); e.returnValue = ''; }
});

renderDice(null);

// Direkt beitreten, wenn über Einladungslink geöffnet und Name bekannt
if (params.get('join') && $('#name').value.trim()) startClient(params.get('join'));
else if (params.get('join')) { $('#name').focus(); menuMsg('Gib deinen Namen ein und tippe auf „Beitreten“.'); }
