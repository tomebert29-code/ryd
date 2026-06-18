/*
  map.js – Karte + alle karten-bezogenen Hilfsfunktionen
  ------------------------------------------------------
  Kapselt das Erzeugen der MapLibre-Karte, das Zeichnen der Route, das Zoomen
  auf den Track, den Hover-Marker fürs Höhenprofil und den Kartenstil-Wechsel.
*/

/* Start-Ansicht der Karte. Frei wählbar – hier Hamburg. */
const MAP_START_CENTER = [9.993, 53.551]; // [Längengrad, Breitengrad]
const MAP_START_ZOOM = 11;

/* Verfügbare Kartenstile von OpenFreeMap (kostenlos, kein API-Key). */
const MAP_STYLES = {
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  bright: "https://tiles.openfreemap.org/styles/bright",
  positron: "https://tiles.openfreemap.org/styles/positron"
};
const MAP_STYLE_KEY = "ryd_mapstyle"; // localStorage-Schlüssel

/* Namen der GeoJSON-Quelle und des Linien-Layers für die Route. */
const ROUTE_SOURCE = "route";
const ROUTE_LAYER = "route-line";

let hoverMarker = null; // Marker, der dem Höhenprofil-Hover folgt

/** Leere FeatureCollection (Startzustand der Route). */
function emptyFeatureCollection() {
  return { type: "FeatureCollection", features: [] };
}

/** Liefert die Start-Style-URL (gemerkter Stil oder Standard "liberty"). */
function initialStyleUrl() {
  const saved = localStorage.getItem(MAP_STYLE_KEY);
  return MAP_STYLES[saved] || MAP_STYLES.liberty;
}

/**
 * Legt Quelle + Layer für die Route an (idempotent – mehrfach aufrufbar).
 * Wird sowohl beim ersten Laden als auch nach einem Stil-Wechsel gebraucht,
 * weil setStyle() eigene Quellen/Layer entfernt.
 */
function addRouteLayer(map) {
  if (!map.getSource(ROUTE_SOURCE)) {
    map.addSource(ROUTE_SOURCE, { type: "geojson", data: emptyFeatureCollection() });
  }
  if (!map.getLayer(ROUTE_LAYER)) {
    map.addLayer({
      id: ROUTE_LAYER,
      type: "line",
      source: ROUTE_SOURCE,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        // Farbe & Deckkraft kommen pro Teilstück aus den Feature-Properties.
        "line-color": ["get", "color"],
        "line-opacity": ["get", "opacity"],
        "line-width": 5
      }
    });
  }
}

/** Erzeugt die MapLibre-Karte im Element mit id="map" und gibt sie zurück. */
function initMap() {
  const map = new maplibregl.Map({
    container: "map",
    style: initialStyleUrl(),
    center: MAP_START_CENTER,
    zoom: MAP_START_ZOOM
  });

  map.addControl(new maplibregl.NavigationControl(), "top-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

  map.on("load", () => {
    addRouteLayer(map);
    state.mapReady = true;
    updateRouteOnMap(); // falls schon ein Track gesetzt wurde
    console.log("RYD: Karte geladen ✔");
  });

  return map;
}

/** Verdrahtet den Kartenstil-Umschalter (einmalig beim Start). */
function initMapStyle() {
  const sel = document.getElementById("mapStyle");
  if (!sel) return;

  const saved = localStorage.getItem(MAP_STYLE_KEY);
  if (saved && MAP_STYLES[saved]) sel.value = saved;

  sel.addEventListener("change", () => {
    localStorage.setItem(MAP_STYLE_KEY, sel.value);
    setMapStyle(sel.value);
  });
}

/** Wechselt den Kartenstil und legt die Route danach neu an. */
function setMapStyle(name) {
  const url = MAP_STYLES[name];
  if (!url || !state.map) return;

  state.map.setStyle(url);
  // setStyle() lädt den Style neu und verwirft eigene Quellen/Layer.
  // Sobald der neue Stil geladen ist, Route-Layer neu anlegen und zeichnen.
  state.map.once("style.load", () => {
    addRouteLayer(state.map);
    updateRouteOnMap();
  });
}

/**
 * Überträgt state.trackPoints (+ Surface + aktiver Filter) auf die Karte.
 * Die eigentliche Einfärbung baut surface.js (buildRouteFeatures).
 */
function updateRouteOnMap() {
  if (!state.map || !state.mapReady) return;
  const fc = buildRouteFeatures(
    state.trackPoints,
    state.surfaceSegments,
    state.activeSurfaceFilter
  );
  const src = state.map.getSource(ROUTE_SOURCE);
  if (src) src.setData(fc);
}

/** Zoomt die Karte so, dass der gesamte Track sichtbar ist. */
function fitToTrack() {
  if (!state.map) return;
  const b = boundsOf(state.trackPoints);
  if (!b) return;

  // Mobil mit offenem Bottom-Sheet: unten extra Platz lassen, damit die Route
  // nicht hinter dem Sheet verschwindet (sheet-aware Padding).
  const mobile = window.matchMedia("(max-width: 760px)").matches;
  const sheetOpen = mobile && document.querySelector(".sidebar--open");
  const padding = sheetOpen
    ? { top: 70, left: 40, right: 40, bottom: Math.round(window.innerHeight * 0.7) + 70 }
    : 60;

  state.map.fitBounds(b, { padding: padding, duration: 600 });
}

/** Zeigt/verschiebt den Hover-Marker (Punkt auf der Karte beim Profil-Hover). */
function showHoverMarker(point) {
  if (!state.map) return;
  if (!hoverMarker) {
    const el = document.createElement("div");
    el.className = "hover-marker";
    hoverMarker = new maplibregl.Marker({ element: el });
  }
  hoverMarker.setLngLat([point.lon, point.lat]).addTo(state.map);
}

/** Blendet den Hover-Marker wieder aus. */
function hideHoverMarker() {
  if (hoverMarker) hoverMarker.remove();
}
