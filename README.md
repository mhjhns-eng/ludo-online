# 🎲 Ludo Online

Das klassische Würfel-Rennspiel (4 Farben, je 4 Figuren, Rausschmeißen erlaubt) – als Browser-Spiel
mit **Online-Multiplayer**, gehostet auf **GitHub Pages**. Kein Server, keine Anmeldung.

## Spielen

1. Seite öffnen, Namen eingeben, **„Online-Spiel erstellen“**.
2. Den **Raum-Code** oder den **Einladungslink** an Freunde schicken.
3. Freie Plätze mit **Bots** auffüllen oder offen lassen, dann **„Spiel starten“**.

Zusätzlich gibt es einen **lokalen Modus**: mehrere Personen an einem Gerät und/oder gegen Bots.

## Regeln

- Mit einer 6 kommt eine Figur aus dem Haus (Pflicht, solange möglich).
- Das eigene Startfeld muss geräumt werden, solange noch Figuren im Haus sind.
- Nach einer 6 darf noch einmal gewürfelt werden.
- Ohne Figur auf der Bahn: 3 Versuche für eine 6.
- Wer auf einer gegnerischen Figur landet, schickt sie zurück ins Haus.
- Im Ziel darf nicht über eigene Figuren gesprungen werden.

## Technik

- Reines HTML/CSS/JavaScript, kein Build-Schritt.
- Online-Verbindung direkt zwischen den Browsern (WebRTC) über [PeerJS](https://peerjs.com) (MIT-Lizenz,
  in `js/peerjs.min.js` mitgeliefert). Zum Verbindungsaufbau wird der kostenlose öffentliche PeerJS-Server genutzt.
- Der Browser des Spielleiters ist die „Spielleitung“: Er würfelt, prüft alle Züge und steuert die Bots.
  Verliert ein Mitspieler die Verbindung, übernimmt ein Bot – beim erneuten Öffnen des Links ist er wieder dabei.
- Spielleiter muss den Tab offen lassen, solange gespielt wird.

## Auf GitHub Pages veröffentlichen

Repository → **Settings → Pages** → *Source: Deploy from a branch* → Branch `main`, Ordner `/ (root)` → **Save**.
Nach ca. 1 Minute ist das Spiel unter `https://<benutzername>.github.io/<repo-name>/` erreichbar.

## Eigener Signal-Server (optional)

Statt des öffentlichen PeerJS-Servers kann ein eigener genutzt werden:
`?peerhost=mein.server.de&peerport=443&peersecure=1`
