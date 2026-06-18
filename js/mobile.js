/*
  mobile.js – Mobile Bedienung: untere Tab-Bar + Bottom-Sheets + Aufzeichnen
  --------------------------------------------------------------------------
  Nur auf schmalen Screens sichtbar (Tab-Bar wird per CSS auf dem Desktop
  ausgeblendet). Drei Tabs:
    Erstellen   -> Planungs-Sheet (die Sidebar als hochschiebbares Blatt)
    Aufzeichnen -> freie Fahrt per GPS aufnehmen (Live-Stats), danach speicherbar
    Routen      -> gespeicherte Routen (eine starten / zum Start navigieren)
*/

let mobileTab = null; // aktiver Tab oder null

function initMobile() {
  document.getElementById("tabCreate").addEventListener("click", () => toggleTab("create"));
  document.getElementById("tabRecord").addEventListener("click", () => toggleTab("record"));
  document.getElementById("tabRoutes").addEventListener("click", () => toggleTab("routes"));
  document.getElementById("recToggle").addEventListener("click", toggleRecord);
  initSheetDrag();
  initToursSeg();
  initProfileSeg();
}

/** Segmented-Umschalter „Geplant | Gemacht" im Touren-Screen. */
function initToursSeg() {
  const sb = document.querySelector(".sidebar");
  const planned = document.getElementById("segPlanned");
  const done = document.getElementById("segDone");
  if (!sb || !planned || !done) return;

  function show(view) {
    sb.classList.toggle("tours--planned", view === "planned");
    sb.classList.toggle("tours--done", view === "done");
    planned.classList.toggle("seg--on", view === "planned");
    done.classList.toggle("seg--on", view === "done");
    const acc = document.getElementById(view === "planned" ? "accSaved" : "accRides");
    if (acc) acc.open = true; // Liste direkt zeigen (kein Extra-Tap)
  }
  sb.classList.add("tours--planned"); // Standard: geplante Touren
  planned.addEventListener("click", () => show("planned"));
  done.addEventListener("click", () => show("done"));
}

/** Sportart-Segmented-Control (Chips) steuert das versteckte Profil-Dropdown. */
function initProfileSeg() {
  const seg = document.getElementById("profileSeg");
  const sel = document.getElementById("ghProfile");
  if (!seg || !sel) return;

  const buttons = seg.querySelectorAll("button");
  const mark = (val) => buttons.forEach((b) => b.classList.toggle("seg--on", b.dataset.val === val));

  buttons.forEach((b) => {
    b.addEventListener("click", () => {
      sel.value = b.dataset.val;
      mark(b.dataset.val);
      sel.dispatchEvent(new Event("change")); // löst ggf. Neuberechnung aus (routing.js)
    });
  });
  // Falls das Profil woanders gesetzt wird (z.B. Route laden), Chips spiegeln.
  sel.addEventListener("change", () => mark(sel.value));
  mark(sel.value);
}

/**
 * Macht das Bottom-Sheet (Sidebar) nach unten ziehbar: an der Greifleiste ziehen
 * und über eine Schwelle loslassen schließt das Blatt (gibt die Karte frei).
 * Ein kurzer Tipp auf die Leiste schließt ebenfalls.
 */
function initSheetDrag() {
  const handle = document.getElementById("sheetHandle");
  const sheet = document.querySelector(".sidebar");
  if (!handle || !sheet) return;

  let dragging = false;
  let startY = 0;
  let dy = 0;

  handle.addEventListener("pointerdown", (e) => {
    dragging = true;
    dy = 0;
    startY = e.clientY;
    sheet.style.transition = "none";
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.clientY - startY); // nur nach unten ziehen
    sheet.style.transform = "translateY(" + dy + "px)";
  });

  window.addEventListener("pointerup", () => {
    if (!dragging) return;
    dragging = false;
    sheet.style.transition = "";
    sheet.style.transform = ""; // Klassen-Transform übernimmt wieder
    if (dy > 90) setMobileTab(null); // weit genug runtergezogen -> schließen
  });

  // Kurzer Tipp auf die Leiste (ohne nennenswertes Ziehen) schließt das Blatt.
  handle.addEventListener("click", () => {
    if (dy < 6) setMobileTab(null);
  });
}

function toggleTab(name) {
  setMobileTab(mobileTab === name ? null : name);
}

