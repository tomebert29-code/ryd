/*
  storage.js – Routen lokal speichern (localStorage, M7)
  ------------------------------------------------------
  Speichert benannte Routen dauerhaft im Browser (kein Server, kein Login).
  Pro Route: Name, Trackpunkte, Surface-Segmente, Profil und Speicherdatum.
  Umbenennen und Löschen laufen inline (kein window.prompt/confirm), passend
  zum Dark-Theme.
*/

const ROUTES_KEY = "ryd_routes";

/* Kurzlabels für die Profil-Anzeige in der Liste. */
const PROFILE_LABELS = {
  bike: "Fahrrad", racingbike: "Rennrad", gravel: "Gravel", mtb: "MTB", foot: "zu Fuß"
};

/* Offene "Wirklich?"-Timer der Löschen-Buttons (werden beim Neu-Render geleert). */
let savedDeleteTimers = [];

function loadRoutes() {
  try {
    return JSON.parse(localStorage.getItem(ROUTES_KEY)) || [];
  } catch (_) {
    return [];
  }
}
function persistRoutes(routes) {
  localStorage.setItem(ROUTES_KEY, JSON.stringify(routes));
}

/** Neue eindeutige ID (max vorhandene + 1). */
function nextRouteId(routes) {
  let max = 0;
  for (const r of routes) {
    const n = parseInt(String(r.id).replace(/\D/g, ""), 10);
    if (!Number.isNaN(n) && n > max) max = n;
  }
  return "r" + (max + 1);
}

/** Einmalige Verdrahtung beim App-Start. */
function initStorage() {
  document.getElementById("saveRoute").addEventListener("click", () => {
    const nameInput = document.getElementById("routeName");
    // Leeres Feld -> automatischer Name (nie blockierend).
    const name = nameInput.value.trim() || buildDefaultRouteName();
    if (saveCurrentRoute(name)) {
      nameInput.value = "";
      flashStatus(`Route „${name}“ gespeichert.`);
    }
  });

  const exportAllBtn = document.getElementById("exportAll");
  if (exportAllBtn) exportAllBtn.addEventListener("click", exportAllRoutes);

  const importInput = document.getElementById("importRoutes");
  if (importInput) {
    importInput.addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (f) importRoutes(f);
      e.target.value = ""; // gleiche Datei erneut wählbar machen
    });
  }

  renderSavedRoutes();
}

/**
 * Speichert die aktuelle Route unter `name`. Gibt true bei Erfolg zurück.
 * Wird vom Card-„Ein-Tap-Speichern" und vom Namensfeld genutzt.
 */
function saveCurrentRoute(name) {
  if (state.trackPoints.length < 2) {
    flashStatus("Es gibt keine Route zum Speichern.", "warn");
    return false;
  }
  const routes = loadRoutes();
  routes.push({
    id: nextRouteId(routes),
    name: name,
    points: state.trackPoints,
    surfaceSegments: state.surfaceSegments,
    profile: document.getElementById("ghProfile").value,
    savedAt: new Date().toISOString()
  });
  persistRoutes(routes);
  renderSavedRoutes();
  return true;
}

/** Macht aus einem Namen einen sicheren Dateinamen. */
function sanitizeFilename(s) {
  const out = (s || "route").replace(/[^a-z0-9äöüß \-_]/gi, "").trim().replace(/\s+/g, "-").slice(0, 60);
  return out || "route";
}

/** Exportiert EINE gespeicherte Route als GPX-Datei. */
function exportRouteGpx(id) {
  const r = loadRoutes().find((x) => x.id === id);
  if (!r) return;
  const xml = buildGpx(r.points, r.name);
  downloadFile(sanitizeFilename(r.name) + ".gpx", xml, "application/gpx+xml");
  flashStatus(`„${r.name}“ als GPX exportiert.`, "ok");
}

/** Sichert ALLE gespeicherten Routen als JSON-Datei (Backup / Geräte-Umzug). */
function exportAllRoutes() {
  const routes = loadRoutes();
  if (!routes.length) {
    flashStatus("Keine gespeicherten Routen.", "warn");
    return;
  }
  downloadFile("ryd-routen-backup.json", JSON.stringify(routes, null, 2), "application/json");
  flashStatus(`${routes.length} Routen gesichert (JSON).`, "ok");
}

