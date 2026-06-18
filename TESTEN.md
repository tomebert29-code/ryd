# RYD testen – Schritt-für-Schritt-Anleitung

Diese Anleitung führt dich durch das Testen aller Meilensteine **M1–M7** der App
**RYD** (Rad-Routenplaner). Sie ist für JS-Neulinge gedacht und beschreibt zu
jedem Schritt das **erwartete Ergebnis (Soll)**.

Du brauchst keine Programmierkenntnisse, um zu testen – nur einen aktuellen
Browser (Chrome, Edge oder Firefox).

---

## 1) Voraussetzungen

- **Internetverbindung** ist nötig. Gründe:
  - Die **Kartenkacheln** (Tiles) kommen live von OpenFreeMap
    (`https://tiles.openfreemap.org/styles/liberty`).
  - Die **Bibliotheken** MapLibre GL JS (Karte) und Chart.js (Höhenprofil)
    werden über ein **CDN** (unpkg / jsdelivr) geladen.
- **Stack / Technik** (nur zur Info – nichts zu installieren für M1–M4 + M7):
  reines HTML + CSS + JavaScript (Vanilla, kein Framework, kein Build-Tool).
  Die App besteht aus `index.html`, `css/style.css` und mehreren Dateien im
  Ordner `js/`.
- **Browser-Konsole** kennen: Mit **F12** öffnest du die Entwicklertools.
  Im Reiter **Console** siehst du Meldungen und Fehler. Bei geladener Karte
  erscheint dort z. B. `RYD: Karte geladen ✔`.

---

## 2) Zwei Wege zum Starten

### Weg (a): Doppelklick auf `index.html` (am einfachsten)

1. Im Ordner `ryd/` einfach **`index.html` doppelklicken**.
2. Die App öffnet sich im Standardbrowser unter einer `file://…`-Adresse.

**Reicht für:** M1, M2, M3, M4, M7, den **Demo-Modus** **und** echtes Routing mit
**BRouter** (Standard-Anbieter, kein Key) – BRouter erlaubt Cross-Origin und
funktioniert daher auch per `file://`.

### Weg (b): Lokaler Server (nur für **GraphHopper**-Routing)

**Wann/Warum nötig:** Nur wenn du als Anbieter **GraphHopper** wählst, ruft die
App per `fetch` die GraphHopper-API auf. Bei einem Start über `file://` blockieren
Browser diese Anfrage oft (CORS/Sicherheit); über `http://localhost` klappt es
zuverlässig. **BRouter und der Demo-Modus brauchen den Server nicht.**

**So startest du den Server (Windows, am einfachsten):**

1. **`start-server.bat` doppelklicken.**
   Das Skript benutzt automatisch Node.js (falls vorhanden), sonst Python.
2. Im Browser öffnen: **`http://localhost:8000`**
3. Beenden: das Konsolenfenster schließen oder **Strg + C** drücken.

**Alternativen (manuell im Terminal, im Ordner `ryd/`):**

```bash
node server.js      # benötigt Node.js
# oder
python server.py    # benötigt Python 3
```

Beide servieren den Projektordner unter `http://localhost:8000`.

> Tipp: Wenn der Port 8000 belegt ist, kannst du ihn vorher per Umgebungs-
> variable ändern, z. B. `PORT=8080 node server.js`.

---

## 3) Optional: kostenlosen GraphHopper-API-Key holen

**Nur nötig, wenn du als Anbieter „GraphHopper“ wählst.** Der Standard-Anbieter
**BRouter** ist kostenlos und braucht **keinen Key** (siehe M5, Weg A). Zum reinen
Ausprobieren reicht außerdem der **Demo-Modus** (siehe 4).

1. Auf <https://www.graphhopper.com/> registrieren (kostenloser Free-Tier).
2. Im Dashboard einen **API-Key** erstellen/kopieren.
3. In RYD im Abschnitt **„Routenplanung“** den Key in das Feld
   **„GraphHopper API-Key“** einfügen und auf **„OK“** klicken.
   → Statusleiste unten zeigt: **„API-Key gespeichert.“**
   Der Key wird im Browser (`localStorage`) gespeichert und bleibt erhalten.

---

## 4) Demo-Modus erklären (M5/M6 ganz ohne Netz)

Im Abschnitt **„Routenplanung“** gibt es die Checkbox
**„Demo-Modus (ohne Netz, offline testbar)“**.

