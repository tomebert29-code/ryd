/*
  stats.js – Streckenübersicht-Card, Fahrzeit aus Wunsch-Tempo, max. Steigung
  ---------------------------------------------------------------------------
  Die Fahrzeit wird aus der Strecke und dem vom Nutzer gewählten
  Durchschnittstempo berechnet (Fahrzeit = Strecke ÷ Tempo). Das Tempo lässt
  sich per Regler (15–45 km/h, gemütlich → profi) ODER per Zahlenfeld setzen –
  beide sind synchron. So gilt der Schnitt für ALLE Routen (geroutet, GPX,
  gespeichert) und reagiert live.
*/

const SPEED_MIN = 15;
const SPEED_MAX = 45;
const SPEED_DEFAULT = 18;

/* Fenster (Meter) zur Glättung der max. Steigung gegen GPS-Rauschen. */
const GRADIENT_WINDOW_M = 50;

/** Aktuelles Wunsch-Tempo (km/h), aus dem Regler gelesen und auf 15–45 begrenzt. */
function getAvgSpeed() {
  const r = document.getElementById("paceRange");
  let v = r ? parseInt(r.value, 10) : SPEED_DEFAULT;
  if (!Number.isFinite(v)) v = SPEED_DEFAULT;
  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, v));
}

/** Qualitative Bezeichnung zum Tempo (gemütlich … profi). */
function speedTier(v) {
  if (v <= 18) return "gemütlich";
  if (v <= 24) return "entspannt";
  if (v <= 30) return "sportlich";
  if (v <= 37) return "schnell";
  return "profi";
}

/** Fahrzeit in Sekunden = Strecke ÷ Durchschnittstempo. */
function estimateDuration(distM, avgSpeedKmh) {
  if (!avgSpeedKmh || avgSpeedKmh <= 0) return 0;
  return (distM / 1000 / avgSpeedKmh) * 3600;
}

/** Formatiert Sekunden als "m min" bzw. "h:mm h" (oder "—" wenn unbekannt). */
function formatDuration(sec) {
  if (sec == null || !isFinite(sec) || sec <= 0) return "—";
  const totalMin = Math.round(sec / 60);
  if (totalMin < 60) return totalMin + " min";
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h + ":" + String(m).padStart(2, "0") + " h";
}

/** Deutsche Zahl mit Komma als Dezimaltrenner. */
function deNum(value, digits) {
  return value.toFixed(digits).replace(".", ",");
}

/**
 * Maximale Steigung in Prozent, geglättet über ~GRADIENT_WINDOW_M.
 * Liefert 0, wenn keine Höhendaten vorhanden sind.
 */
function maxGradient(points) {
  const hasEle = points.some((p) => p.ele != null);
  if (points.length < 2 || !hasEle) return 0;

  const dist = cumulativeDistances(points);
  let maxG = 0;
  let j = 0;

  for (let i = 1; i < points.length; i++) {
    while (j + 1 < i && dist[i] - dist[j + 1] >= GRADIENT_WINDOW_M) j++;
    const dd = dist[i] - dist[j];
    if (dd > 5 && points[i].ele != null && points[j].ele != null) {
      const g = ((points[i].ele - points[j].ele) / dd) * 100;
      if (g > maxG) maxG = g;
    }
  }
  return maxG;
}

/** Grobe Schwierigkeitseinstufung aus Distanz (km) + Anstieg (m). */
function difficulty(km, ascentM) {
  const score = km + ascentM / 100; // 100 Hm ~ 1 km Aufwand
  if (score < 30) return { key: "easy", label: "leicht" };
  if (score < 70) return { key: "med", label: "mittel" };
  return { key: "hard", label: "schwer" };
}