/** Importiert Routen aus einer JSON-Backup-Datei (werden zusammengeführt). */
async function importRoutes(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data)) throw new Error("unerwartetes Format");
    const routes = loadRoutes();
    let added = 0;
    data.forEach((r) => {
      if (r && Array.isArray(r.points) && r.points.length >= 2) {
        routes.push({
          id: nextRouteId(routes),
          name: r.name || "Importierte Route",
          points: r.points,
          surfaceSegments: Array.isArray(r.surfaceSegments) ? r.surfaceSegments : [],
          profile: r.profile || "bike",
          savedAt: r.savedAt || new Date().toISOString()
        });
        added++;
      }
    });
    persistRoutes(routes);
    renderSavedRoutes();
    flashStatus(added ? `${added} Route(n) importiert.` : "Keine gültigen Routen in der Datei.", added ? "ok" : "warn");
  } catch (err) {
    flashStatus("Import fehlgeschlagen: " + err.message, "warn");
  }
}

/** Schlägt einen Routennamen vor: aus Von/Nach, sonst aus km + Datum. */
function buildDefaultRouteName() {
  const fromEl = document.getElementById("fromInput");
  const toEl = document.getElementById("toInput");
  const f = fromEl ? fromEl.value.trim() : "";
  const t = toEl ? toEl.value.trim() : "";
  if (f && t) return f.split(",")[0] + " → " + t.split(",")[0];
  const km = (totalDistance(state.trackPoints) / 1000).toFixed(1).replace(".", ",");
  return `Tour ${km} km · ${new Date().toLocaleDateString("de-DE")}`;
}

