/*
  app.js – Einstiegspunkt & Orchestrierung
  ----------------------------------------
  Verdrahtet den GPX-Bereich, startet alle Feature-Module und definiert
  refreshAll() – die zentrale Funktion, die nach jeder Track-Änderung Karte,
  Streckenübersicht-Card, Höhenprofil und Oberflächen-Panel aktualisiert und
  die aktuelle Route für den nächsten Start sichert.
*/

const LAST_ROUTE_KEY = "ryd_last"; // localStorage-Schlüssel für Auto-Restore

/** Aktualisiert die gesamte Oberfläche aus dem aktuellen state. */
function refreshAll() {
  updateRouteOnMap(); // Karte (map.js)

  // Oberflächen-Statistik einmal berechnen und an beide Verbraucher geben
  // (Streckenübersicht-Card + Oberflächen-Panel) – keine doppelte Berechnung.
  const surfaceRows =
    state.surfaceSegments && state.surfaceSegments.length && state.trackPoints.length >= 2
      ? surfaceStats(state.trackPoints, state.surfaceSegments)
      : [];

  updateRouteCard(surfaceRows);    // Distanz, Fahrzeit, Höhenmeter … (stats.js)
  updateElevation();               // Höhenprofil (elevation.js)
  updateSurfacePanel(surfaceRows); // Oberflächen-Legende/Filter/Statistik (surface.js)
  persistLastRoute();              // aktuelle Route sichern (Auto-Restore)
}

/** Zeigt eine kurze Statusmeldung in der Sidebar-Fußzeile. */
function flashStatus(msg, type) {
  const el = document.getElementById("statusBar");
  if (!el) return;
  el.textContent = msg;
  el.className = "status" + (type ? " status--" + type : "");
}

/* ===== Auto-Restore: aktuelle Route über Neuladen hinweg behalten ===== */

/** Sichert die aktuelle Route in localStorage (oder löscht sie, wenn leer). */
function persistLastRoute() {
  try {
    if (state.trackPoints.length < 2) {
      localStorage.removeItem(LAST_ROUTE_KEY);
      return;
    }
    localStorage.setItem(LAST_ROUTE_KEY, JSON.stringify({
      waypoints: state.waypoints,
      trackPoints: state.trackPoints,
      surfaceSegments: state.surfaceSegments
    }));
  } catch (_) {
    // z.B. localStorage-Limit gesprengt: veralteten Eintrag entfernen, damit
    // beim nächsten Start nicht eine ALTE Route fälschlich auftaucht.
    try {
      localStorage.removeItem(LAST_ROUTE_KEY);
    } catch (_) {
      /* ignorieren */
    }
    flashStatus("Route zu groß fürs Auto-Speichern – wird nach Neuladen nicht wiederhergestellt.", "warn");
  }
}

/** Stellt die zuletzt geplante Route beim Start wieder her. */
function restoreLastRoute() {
  try {
    const raw = localStorage.getItem(LAST_ROUTE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);

    // Trackpunkte streng prüfen – kaputten/manipulierten Speicher verwerfen,
    // statt ungültige Koordinaten in Karte/Zoom durchzureichen.
    const pts = saved && saved.trackPoints;
    const valid =
      Array.isArray(pts) &&
      pts.length >= 2 &&
      pts.every((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon));
    if (!valid) {
      localStorage.removeItem(LAST_ROUTE_KEY);
      return;
    }

    state.waypoints = Array.isArray(saved.waypoints) ? saved.waypoints : [];
    state.trackPoints = pts;
    state.surfaceSegments = saved.surfaceSegments || [];
    state.activeSurfaceFilter = null;

    renderWaypointMarkers();
    refreshAll();
    // Auf den Track zoomen – sobald die Karte bereit ist.
    if (state.mapReady) fitToTrack();
    else state.map.once("load", () => fitToTrack());

    flashStatus("Letzte Route wiederhergestellt.");
  } catch (_) {
    /* ignorieren */
  }
}

