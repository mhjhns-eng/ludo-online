// Gemeinsames Grundgerüst: Menü, Lobby, Netzwerk (PeerJS), Bots, Spielrahmen
import { GAMES, CATEGORIES } from '../games/index.js';
import { esc } from './cards.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const ID_PREFIX = 'spieleabend-';
const BOT_NAMES = ['Berta', 'Kurt', 'Lotte', 'Otto', 'Uschi', 'Heinz', 'Frieda', 'Gustav'];

// ---------- Zustand ----------
let mode = null;      // 'local' | 'host' | 'client'
let lobby = null;     // { code, gameId, options, inGame, seats:[{type,name,token,conn}] }
let G = null;         // Spielzustand (nur Host/lokal)
let seatToPlayer = []; // Lobby-Platz -> Spielerindex
let playerTypes = [];  // 'human' | 'bot' je Spieler
let view = null;      // aktuelle Ansicht (für Anzeige)
let viewer = 0;       // Spielerindex, aus dessen Sicht angezeigt wird
let peer = null, hostConn = null;
let botTimer = null, autoTimer = null;
let clockOffset = 0;
let curtainFor = null;
let mySeatIdx = 0;

const game = () => GAMES[lobby.gameId];

const myToken = localStorage.getItem('sa-token') || (() => {
  const t = Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('sa-token', t);
  return t;
})();

// ---------- Hilfen ----------
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  document.body.dataset.screen = id;
}
export function toast(text, ms = 2600) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}
const myName = () => ($('#name').value.trim() || 'Spieler').slice(0, 16);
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
function keepPeerParams() {
  const q = new URLSearchParams();
  for (const k of ['peerhost', 'peerport', 'peerpath', 'peersecure']) if (params.get(k)) q.set(k, params.get(k));
  return q.toString();
}
function menuMsg(t) { $('#menu-msg').textContent = t || ''; }
function defaultOptions(g) {
  const o = {};
  for (const opt of g.options || []) o[opt.key] = opt.default;
  return o;
}
function botName(i) { return 'Bot ' + BOT_NAMES[i % BOT_NAMES.length]; }

// ---------- Menü / Katalog ----------
$('#name').value = localStorage.getItem('sa-name') || '';
$('#name').addEventListener('change', () => localStorage.setItem('sa-name', $('#name').value.trim()));
if (params.get('join')) $('#join-code').value = params.get('join').toUpperCase();

function renderCatalog() {
  const box = $('#catalog');
  box.innerHTML = '';
  for (const cat of CATEGORIES) {
    const sec = document.createElement('section');
    sec.className = 'cat';
    sec.innerHTML = `<h2>${cat.icon} ${esc(cat.name)}</h2><div class="tiles"></div>`;
    const tiles = sec.querySelector('.tiles');
    for (const id of cat.games) {
      const g = GAMES[id];
      const t = document.createElement('button');
      t.className = 'tile';
      t.innerHTML = `<span class="ti">${g.icon}</span><span class="tn">${esc(g.name)}</span><span class="tp">${g.minPlayers === g.maxPlayers ? g.minPlayers : g.minPlayers + '–' + g.maxPlayers} Spieler</span>`;
      t.onclick = () => openGameDialog(id);
      tiles.append(t);
    }
    box.append(sec);
  }
}
renderCatalog();

function openGameDialog(id) {
  const g = GAMES[id];
  $('#gd-title').textContent = g.icon + ' ' + g.name;
  $('#gd-desc').innerHTML = g.description || '';
  $('#gamedlg').classList.remove('hidden');
  $('#gd-online').onclick = () => { $('#gamedlg').classList.add('hidden'); startHost(id); };
  $('#gd-local').onclick = () => { $('#gamedlg').classList.add('hidden'); startLocal(id); };
}
$('#gd-close').onclick = () => $('#gamedlg').classList.add('hidden');
$('#gamedlg').onclick = e => { if (e.target.id === 'gamedlg') $('#gamedlg').classList.add('hidden'); };

$('#btn-join').onclick = () => startClient($('#join-code').value);
$('#join-code').addEventListener('keydown', e => { if (e.key === 'Enter') startClient($('#join-code').value); });

