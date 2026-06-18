/*
  surface.js – Oberflächen-Analyse, Einfärbung, Filter, Statistik (M6)
  --------------------------------------------------------------------
  GraphHopper liefert "path details" für surface als Segmente
  [startIdx, endIdx, value]. Hier ordnen wir die vielen möglichen Rohwerte
  vier verständlichen Kategorien mit Farben zu und berechnen die Statistik.
*/

/*
  Unsere Kategorien (Reihenfolge = Anzeige-Reihenfolge in der Legende).
  Farben gemäß Vorgabe: Asphalt=blau, Schotter/gravel=orange,
  Kopfstein/cobblestone=rot, unbekannt=grau.
*/
const SURFACE_CATEGORIES = {
  asphalt:   { label: "Asphalt",   color: "#3b82f6" },
  schotter:  { label: "Schotter",  color: "#f59e0b" },
  kopfstein: { label: "Kopfstein", color: "#ef4444" },
  unbekannt: { label: "Unbekannt", color: "#94a3b8" }
};

/* Standardfarbe für Tracks ohne Surface-Daten (z.B. reiner GPX-Upload). */
const DEFAULT_TRACK_COLOR = "#3b82f6";

/**
 * Bildet einen GraphHopper-Rohwert auf eine unserer Kategorien ab.
 * Die Listen decken die häufigsten OSM-Surface-Werte ab.
 */
function categorizeSurface(value) {
  if (!value || value === "missing") return "unbekannt";
  const v = String(value).toLowerCase();

  if (["asphalt", "paved", "concrete", "concrete:plates", "concrete:lanes",
       "metal", "wood", "chipseal", "tartan"].includes(v)) {
    return "asphalt";
  }
  if (["cobblestone", "sett", "paving_stones", "unhewn_cobblestone",
       "cobblestone:flattened"].includes(v)) {
    return "kopfstein";
  }
  if (["gravel", "fine_gravel", "compacted", "dirt", "ground", "unpaved",
       "earth", "sand", "grass", "grass_paver", "mud", "pebblestone",
       "woodchips", "clay", "rock"].includes(v)) {
    return "schotter";
  }
  return "unbekannt";
}

/**
 * Liefert ein Array mit einer Kategorie je Polyliniensegment.
 * Ein Track aus N Punkten hat N-1 Verbindungssegmente; Index i steht für
 * das Segment von Punkt i nach i+1.
 */
function surfaceBySegment(points, segments) {
  const n = Math.max(points.length - 1, 0);
  const cats = new Array(n).fill("unbekannt");
  if (!segments) return cats;

  for (const seg of segments) {
    const from = seg[0];
    const to = seg[1];
    const cat = categorizeSurface(seg[2]);
    // Detail deckt die Punkte from..to ab -> Segmente from .. to-1.
    for (let i = from; i < to && i < n; i++) cats[i] = cat;
  }
  return cats;
}

/**
 * Baut die GeoJSON-FeatureCollection für die Karte.
 *  - Ohne Surface-Daten: eine einzige Linie in Standardfarbe.
 *  - Mit Surface-Daten: nach Kategorie eingefärbte Teilstücke.
 * Aufeinanderfolgende Punkte gleicher Kategorie werden zu einem LineString
 * zusammengefasst (weniger Features = schnellere Karte).
 *
 * @param activeFilter null oder Kategorie-Key. Ist er gesetzt, werden nicht
 *        passende Teilstücke ausgeblasst (Highlight-Effekt).
 */
