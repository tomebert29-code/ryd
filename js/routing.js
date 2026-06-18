/*
  routing.js – Routenplanung per Klick (M5/M6)
  --------------------------------------------
  Ablauf:
    1) Klick auf die Karte setzt Wegpunkte (Start, Zwischenziele, Ziel).
       Marker sind per Drag verschiebbar (Auto-Neuberechnung).
    2) Ab dem 2. Wegpunkt wird automatisch eine Route berechnet – je nach Wahl:
         - Demo-Modus an   -> künstliche Route aus mock.js (offline)
         - Anbieter BRouter -> brouter.js (kostenlos, kein Key)
         - Anbieter GraphHopper -> echte API-Anfrage (Key nötig)
    3) Das Ergebnis geht über applyRoutePath() einheitlich in den State.
*/

const GH_KEY_STORAGE = "ryd_gh_key";
const PROVIDER_STORAGE = "ryd_provider";
const GH_BASE = "https://graphhopper.com/api/1/route";

/* App-Profil -> GraphHopper-Profil (GraphHopper kennt kein "gravel"). */
const GH_PROFILE = {
  bike: "bike",
  racingbike: "racingbike",
  gravel: "mtb",
  mtb: "mtb",
  foot: "foot"
};

let waypointMarkers = []; // maplibregl.Marker[] für die gesetzten Wegpunkte

function getApiKey() {
  return localStorage.getItem(GH_KEY_STORAGE) || "";
}
function setApiKey(key) {
  localStorage.setItem(GH_KEY_STORAGE, key.trim());
}

/** Aktuell gewählter Routing-Anbieter ("brouter" oder "graphhopper"). */
function getProvider() {
  const el = document.getElementById("routeProvider");
  return el ? el.value : "brouter";
}

/** Ist der Demo-Modus (offline, ohne Netz) aktiviert? */
function isDemoMode() {
  const el = document.getElementById("demoMode");
  return el ? el.checked : false;
}

/** Blendet das GraphHopper-Key-Feld nur ein, wenn GraphHopper gewählt ist. */
function updateProviderUi() {
  const row = document.getElementById("ghKeyRow");
  if (row) row.style.display = getProvider() === "graphhopper" ? "" : "none";
}

/** Einmalige Verdrahtung beim App-Start. */
function initRouting() {
  const keyInput = document.getElementById("ghKey");
  keyInput.value = getApiKey();
  document.getElementById("ghKeySave").addEventListener("click", () => {
    setApiKey(keyInput.value);
    flashStatus("API-Key gespeichert.");
  });

  // Anbieterwahl wiederherstellen + auf Änderungen reagieren.
  const provider = document.getElementById("routeProvider");
  if (provider) {
    provider.value = localStorage.getItem(PROVIDER_STORAGE) || "brouter";
    updateProviderUi();
    provider.addEventListener("change", () => {
      localStorage.setItem(PROVIDER_STORAGE, provider.value);
      updateProviderUi();
      if (state.waypoints.length >= 2) requestRoute();
    });
  }

  // Profil/Demo-Wechsel -> bei vorhandenen Wegpunkten neu berechnen.
  document.getElementById("ghProfile").addEventListener("change", () => {
    if (state.waypoints.length >= 2) requestRoute();
  });
  const demo = document.getElementById("demoMode");
  if (demo) {
    demo.addEventListener("change", () => {
      if (state.waypoints.length >= 2) requestRoute();
    });
  }

  // Wegpunkt-Bearbeitung
  document.getElementById("clearRoute").addEventListener("click", clearWaypoints);
  document.getElementById("reverseRoute").addEventListener("click", reverseWaypoints);
  document.getElementById("roundTrip").addEventListener("click", makeRoundTrip);

  // Undo/Redo (Karten-Buttons)
  const undoB = document.getElementById("undoBtn");
  const redoB = document.getElementById("redoBtn");
  if (undoB) undoB.addEventListener("click", undoWaypoints);
  if (redoB) redoB.addEventListener("click", redoWaypoints);
  updateUndoRedoButtons();

  // Linksklick auf die Karte = Wegpunkt hinzufügen.
  state.map.on("click", (e) => {
    addWaypoint({ lat: e.lngLat.lat, lon: e.lngLat.lng });
  });

  // Mauszeiger als Fadenkreuz, damit "Karte ist klickbar" sichtbar wird.
  state.map.getCanvas().style.cursor = "crosshair";
}

