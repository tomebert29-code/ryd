# RYD aufs Handy bringen – Deployment (GitHub Pages)

Ziel: Die App über **HTTPS** online stellen, damit sie sich auf **Android & iOS**
installieren lässt (PWA-Install + GPS brauchen eine „sichere" Umgebung).

Das Git-Repo ist bereits angelegt und committet. Du musst es nur noch zu GitHub
pushen und Pages einschalten. **Wichtig: Das Repo muss `public` sein** (GitHub
Pages ist nur dann kostenlos).

---

## Weg A – per Kommandozeile (empfohlen, Repo ist schon vorbereitet)

1. Auf <https://github.com/new> ein **neues, leeres** Repository anlegen:
   - Name z. B. `ryd`
   - **Public**
   - **KEIN** README/.gitignore/License hinzufügen (das Repo soll leer sein)
   - „Create repository"

2. Im Terminal im Ordner `c:\data\repos\ryd` (URL durch deine ersetzen):
   ```bash
   git remote add origin https://github.com/DEIN-NAME/ryd.git
   git branch -M main
   git push -u origin main
   ```
   (Beim ersten Push fragt GitHub nach Login – Browser-Anmeldung oder Token.)

3. Im Repo auf GitHub: **Settings → Pages**
   - **Source:** „Deploy from a branch"
   - **Branch:** `main`, Ordner `/ (root)` → **Save**

4. Nach ~1 Minute erscheint oben die Adresse:
   **`https://DEIN-NAME.github.io/ryd/`**

---

## Weg B – per GitHub Desktop (ohne Kommandozeile)

1. **GitHub Desktop** installieren & anmelden: <https://desktop.github.com>
2. `File → Add local repository…` → Ordner `c:\data\repos\ryd` wählen.
3. `Publish repository` → Häkchen **„Keep this code private" ENTFERNEN** (public!) → Publish.
4. Auf github.com: **Settings → Pages → Branch: main / root → Save** (wie oben Schritt 3–4).

---

## Am Handy installieren

Öffne `https://DEIN-NAME.github.io/ryd/` am Smartphone:

- **Android (Chrome):** Menü ⋮ → **„App installieren"** / „Zum Startbildschirm".
- **iOS (Safari):** Teilen-Symbol → **„Zum Home-Bildschirm"**.

Dann liegt **RYD** als App-Icon auf dem Homescreen und startet im Vollbild.
GPS/Live-Navigation funktioniert dort (HTTPS = sichere Umgebung).

---

## Updates später veröffentlichen

Nach Änderungen einfach:
```bash
git add -A
git commit -m "Update"
git push
```
GitHub Pages aktualisiert sich automatisch (ggf. 1 Min. warten + im Browser neu laden).

> Hinweis: Der Service Worker cacht die App-Shell. Falls ein Update am Handy nicht
> sofort erscheint, App einmal schließen und neu öffnen (oder neu laden).