function defaultSeats(g, online) {
  const seats = [];
  for (let i = 0; i < g.maxPlayers; i++) {
    if (i === 0) seats.push({ type: online ? 'host' : 'human', name: myName() });
    else if (online) seats.push({ type: 'open', name: '' });
    else if (i < Math.max(g.minPlayers, Math.min(g.maxPlayers, g.defaultPlayers || 4))) seats.push({ type: 'bot', name: botName(i - 1) });
    else seats.push({ type: 'off', name: '' });
  }
  return seats;
}

function startLocal(gameId) {
  localStorage.setItem('sa-name', $('#name').value.trim());
  mode = 'local';
  const g = GAMES[gameId];
  lobby = { code: null, gameId, options: defaultOptions(g), inGame: false, seats: defaultSeats(g, false) };
  renderLobby();
  show('lobby');
}

// ---------- Host ----------
function checkPeerLib() {
  if (typeof Peer === 'undefined') { menuMsg('Die Online-Bibliothek konnte nicht geladen werden.'); return false; }
  return true;
}

function startHost(gameId, tries = 0) {
  if (!checkPeerLib()) return;
  localStorage.setItem('sa-name', $('#name').value.trim());
  menuMsg('Erstelle Raum …');
  const code = makeCode();
  const p = new Peer(ID_PREFIX + code, peerOptions());
  p.on('open', () => {
    peer = p;
    mode = 'host';
    const g = GAMES[gameId];
    lobby = { code, gameId, options: defaultOptions(g), inGame: false, seats: defaultSeats(g, true) };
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
    if (err.type === 'unavailable-id' && tries < 4) { p.destroy(); startHost(gameId, tries + 1); return; }
    if (mode === 'host' && peer === p) { toast('Verbindungsproblem: ' + err.type); return; }
    menuMsg('Raum konnte nicht erstellt werden (' + err.type + ').');
  });
}

const seatOfConn = conn => (lobby ? lobby.seats.findIndex(s => s.conn === conn) : -1);

function onHostMsg(conn, msg) {
  if (!msg || typeof msg !== 'object' || !lobby) return;
  if (msg.t === 'hello') {
    const name = String(msg.name || 'Spieler').slice(0, 16);
    const token = String(msg.token || '');
    let idx = lobby.seats.findIndex(s => s.type === 'remote' && s.token && s.token === token);
    if (idx >= 0) {
      const seat = lobby.seats[idx];
      if (seat.conn && seat.conn !== conn) { try { seat.conn.close(); } catch {} }
      seat.conn = conn;
      seat.name = name;
      if (lobby.inGame && seatToPlayer[idx] >= 0) playerTypes[seatToPlayer[idx]] = 'human';
      toast(`${name} ist wieder verbunden.`);
      changed();
      return;
    }
    if (lobby.inGame) { conn.send({ t: 'reject', reason: 'Das Spiel läuft bereits.' }); setTimeout(() => conn.close(), 300); return; }
    idx = lobby.seats.findIndex(s => s.type === 'open');
    if (idx < 0) { conn.send({ t: 'reject', reason: 'Der Raum ist voll.' }); setTimeout(() => conn.close(), 300); return; }
    lobby.seats[idx] = { type: 'remote', name, token, conn };
    toast(`${name} ist beigetreten.`);
    changed();
    return;
  }
  if (msg.t === 'act') {
    const idx = seatOfConn(conn);
    if (idx < 0 || !lobby.inGame) return;
    const err = applyAction(seatToPlayer[idx], msg.a);
    if (err && typeof err === 'string') { try { conn.send({ t: 'err', msg: err }); } catch {} }
  }
}

function onHostClose(conn) {
  const idx = seatOfConn(conn);
  if (idx < 0) return;
  const seat = lobby.seats[idx];
  seat.conn = null;
  if (lobby.inGame && seatToPlayer[idx] >= 0) {
    playerTypes[seatToPlayer[idx]] = 'bot';
    toast(`${seat.name} ist weg – ein Bot spielt weiter.`);
  } else if (!lobby.inGame) {
    lobby.seats[idx] = { type: 'open', name: '' };
    toast(`${seat.name} hat den Raum verlassen.`);
  }
  changed();
}