/** Fügt einen Wegpunkt hinzu und löst ggf. die Routenberechnung aus. */
function addWaypoint(pt) {
  state.waypoints.push(pt);
  renderWaypointMarkers();
  pushWpHistory();

  if (state.waypoints.length >= 2) {
    requestRoute();
  } else {
    flashStatus("Startpunkt gesetzt – klicke das Ziel (oder ziehe den Marker).");
  }
}

/** Prüft, ob zwei Wegpunkte (nahezu) auf derselben Koordinate liegen. */
function samePoint(a, b) {
  return a && b && Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7;
}

/**
 * Zeichnet die Wegpunkt-Marker neu (Start = S/grün, Ziel = Z/rot).
 * Marker sind verschiebbar: nach dem Ziehen wird die Route neu berechnet.
 * Bei einem geschlossenen Rundkurs (letzter Punkt = Start) wird der doppelte
 * End-Marker weggelassen und der Start als "S/Z" beschriftet.
 */
function renderWaypointMarkers() {
  waypointMarkers.forEach((m) => m.remove());
  waypointMarkers = [];

  const wps = state.waypoints;
  const n = wps.length;
  const closed = n >= 3 && samePoint(wps[0], wps[n - 1]);

  wps.forEach((wp, i) => {
    if (closed && i === n - 1) return; // doppelten Start/Ziel-Marker weglassen

    const isStart = i === 0;
    const isEnd = i === n - 1;

    const el = document.createElement("div");
    el.className = "waypoint-marker";
    el.style.background = isStart ? "#22c55e" : isEnd ? "#ef4444" : "#3b82f6";
    el.textContent = isStart ? (closed ? "S/Z" : "S") : isEnd ? "Z" : String(i);

    const marker = new maplibregl.Marker({ element: el, draggable: true })
      .setLngLat([wp.lon, wp.lat])
      .addTo(state.map);

    // Beim Loslassen: Wegpunkt aktualisieren und Route neu berechnen.
    marker.on("dragend", () => {
      const ll = marker.getLngLat();
      state.waypoints[i] = { lat: ll.lat, lon: ll.lng };
      pushWpHistory();
      if (state.waypoints.length >= 2) requestRoute();
    });

    waypointMarkers.push(marker);
  });

  renderWaypointList();
}

/** Rendert die Wegpunkt-Liste in der Sidebar (mit Einzel-Löschen). */
function renderWaypointList() {
  const box = document.getElementById("waypointList");
  if (!box) return;
  box.innerHTML = "";

  const wps = state.waypoints;
  const n = wps.length;
  if (!n) {
    box.innerHTML = '<p class="wplist__empty">Noch keine Wegpunkte – auf die Karte klicken.</p>';
    return;
  }
  const closed = n >= 3 && samePoint(wps[0], wps[n - 1]);

  wps.forEach((wp, i) => {
    if (closed && i === n - 1) return; // doppelten End-Punkt nicht listen

    const isStart = i === 0;
    const isEnd = i === n - 1;

    const row = document.createElement("div");
    row.className = "wp";

    const tag = document.createElement("span");
    tag.className = "wp__tag";
    tag.style.background = isStart ? "#22c55e" : isEnd ? "#ef4444" : "#3b82f6";
    tag.textContent = isStart ? (closed ? "S/Z" : "S") : isEnd ? "Z" : String(i);

    const label = document.createElement("span");
    label.className = "wp__label";
    label.textContent = `${wp.lat.toFixed(4)}, ${wp.lon.toFixed(4)}`;

    const del = document.createElement("button");
    del.className = "wp__del";
    del.textContent = "✕";
    del.title = "Wegpunkt entfernen";
    del.addEventListener("click", () => removeWaypoint(i));

    row.append(tag, label, del);
    box.appendChild(row);
  });
}

