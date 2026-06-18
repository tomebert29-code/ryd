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
    const name = nameInput.value.trim();

    if (state.trackPoints.length < 2) {
      flashStatus("Es gibt keine Route zum Speichern.");
      return;
    }
    if (!name) {
      flashStatus("Bitte zuerst einen Namen eingeben.");
      return;
    }

    const routes = loadRoutes();
    routes.push({
      id: nextRouteId(routes),
      name,
      points: state.trackPoints,
      surfaceSegments: state.surfaceSegments,
      profile: document.getElementById("ghProfile").value,
      savedAt: new Date().toISOString()
    });
    persistRoutes(routes);

    nameInput.value = "";
    renderSavedRoutes();
    flashStatus(`Route „${name}“ gespeichert.`);
  });

  renderSavedRoutes();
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

    const title = document.createElement("div");
    title.className = "saved__name";
    title.textContent = r.name;

    const meta = document.createElement("div");
    meta.className = "saved__meta";
    meta.textContent = formatSavedMeta(r);

    const actions = document.createElement("div");
    actions.className = "saved__actions";
    actions.appendChild(makeButton("Laden", () => loadSavedRoute(r.id)));
    // "Starten" nur mobil (braucht GPS): Route laden + Navigation starten.
    const startB = makeButton("▶ Starten", () => startSavedRoute(r.id));
    startB.classList.add("mobile-only");
    actions.appendChild(startB);
    actions.appendChild(makeButton("Umbenennen", () => startRename(r.id)));
    actions.appendChild(makeDeleteButton(r.id));

    li.append(title, meta, actions);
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
