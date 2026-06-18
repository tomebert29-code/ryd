/*
  state.js – Zentraler App-State
  ------------------------------
  Eine einzige Stelle, an der der gesamte Zustand der App liegt.
  Statt Daten kreuz und quer zwischen Funktionen herumzureichen, schreiben und
  lesen alle Module dieses eine Objekt. Das hält die App übersichtlich und
  macht später das Debuggen einfach (man kann im Browser einfach `state`
  in die Konsole tippen und sieht alles).

  Hinweis zu C#: Das ist hier kein Singleton-Pattern mit Klasse – `state` ist
  einfach ein globales Objekt (vergleichbar mit einer statischen Klasse mit
  öffentlichen Feldern). Reicht für diese App völlig.
*/

const state = {
  /** Die MapLibre-Karteninstanz (wird in M1 in map.js gesetzt). */
  map: null,

  /** true, sobald die Karte ihr "load"-Event hatte (Quellen/Layer bereit). */
  mapReady: false,

  /**
   * Aktuelle Route als Liste von Trackpunkten – das HERZ der App.
   * Sowohl GPX-Upload (M2) als auch GraphHopper-Routing (M5) füllen genau
   * dieses Array. Dadurch funktionieren Höhenprofil (M3), GPX-Export (M4) und
   * Surface-Analyse (M6) einheitlich, egal woher der Track kommt.
   * Jeder Punkt: { lat: Number, lon: Number, ele: Number|null }
   */
  trackPoints: [],

  /**
   * Surface-Segmente aus GraphHopper (M6).
   * Jedes Segment: [startIdx, endIdx, value] – Indizes in trackPoints.
   */
  surfaceSegments: [],

  /** Aktiver Oberflächen-Filter (Kategorie-Key) oder null = kein Filter. */
  activeSurfaceFilter: null,

  /**
   * Wegpunkte fürs Routing (Start/Zwischen/Ziel), M5.
   * Jeder Punkt: { lat, lon }
   */
  waypoints: []
};