function publicLobby() {
  return {
    code: lobby.code, gameId: lobby.gameId, options: lobby.options, inGame: lobby.inGame,
    seats: lobby.seats.map((s, i) => ({ type: s.type, name: s.name, online: s.type === 'remote' ? !!s.conn : undefined, player: seatToPlayer[i] })),
    playerTypes,
  };
}

function broadcast() {
  if (mode !== 'host') return;
  const pub = publicLobby();
  lobby.seats.forEach((s, i) => {
    if (!s.conn || !s.conn.open) return;
    const p = lobby.inGame ? seatToPlayer[i] : -1;
    const v = lobby.inGame && G ? game().view(G, p) : null;
    try { s.conn.send({ t: 'sync', lobby: pub, view: v, you: p, seat: i, hostNow: Date.now() }); } catch {}
  });
}

// ---------- Client ----------
function startClient(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(code)) { menuMsg('Bitte einen gültigen Raum-Code eingeben.'); return; }
  if (!checkPeerLib()) return;
  localStorage.setItem('sa-name', $('#name').value.trim());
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
  if (msg.t === 'reject') { menuMsg(msg.reason); backToMenu(true); return; }
  if (msg.t === 'err') { toast(msg.msg); return; }
  if (msg.t === 'sync') {
    lobby = msg.lobby;
    playerTypes = lobby.playerTypes || [];
    clockOffset = msg.hostNow - Date.now();
    viewer = msg.you;
    mySeatIdx = msg.seat;
    view = msg.view;
    menuMsg('');
    if (lobby.inGame && view) { renderGame(); show('game'); }
    else { renderLobby(); show('lobby'); }
  }
}

// ---------- Spielablauf (Host / lokal) ----------
function sendAction(a) {
  if (mode === 'client') { if (hostConn && hostConn.open) hostConn.send({ t: 'act', a }); return; }
  const err = applyAction(viewer, a);
  if (err && typeof err === 'string') toast(err);
}

function applyAction(p, a) {
  if (!G || p == null || p < 0 || !a || typeof a !== 'object') return 'Ungültig';
  if (mode === 'local' && playerTypes[p] !== 'human') return 'Nicht dran';
  let res;
  try { res = game().act(G, p, a); } catch (e) { console.error(e); return 'Fehler: ' + e.message; }
  if (res === true) changed();
  return res;
}

function changed() {
  if (lobby && lobby.inGame && G) {
    if (mode !== 'client') updateLocalView();
    renderGame();
    show('game');
  } else if (lobby) renderLobby();
  broadcast();
  scheduleBots();
}

function updateLocalView() {
  const g = game();
  if (mode === 'host') { viewer = seatToPlayer[0]; }
  else {
    // lokal: aus Sicht des menschlichen Spielers, der dran ist
    const cur = g.current(G);
    if (cur >= 0 && playerTypes[cur] === 'human') viewer = cur;
    else if (playerTypes[viewer] !== 'human') viewer = Math.max(0, playerTypes.indexOf('human'));
  }
  view = g.view(G, viewer);
}

function scheduleBots() {
  clearTimeout(botTimer);
  clearTimeout(autoTimer);
  if (mode === 'client' || !G || !lobby.inGame) return;
  const g = game();
  if (g.isOver(G)) return;
  const wait = g.autoDelay ? g.autoDelay(G) : 0;
  if (wait > 0) autoTimer = setTimeout(() => { if (G && g.advance(G)) changed(); else scheduleBots(); }, wait);
  const cur = g.current(G);
  if (cur < 0 || playerTypes[cur] !== 'bot') return;
  botTimer = setTimeout(() => {
    if (!G || g.current(G) !== cur || playerTypes[cur] !== 'bot') return;
    let a;
    try { a = g.bot(G, cur); } catch (e) { console.error(e); }
    let res = a ? g.act(G, cur, a) : 'kein Zug';
    if (res !== true) {
      console.warn('Bot-Zug abgelehnt', a, res);
      if (g.fallback) { g.fallback(G, cur); res = true; }
    }
    changed();
  }, g.botDelay || 750);
}