/** Verdrahtet GPX-Upload (M2) und GPX-Export (M4). */
function initGpxUi() {
  document.getElementById("gpxFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const points = parseGpx(text);
      if (points.length < 2) {
        flashStatus("Die GPX-Datei enthält zu wenige Punkte.");
        return;
      }
      // Track übernehmen; ein GPX-Upload hat keine Surface-Daten.
      state.trackPoints = points;
      state.surfaceSegments = [];
      state.activeSurfaceFilter = null;
      state.waypoints = [];
      renderWaypointMarkers();
      if (typeof resetWpHistory === "function") resetWpHistory();

      refreshAll();
      fitToTrack();
      flashStatus(`GPX geladen: ${file.name} (${points.length} Punkte).`);
    } catch (err) {
      flashStatus("Fehler beim Lesen der GPX: " + err.message);
    }
    e.target.value = ""; // erlaubt erneutes Laden derselben Datei
  });

  document.getElementById("gpxExport").addEventListener("click", () => {
    if (state.trackPoints.length < 2) {
      flashStatus("Es gibt keine Route zum Exportieren.");
      return;
    }
    const xml = buildGpx(state.trackPoints, "RYD Route");
    downloadFile("ryd-route.gpx", xml, "application/gpx+xml");
    flashStatus("GPX exportiert (ryd-route.gpx).");
  });
}

/** Merkt sich den Auf-/Zuklapp-Zustand der <details>-Sektionen. */
function initAccordion() {
  document.querySelectorAll("details.acc").forEach((d) => {
    const key = "ryd_open_" + d.id;
    const saved = localStorage.getItem(key);
    if (saved === "1") d.open = true;
    else if (saved === "0") d.open = false;
    d.addEventListener("toggle", () => {
      localStorage.setItem(key, d.open ? "1" : "0");
    });
  });
}

/** Kurze Bestätigungs-Snackbar (die Statuszeile ist mobil oft verdeckt). */
let snackTimer = null;
function showSnackbar(msg) {
  let el = document.getElementById("snackbar");
  if (!el) {
    el = document.createElement("div");
    el.id = "snackbar";
    el.className = "snackbar";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add("snackbar--show");
  if (snackTimer) clearTimeout(snackTimer);
  snackTimer = setTimeout(() => el.classList.remove("snackbar--show"), 2600);
}

/** Verdrahtet die Aktions-Buttons in der Streckenübersicht-Card. */
function initCardActions() {
  // GPX-Export liegt schon in initGpxUi (#gpxExport).

  // Ein-Tap-Speichern mit automatischem Namen (Umbenennen geht später unter „Routen").
  document.getElementById("cardSave").addEventListener("click", () => {
    const name = buildDefaultRouteName();
    if (saveCurrentRoute(name)) showSnackbar("Gespeichert: " + name);
  });

  // Direkt losfahren (frische ODER geladene Route) – ein Tap.
  const start = document.getElementById("cardStart");
  if (start) {
    start.addEventListener("click", () => {
      closeMobileSheets();
      startNavigation();
    });
  }

  // Auf die ganze Route zoomen (Sheet schließen, dann frei zeigen).
  const show = document.getElementById("cardShow");
  if (show) {
    show.addEventListener("click", () => {
      closeMobileSheets();
      requestAnimationFrame(fitToTrack);
    });
  }
}

/** Startet die App und steckt alle Module zusammen. */
function startApp() {
  state.map = initMap();
  window.state = state; // Komfort: in der Browser-Konsole `state` eintippbar

  initGeocode();       // Ortssuche
  initAddressRoute();  // Von -> Nach per Adresse (geocode.js)
  initMapStyle();      // Kartenstil-Umschalter
  initPace();          // Durchschnittstempo-Regler + Zahlenfeld (stats.js)
  initGpxUi();       // GPX laden/exportieren
  initElevation();   // Höhenprofil
  initRouting();     // Routing + Wegpunkte
  initStorage();     // Gespeicherte Routen
  initRides();       // Gemachte Touren + Tour-Zusammenfassung
  initNavigation();  // Live-Navigation (GPS)
  initMobile();      // mobile Tab-Bar + Aufzeichnen
  initAccordion();   // einklappbare Sektionen
  initCardActions(); // Card-Links

  restoreLastRoute(); // zuletzt geplante Route zurückholen
  refreshAll();
}

startApp();
