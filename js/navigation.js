/*
  navigation.js – Live-Navigation per GPS (v1)
  --------------------------------------------
  Zeigt die eigene Position live auf der Karte (Standort-Marker mit Blick-
  richtung), folgt ihr und zeigt – wenn eine Route aktiv ist – Restdistanz,
  Ankunftszeit (aus dem Wunsch-Tempo) und eine Warnung beim Abweichen.

  GPS/Geolocation funktioniert nur in einer "sicheren" Umgebung (https oder
  localhost), NICHT über file://. Auf dem gehosteten https-Deployment läuft es.

  Echte Turn-by-Turn-Sprachansagen (Komoot-Stil) kommen später – die brauchen
  Abbiege-Anweisungen vom Router.
*/

const OFFROUTE_M = 60; // ab dieser Abweichung gilt man als "abseits der Route"

let navActive = false;
let navWatchId = null;
let userMarker = null;
let lastUserPos = null; // zuletzt bekannte GPS-Position (für "Zum Start")
let navFollow = false;  // folgt die Kamera der Position? (3D-Navi-Ansicht)
let navZoomed = false;  // wurde der Navi-Zoom schon einmal gesetzt?

const NAV_PITCH = 55;   // Kamera-Neigung (3D-Ansicht)
const NAV_ZOOM = 16.5;  // Start-Zoom beim Navigieren

/** Verdrahtet den Navigations-Button (einmalig beim Start). */
function initNavigation() {
  const btn = document.getElementById("navBtn");
  if (btn) btn.addEventListener("click", toggleNavigation);

  const toStart = document.getElementById("navToStart");
  if (toStart) toStart.addEventListener("click", navigateToStart);

  const recenter = document.getElementById("navRecenter");
  if (recenter) recenter.addEventListener("click", recenterNav);

  // Verschiebt der Nutzer die Karte selbst -> Folgen pausieren + "Neu zentrieren" anbieten.
  // (Zoomen bleibt erlaubt, ohne das Folgen zu unterbrechen.)
  state.map.on("dragstart", (e) => {
    if (navActive && navFollow && e && e.originalEvent) {
      navFollow = false;
      showRecenter(true);
    }
  });
}

/** Folgen + 3D-Ansicht auf die aktuelle Position zurücksetzen. */
function recenterNav() {
  navFollow = true;
  showRecenter(false);
  if (lastUserPos) {
    state.map.easeTo({
      center: [lastUserPos.lon, lastUserPos.lat],
      pitch: NAV_PITCH,
      zoom: Math.max(state.map.getZoom(), NAV_ZOOM),
      duration: 500
    });
  }
}

function showRecenter(show) {
  const el = document.getElementById("navRecenter");
  if (el) el.style.display = show ? "" : "none";
}

function toggleNavigation() {
  if (navActive) stopNavigation();
  else startNavigation();
}