// ---------- Lobby ----------
function renderLobby() {
  const g = game();
  const isHost = mode === 'host' || mode === 'local';
  $('#lobby-title').textContent = `${g.icon} ${g.name}` + (mode === 'local' ? ' · lokal' : ' · online');
  $('#share').style.display = mode === 'local' ? 'none' : '';
  if (lobby.code) {
    $('#room-code').textContent = lobby.code;
    const url = location.origin + location.pathname + '?join=' + lobby.code + (keepPeerParams() ? '&' + keepPeerParams() : '');
    $('#share-link').textContent = url;
    $('#btn-copy').style.display = mode === 'host' ? '' : 'none';
    $('#btn-copy').onclick = async () => {
      try {
        if (navigator.share && /Mobi/.test(navigator.userAgent)) await navigator.share({ title: 'Spieleabend', text: `${g.name} – Code ${lobby.code}`, url });
        else { await navigator.clipboard.writeText(url); toast('Link kopiert!'); }
      } catch {}
    };
  }

  // Spielwechsel in der Lobby (nur Host)
  const sel = $('#lobby-game');
  sel.innerHTML = Object.values(GAMES).map(x => `<option value="${x.id}">${x.icon} ${esc(x.name)}</option>`).join('');
  sel.value = lobby.gameId;
  sel.disabled = !isHost;
  sel.onchange = () => changeGame(sel.value);

  // Plätze
  const box = $('#seats');
  box.innerHTML = '';
  const yourSeat = mode === 'client' ? mySeatIdx : 0;
  lobby.seats.forEach((s, i) => {
    const row = document.createElement('div');
    row.className = 'seat';
    row.innerHTML = `<span class="num">${i + 1}</span>`;
    const who = document.createElement('div');
    who.className = 'who';
    if (mode === 'local') {
      if (s.type === 'human') {
        const inp = document.createElement('input');
        inp.value = s.name; inp.maxLength = 16;
        inp.oninput = () => { s.name = inp.value.trim() || 'Spieler ' + (i + 1); };
        row.append(inp);
      } else {
        who.innerHTML = s.type === 'bot' ? `🤖 ${esc(s.name)}` : '<small>– frei –</small>';
        row.append(who);
      }
      const ss = document.createElement('select');
      ss.innerHTML = '<option value="human">Mensch</option><option value="bot">Bot</option><option value="off">Aus</option>';
      ss.value = s.type;
      ss.onchange = () => {
        s.type = ss.value;
        s.name = s.type === 'bot' ? botName(i - 1 + 8) : s.type === 'human' ? (i === 0 ? myName() : 'Spieler ' + (i + 1)) : '';
        renderLobby();
      };
      row.append(ss);
    } else {
      const you = mode === 'host' ? (i === 0 ? ' <small>(du)</small>' : '') : (i === yourSeat ? ' <small>(du)</small>' : '');
      if (s.type === 'host') who.innerHTML = `👑 ${esc(s.name)}${you}`;
      else if (s.type === 'remote') who.innerHTML = `🌐 ${esc(s.name)}${you}`;
      else if (s.type === 'bot') who.innerHTML = `🤖 ${esc(s.name)}`;
      else if (s.type === 'open') who.innerHTML = '<small>⏳ wartet auf Mitspieler …</small>';
      else who.innerHTML = '<small>– leer –</small>';
      row.append(who);
      if (mode === 'host' && s.type !== 'host' && s.type !== 'remote') {
        const ss = document.createElement('select');
        ss.innerHTML = '<option value="open">Offen</option><option value="bot">Bot</option><option value="off">Aus</option>';
        ss.value = s.type;
        ss.onchange = () => { lobby.seats[i] = { type: ss.value, name: ss.value === 'bot' ? botName(i - 1) : '' }; changed(); };
        row.append(ss);
      }
    }
    box.append(row);
  });

  renderOptions(isHost);

  const active = lobby.seats.filter(s => !['off', 'open'].includes(s.type)).length;
  $('#btn-start').style.display = isHost ? '' : 'none';
  $('#btn-start').disabled = active < g.minPlayers || active > g.maxPlayers;
  $('#lobby-msg').textContent = !isHost ? 'Warte, bis der Spielleiter das Spiel startet …'
    : active < g.minPlayers ? `Mindestens ${g.minPlayers} Spieler (oder Bots) nötig.`
    : mode === 'host' && lobby.seats.some(s => s.type === 'open') ? 'Offene Plätze bleiben beim Start leer.' : '';
}