function buildRouteFeatures(points, segments, activeFilter) {
  if (points.length < 2) return { type: "FeatureCollection", features: [] };

  const hasSurface = segments && segments.length > 0;
  const cats = surfaceBySegment(points, segments);
  const features = [];

  let runStart = 0;
  for (let i = 1; i <= cats.length; i++) {
    // Schneiden, wenn die Kategorie wechselt oder das Ende erreicht ist.
    if (i === cats.length || cats[i] !== cats[runStart]) {
      const cat = cats[runStart];
      const color = hasSurface ? SURFACE_CATEGORIES[cat].color : DEFAULT_TRACK_COLOR;

      // Koordinaten des Laufs: Punkte runStart .. i (inklusive Endpunkt).
      const coords = [];
      for (let j = runStart; j <= i; j++) coords.push([points[j].lon, points[j].lat]);

      const dimmed = hasSurface && activeFilter && activeFilter !== cat;
      features.push({
        type: "Feature",
        properties: {
          category: cat,
          color: color,
          opacity: dimmed ? 0.15 : 1
        },
        geometry: { type: "LineString", coordinates: coords }
      });
      runStart = i;
    }
  }
  return { type: "FeatureCollection", features };
}

/**
 * Berechnet je Kategorie die Streckenlänge (km) und den Anteil (%).
 * Nur Kategorien mit Länge > 0 werden zurückgegeben.
 */
function surfaceStats(points, segments) {
  const dist = cumulativeDistances(points);
  const cats = surfaceBySegment(points, segments);

  const meters = {};
  for (const key in SURFACE_CATEGORIES) meters[key] = 0;
  for (let i = 0; i < cats.length; i++) {
    meters[cats[i]] += dist[i + 1] - dist[i];
  }

  const total = totalDistance(points) || 1; // Division durch 0 vermeiden
  const rows = [];
  for (const key in SURFACE_CATEGORIES) {
    if (meters[key] <= 0) continue;
    rows.push({
      key,
      label: SURFACE_CATEGORIES[key].label,
      color: SURFACE_CATEGORIES[key].color,
      km: meters[key] / 1000,
      percent: (meters[key] / total) * 100
    });
  }
  return rows;
}

/**
 * Aktualisiert das Oberflächen-Panel in der Sidebar:
 * Legende + klickbare Filter + Balken-Statistik. Wird von refreshAll()
 * aufgerufen. Ohne Surface-Daten bleibt das Panel ausgeblendet.
 */
function updateSurfacePanel(rows) {
  const panel = document.getElementById("surfacePanel");
  const segs = state.surfaceSegments;

  if (!segs || !segs.length || state.trackPoints.length < 2) {
    panel.style.display = "none";
    return;
  }
  panel.style.display = "";

  const list = document.getElementById("surfaceStats");
  list.innerHTML = "";

  // Zeilen werden von refreshAll() vorab berechnet übergeben; beim direkten
  // Aufruf (Filter-Klick weiter unten) berechnen wir sie hier selbst.
  const statRows = rows || surfaceStats(state.trackPoints, segs);
  statRows.forEach((row) => {
    const item = document.createElement("div");
    item.className = "surf";
    if (state.activeSurfaceFilter === row.key) item.classList.add("surf--active");

    // Klick auf eine Zeile = Filter für diese Kategorie an/aus.
    item.addEventListener("click", () => {
      state.activeSurfaceFilter =
        state.activeSurfaceFilter === row.key ? null : row.key;
      updateRouteOnMap();   // Karte neu einfärben/ausblassen
      updateSurfacePanel(); // aktive Markierung aktualisieren
    });

    item.innerHTML =
      `<span class="surf__swatch" style="background:${row.color}"></span>` +
      `<span class="surf__label">${row.label}</span>` +
      `<span class="surf__val">${row.km.toFixed(1)} km · ${row.percent.toFixed(0)} %</span>` +
      `<span class="surf__bar"><span class="surf__bar-fill" ` +
      `style="width:${row.percent}%;background:${row.color}"></span></span>`;

    list.appendChild(item);
  });

  const note = document.getElementById("surfaceNote");
  note.textContent = state.activeSurfaceFilter
    ? `Filter aktiv: ${SURFACE_CATEGORIES[state.activeSurfaceFilter].label} – nochmal klicken zum Lösen.`
    : "Tipp: Auf einen Oberflächen-Typ klicken, um ihn hervorzuheben.";
}
