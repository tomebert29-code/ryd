/*
  mock.js – Demo-/Offline-Routing (Testen ohne GraphHopper-Key)
  -------------------------------------------------------------
  Erzeugt aus den gesetzten Wegpunkten eine künstliche Route in GENAU dem
  Format, das auch GraphHopper liefern würde (Geometrie mit Höhe + Surface-
  Segmente). Damit lassen sich M5 (Routing-Fluss) und M6 (Einfärbung, Filter,
  Statistik) komplett offline und ohne API-Key ausprobieren.

  WICHTIG: Das ist KEIN echtes Routing entlang von Straßen – die Linie verläuft
  (leicht verrauscht) direkt zwischen den Wegpunkten. Es dient nur dem Testen
  der App-Funktionen. Für echtes, straßenbasiertes Routing den Demo-Modus
  ausschalten und einen GraphHopper-Key eintragen.
*/

/* Surface-Werte, die wir zyklisch verteilen – decken alle vier Kategorien ab. */
const MOCK_SURFACES = [
  "asphalt", "gravel", "cobblestone", "asphalt",
  "compacted", "missing", "paving_stones", "asphalt"
];

/**
 * Baut ein GraphHopper-ähnliches Path-Objekt aus den Wegpunkten.
 * @param {{lat:number, lon:number}[]} waypoints
 * @param {string} profile
 * @returns {{distance:number, points:{coordinates:number[][]}, details:{surface:Array}}}
 */
function mockRoutePath(waypoints, profile) {
  const coords = []; // [lon, lat, ele]
  const STEPS = 28;  // Zwischenpunkte je Wegpunkt-Abschnitt

  // 1) Geometrie: zwischen aufeinanderfolgenden Wegpunkten interpolieren.
  for (let w = 0; w < waypoints.length - 1; w++) {
    const a = waypoints[w];
    const b = waypoints[w + 1];
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS;
      // leichte sinusförmige Auslenkung -> wirkt "kurviger" als eine Gerade
      const wobble = 0.0015 * Math.sin(t * Math.PI * 3);
      const lon = a.lon + (b.lon - a.lon) * t + wobble;
      const lat = a.lat + (b.lat - a.lat) * t + wobble * 0.5;
      coords.push([lon, lat, 0]); // Höhe wird gleich anhand der Distanz gefüllt
    }
  }
  // letzten Wegpunkt anhängen
  const last = waypoints[waypoints.length - 1];
  coords.push([last.lon, last.lat, 0]);

  // 2) Distanz aufsummieren + Höhe als wellige Funktion der Distanz setzen.
  let dist = 0;
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) {
      dist += haversine(
        { lat: coords[i - 1][1], lon: coords[i - 1][0] },
        { lat: coords[i][1], lon: coords[i][0] }
      );
    }
    const km = dist / 1000;
    coords[i][2] = Math.round((40 + 30 * Math.sin(km * 0.8) + 10 * Math.sin(km * 3.1)) * 10) / 10;
  }

  // 3) Surface-Segmente: Strecke in Blöcke teilen, Oberflächen-Werte durchwechseln.
  const n = coords.length;
  const surface = [];
  const block = Math.max(4, Math.floor(n / 8)); // ~8 Abschnitte
  let idx = 0;
  let k = 0;
  while (idx < n - 1) {
    const to = Math.min(idx + block, n - 1);
    surface.push([idx, to, MOCK_SURFACES[k % MOCK_SURFACES.length]]);
    idx = to;
    k++;
  }

  return {
    distance: dist,
    points: { coordinates: coords },
    details: { surface }
  };
}