- **Aktiviert:** Beim Setzen von Wegpunkten erzeugt die App eine **künstliche
  Route** (aus `js/mock.js`) – komplett **offline**, **ohne API-Key**. Die Linie
  läuft (leicht gewellt) direkt zwischen deinen Klickpunkten und bekommt
  künstliche **Höhendaten** und **Oberflächen-Segmente**. So lassen sich M5 und
  M6 vollständig testen.
- **Deaktiviert:** Die App fragt **echtes** Routing beim gewählten Anbieter an –
  **BRouter** (kein Key) oder **GraphHopper** (Key + Server, siehe Weg (b)).

> Wichtig: Die Demo-Route ist **kein** echtes Straßen-Routing – sie dient nur
> dem Testen der App-Funktionen (Einfärbung, Filter, Statistik, Höhenprofil,
> Export, Speichern).

---

## 5) Test pro Meilenstein (M1–M7)

> **Beispieldateien** liegen im Ordner `beispiel/`:
> | Datei | Inhalt |
> |---|---|
> | `beispiel-route.gpx` | Hamburg-Runde, 40 Punkte, **mit** Höhe |
> | `huegel-lang.gpx` | Lange hügelige Runde, 120 Punkte, **mit** Höhe (reiches Profil) |
> | `flach-ohne-hoehe.gpx` | Flache Strecke, 40 Punkte, **ohne** `<ele>` (keine Höhe) |
> | `berg-anstieg.gpx` | Gleichmäßiger Anstieg, 60 Punkte, 10 m → 305 m (viel Aufstieg, ~0 Abstieg) |
> | `mini-3punkte.gpx` | Mini-Track mit nur 3 Punkten, mit Höhe (Randfall) |

---

### M1 – Grundgerüst + Karte

1. App starten (Weg (a) oder (b)).

**Erwartet (Soll):**
- Links eine **Sidebar** mit Titel **„RYD“**, Untertitel **„Rad-Routenplaner“**
  und den Abschnitten **Track**, **Routenplanung**, **Gespeicherte Routen**.
- Rechts eine **große Karte** (Startansicht: Hamburg), unten ein Panel
  **„Höhenprofil“**.
- Oben **rechts** auf der Karte die **Zoom-/Navigations-Steuerung**
  (NavigationControl), unten **links** ein **Maßstab** (ScaleControl).
- In der Sidebar-Fußzeile steht **„Bereit.“**
- Die Statistik zeigt **Strecke „0,00 km“** und **Punkte „0“**.
- Im Höhenprofil-Panel steht der Hinweis:
  *„Höhenprofil erscheint, sobald ein Track mit Höhendaten geladen ist.“*
- In der Konsole (F12) erscheint **`RYD: Karte geladen ✔`**.

---

### M2 – GPX laden + Track zeichnen

1. In der Sidebar im Abschnitt **„Track“** auf **„GPX-Datei laden …“** klicken.
2. Die Datei **`beispiel/beispiel-route.gpx`** auswählen.

**Erwartet (Soll):**
- Die Karte zeichnet eine **blaue Linie** (Standard-Trackfarbe) und **zoomt
  automatisch** so, dass der ganze Track sichtbar ist.
- Die Statistik aktualisiert sich:
  - **Punkte: 40**
  - **Strecke:** ein km-Wert (Format `x,xx km`).
- Die Statusleiste zeigt:
  **„GPX geladen: beispiel-route.gpx (40 Punkte).“**

> Randfall testen: Lade **`mini-3punkte.gpx`** → es werden **3 Punkte** und eine
> sehr kurze Linie gezeichnet (App muss damit ohne Fehler umgehen).

---

### M3 – Höhenprofil

1. Lade eine Datei **mit** Höhendaten, z. B. **`huegel-lang.gpx`**
   (reiches Profil) oder **`beispiel-route.gpx`**.

**Erwartet (Soll):**
- Das Panel **„Höhenprofil“** zeigt eine **blaue Höhenkurve**
  (x-Achse = „Distanz (km)“, y-Achse = „Höhe (m)“).
- Rechts neben dem Titel erscheint die Höhenmeter-Statistik im Format
  **`▲ <Aufstieg> m   ▼ <Abstieg> m`**.
- **Hover-Test:** Mit der Maus über die Kurve fahren → auf der Karte erscheint
  ein **Marker** am zugehörigen Punkt; Maus weg → Marker verschwindet.
  Im Tooltip stehen Distanz (km) und Höhe (m).