function startNavigation() {
  if (!("geolocation" in navigator)) {
    flashStatus("Dieses Gerät/Browser unterstützt kein GPS.", "warn");
    return;
  }
  if (!window.isSecureContext) {
    flashStatus("GPS braucht HTTPS (oder localhost) – die installierte/online App nutzen.", "warn");
    return;
  }

  navActive = true;
  navFollow = true;
  navZoomed = false;
  document.getElementById("navBtn").classList.add("nav-fab--on");
  document.getElementById("navHud").style.display = "";
  flashStatus("Navigation gestartet – GPS wird gesucht …");

  navWatchId = navigator.geolocation.watchPosition(
    onPosition,
    (err) => {
      flashStatus("GPS-Fehler: " + err.message, "warn");
      stopNavigation();
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
  );
}

function stopNavigation() {
  navActive = false;
  navFollow = false;
  showRecenter(false);
  if (navWatchId != null) {
    navigator.geolocation.clearWatch(navWatchId);
    navWatchId = null;
  }
  if (userMarker) {
    userMarker.remove();
    userMarker = null;
  }
  const btn = document.getElementById("navBtn");
  if (btn) btn.classList.remove("nav-fab--on");
  const hud = document.getElementById("navHud");
  if (hud) hud.style.display = "none";
  // 3D-Ansicht zurück auf flache Nordkarte.
  if (state.map) state.map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
  flashStatus("Navigation beendet.");
}

/** Reaktion auf jede neue GPS-Position. */
function onPosition(pos) {
  const c = pos.coords;
  const here = { lat: c.latitude, lon: c.longitude };
  lastUserPos = here;

  showUserMarker(here, c.heading);

  // 3D-Navi-Ansicht: Kamera kippt (pitch) + dreht in Fahrtrichtung (bearing) und
  // folgt der Position. Der Zoom bleibt nach dem Start dem Nutzer überlassen –
  // heran-/herauszoomen ist also jederzeit möglich.
  if (navFollow) {
    const opts = { center: [here.lon, here.lat], pitch: NAV_PITCH, duration: 600 };
    if (c.heading != null && !Number.isNaN(c.heading)) opts.bearing = c.heading;
    if (!navZoomed) {
      opts.zoom = Math.max(state.map.getZoom(), NAV_ZOOM);
      navZoomed = true;
    }
    state.map.easeTo(opts);
  }

  updateNavHud(here, c.speed);
}

/** Standort-Marker (Richtungspfeil) zeigen/aktualisieren. */
function showUserMarker(here, heading) {
  if (!userMarker) {
    const el = document.createElement("div");
    el.className = "user-marker";
    el.innerHTML = '<span class="user-marker__arrow"></span>';
    userMarker = new maplibregl.Marker({ element: el, rotationAlignment: "map" });
    userMarker.setLngLat([here.lon, here.lat]).addTo(state.map);
  } else {
    userMarker.setLngLat([here.lon, here.lat]);
  }
  if (heading != null && !Number.isNaN(heading)) userMarker.setRotation(heading);
}

/** Entfernt den Standort-Marker (auch für den Aufzeichnen-Modus nutzbar). */
function clearUserMarker() {
  if (userMarker) {
    userMarker.remove();
    userMarker = null;
  }
}

/**
 * Routet von der aktuellen GPS-Position zum Startpunkt der geladenen Route und
 * navigiert dorthin. (Ersetzt die aktive Route durch den Anfahrtsweg – die
 * Tour danach einfach erneut unter „Routen“ starten.)
 */
function navigateToStart() {
  if (state.trackPoints.length < 2) {
    flashStatus("Keine Route geladen.", "warn");
    return;
  }
  if (!lastUserPos) {
    flashStatus("Warte auf GPS-Position …", "warn");
    return;
  }
  const start = state.trackPoints[0];
  state.waypoints = [
    { lat: lastUserPos.lat, lon: lastUserPos.lon },
    { lat: start.lat, lon: start.lon }
  ];
  renderWaypointMarkers();
  requestRoute(); // berechnet den Anfahrtsweg und zeichnet ihn
  flashStatus("Anfahrt zum Startpunkt wird berechnet …");
}

/** HUD aktualisieren: Tempo, Restdistanz, Ankunft, Off-Route. */
function updateNavHud(here, speedMs) {
  document.getElementById("navSpeed").textContent =
    speedMs != null && speedMs >= 0 ? Math.round(speedMs * 3.6) + " km/h" : "– km/h";

  const rest = document.getElementById("navRemain");
  const eta = document.getElementById("navEta");
  const warn = document.getElementById("navWarn");

  const pts = state.trackPoints;
  if (pts.length < 2) {
    rest.textContent = "—";
    eta.textContent = "—";
    warn.style.display = "none";
    return;
  }

  // Nächsten Routenpunkt suchen -> Restdistanz entlang der Route.
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = haversine(here, pts[i]);
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  const cum = cumulativeDistances(pts);
  const remainingM = cum[cum.length - 1] - cum[bestIdx];

  rest.textContent = (remainingM / 1000).toFixed(1).replace(".", ",") + " km";
  eta.textContent = formatDuration(estimateDuration(remainingM, getAvgSpeed()));
  warn.style.display = bestD > OFFROUTE_M ? "" : "none";
}
