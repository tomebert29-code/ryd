/*
  rides.js – Gemachte Touren (aufgezeichnete Fahrten)
  ---------------------------------------------------
  Beim Beenden einer Navigation oder einer Aufzeichnung wird die tatsächlich
  gefahrene Spur ausgewertet (Strecke, Dauer, Ø-/max. Tempo, Höhenmeter) und in
  einer Zusammenfassung gezeigt. Auf Wunsch wird sie unter „Gemachte Touren"
  gespeichert (localStorage "ryd_rides") – getrennt von den geplanten Routen.

  Nutzt Helfer aus anderen Modulen (alle global): totalDistance/cumulativeDistances
  (geo.js), elevationGainLoss (elevation.js), deNum/formatDuration (stats.js),
  makeButton/routeThumbnail/sanitizeFilename (storage.js), buildGpx/downloadFile (gpx.js).
*/

const RIDES_KEY = "ryd_rides";
let pendingRide = null; // gerade beendete Tour, die im Zusammenfassungs-Overlay hängt

function loadRides() {
  try {
    return JSON.parse(localStorage.getItem(RIDES_KEY)) || [];
  } catch (_) {
    return [];
  }
}
function persistRides(rides) {
  localStorage.setItem(RIDES_KEY, JSON.stringify(rides));
}
function nextRideId(rides) {
  let max = 0;
  for (const r of rides) {
    const n = parseInt(String(r.id).replace(/\D/g, ""), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return "t" + (max + 1);
}

/** Vorschlag für den Tour-Namen: „Tour 18.06.2026 14:30". */
function buildRideName() {
  const d = new Date();
  return "Tour " + d.toLocaleDateString("de-DE") + " " +
    d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

/** Verdrahtet das Zusammenfassungs-Overlay (einmalig beim Start). */
function initRides() {
  const save = document.getElementById("rsSave");
  if (save) save.addEventListener("click", commitPendingRide);
  const disc = document.getElementById("rsDiscard");
  if (disc) {
    disc.addEventListener("click", () => {
      pendingRide = null;
      hideRideSummary();
      flashStatus("Tour verworfen.");
    });
  }
  renderRides();
}

/**
 * Zeigt die Zusammenfassung einer gefahrenen Tour.
 * @param {Array} track  – gefahrene Punkte [{lat,lon,ele}]
 * @param {number} startMs – Startzeit (Date.now() beim Start)
 * @param {number} maxSpeedMs – höchste GPS-Geschwindigkeit (m/s) oder 0
 */
function showRideSummary(track, startMs, maxSpeedMs) {
  if (!track || track.length < 2) {
    flashStatus("Zu wenig GPS-Daten für eine Tour.", "warn");
    return;
  }
  const distM = totalDistance(track);
  const durSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
  const avgKmh = distM / 1000 / (durSec / 3600);
  const maxKmh = maxSpeedMs != null && maxSpeedMs > 0 ? maxSpeedMs * 3.6 : null;
  const hasEle = track.some((p) => p.ele != null);
  const gl = elevationGainLoss(track);

  pendingRide = {
    name: buildRideName(),
    points: track.map((p) => ({ lat: p.lat, lon: p.lon, ele: p.ele != null ? p.ele : null })),
    distanceM: distM,
    durationSec: durSec,
    avgKmh: avgKmh,
    maxKmh: maxKmh,
    ascentM: hasEle ? gl.gain : null,
    riddenAt: new Date().toISOString()
  };

  document.getElementById("rsName").value = pendingRide.name;
  document.getElementById("rsDist").textContent = deNum(distM / 1000, 1) + " km";
  document.getElementById("rsDur").textContent = formatDuration(durSec);
  document.getElementById("rsAvg").textContent = deNum(avgKmh, 1) + " km/h";
  document.getElementById("rsMax").textContent = maxKmh != null ? deNum(maxKmh, 1) + " km/h" : "—";
  document.getElementById("rsElev").textContent = hasEle ? "▲ " + Math.round(gl.gain) + " m" : "—";
  document.getElementById("rideSummary").style.display = "flex";
}

function hideRideSummary() {
  const el = document.getElementById("rideSummary");
  if (el) el.style.display = "none";
}

/** Speichert die offene Tour unter „Gemachte Touren". */
function commitPendingRide() {
  if (!pendingRide) {
    hideRideSummary();
    return;
  }
  const nm = document.getElementById("rsName").value.trim();
  if (nm) pendingRide.name = nm;

  const rides = loadRides();
  pendingRide.id = nextRideId(rides);
  rides.push(pendingRide);
  persistRides(rides);
  pendingRide = null;

  renderRides();
  hideRideSummary();
  const acc = document.getElementById("accRides");
  if (acc) acc.open = true;
  flashStatus("Tour gespeichert.", "ok");
  if (typeof showSnackbar === "function") showSnackbar("Tour gespeichert");
}

/** Meta-Zeile einer gefahrenen Tour. */
function rideMeta(r) {
  const parts = [deNum(r.distanceM / 1000, 1) + " km", "Ø " + deNum(r.avgKmh, 1) + " km/h"];
  if (r.maxKmh != null) parts.push("max " + deNum(r.maxKmh, 1));
  parts.push(formatDuration(r.durationSec));
  try {
    if (r.riddenAt) parts.push(new Date(r.riddenAt).toLocaleDateString("de-DE"));
  } catch (_) {
    /* ignorieren */
  }
  return parts.join(" · ");
}

/** Baut die Liste der gefahrenen Touren (neueste zuerst). */
function renderRides() {
  const list = document.getElementById("ridesList");
  if (!list) return;
  const rides = loadRides();
  list.innerHTML = "";

  if (!rides.length) {
    const li = document.createElement("li");
    li.className = "saved__empty";
    li.textContent = "Noch keine gefahrenen Touren.";
    list.appendChild(li);
    return;
  }

  rides.slice().reverse().forEach((r) => {
    const li = document.createElement("li");
    li.className = "saved__item";

    const head = document.createElement("button");
    head.className = "saved__head";
    head.title = "Auf der Karte anzeigen";
    head.addEventListener("click", () => {
      showRideOnMap(r.id);
      if (typeof closeMobileSheets === "function") closeMobileSheets();
    });
    head.appendChild(routeThumbnail(r.points));
    const txt = document.createElement("div");
    txt.className = "saved__txt";
    const nm = document.createElement("div");
    nm.className = "saved__name";
    nm.textContent = r.name;
    const mt = document.createElement("div");
    mt.className = "saved__meta";
    mt.textContent = rideMeta(r);
    txt.append(nm, mt);
    head.appendChild(txt);

    const actions = document.createElement("div");
    actions.className = "saved__actions";
    actions.appendChild(makeButton("GPX", () => exportRideGpx(r.id), "btn--ghost"));
    actions.appendChild(makeButton("Löschen", () => deleteRide(r.id), "btn--danger"));

    li.append(head, actions);
    list.appendChild(li);
  });
}

/** Zeigt die Spur einer gefahrenen Tour auf der Karte. */
function showRideOnMap(id) {
  const r = loadRides().find((x) => x.id === id);
  if (!r) return;
  state.trackPoints = r.points || [];
  state.surfaceSegments = [];
  state.activeSurfaceFilter = null;
  state.waypoints = [];
  renderWaypointMarkers();
  if (typeof resetWpHistory === "function") resetWpHistory();
  refreshAll();
  fitToTrack();
  flashStatus(`Tour „${r.name}“ angezeigt.`);
}

/** Exportiert eine gefahrene Tour als GPX. */
function exportRideGpx(id) {
  const r = loadRides().find((x) => x.id === id);
  if (!r) return;
  downloadFile(sanitizeFilename(r.name) + ".gpx", buildGpx(r.points, r.name), "application/gpx+xml");
  flashStatus("Tour als GPX exportiert.", "ok");
}

/** Löscht eine gefahrene Tour. */
function deleteRide(id) {
  persistRides(loadRides().filter((x) => x.id !== id));
  renderRides();
  flashStatus("Tour gelöscht.");
}