2. **„Keine Höhendaten“-Hinweis testen:** Lade jetzt
   **`flach-ohne-hoehe.gpx`** (diese Datei hat bewusst **keine** `<ele>`).

**Erwartet (Soll):**
- Die Karte zeichnet den Track ganz normal (40 Punkte), **aber** das
  Höhenprofil bleibt leer und zeigt den Hinweis:
  **„Dieser Track enthält keine Höhendaten.“**
- Es werden **keine** Höhenmeter (kein `▲ … ▼ …`) angezeigt.

> Kontrast-Tipp: **`berg-anstieg.gpx`** zeigt eine klar **ansteigende** Kurve mit
> viel `▲`-Aufstieg und nahezu **0 m** `▼`-Abstieg.

---

### M4 – GPX exportieren

1. Lade zuerst einen Track (z. B. **`beispiel-route.gpx`**) **oder** plane eine
   Route (M5/Demo).
2. Im Abschnitt **„Track“** auf **„Als GPX exportieren“** klicken.

**Erwartet (Soll):**
- Es wird eine Datei **`ryd-route.gpx`** heruntergeladen.
- Die Statusleiste zeigt: **„GPX exportiert (ryd-route.gpx).“**
- Die exportierte Datei ist gültiges GPX-XML (`<trk><trkseg><trkpt …>`); bei
  vorhandenen Höhen enthält sie `<ele>`-Elemente.

> Gegenprobe: Ohne geladenen Track auf Export klicken →
> Statusleiste: **„Es gibt keine Route zum Exportieren.“**
>
> Round-Trip-Test: Die eben exportierte `ryd-route.gpx` wieder über
> „GPX-Datei laden …“ einlesen → derselbe Track erscheint erneut.

---

### M5 – Route per Klick planen

Oben im Abschnitt **„Routenplanung“** wählst du den **Routing-Anbieter**:
- **„BRouter – kostenlos, ohne Key, unbegrenzt“** (Standard, empfohlen)
- **„GraphHopper – mit API-Key“**

Das **Profil**-Dropdown bietet: **Fahrrad / Trekking (bike)**,
**Rennrad (racingbike)**, **Gravel / Bikepacking (gravel)**,
**Mountainbike (mtb)**, **Zu Fuß (foot)**.

Wegpunkte setzen (für alle Wege gleich):
1. Auf die Karte **klicken** = **Startpunkt** → grüner Marker **„S“**,
   Statusleiste: **„Startpunkt gesetzt – klicke das Ziel auf der Karte.“**
2. Erneut woanders **klicken** = **Zielpunkt** → roter Marker **„Z“**.
   Weitere Klicks setzen **Zwischenziele** (blaue, nummerierte Marker).

#### Weg A: BRouter (empfohlen – kostenlos, kein Key, läuft auch per Doppelklick)

1. Anbieter **„BRouter“** gewählt lassen (Standard). Das GraphHopper-Key-Feld ist
   dann ausgeblendet – du brauchst **keinen Key** und **keinen Server**.
2. Profil wählen (z. B. **Gravel / Bikepacking**), Start + Ziel klicken.

**Erwartet (Soll):**
- Statusleiste kurz **„Route wird berechnet (BRouter) …“**, danach grün
  **„Route berechnet: <x> km (Profil: gravel → gravel).“**
- Die Route folgt **echten Straßen/Wegen**, Karte zoomt darauf; Strecke/Punkte
  und Höhenprofil aktualisieren sich automatisch.

#### Weg B: Demo-Modus (komplett offline, ganz ohne Netz)

1. Checkbox **„Demo-Modus (ohne Netz, offline testbar)“** **aktivieren**.
2. Start + Ziel klicken.

**Erwartet (Soll):**
- Statusleiste grün: **„Demo-Route berechnet: <x> km (Profil: …).“**
- Die Linie läuft (leicht gewellt) **direkt** zwischen den Klickpunkten – das ist
  **kein** echtes Straßen-Routing, sondern nur zum Testen der App-Funktionen.

#### Weg C: GraphHopper (mit API-Key + lokalem Server)

1. **Über den lokalen Server starten** (Weg (b), `http://localhost:8000`) – wegen
   CORS nötig.
