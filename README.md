# 🎲 Spieleabend Online

Brett- und Kartenspiele mit Freunden – **online** (über einen Raum-Code) oder **lokal an einem Gerät**,
mit **Bots** für freie Plätze und **Regeln, die man in der Lobby selbst einstellt**.
Läuft komplett im Browser auf **GitHub Pages**, ohne Server und ohne Anmeldung.

## Spiele

### ♟️ Brettspiele
| Spiel | Spieler | Einstellbar |
|---|---|---|
| 🎲 **Ludo** | 2–4 | Rauszwang bei 6, Startfeld räumen, 3 Versuche, nochmal bei 6, Schlagzwang, Start mit Figur draußen |
| 🏙️ **Stadtbaron** (Grundstücke kaufen, Miete kassieren, bauen, handeln) | 2–6 | Startkapital, Geld über Start, Spielende nach Runden, doppeltes Geld auf Start, Stadtfest-Kasse, gleichmäßig bauen, Miete auf dem Abschleppplatz, Handeln, Auslöse |
| ♞ **Schach** | 2 | Wer spielt Weiß, Bedenkzeit (3–30 min) + Zeitbonus, Bot-Stärke, Zughilfen |
| ⛀ **Dame** | 2 | Schlagzwang, Rückwärtsschlagen, lange Damenzüge, Mehrheitsschlag, Bot-Stärke |

### 🃏 Kartenspiele
| Spiel | Spieler | Einstellbar |
|---|---|---|
| 🌈 **Farbenblitz** (Ablegespiel mit Farb- und Aktionskarten) | 2–8 | Startkarten, +2/+4 stapeln, ziehen bis es passt, gezogene Karte sofort legen, 7-0-Regel, „Blitz!“-Ruf, Weiterspielen um Plätze |
| 🃏 **Mau-Mau** | 2–6 | 32/52 Karten, Startkarten, 7 = zwei ziehen (stapelbar), Aussetzen mit 8/Ass, Bube wünscht, Bube auf Bube, 9 = Richtungswechsel, Ass = nochmal, „Mau!“-Ruf |
| ♠️ **Poker** (Texas Hold'em, No Limit) | 2–8 | Startchips, Big Blind, Blind-Erhöhung, Spielende nach X Händen |
| 🂡 **Blackjack** | 1–6 | Startchips, Mindesteinsatz, Runden, Decks, 3:2 oder 6:5, Bank zieht auf weiche 17, Verdoppeln, Teilen, Aufgeben |
| 🏊 **Schwimmen (31)** | 2–8 | Leben, Schwimmen bei 0, Drei Gleiche = 30½, Feuer, Klopfen ab Runde 1, neue Mitte, Klopfer-Strafe |
| 🀄 **Rommé** | 2–6 | Erstauslage (0/30/40/60), Joker, Runden, Ablagekarte nur zum Auslegen, Joker tauschen, Handrommé doppelt |
| 🧙 **Stichrater** (Stiche ansagen, Spielprinzip wie „Wizard“) | 2–6 | Rundenzahl, Zauberer & Narren, „Ansagen dürfen nicht aufgehen“, Pause nach Stichen |

## So spielt ihr online

1. Seite öffnen, Namen eingeben, Spiel antippen → **„Online-Raum erstellen“**.
2. **Raum-Code** oder **Einladungslink** an die Freunde schicken.
3. Regeln einstellen, freie Plätze mit Bots füllen, **„Spiel starten“**.

Der Spielleiter kann das Spiel in der Lobby jederzeit wechseln. Nach Spielende geht es mit „Neue Runde“ zurück in die Lobby.

## Technik

- Reines HTML/CSS/JavaScript (ES-Module), kein Build-Schritt.
- Verbindung direkt zwischen den Browsern (WebRTC) über [PeerJS](https://peerjs.com) (MIT-Lizenz, in `js/peerjs.min.js`);
  zum Verbindungsaufbau wird der kostenlose öffentliche PeerJS-Server genutzt.
- Der Browser des Spielleiters führt das Spiel: Er mischt, würfelt, prüft alle Züge und steuert die Bots.
  Jeder Mitspieler bekommt nur die Informationen, die er sehen darf (keine fremden Handkarten).
- Verliert jemand die Verbindung, spielt ein Bot weiter; mit dem Einladungslink kommt er auf seinen Platz zurück.
- Der Spielleiter muss den Tab offen lassen, solange gespielt wird.

### Aufbau

```
index.html          Seitenrahmen (Menü, Lobby, Spiel)
style.css           Design für alles
js/core/app.js      Menü, Lobby, Netzwerk, Bots, Spielanzeige
js/core/cards.js    Kartenhilfen (Mischen, Kartenbilder)
js/games/*.js       ein Modul pro Spiel (Regeln, Bot, Anzeige)
js/games/index.js   Spieleliste und Kategorien
```

Ein neues Spiel ist ein Modul mit `setup`, `act`, `current`, `bot`, `view`, `render` und `options` – und ein Eintrag in `js/games/index.js`.

## Auf GitHub Pages veröffentlichen

Repository → **Settings → Pages** → *Deploy from a branch* → `main` / `(root)` → **Save**.

## Eigener Signal-Server (optional)

`?peerhost=mein.server.de&peerport=443&peersecure=1` an die Adresse anhängen.