/** Verdrahtet Tempo-Regler + Zahlenfeld (synchron, einmalig beim Start). */
function initPace() {
  const range = document.getElementById("paceRange");
  const num = document.getElementById("paceNum");

  let saved = parseInt(localStorage.getItem("ryd_speed"), 10);
  if (!Number.isFinite(saved)) saved = SPEED_DEFAULT;
  saved = Math.min(SPEED_MAX, Math.max(SPEED_MIN, saved));
  range.value = saved;
  num.value = saved;
  updatePaceLabel();

  function commit(v) {
    localStorage.setItem("ryd_speed", String(v));
    updatePaceLabel();
    updatePaceFields(); // nur Fahrzeit/Tempo neu, keine Routen-Neuberechnung
  }

  // Regler bewegt -> Zahlenfeld nachziehen.
  range.addEventListener("input", () => {
    const v = parseInt(range.value, 10);
    num.value = v;
    commit(v);
  });

  // Tippen im Zahlenfeld: nur bei gültigem Wert (15–45) übernehmen,
  // damit man frei tippen kann, ohne dass mitten im Tippen umgeschrieben wird.
  num.addEventListener("input", () => {
    const v = parseInt(num.value, 10);
    if (Number.isFinite(v) && v >= SPEED_MIN && v <= SPEED_MAX) {
      range.value = v;
      commit(v);
    }
  });

  // Verlassen/Enter: endgültig auf 15–45 begrenzen und angleichen.
  num.addEventListener("change", () => {
    let v = parseInt(num.value, 10);
    if (!Number.isFinite(v)) v = SPEED_DEFAULT;
    v = Math.min(SPEED_MAX, Math.max(SPEED_MIN, v));
    num.value = v;
    range.value = v;
    commit(v);
  });
}

/** Aktualisiert das Tempo-Label (z.B. "24 km/h · entspannt"). */
function updatePaceLabel() {
  const el = document.getElementById("paceLabel");
  if (!el) return;
  const v = getAvgSpeed();
  el.textContent = `${v} km/h · ${speedTier(v)}`;
}

/**
 * Aktualisiert NUR die tempo-abhängigen Card-Felder (Fahrzeit, Ø-Tempo).
 * Schlank genug, um bei jedem Regler-/Tipp-Tick aufgerufen zu werden.
 */
function updatePaceFields() {
  const points = state.trackPoints;
  if (points.length < 2) return;
  const distM = totalDistance(points);
  const v = getAvgSpeed();
  document.getElementById("cardTime").textContent = formatDuration(estimateDuration(distM, v));
  document.getElementById("cardSpeed").textContent = v + " km/h";
}

/** Zeichnet den gestapelten Untergrund-Balken in der Card. */
function renderSurfaceBar(rows) {
  const bar = document.getElementById("cardSurfaceBar");
  if (!bar) return;
  bar.innerHTML = "";
  if (!rows || !rows.length) {
    bar.style.display = "none";
    return;
  }
  bar.style.display = "";
  rows.forEach((r) => {
    const seg = document.createElement("span");
    seg.className = "surfbar__seg";
    seg.style.width = r.percent + "%";
    seg.style.background = r.color;
    seg.title = `${r.label}: ${deNum(r.km, 1)} km · ${Math.round(r.percent)} %`;
    bar.appendChild(seg);
  });
}

/**
 * Aktualisiert die Streckenübersicht-Card (Teil von refreshAll).
 * @param {Array} [surfaceRows] – vorab berechnete Oberflächen-Statistik
 */
function updateRouteCard(surfaceRows) {
  const card = document.getElementById("routeCard");
  if (!card) return;

  const points = state.trackPoints;
  if (points.length < 2) {
    card.style.display = "none";
    return;
  }
  card.style.display = "";

  const rows =
    surfaceRows ||
    (state.surfaceSegments && state.surfaceSegments.length
      ? surfaceStats(points, state.surfaceSegments)
      : []);

  const distM = totalDistance(points);
  const hasEle = points.some((p) => p.ele != null);
  const { gain, loss } = elevationGainLoss(points);

  const avg = getAvgSpeed();
  const durSec = estimateDuration(distM, avg);
  const grad = maxGradient(points);
  const diff = difficulty(distM / 1000, hasEle ? gain : 0);

  document.getElementById("cardDistance").textContent = deNum(distM / 1000, 1) + " km";
  document.getElementById("cardTime").textContent = formatDuration(durSec);
  document.getElementById("cardElevation").textContent = hasEle
    ? `▲ ${Math.round(gain)}  ▼ ${Math.round(loss)} m`
    : "—";
  document.getElementById("cardSpeed").textContent = avg + " km/h";
  document.getElementById("cardGradient").textContent = grad > 0 ? deNum(grad, 1) + " %" : "—";

  const badge = document.getElementById("cardDifficulty");
  badge.textContent = diff.label;
  badge.className = "badge badge--" + diff.key;

  renderSurfaceBar(rows);
}