function renderOptions(editable) {
  const g = game();
  const box = $('#options');
  box.innerHTML = '';
  const opts = g.options || [];
  $('#options-wrap').style.display = opts.length ? '' : 'none';
  for (const o of opts) {
    const row = document.createElement('label');
    row.className = 'opt' + (o.type === 'bool' ? ' bool' : '');
    const val = lobby.options[o.key] ?? o.default;
    let input;
    if (o.type === 'bool') {
      input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!val;
      input.onchange = () => setOption(o.key, input.checked);
      row.append(input);
      row.append(Object.assign(document.createElement('span'), { textContent: o.label }));
    } else {
      row.append(Object.assign(document.createElement('span'), { textContent: o.label }));
      input = document.createElement('select');
      const choices = o.choices || [];
      input.innerHTML = choices.map(([v, l]) => `<option value="${esc(String(v))}">${esc(l)}</option>`).join('');
      input.value = String(val);
      input.onchange = () => {
        const c = choices.find(([v]) => String(v) === input.value);
        setOption(o.key, c ? c[0] : input.value);
      };
      row.append(input);
    }
    if (o.hint) row.title = o.hint;
    input.disabled = !editable;
    box.append(row);
  }
}

function setOption(key, value) {
  lobby.options[key] = value;
  changed();
}

function changeGame(id) {
  const g = GAMES[id];
  const remotes = lobby.seats.filter(s => s.type === 'remote' || s.type === 'host' || (mode === 'local' && s.type === 'human'));
  if (remotes.length > g.maxPlayers) {
    toast(`${g.name} ist für höchstens ${g.maxPlayers} Spieler.`);
    renderLobby();
    return;
  }
  const fresh = defaultSeats(g, mode === 'host');
  // Menschen behalten ihre Plätze (zusammengeschoben)
  remotes.forEach((s, i) => { fresh[i] = s; });
  lobby.seats = fresh;
  lobby.gameId = id;
  lobby.options = defaultOptions(g);
  changed();
}

$('#btn-start').onclick = () => {
  if (mode !== 'host' && mode !== 'local') return;
  const g = game();
  const players = [];
  seatToPlayer = lobby.seats.map(s => {
    if (['off', 'open'].includes(s.type)) return -1;
    players.push({ name: s.name || 'Spieler', type: s.type === 'bot' ? 'bot' : 'human' });
    return players.length - 1;
  });
  if (players.length < g.minPlayers) return;
  playerTypes = players.map(p => p.type);
  lobby.seats.forEach((s, i) => { if (s.type === 'remote' && !s.conn && seatToPlayer[i] >= 0) playerTypes[seatToPlayer[i]] = 'bot'; });
  G = g.setup(players, { ...defaultOptions(g), ...lobby.options });
  lobby.inGame = true;
  viewer = 0;
  curtainFor = null;
  stageReset();
  changed();
};

$('#btn-leave').onclick = () => backToMenu();
$('#btn-quit').onclick = () => {
  if (confirm(mode === 'host' ? 'Spiel wirklich beenden? Alle Mitspieler werden getrennt.' : 'Spiel wirklich verlassen?')) backToMenu();
};
$('#btn-menu').onclick = () => backToMenu();
$('#btn-again').onclick = () => {
  if (mode === 'client') return;
  backToLobby();
};
$('#btn-tolobby').onclick = () => {
  if (mode === 'client') return;
  if (confirm('Spiel abbrechen und zurück in die Lobby?')) backToLobby();
};

function backToLobby() {
  clearTimeout(botTimer); clearTimeout(autoTimer);
  lobby.inGame = false;
  G = null; view = null;
  seatToPlayer = [];
  lobby.seats.forEach((s, i) => { if (s.type === 'remote' && !s.conn) lobby.seats[i] = { type: 'open', name: '' }; });
  $('#over').classList.add('hidden');
  renderLobby();
  show('lobby');
  broadcast();
}

function backToMenu(keepMsg) {
  clearTimeout(botTimer); clearTimeout(autoTimer);
  if (peer) { try { peer.destroy(); } catch {} }
  peer = null; hostConn = null; mode = null; lobby = null; G = null; view = null;
  if (!keepMsg) menuMsg('');
  $('#over').classList.add('hidden');
  $('#curtain').classList.add('hidden');
  history.replaceState(null, '', location.pathname + (keepPeerParams() ? '?' + keepPeerParams() : ''));
  show('menu');
}