/** Baut ein kleines SVG-Vorschaubild (Polyline) aus den Routenpunkten. */
function routeThumbnail(points) {
  const wrap = document.createElement("div");
  wrap.className = "saved__thumb";
  if (!points || points.length < 2) return wrap;

  const step = Math.max(1, Math.floor(points.length / 60)); // grob ausdünnen
  const pts = [];
  for (let i = 0; i < points.length; i += step) pts.push(points[i]);
  pts.push(points[points.length - 1]);

  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  const W = 72, H = 48, pad = 6;
  const dLat = (maxLat - minLat) || 1e-6;
  const dLon = (maxLon - minLon) || 1e-6;
  const s = Math.min((W - 2 * pad) / dLon, (H - 2 * pad) / dLat); // Seitenverhältnis wahren
  const offX = (W - dLon * s) / 2;
  const offY = (H - dLat * s) / 2;
  const coords = pts.map((p) => {
    const x = offX + (p.lon - minLon) * s;
    const y = H - (offY + (p.lat - minLat) * s); // y invertieren (Norden oben)
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");

  wrap.innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">` +
    `<polyline points="${coords}" fill="none" stroke="#3D5AFE" stroke-width="2.4" ` +
    `stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  return wrap;
}

/** Meta-Zeile 'km · Datum · Profil' für einen Listeneintrag. */
function formatSavedMeta(route) {
  const km = (totalDistance(route.points) / 1000).toFixed(1).replace(".", ",");
  let date = "";
  try {
    if (route.savedAt) date = new Date(route.savedAt).toLocaleDateString("de-DE");
  } catch (_) {
    /* ungültiges Datum ignorieren */
  }
  const prof = PROFILE_LABELS[route.profile] || route.profile || "";
  return [km + " km", date, prof].filter(Boolean).join(" · ");
}

/** Baut die Liste der gespeicherten Routen in der Sidebar auf. */
function renderSavedRoutes() {
  const list = document.getElementById("savedList");
  const routes = loadRoutes();
  // Offene "Wirklich?"-Timer aufräumen, bevor die Liste neu gebaut wird.
  savedDeleteTimers.forEach(clearTimeout);
  savedDeleteTimers = [];
  list.innerHTML = "";

  if (!routes.length) {
    const li = document.createElement("li");
    li.className = "saved__empty";
    li.textContent = "Noch keine gespeicherten Routen.";
    list.appendChild(li);
    return;
  }

  routes.forEach((r) => {
    const li = document.createElement("li");
    li.className = "saved__item";

    // Kopf = Vorschau: Thumbnail + Name/Meta. Tap lädt die Route auf die Karte.
    const head = document.createElement("button");
    head.className = "saved__head";
    head.title = "Auf der Karte anzeigen";
    head.addEventListener("click", () => {
      loadSavedRoute(r.id);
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
    mt.textContent = formatSavedMeta(r);
    txt.append(nm, mt);
    head.appendChild(txt);

    // Aktionen: groß "▶ Losfahren" (mobil) + Überlauf (Umbenennen/Löschen).
    const actions = document.createElement("div");
    actions.className = "saved__actions";
    const startB = makeButton("▶ Losfahren", () => startSavedRoute(r.id));
    startB.classList.add("mobile-only");
    actions.appendChild(startB);

    const more = document.createElement("div");
    more.className = "saved__more";
    more.style.display = "none";
    more.appendChild(makeButton("GPX exportieren", () => exportRouteGpx(r.id)));
    more.appendChild(makeButton("Umbenennen", () => startRename(r.id)));
    more.appendChild(makeDeleteButton(r.id));

    const moreBtn = makeButton("⋯", () => {
      more.style.display = more.style.display === "none" ? "flex" : "none";
    }, "btn--ghost");
    moreBtn.title = "Mehr";
    actions.appendChild(moreBtn);

    li.append(head, actions, more);
    list.appendChild(li);
  });
}

/** Kleiner Helfer: erzeugt einen Button mit optionalem Klick-Handler. */
function makeButton(label, onClick, extraClass) {
  const b = document.createElement("button");
  b.className = "btn btn--small" + (extraClass ? " " + extraClass : "");
  b.textContent = label;
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

/** Löschen-Button mit zweistufiger Inline-Bestätigung (statt window.confirm). */
function makeDeleteButton(id) {
  const b = makeButton("Löschen", null, "btn--danger");
  let armed = false;
  let timer = null;
  b.addEventListener("click", () => {
    if (!armed) {
      armed = true;
      b.textContent = "Wirklich?";
      timer = setTimeout(() => {
        armed = false;
        b.textContent = "Löschen";
      }, 3000);
      savedDeleteTimers.push(timer);
      return;
    }
    clearTimeout(timer);
    deleteSavedRoute(id);
  });
  return b;
}

/** Lädt eine gespeicherte Route in den State und zeichnet alles neu. */
function loadSavedRoute(id) {
  const route = loadRoutes().find((r) => r.id === id);
  if (!route) return;

  state.trackPoints = route.points || [];
  state.surfaceSegments = route.surfaceSegments || [];
  state.activeSurfaceFilter = null;
  state.waypoints = [];
  renderWaypointMarkers();
  if (typeof resetWpHistory === "function") resetWpHistory();

  // Profil mit wiederherstellen (für Anzeige + evtl. Folge-Routing).
  if (route.profile) {
    const sel = document.getElementById("ghProfile");
    if (sel) sel.value = route.profile;
  }

  refreshAll();
  fitToTrack();
  flashStatus(`Route „${route.name}“ geladen.`);
}

/** Lädt eine gespeicherte Route und startet direkt die GPS-Navigation (mobil). */
function startSavedRoute(id) {
  loadSavedRoute(id);
  if (typeof closeMobileSheets === "function") closeMobileSheets();
  if (typeof startNavigation === "function") startNavigation();
}

/** Inline-Umbenennen direkt im Listeneintrag (kein window.prompt). */
function startRename(id) {
  const routes = loadRoutes();
  const idx = routes.findIndex((r) => r.id === id);
  if (idx < 0) return;
  const route = routes[idx];

  renderSavedRoutes(); // Liste aktuell halten, dann den Eintrag umbauen
  const li = document.getElementById("savedList").children[idx];
  if (!li) return;
  li.innerHTML = "";

  const input = document.createElement("input");
  input.className = "input";
  input.value = route.name;
  input.style.marginBottom = "6px";

  const btns = document.createElement("div");
  btns.className = "saved__actions";
  const save = makeButton("OK", () => {
    const v = input.value.trim();
    if (v) {
      // Frisch laden und gezielt per id ändern, damit parallele Änderungen an
      // anderen Einträgen nicht durch einen veralteten Snapshot überschrieben werden.
      const cur = loadRoutes();
      const t = cur.find((r) => r.id === id);
      if (t) {
        t.name = v;
        persistRoutes(cur);
      }
    }
    renderSavedRoutes();
    flashStatus("Route umbenannt.");
  });
  const cancel = makeButton("Abbrechen", () => renderSavedRoutes(), "btn--ghost");
  btns.append(save, cancel);

  li.append(input, btns);
  input.focus();
  input.select();
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save.click();
    if (e.key === "Escape") renderSavedRoutes();
  });
}

/** Löscht eine gespeicherte Route. */
function deleteSavedRoute(id) {
  const routes = loadRoutes();
  const route = routes.find((r) => r.id === id);
  persistRoutes(routes.filter((r) => r.id !== id));
  renderSavedRoutes();
  flashStatus(route ? `Route „${route.name}“ gelöscht.` : "Route gelöscht.");
}