2. Anbieter auf **„GraphHopper“** umstellen → das Key-Feld erscheint.
3. API-Key eingeben, **„OK“** (siehe Abschnitt 3), Demo-Modus aus.
4. Start + Ziel klicken.

**Erwartet (Soll):**
- Statusleiste **„Route wird berechnet (GraphHopper) …“**, danach grün
  **„Route berechnet: <x> km (Profil: bike).“**
- Fehlt der Key, erscheint die gelbe Warnung:
  **„Kein API-Key: BRouter wählen, Demo-Modus anhaken ODER Key eintragen.“**
- Bei API-Fehlern: **„Routing-Fehler: …“** bzw. **„Netzwerkfehler beim Routing: …“**.

#### Löschen testen (für alle Wege)

Auf **„Route / Wegpunkte löschen“** klicken.

**Erwartet (Soll):**
- Marker und Route verschwinden, Statistik geht zurück auf **0,00 km / 0 Punkte**.
- Statusleiste: **„Route und Wegpunkte gelöscht.“**

---

### M6 – Oberflächen-Analyse (Einfärbung, Filter, Statistik)

Voraussetzung: eine **geroutete** Strecke (Demo, BRouter **oder** GraphHopper) – nur dann gibt
es Oberflächen-Daten. Ein reiner GPX-Upload hat **keine** Surface-Daten, deshalb
bleibt das Panel **„Oberfläche“** dabei ausgeblendet.

1. Plane wie in **M5** eine Route (am einfachsten **Demo-Modus an**, Start +
   Ziel klicken).

**Erwartet (Soll):**
- In der Sidebar erscheint ein neuer Abschnitt **„Oberfläche“**.
- Die Route ist **segmentweise eingefärbt** nach Oberflächen-Kategorie:
  | Kategorie | Farbe |
  |---|---|
  | **Asphalt** | Blau (`#3b82f6`) |
  | **Schotter** | Orange (`#f59e0b`) |
  | **Kopfstein** | Rot (`#ef4444`) |
  | **Unbekannt** | Grau (`#94a3b8`) |
- Das Panel listet je vorkommender Kategorie eine **Zeile** mit Farbpunkt,
  Name, **km · %** und einem **Balken** (z. B. „Asphalt  1,2 km · 35 %“).
- Oben steht der Hinweis:
  *„Tipp: Auf einen Oberflächen-Typ klicken, um ihn hervorzuheben.“*

2. **Filter testen:** Auf eine Kategorie-Zeile (z. B. **Asphalt**) klicken.

**Erwartet (Soll):**
- Die passenden Segmente bleiben **kräftig**, alle anderen werden
  **ausgeblasst** (transparent). Die geklickte Zeile wird als **aktiv** markiert.
- Der Hinweis wechselt zu:
  **„Filter aktiv: <Kategorie> – nochmal klicken zum Lösen.“**
- **Nochmals** auf dieselbe Zeile klicken → Filter aus, alles wieder voll
  sichtbar.

> Hinweis: Im Demo-Modus verteilt `mock.js` mehrere Oberflächen-Werte zyklisch,
> sodass i. d. R. **alle vier** Kategorien (inkl. „Unbekannt“) vorkommen.

---

### M7 – Routen lokal speichern

1. Plane oder lade einen Track (z. B. Demo-Route oder **`beispiel-route.gpx`**).
2. Im Abschnitt **„Gespeicherte Routen“** einen Namen in das Feld
   **„Routenname …“** eingeben.
3. Auf **„Speichern“** klicken.

**Erwartet (Soll):**
- Die Route erscheint in der Liste als **„<Name> · <x> km“**.
- Statusleiste: **„Route „<Name>“ gespeichert.“**
- Jeder Eintrag hat die Buttons **„Laden“**, **„Umbenennen“**, **„Löschen“**.

4. **Laden testen:** Eine andere/leere Karte herstellen (z. B. „Route /
   Wegpunkte löschen“), dann bei einem Eintrag **„Laden“** klicken.

**Erwartet (Soll):**
- Der gespeicherte Track wird wieder gezeichnet, Karte zoomt darauf, Höhenprofil
  und (falls gespeichert) Oberflächen-Einfärbung erscheinen wieder.
- Statusleiste: **„Route „<Name>“ geladen.“**

5. **Umbenennen:** Auf **„Umbenennen“** klicken → im Dialog neuen Namen eingeben.
   → Listeneintrag aktualisiert sich, Statusleiste: **„Route umbenannt.“**