function setMobileTab(name) {
  mobileTab = name;
  const sidebar = document.querySelector(".sidebar");
  const recSheet = document.getElementById("recordSheet");

  // Tab-Markierung
  [["create", "tabCreate"], ["record", "tabRecord"], ["routes", "tabRoutes"]].forEach(([t, id]) => {
    document.getElementById(id).classList.toggle("tab--active", t === name);
  });

  // Sheets ein-/ausblenden
  sidebar.classList.toggle("sidebar--open", name === "create" || name === "routes");
  recSheet.classList.toggle("record-sheet--open", name === "record");

  // Fokussierter Screen je Tab: "Planen" zeigt Plan-Sektionen, "Touren" die Listen.
  sidebar.classList.toggle("sb--plan", name === "create");
  sidebar.classList.toggle("sb--tours", name === "routes");

  if (name === "create" || name === "routes") sidebar.scrollTop = 0;
}

/** Schließt alle mobilen Sheets (z.B. wenn die Navigation startet). */
function closeMobileSheets() {
  setMobileTab(null);
}

/* ===== Aufzeichnen (freie Fahrt per GPS) ===== */

let recActive = false;
let recWatch = null;
let recTrack = [];
let recStart = 0;
let recTimer = null;
let recMaxSpeed = 0; // höchste GPS-Geschwindigkeit (m/s)

function toggleRecord() {
  if (recActive) stopRecord();
  else startRecord();
}

function startRecord() {
  if (!("geolocation" in navigator)) {
    flashStatus("Kein GPS verfügbar.", "warn");
    return;
  }
  if (!window.isSecureContext) {
    flashStatus("GPS braucht HTTPS (oder localhost) – die installierte/online App nutzen.", "warn");
    return;
  }
  if (typeof navActive !== "undefined" && navActive) stopNavigation();

  recActive = true;
  recTrack = [];
  recStart = Date.now();
  recMaxSpeed = 0;

  const btn = document.getElementById("recToggle");
  btn.textContent = "Aufzeichnung stoppen";
  btn.classList.add("btn--danger");

  recTimer = setInterval(updateRecTime, 1000);
  recWatch = navigator.geolocation.watchPosition(
    onRecPos,
    (err) => {
      flashStatus("GPS-Fehler: " + err.message, "warn");
      stopRecord();
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 }
  );
  flashStatus("Aufzeichnung läuft …");
}

function onRecPos(pos) {
  const c = pos.coords;
  recTrack.push({ lat: c.latitude, lon: c.longitude, ele: c.altitude != null ? c.altitude : null });
  if (c.speed != null && c.speed > recMaxSpeed) recMaxSpeed = c.speed;

  showUserMarker({ lat: c.latitude, lon: c.longitude }, c.heading); // aus navigation.js
  state.map.easeTo({
    center: [c.longitude, c.latitude],
    zoom: Math.max(state.map.getZoom(), 15),
    duration: 500
  });

  // Aufgezeichnete Spur live auf der Karte zeichnen
  state.trackPoints = recTrack.slice();
  state.surfaceSegments = [];
  state.activeSurfaceFilter = null;
  updateRouteOnMap();

  document.getElementById("recDist").textContent =
    (totalDistance(recTrack) / 1000).toFixed(1).replace(".", ",") + " km";
  document.getElementById("recSpeed").textContent =
    c.speed != null && c.speed >= 0 ? Math.round(c.speed * 3.6) + " km/h" : "– km/h";
}

function updateRecTime() {
  const s = Math.floor((Date.now() - recStart) / 1000);
  const m = Math.floor(s / 60);
  document.getElementById("recTime").textContent = m + ":" + String(s % 60).padStart(2, "0");
}

function stopRecord() {
  recActive = false;
  if (recWatch != null) {
    navigator.geolocation.clearWatch(recWatch);
    recWatch = null;
  }
  if (recTimer) {
    clearInterval(recTimer);
    recTimer = null;
  }
  if (typeof clearUserMarker === "function") clearUserMarker();

  const btn = document.getElementById("recToggle");
  btn.textContent = "Aufzeichnung starten";
  btn.classList.remove("btn--danger");

  if (recTrack.length >= 2) {
    state.trackPoints = recTrack.slice();
    state.surfaceSegments = [];
    state.activeSurfaceFilter = null;
    state.waypoints = [];
    renderWaypointMarkers();
    if (typeof resetWpHistory === "function") resetWpHistory();
    refreshAll();
    fitToTrack();
    // Zusammenfassung anbieten -> speichern unter „Gemachte Touren".
    if (typeof showRideSummary === "function") {
      showRideSummary(recTrack.slice(), recStart, recMaxSpeed);
    }
  } else {
    flashStatus("Aufzeichnung zu kurz.", "warn");
  }
}
