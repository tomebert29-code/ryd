/*
  brouter.js – Routing über BRouter (kostenlos, ohne API-Key, unbegrenzt)
  -----------------------------------------------------------------------
  BRouter (brouter.de) ist eine fahrrad-spezialisierte Routing-Engine auf
  OpenStreetMap-Basis. Öffentliche Instanz, kein Key, kein Tageslimit, und sie
  erlaubt Cross-Origin-Zugriffe aus dem Browser (Access-Control-Allow-Origin: *).

  Antwortformat ist GeoJSON mit 3D-Koordinaten [lon, lat, ele]. Die Oberflächen-
  Infos stecken NICHT in fertigen Segmenten, sondern in properties.messages –
  einer Tabelle, deren Spalte "WayTags" die OSM-Tags je Wegabschnitt enthält
  (z.B. "highway=residential surface=asphalt ..."). Daraus bauen wir genau
  dieselben Surface-Segmente [startIdx, endIdx, value] wie bei GraphHopper.
  Dadurch funktionieren Einfärbung, Filter und Statistik (M6) unverändert –
  applyRoutePath() in routing.js verarbeitet beide Anbieter identisch.
*/

const BROUTER_BASE = "https://brouter.de/brouter";

/* App-Profil (Dropdown) -> passendes BRouter-Profil. */
const BROUTER_PROFILE = {
  bike: "trekking",
  racingbike: "fastbike",
  gravel: "gravel",
  mtb: "mtb",
  foot: "hiking-mountain"
};

/** Führt eine BRouter-Routenanfrage aus und übernimmt das Ergebnis. */
async function requestBrouter(appProfile) {
  if (state.waypoints.length < 2) return;

  const profile = BROUTER_PROFILE[appProfile] || "trekking";
  // BRouter erwartet die Punkte als lon,lat – getrennt durch "|".
  const lonlats = state.waypoints.map((w) => `${w.lon},${w.lat}`).join("|");
  const url =
    `${BROUTER_BASE}?lonlats=${lonlats}` +
    `&profile=${profile}&alternativeidx=0&format=geojson`;

  flashStatus("Route wird berechnet (BRouter) …");
  try {
    const resp = await fetch(url);
    if (!resp.ok) {
      flashStatus(`BRouter-Fehler: HTTP ${resp.status}`, "warn");
      return;
    }
    const data = await resp.json();
    const path = brouterToPath(data);
    if (!path) {
      flashStatus("Keine Route gefunden (BRouter).", "warn");
      return;
    }
    applyRoutePath(path, `${appProfile} → ${profile}`, false);
  } catch (err) {
    flashStatus("Netzwerkfehler (BRouter): " + err.message, "warn");
  }
}

/**
 * Wandelt die BRouter-GeoJSON-Antwort in unser GraphHopper-ähnliches Path-Objekt
 * { distance, points:{coordinates:[[lon,lat,ele]...]}, details:{surface:[...]} }.
 */
function brouterToPath(geojson) {
  const f = geojson && geojson.features && geojson.features[0];
  if (!f || !f.geometry || !f.geometry.coordinates || f.geometry.coordinates.length < 2) {
    return null;
  }
  const coords = f.geometry.coordinates; // [lon, lat, ele]
  const props = f.properties || {};
  const distance = parseFloat(props["track-length"]) || 0;
  const surface = brouterSurfaceSegments(coords, props.messages);
  return {
    distance,
    points: { coordinates: coords },
    details: { surface }
  };
}

/**
 * Baut Surface-Segmente [startIdx, endIdx, value] aus der messages-Tabelle.
 * Jede Zeile beginnt an einem Routen-Knoten (Longitude/Latitude in Mikro-Grad)
 * und trägt in der Spalte "WayTags" u.a. surface=… . Die Spalten-Indizes lesen
 * wir aus der Kopfzeile (messages[0]), falls BRouter die Reihenfolge mal ändert.
 */
function brouterSurfaceSegments(coords, messages) {
  if (!Array.isArray(messages) || messages.length < 2) return [];

  const header = messages[0];
  const lonCol = header.indexOf("Longitude");
  const latCol = header.indexOf("Latitude");
  const tagCol = header.indexOf("WayTags");
  if (lonCol < 0 || latCol < 0 || tagCol < 0) return [];

  // Pro messages-Zeile: Start-Koordinatenindex + zugehörige Surface bestimmen.
  const starts = [];
  let ptr = 0;
  for (let i = 1; i < messages.length; i++) {
    const row = messages[i];
    const lon = parseInt(row[lonCol], 10) / 1e6;
    const lat = parseInt(row[latCol], 10) / 1e6;
    let idx = findCoordIndex(coords, lon, lat, ptr);
    if (idx < 0) idx = ptr; // Fallback: Reihenfolge beibehalten
    ptr = idx;
    starts.push({ idx, surface: surfaceFromTags(row[tagCol]) });
  }

  // Aus den Startpunkten zusammenhängende Segmente bilden.
  const segs = [];
  for (let k = 0; k < starts.length; k++) {
    const from = starts[k].idx;
    const to = k + 1 < starts.length ? starts[k + 1].idx : coords.length - 1;
    if (to > from) segs.push([from, to, starts[k].surface || "missing"]);
  }
  return segs;
}

/** Sucht den Koordinaten-Index zu (lon,lat) ab Startindex (kleine Toleranz). */
function findCoordIndex(coords, lon, lat, start) {
  for (let i = start; i < coords.length; i++) {
    if (Math.abs(coords[i][0] - lon) < 2e-6 && Math.abs(coords[i][1] - lat) < 2e-6) {
      return i;
    }
  }
  return -1;
}

/** Liest den Wert von surface=… aus einem WayTags-String (oder null). */
function surfaceFromTags(tags) {
  const m = /(?:^| )surface=([^ ]+)/.exec(tags || "");
  return m ? m[1] : null;
}