6. **Löschen:** Auf **„Löschen“** klicken → Rückfrage bestätigen.
   → Eintrag verschwindet, Statusleiste: **„Route gelöscht.“**
7. **Persistenz prüfen:** Browser-Tab schließen und App neu öffnen → die
   gespeicherten Routen sind **noch da** (gespeichert im `localStorage`).

> Gegenproben:
> - Speichern ohne Track → **„Es gibt keine Route zum Speichern.“**
> - Speichern ohne Namen → **„Bitte zuerst einen Namen eingeben.“**

---

## 6) Troubleshooting

- **Karte bleibt grau / leer:**
  Meist fehlt **Internet** (Kartenkacheln + CDN-Bibliotheken werden online
  geladen). Verbindung prüfen, Seite neu laden (F5). In der Konsole (F12) nach
  Lade-/Netzwerkfehlern schauen; bei Erfolg steht dort `RYD: Karte geladen ✔`.

- **GraphHopper-Routing klappt nicht / CORS-Fehler:**
  Beim Start über **`file://`** blockiert der Browser oft die GraphHopper-
  Anfrage. Lösung: über den **lokalen Server** starten
  (`start-server.bat` → `http://localhost:8000`, siehe Weg (b)) – oder einfach den
  Anbieter **BRouter** nutzen (funktioniert auch per `file://`). Außerdem prüfen,
  ob der **API-Key** gespeichert ist und der Demo-Modus aus ist.

- **„Kein API-Key: BRouter wählen, Demo-Modus anhaken ODER Key eintragen.“:**
  Du bist auf Anbieter **GraphHopper** ohne Key. Lösung: Anbieter auf **BRouter**
  stellen, Demo-Modus anhaken **oder** einen gültigen GraphHopper-Key speichern.

- **Höhenprofil leer („Dieser Track enthält keine Höhendaten.“):**
  Die geladene GPX hat keine `<ele>`-Daten (z. B. absichtlich bei
  `flach-ohne-hoehe.gpx`). Eine Datei **mit** Höhe laden, z. B. `huegel-lang.gpx`.

- **Oberflächen-Panel fehlt:**
  Das ist normal nach einem **GPX-Upload** (kein Surface enthalten). Es
  erscheint nur bei **gerouteten** Strecken (Demo, BRouter oder GraphHopper).

- **Datei lädt nicht / Fehler beim Lesen:**
  Statusleiste/Konsole beachten. Bei zu wenigen Punkten erscheint
  **„Die GPX-Datei enthält zu wenige Punkte.“**, bei ungültigem XML
  **„Fehler beim Lesen der GPX: …“**.

- **Konsole öffnen:** **F12** → Reiter **Console** (Fehler) bzw. **Network**
  (fehlgeschlagene Anfragen).

- **Port 8000 belegt:** Server mit anderem Port starten, z. B.
  `PORT=8080 node server.js`, dann `http://localhost:8080` öffnen.

---

## 7) Checkliste (zum Abhaken)

- [ ] **M1** – App startet; Sidebar + Karte (Hamburg) + Höhenprofil-Panel
      sichtbar; Zoom oben rechts, Maßstab unten links; „Bereit.“; Konsole:
      `RYD: Karte geladen ✔`.
- [ ] **M2** – `beispiel-route.gpx` geladen; blaue Linie; Auto-Zoom;
      Punkte = 40; Strecke in km; passende Statusmeldung.
- [ ] **M3** – Höhenprofil-Kurve + `▲ … m  ▼ … m`; Hover markiert Punkt auf
      Karte; `flach-ohne-hoehe.gpx` → „Dieser Track enthält keine Höhendaten.“
- [ ] **M4** – Export erzeugt Download `ryd-route.gpx`; Round-Trip (wieder
      laden) klappt.
- [ ] **M5** – BRouter (Standard, ohne Key): Klick setzt S/Z-Marker, echte Route +
      Statistik + Höhenprofil; „Route / Wegpunkte löschen“ leert alles.
      (Auch testbar: Demo-Modus offline; GraphHopper per Key über `localhost`.)
- [ ] **M6** – Oberflächen-Panel mit Einfärbung (Asphalt blau, Schotter orange,
      Kopfstein rot, Unbekannt grau); Klick-Filter hebt Kategorie hervor.
- [ ] **M7** – Route speichern/laden/umbenennen/löschen; bleibt nach Neustart
      erhalten (localStorage).
