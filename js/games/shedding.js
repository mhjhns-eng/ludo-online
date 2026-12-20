// Gemeinsame Engine für Ablegespiele (Farbenblitz, Mau-Mau)
import { shuffle, esc, pushLog } from '../core/cards.js';

export function createShedding(cfg) {
  const P = (c, s) => cfg.props(c, s.o);
  const top = s => s.pile[s.pile.length - 1];

  function nextIdx(s, from, steps = 1) {
    let i = from;
    const n = s.hands.length;
    for (let k = 0; k < steps; k++) {
      let guard = 0;
      do { i = (i + s.dir + n) % n; guard++; } while (s.done.includes(i) && guard <= n);
    }
    return i;
  }

  function drawCards(s, p, n) {
    const got = [];
    for (let k = 0; k < n; k++) {
      if (!s.deck.length) {
        if (s.pile.length <= 1) break;
        const t = s.pile.pop();
        s.deck = shuffle(s.pile);
        s.pile = [t];
        pushLog(s, 'Der Ablagestapel wird neu gemischt.');
      }
      const c = s.deck.pop();
      s.hands[p].push(c);
      got.push(c);
    }
    return got;
  }

  function playable(s, p, c) {
    const pr = P(c, s);
    if (s.pending > 0) return !!pr.draw && (!cfg.stackOk || cfg.stackOk(c, top(s), s.o));
    if (cfg.forbid && cfg.forbid(c, top(s), s.o)) return false;
    if (pr.wild) return true;
    return pr.color === s.color || pr.value === P(top(s), s).value;
  }

  function legalIdx(s, p) {
    const h = s.hands[p];
    if (s.drew) {
      const i = h.length - 1;
      return i >= 0 && playable(s, p, h[i]) ? [i] : [];
    }
    return h.map((c, i) => (playable(s, p, c) ? i : -1)).filter(i => i >= 0);
  }

  function endTurn(s, skip = 0) {
    s.drew = false;
    if (isOver(s)) return;
    s.turn = nextIdx(s, s.turn, 1 + skip);
  }

  function isOver(s) { return !!s.over; }

  function checkFinish(s, p) {
    if (s.hands[p].length) return;
    s.done.push(p);
    pushLog(s, `🏆 ${s.names[p]} hat keine Karten mehr!`);
    const left = s.hands.map((_, i) => i).filter(i => !s.done.includes(i));
    if (!s.o.playOn || left.length <= 1) {
      const rest = left.sort((a, b) => points(s, a) - points(s, b));
      s.ranking = s.done.concat(rest);
      s.over = true;
    }
  }

  const points = (s, p) => s.hands[p].reduce((a, c) => a + cfg.points(c), 0);

  const mod = {
    id: cfg.id, name: cfg.name, icon: cfg.icon, category: 'card', description: cfg.description,
    minPlayers: 2, maxPlayers: cfg.maxPlayers || 6, defaultPlayers: 4, hidden: true, botDelay: 900,
    options: cfg.options,

    setup(players, o) {
      const s = {
        o, names: players.map(p => p.name), deck: cfg.makeDeck(o), pile: [], hands: players.map(() => []),
        turn: 0, dir: 1, color: null, pending: 0, drew: false, done: [], ranking: [], over: false,
        log: [], last: null, called: [],
      };
      const per = Math.max(3, Math.min(o.hand, Math.floor((s.deck.length - 8) / players.length)));
      if (per < o.hand) pushLog(s, `Zu wenig Karten – jeder bekommt ${per}.`);
      s.hands.forEach((_, i) => drawCards(s, i, per));
      // Startkarte ohne Sonderwirkung
      let c;
      for (let g = 0; g < 200; g++) {
        c = s.deck.pop();
        const pr = P(c, s);
        if (!pr.wild && !pr.draw && !pr.skip && !pr.reverse && !pr.swap && !pr.rotate) break;
        s.deck.unshift(c);
      }
      s.pile.push(c);
      s.color = P(c, s).color;
      s.turn = Math.floor(Math.random() * players.length);
      pushLog(s, `${s.names[s.turn]} beginnt.`);
      return s;
    },

    current(s) { return s.over ? -1 : s.turn; },
    isOver,

    act(s, p, a) {
      if (s.over) return 'Das Spiel ist vorbei.';
      if (p !== s.turn) return 'Du bist nicht dran.';
      const h = s.hands[p];
      if (a.type === 'draw') {
        if (s.drew) return 'Du hast schon gezogen.';
        if (s.pending > 0) {
          const n = s.pending;
          drawCards(s, p, n);
          s.pending = 0;
          pushLog(s, `${s.names[p]} zieht ${n} Karten.`);
          endTurn(s);
          return true;
        }
        let got = drawCards(s, p, 1);
        if (s.o.drawUntil) {
          let g = 0;
          while (got.length && !playable(s, p, got[got.length - 1]) && g++ < 40) got = drawCards(s, p, 1);
        }
        const c = h[h.length - 1];
        pushLog(s, `${s.names[p]} zieht${s.o.drawUntil ? ' bis eine Karte passt' : ' eine Karte'}.`);
        if (got.length && s.o.playAfterDraw && playable(s, p, c)) { s.drew = true; return true; }
        endTurn(s);
        return true;
      }
      if (a.type === 'pass') {
        if (!s.drew) return 'Du musst erst ziehen.';
        endTurn(s);
        return true;
      }
      if (a.type !== 'play') return 'Unbekannte Aktion';
      const idx = a.i | 0;
      if (!legalIdx(s, p).includes(idx)) return 'Diese Karte passt nicht.';
      const c = h[idx];
      const pr = P(c, s);
      if (pr.wild && !(a.color >= 0 && a.color < 4)) return 'Bitte eine Farbe wählen.';
      h.splice(idx, 1);
      s.pile.push(c);
      s.color = pr.wild ? a.color : pr.color;
      s.last = { p, wish: pr.wild ? a.color : null };
      let msg = `${s.names[p]} legt ${cfg.cardName(c)}`;
      if (pr.wild) msg += ` und wünscht sich ${cfg.colorNames[a.color]}`;
      pushLog(s, msg + '.');

      // Ruf-Regel ("Blitz!" / "Mau!")
      if (s.o.callRule && h.length === 1) {
        if (a.call) pushLog(s, `${s.names[p]}: „${cfg.callWord}!“`);
        else { drawCards(s, p, 2); pushLog(s, `${s.names[p]} hat vergessen „${cfg.callWord}“ zu rufen – 2 Strafkarten!`); }
      }

      let skip = 0;
      if (pr.reverse) {
        s.dir *= -1;
        pushLog(s, 'Richtungswechsel!');
        if (s.hands.length - s.done.length === 2 && cfg.reverseSkipsWith2) skip = 1;
      }
      if (pr.swap && s.o.sevenZero) {
        const t = a.target | 0;
        if (t !== p && t >= 0 && t < s.hands.length && !s.done.includes(t) && h.length) {
          [s.hands[p], s.hands[t]] = [s.hands[t], s.hands[p]];
          pushLog(s, `${s.names[p]} tauscht die Karten mit ${s.names[t]}.`);
        }
      }
      if (pr.rotate && s.o.sevenZero) {
        const act = s.hands.map((_, i) => i).filter(i => !s.done.includes(i) && (s.hands[i].length || i === p));
        const old = act.map(i => s.hands[i]);
        act.forEach((i, k) => { s.hands[i] = old[(k - s.dir + act.length) % act.length]; });
        pushLog(s, 'Alle geben ihre Karten weiter!');
      }
      if (pr.draw) {
        if (s.o.stack) s.pending += pr.draw;
        else {
          const v = nextIdx(s, p);
          drawCards(s, v, pr.draw);
          pushLog(s, `${s.names[v]} muss ${pr.draw} Karten ziehen und aussetzen.`);
          skip = 1;
        }
      }
      if (pr.skip) { skip = 1; pushLog(s, `${s.names[nextIdx(s, p)]} muss aussetzen.`); }
      // Hand nach Tausch erneut prüfen
      s.hands.forEach((hh, i) => { if (!hh.length && !s.done.includes(i)) checkFinish(s, i); });
      if (s.over) return true;
      if (pr.again && h.length) { s.drew = false; pushLog(s, `${s.names[p]} darf nochmal.`); return true; }
      endTurn(s, skip);
      return true;
    },

    bot(s, p) {
      const h = s.hands[p];
      const legal = legalIdx(s, p);
      if (!legal.length) return { type: s.drew ? 'pass' : 'draw' };
      const counts = [0, 0, 0, 0];
      h.forEach(c => { const pr = P(c, s); if (!pr.wild && pr.color >= 0) counts[pr.color]++; });
      const nextCards = s.hands[nextIdx(s, p)].length;
      let best = legal[0], bestSc = -1e9;
      for (const i of legal) {
        const pr = P(h[i], s);
        let sc = Math.random() * 3;
        if (pr.wild) sc -= 20; else sc += counts[pr.color] * 2;
        if (pr.draw || pr.skip) sc += nextCards <= 2 ? 25 : 2;
        if (pr.swap && s.o.sevenZero) sc += 6;
        sc += cfg.points(h[i]) / 10;
        if (sc > bestSc) { bestSc = sc; best = i; }
      }
      const pr = P(h[best], s);
      const color = counts.indexOf(Math.max(...counts));
      let target = -1;
      if (pr.swap && s.o.sevenZero) {
        let min = 1e9;
        s.hands.forEach((hh, i) => { if (i !== p && !s.done.includes(i) && hh.length < min) { min = hh.length; target = i; } });
      }
      return { type: 'play', i: best, color: pr.wild ? color : undefined, call: true, target };
    },
    fallback(s, p) { if (s.drew) endTurn(s); else mod.act(s, p, { type: 'draw' }); },

    view(s, p) {
      const n = s.hands.length;
      const mine = p === s.turn && !s.over;
      const legal = mine ? legalIdx(s, p) : [];
      let status;
      if (s.over) status = 'Runde vorbei!';
      else if (mine) {
        if (s.pending) status = legal.length ? `Ziehen ${s.pending} – leg nach oder zieh` : `Du musst ${s.pending} Karten ziehen`;
        else if (s.drew) status = legal.length ? 'Gezogene Karte legen oder weiter' : 'Weiter';
        else status = legal.length ? 'Du bist dran – leg eine Karte' : 'Keine passende Karte – zieh eine';
      } else status = `${s.names[s.turn]} ist dran …`;
      return {
        g: {
          hand: p >= 0 ? s.hands[p] : [], legal,
          wild: p >= 0 ? s.hands[p].map(c => P(c, s).wild) : [],
          swap: p >= 0 ? s.hands[p].map(c => !!P(c, s).swap) : [], top: top(s), color: s.color, pending: s.pending, drew: s.drew,
          dir: s.dir, deck: s.deck.length, me: p, turn: s.turn, names: s.names, counts: s.hands.map(h => h.length),
          done: s.done, over: s.over, callRule: !!s.o.callRule, sevenZero: !!s.o.sevenZero, last: s.last,
        },
        status,
        log: s.log,
        players: s.names.map((nm, i) => ({
          name: nm, turn: i === s.turn && !s.over, out: s.done.includes(i),
          info: s.done.includes(i) ? `🏆 Platz ${s.done.indexOf(i) + 1}` : `${s.hands[i].length} Karten`,
        })),
        over: s.over ? {
          title: `🏆 ${s.names[s.ranking[0]]} gewinnt!`,
          lines: s.ranking.map(i => `${s.names[i]}${s.done.includes(i) ? '' : ` (${points(s, i)} Punkte auf der Hand)`}`),
        } : null,
      };
    },

    render(el, v, ctx) {
      const g = v.g;
      const mine = ctx.canAct && g.turn === g.me && !g.over;
      if (!el._sh) {
        el.innerHTML = `<div class="table">
          <div class="opps"></div>
          <div class="center">
            <div class="pilebox"><div class="deck" title="Karte ziehen"></div><div class="deckn"></div></div>
            <div class="pilebox"><div class="pile"></div><div class="colorind"></div></div>
            <div class="dirind"></div>
          </div>
          <div class="actions"><button class="btn small call">📣 ${esc(cfg.callWord)}!</button><button class="btn small pass">Weiter ➜</button></div>
          <div class="hand"></div>
          <div class="picker hidden"></div>
        </div>`;
        el._sh = { call: false };
      }
      const st = el._sh;
      const opps = el.querySelector('.opps');
      const n = g.names.length;
      let oh = '';
      for (let k = 1; k < n; k++) {
        const i = ((g.me < 0 ? 0 : g.me) + k) % n;
        oh += `<div class="opp ${i === g.turn && !g.over ? 'turn' : ''} ${g.done.includes(i) ? 'out' : ''}">
          <div class="on">${esc(g.names[i])}</div>
          <div class="fan">${cfg.backs(g.counts[i])}</div><div class="oc">${g.done.includes(i) ? '🏆' : g.counts[i]}</div></div>`;
      }
      opps.innerHTML = oh;
      el.querySelector('.pile').innerHTML = cfg.cardHTML(g.top, { cls: 'big' });
      el.querySelector('.deck').innerHTML = `<div class="${cfg.backClass} big"></div>`;
      el.querySelector('.deckn').textContent = `${g.deck} Karten`;
      const ci = el.querySelector('.colorind');
      ci.innerHTML = `<span class="sw" style="background:${cfg.colorCss[g.color]}"></span>${esc(cfg.colorNames[g.color] || '')}${g.pending ? ` · <b>+${g.pending}</b>` : ''}`;
      el.querySelector('.dirind').textContent = g.dir === 1 ? '↻' : '↺';
      const deckEl = el.querySelector('.deck');
      deckEl.classList.toggle('active', mine && !g.drew);
      deckEl.onclick = () => { if (mine && !g.drew) ctx.send({ type: 'draw' }); };
      const passB = el.querySelector('.pass');
      passB.style.display = mine && g.drew ? '' : 'none';
      passB.onclick = () => ctx.send({ type: 'pass' });
      const callB = el.querySelector('.call');
      callB.style.display = g.callRule && mine && g.hand.length === 2 ? '' : 'none';
      if (!(mine && g.hand.length === 2)) st.call = false;
      callB.classList.toggle('primary', st.call);
      callB.onclick = () => { st.call = !st.call; callB.classList.toggle('primary', st.call); if (st.call) ctx.toast(`„${cfg.callWord}!“ – jetzt deine vorletzte Karte legen`); };

      const handEl = el.querySelector('.hand');
      handEl.innerHTML = g.hand.map((c, i) => cfg.cardHTML(c, { cls: (g.legal.includes(i) && mine ? 'playable' : mine ? 'dim' : ''), data: i })).join('');
      handEl.onclick = e => {
        const ce = e.target.closest('[data-i]');
        if (!ce || !mine) return;
        const i = +ce.dataset.i;
        if (!g.legal.includes(i)) { ctx.toast('Diese Karte passt nicht.'); return; }
        const play = extra => ctx.send({ type: 'play', i, call: st.call, ...extra });
        const needTarget = g.swap[i] && g.sevenZero && g.hand.length > 1;
        const pick = (extra) => {
          if (needTarget) {
            showPicker(el, 'Mit wem tauschen?', g.names.map((nm, k) => k !== g.me && !g.done.includes(k) ? `<button class="btn" data-t="${k}">${esc(nm)} (${g.counts[k]})</button>` : '').join(''), b => play({ ...extra, target: +b.dataset.t }));
          } else play(extra);
        };
        if (g.wild[i]) {
          showPicker(el, cfg.wishTitle, cfg.colorNames.map((nm, k) => `<button class="btn colbtn" data-c="${k}" style="background:${cfg.colorCss[k]}">${esc(nm)}</button>`).join(''), b => pick({ color: +b.dataset.c }));
        } else pick({});
      };
    },
  };
  return mod;
}

function showPicker(el, title, html, cb) {
  const pk = el.querySelector('.picker');
  pk.innerHTML = `<div class="pk-card"><b>${title}</b><div class="pk-btns">${html}</div><button class="btn ghost small pk-x">Abbrechen</button></div>`;
  pk.classList.remove('hidden');
  pk.onclick = e => {
    if (e.target.classList.contains('pk-x') || e.target === pk) { pk.classList.add('hidden'); return; }
    const b = e.target.closest('button[data-c],button[data-t]');
    if (!b) return;
    pk.classList.add('hidden');
    cb(b);
  };
}