/** Entfernt einen einzelnen Wegpunkt (per Index) und berechnet neu. */
function removeWaypoint(i) {
  const wps = state.waypoints;
  if (i < 0 || i >= wps.length) return;

  const closed = wps.length >= 3 && samePoint(wps[0], wps[wps.length - 1]);
  wps.splice(i, 1);

  // Rundkurs konsistent halten, wenn ein Punkt entfernt wurde:
  if (closed) {
    // 1) Schluss-Duplikat an den (evtl. neuen) Start angleichen.
    if (wps.length >= 2 && !samePoint(wps[0], wps[wps.length - 1])) {
      wps[wps.length - 1] = { lat: wps[0].lat, lon: wps[0].lon };
    }
    // 2) Direkt benachbarte Doppelpunkte zusammenfassen (löst Mini-Rundkurse
    //    sauber auf, statt zwei identische Punkte zu routen).
    for (let k = wps.length - 1; k > 0; k--) {
      if (samePoint(wps[k], wps[k - 1])) wps.splice(k, 1);
    }
  }

  renderWaypointMarkers();
  pushWpHistory();
  if (wps.length >= 2) {
    requestRoute();
  } else {
    resetRouteData();
    refreshAll();
    flashStatus(wps.length === 1 ? "Nur noch der Startpunkt." : "Alle Wegpunkte entfernt.");
  }
}

/** Kehrt die Reihenfolge der Wegpunkte um (Start <-> Ziel). */
function reverseWaypoints() {
  if (state.waypoints.length < 2) return;
  state.waypoints.reverse();
  renderWaypointMarkers();
  pushWpHistory();
  requestRoute();
  flashStatus("Richtung umgekehrt.");
}

/** Hängt den Rückweg an -> aus einer A→B-Strecke wird ein Rundkurs. */
function makeRoundTrip() {
  if (state.waypoints.length < 2) {
    flashStatus("Erst Start und Ziel setzen.", "warn");
    return;
  }
  // Rückweg = bisherige Wegpunkte ohne den letzten, umgekehrt.
  const back = state.waypoints.slice(0, -1).reverse();
  state.waypoints = state.waypoints.concat(back);
  renderWaypointMarkers();
  pushWpHistory();
  requestRoute();
  flashStatus("Rundkurs erstellt (hin & zurück).");
}

/** Setzt alle routen-bezogenen State-Felder zurück (ohne Wegpunkte). */
function resetRouteData() {
  state.trackPoints = [];
  state.surfaceSegments = [];
  state.activeSurfaceFilter = null;
}

/** Löscht alle Wegpunkte und die aktuelle Route. */
function clearWaypoints() {
  state.waypoints = [];
  renderWaypointMarkers();
  resetRouteData();
  refreshAll();
  pushWpHistory();
  flashStatus("Route und Wegpunkte gelöscht.");
}

/* ===== Undo/Redo für Wegpunkte ===== */
let wpHistory = [[]]; // Verlauf von Wegpunkt-Zuständen (Snapshots)
let wpIndex = 0;       // Zeiger auf den aktuellen Zustand

function snapshotWaypoints() {
  return state.waypoints.map((w) => ({ lat: w.lat, lon: w.lon }));
}

/** Aktuellen Wegpunkt-Zustand in den Verlauf schreiben (nach jeder Änderung). */
function pushWpHistory() {
  wpHistory = wpHistory.slice(0, wpIndex + 1); // einen evtl. Redo-Zweig verwerfen
  wpHistory.push(snapshotWaypoints());
  wpIndex = wpHistory.length - 1;
  updateUndoRedoButtons();
}

/** Setzt den Verlauf neu auf (z.B. nach Laden/Aufzeichnen) – Undo/Redo aus. */
function resetWpHistory() {
  wpHistory = [snapshotWaypoints()];
  wpIndex = 0;
  updateUndoRedoButtons();
}

