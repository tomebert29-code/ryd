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
let navStartTime = 0;   // Startzeit der Navigation (für die Zeit-Anzeige)
let navTimer = null;    // Intervall für die Zeit-Anzeige
let navTrack = [];      // tatsächlich gefahrene Spur (für die Zusammenfassung)
let navMaxSpeed = 0;    // höchste GPS-Geschwindigkeit (m/s)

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

  const stop = document.getElementById("navStop");
  if (stop) stop.addEventListener("click", stopNavigation);

  // Wisch-Seiten der Datenleiste -> Punkt-Indikator aktualisieren.
  const pages = document.getElementById("navPages");
  if (pages) {
    pages.addEventListener("scroll", () => {
      if (pages.clientWidth) setNavDot(Math.round(pages.scrollLeft / pages.clientWidth));
    });
  }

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
  navStartTime = Date.now();
  navTrack = [];
  navMaxSpeed = 0;
  document.body.classList.add("is-navigating");
  document.getElementById("navBtn").classList.add("nav-fab--on");
  document.getElementById("navBar").style.display = "";
  setNavDot(0);
  if (navTimer) clearInterval(navTimer);
  navTimer = setInterval(updateNavTime, 1000);
  updateNavTime();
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
  const bar = document.getElementById("navBar");
  if (bar) bar.style.display = "none";
  document.body.classList.remove("is-navigating");
  if (navTimer) { clearInterval(navTimer); navTimer = null; }
  // 3D-Ansicht zurück auf flache Nordkarte.
  if (state.map) state.map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
  flashStatus("Navigation beendet.");

  // Zusammenfassung der gefahrenen Tour anbieten (Speichern unter „Gemachte Touren").
  if (navTrack.length >= 2 && typeof showRideSummary === "function") {
    showRideSummary(navTrack.slice(), navStartTime, navMaxSpeed);
  }
}

/** Reaktion auf jede neue GPS-Position. */
function onPosition(pos) {
  const c = pos.coords;
  const here = { lat: c.latitude, lon: c.longitude };
  lastUserPos = here;

  // Tatsächlich gefahrene Spur + Höchstgeschwindigkeit für die Zusammenfassung.
  navTrack.push({ lat: c.latitude, lon: c.longitude, ele: c.altitude != null ? c.altitude : null });
  if (c.speed != null && c.speed > navMaxSpeed) navMaxSpeed = c.speed;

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

  updateNavBar(here, c.speed);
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

/** Aktualisiert die untere Navigations-Datenleiste (Tempo/Distanz/Profil …). */
function updateNavBar(here, speedMs) {
  const set = (id, v) => {
    const e = document.getElementById(id);
    if (e) e.textContent = v;
  };
  set("nbSpeed", speedMs != null && speedMs >= 0 ? Math.round(speedMs * 3.6) + " km/h" : "– km/h");

  const warn = document.getElementById("navWarn");
  const pts = state.trackPoints;
  if (pts.length < 2) {
    set("nbDist", "— km");
    set("nbEta", "—");
    set("nbElev", "—");
    set("nbGrad", "—");
    if (warn) warn.style.display = "none";
    renderNavProfile(-1);
    return;
  }

  // Nächster Routenpunkt -> Restdistanz + Off-Route-Abstand.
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

  set("nbDist", (remainingM / 1000).toFixed(1).replace(".", ",") + " km");
  set("nbEta", formatDuration(estimateDuration(remainingM, getAvgSpeed())));

  const hasEle = pts.some((p) => p.ele != null);
  const ge = elevationGainLoss(pts);
  set("nbElev", hasEle ? `▲ ${Math.round(ge.gain)} ▼ ${Math.round(ge.loss)}` : "—");
  const g = maxGradient(pts);
  set("nbGrad", g > 0 ? g.toFixed(1).replace(".", ",") + " %" : "—");

  if (warn) warn.style.display = bestD > OFFROUTE_M ? "" : "none";
  renderNavProfile(bestIdx);
}

/** Tickt die verstrichene Fahrzeit in der Datenleiste (Seite 1). */
function updateNavTime() {
  const el = document.getElementById("nbTime");
  if (!el || !navStartTime) return;
  const s = Math.floor((Date.now() - navStartTime) / 1000);
  el.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

/** Markiert die aktive Wisch-Seite im Punkt-Indikator. */
function setNavDot(i) {
  document.querySelectorAll(".navbar__dot").forEach((d, idx) => {
    d.classList.toggle("navbar__dot--on", idx === i);
  });
}

/** Zeichnet das Höhenprofil + Positions-Markierung (SVG) in die Datenleiste. */
function renderNavProfile(idx) {
  const box = document.getElementById("nbProfile");
  if (!box) return;
  const pts = state.trackPoints;
  const hasEle = pts.length >= 2 && pts.some((p) => p.ele != null);
  if (!hasEle) {
    box.innerHTML = '<span class="navbar__profile-empty">Keine Höhendaten</span>';
    return;
  }
  const dist = cumulativeDistances(pts);
  const total = dist[dist.length - 1] || 1;
  let minE = Infinity;
  let maxE = -Infinity;
  for (const p of pts) {
    if (p.ele != null) {
      if (p.ele < minE) minE = p.ele;
      if (p.ele > maxE) maxE = p.ele;
    }
  }
  const dE = (maxE - minE) || 1;
  const W = 300;
  const H = 58;
  const padY = 8;
  const step = Math.max(1, Math.floor(pts.length / 200));
  const line = [];
  for (let i = 0; i < pts.length; i += step) {
    const x = (dist[i] / total) * W;
    const e = pts[i].ele != null ? pts[i].ele : minE;
    const y = H - padY - ((e - minE) / dE) * (H - 2 * padY);
    line.push(x.toFixed(1) + "," + y.toFixed(1));
  }
  const lineStr = line.join(" ");
  const area = "0," + H + " " + lineStr + " " + W + "," + H;
  const markX = idx >= 0 ? ((dist[idx] / total) * W).toFixed(1) : -10;
  box.innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">` +
    `<polygon points="${area}" fill="rgba(61,90,254,0.22)"/>` +
    `<polyline points="${lineStr}" fill="none" stroke="#5B73FF" stroke-width="2" vector-effect="non-scaling-stroke"/>` +
    `<line x1="${markX}" y1="0" x2="${markX}" y2="${H}" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>` +
    `</svg>`;
}
