/*
  geo.js – Geometrie-Hilfsfunktionen
  ----------------------------------
  Distanzen zwischen Geo-Koordinaten und Karten-Bounds. Diese Funktionen
  kennen nur Mathematik, keine Karte und kein DOM – dadurch sind sie überall
  wiederverwendbar (Höhenprofil, Statistik, Export …).
*/

const EARTH_RADIUS_M = 6371000; // mittlerer Erdradius in Metern

/** Grad -> Radiant. */
function toRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Luftlinie zwischen zwei Punkten {lat, lon} in Metern (Haversine-Formel).
 * Genau genug für Streckenlängen; ignoriert Höhenunterschiede.
 */
function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Kumulierte Distanz pro Punkt in Metern.
 * Rückgabe-Array hat dieselbe Länge wie points; [0] = 0,
 * [i] = Strecke vom Start bis Punkt i.
 */
function cumulativeDistances(points) {
  if (!points.length) return [];
  const out = new Array(points.length);
  out[0] = 0;
  for (let i = 1; i < points.length; i++) {
    out[i] = out[i - 1] + haversine(points[i - 1], points[i]);
  }
  return out;
}

/** Gesamtlänge der Strecke in Metern. */
function totalDistance(points) {
  if (points.length < 2) return 0;
  const d = cumulativeDistances(points);
  return d[d.length - 1];
}

/**
 * Liefert ein maplibregl.LngLatBounds, das alle Punkte umschließt,
 * oder null bei leerer Liste. Praktisch für "auf Track zoomen".
 */
function boundsOf(points) {
  if (!points.length) return null;
  const b = new maplibregl.LngLatBounds();
  for (const p of points) b.extend([p.lon, p.lat]);
  return b;
}