/** Stellt den Zustand am aktuellen Verlaufs-Zeiger wieder her (Undo/Redo). */
function applyWpState() {
  state.waypoints = wpHistory[wpIndex].map((w) => ({ lat: w.lat, lon: w.lon }));
  renderWaypointMarkers();
  if (state.waypoints.length >= 2) {
    requestRoute();
  } else {
    resetRouteData();
    refreshAll();
  }
  updateUndoRedoButtons();
}

function undoWaypoints() {
  if (wpIndex <= 0) return;
  wpIndex--;
  applyWpState();
  flashStatus("Rückgängig.");
}

function redoWaypoints() {
  if (wpIndex >= wpHistory.length - 1) return;
  wpIndex++;
  applyWpState();
  flashStatus("Wiederhergestellt.");
}

/** Aktiviert/deaktiviert die Zurück-/Wiederherstellen-Buttons. */
function updateUndoRedoButtons() {
  const u = document.getElementById("undoBtn");
  const r = document.getElementById("redoBtn");
  if (u) u.disabled = wpIndex <= 0;
  if (r) r.disabled = wpIndex >= wpHistory.length - 1;
}

/**
 * Übernimmt ein (echtes oder gemocktes) Path-Objekt in den State und
 * aktualisiert die gesamte Oberfläche. ALLE Anbieter nutzen diese Funktion.
 */
function applyRoutePath(path, profile, isDemo) {
  state.trackPoints = path.points.coordinates.map((c) => ({
    lon: c[0],
    lat: c[1],
    ele: c.length > 2 ? c[2] : null
  }));

  state.surfaceSegments = (path.details && path.details.surface) || [];
  state.activeSurfaceFilter = null;

  refreshAll();
  fitToTrack();

  const km = (path.distance / 1000).toFixed(1);
  flashStatus(`${isDemo ? "Demo-Route" : "Route"} berechnet: ${km} km (Profil: ${profile}).`, "ok");
}

/** Wählt anhand von Demo-Modus / Anbieter die richtige Berechnung. */
async function requestRoute() {
  const appProfile = document.getElementById("ghProfile").value || "bike";

  if (isDemoMode()) {
    applyRoutePath(mockRoutePath(state.waypoints, appProfile), appProfile, true);
    return;
  }

  if (getProvider() === "brouter") {
    return requestBrouter(appProfile); // brouter.js
  }
  return requestGraphHopper(appProfile);
}

/** Echtes Routing über die GraphHopper-API. */
async function requestGraphHopper(appProfile) {
  const key = getApiKey();
  if (!key) {
    flashStatus("Kein API-Key: BRouter wählen, Demo-Modus anhaken ODER Key eintragen.", "warn");
    return;
  }
  // GraphHopper-Gratistarif erlaubt maximal 5 Wegpunkte pro Anfrage.
  if (state.waypoints.length > 5) {
    flashStatus("GraphHopper-Gratistarif: max. 5 Wegpunkte – BRouter nutzen oder Punkte reduzieren.", "warn");
    return;
  }

  const profile = GH_PROFILE[appProfile] || "bike";

  const params = new URLSearchParams();
  state.waypoints.forEach((wp) => params.append("point", `${wp.lat},${wp.lon}`));
  params.append("profile", profile);
  params.append("points_encoded", "false");
  params.append("elevation", "true");
  params.append("details", "surface");
  params.append("key", key);

  flashStatus("Route wird berechnet (GraphHopper) …");
  try {
    const resp = await fetch(`${GH_BASE}?${params.toString()}`);
    if (!resp.ok) {
      flashStatus("Routing-Fehler: " + (await readError(resp)), "warn");
      return;
    }
    const data = await resp.json();
    const path = data.paths && data.paths[0];
    if (!path) {
      flashStatus("Keine Route gefunden.", "warn");
      return;
    }
    applyRoutePath(path, `${appProfile} → ${profile}`, false);
  } catch (err) {
    flashStatus("Netzwerkfehler beim Routing: " + err.message, "warn");
  }
}

/** Versucht, aus einer GraphHopper-Fehlerantwort eine lesbare Meldung zu lesen. */
async function readError(resp) {
  try {
    const j = await resp.json();
    if (j.message) return j.message;
  } catch (_) {
    /* ignorieren */
  }
  return `HTTP ${resp.status}`;
}