// ---------- Spielanzeige ----------
let stageGame = null;
function stageReset() {
  stageGame = null;
  const old = $('#stage');
  const fresh = document.createElement('div');
  fresh.id = 'stage';
  fresh.className = 'stage';
  old.replaceWith(fresh);
}

function renderGame() {
  if (!view) return;
  const g = game();
  if (stageGame !== g.id) {
    stageReset();
    stageGame = g.id;
    $('#stage').classList.add('stage-' + g.id);
  }
  $('#game-title').textContent = g.icon + ' ' + g.name;
  $('#btn-tolobby').style.display = mode === 'client' ? 'none' : '';

  // Sichtschutz bei mehreren Menschen an einem Gerät
  const humans = playerTypes.filter(t => t === 'human').length;
  if (mode === 'local' && g.hidden && humans > 1 && !view.over) {
    if (curtainFor !== viewer) {
      curtainFor = viewer;
      $('#curtain-text').textContent = `Gib das Gerät an ${view.players[viewer].name} weiter.`;
      $('#curtain').classList.remove('hidden');
    }
  }

  const ctx = {
    me: viewer,
    local: mode === 'local',
    send: sendAction,
    now: () => Date.now() + clockOffset,
    toast,
    canAct: viewer >= 0 && (mode !== 'local' || playerTypes[viewer] === 'human'),
  };
  try { g.render($('#stage'), view, ctx); } catch (e) { console.error(e); }

  $('#status').textContent = view.status || '';
  // Spielerliste
  const pl = $('#players');
  pl.innerHTML = '';
  (view.players || []).forEach((p, i) => {
    const div = document.createElement('div');
    div.className = 'pl' + (p.turn ? ' turn' : '') + (p.out ? ' out' : '');
    const tags = [];
    if (mode !== 'local' && i === viewer) tags.push('du');
    if (playerTypes[i] === 'bot') tags.push(lobby.seats[lobby.seats.findIndex((s, si) => (mode === 'client' ? s.player : seatToPlayer[si]) === i)]?.type === 'remote' ? 'getrennt · Bot' : 'Bot');
    div.innerHTML = `${p.color ? `<span class="dot" style="background:${p.color}"></span>` : ''}<span class="nm">${esc(p.name)}</span><span class="tag">${tags.join(' · ')}</span><span class="info">${esc(p.info || '')}</span>`;
    pl.append(div);
  });
  const lg = $('#log');
  lg.innerHTML = (view.log || []).slice(-14).map(l => `<div>${esc(l)}</div>`).join('');
  lg.scrollTop = lg.scrollHeight;

  if (view.over) {
    $('#over-title').textContent = view.over.title || 'Spiel vorbei!';
    $('#ranking').innerHTML = (view.over.lines || []).map(l => `<li>${esc(l)}</li>`).join('');
    $('#ranking').classList.toggle('plain', !!view.over.plain);
    $('#btn-again').style.display = mode === 'client' ? 'none' : '';
    $('#over-msg').textContent = mode === 'client' ? 'Der Spielleiter kann eine neue Runde starten.' : '';
    if (!renderGame.overShown) { renderGame.overShown = true; setTimeout(() => $('#over').classList.remove('hidden'), g.overDelay ?? 900); }
  } else {
    renderGame.overShown = false;
    $('#over').classList.add('hidden');
  }
}

$('#curtain-btn').onclick = () => $('#curtain').classList.add('hidden');
$('#over-hide').onclick = () => $('#over').classList.add('hidden');

window.addEventListener('beforeunload', e => {
  if (mode === 'host' && lobby && lobby.seats.some(s => s.conn)) { e.preventDefault(); e.returnValue = ''; }
});

// Uhr-Anzeigen (z. B. Schach) regelmäßig auffrischen
setInterval(() => {
  const g = lobby && GAMES[lobby.gameId];
  if (g && g.tick && view && lobby.inGame) g.tick($('#stage'), view, { now: () => Date.now() + clockOffset });
}, 250);

if (params.get('join') && $('#name').value.trim()) startClient(params.get('join'));
else if (params.get('join')) { $('#name').focus(); menuMsg('Gib deinen Namen ein und tippe auf „Beitreten“.'); }
