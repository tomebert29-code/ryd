/*
  elevation.js – Höhenprofil mit Chart.js (M3)
  --------------------------------------------
  Zeichnet ein Liniendiagramm (x = Distanz in km, y = Höhe in m), berechnet
  die Höhenmeter aufwärts/abwärts und markiert beim Überfahren des Diagramms
  den zugehörigen Punkt auf der Karte.
*/

let elevationChart = null; // die einzige Chart.js-Instanz (wird wiederverwendet)

/*
  Glättungs-Schwelle in Metern: Höhenunterschiede kleiner als dieser Wert
  zählen wir nicht als "echtes" Steigen/Fallen. Das filtert GPS-Rauschen,
  das sonst die Höhenmeter stark übertreibt.
*/
const ELE_THRESHOLD_M = 1.0;

/**
 * Summiert Höhenmeter aufwärts (gain) und abwärts (loss).
 * @returns {{gain:number, loss:number}}
 */
function elevationGainLoss(points) {
  let gain = 0;
  let loss = 0;
  let lastEle = null;

  for (const p of points) {
    if (p.ele == null) continue;
    if (lastEle == null) {
      lastEle = p.ele;
      continue;
    }
    const d = p.ele - lastEle;
    if (d > ELE_THRESHOLD_M) {
      gain += d;
      lastEle = p.ele;
    } else if (d < -ELE_THRESHOLD_M) {
      loss += -d;
      lastEle = p.ele;
    }
    // kleine Schwankung: lastEle bleibt unverändert (geglättet)
  }
  return { gain, loss };
}

/** Einmalige Verdrahtung beim App-Start. */
function initElevation() {
  // Verlässt die Maus das Diagramm, blenden wir den Karten-Marker aus.
  const canvas = document.getElementById("eleChart");
  canvas.addEventListener("mouseleave", hideHoverMarker);
}

/**
 * Zeichnet/aktualisiert das Höhenprofil aus state.trackPoints.
 * Ohne Höhendaten wird ein Hinweis gezeigt und das Chart geleert.
 */
function updateElevation() {
  const canvas = document.getElementById("eleChart");
  const hint = document.getElementById("eleHint");
  const statsEl = document.getElementById("eleStats");
  const points = state.trackPoints;

  const hasEle = points.some((p) => p.ele != null);

  // Kein verwertbares Profil -> aufräumen und Hinweis zeigen.
  if (points.length < 2 || !hasEle) {
    if (elevationChart) {
      elevationChart.destroy();
      elevationChart = null;
    }
    canvas.style.display = "none";
    statsEl.textContent = "";
    hint.style.display = "";
    hint.textContent =
      points.length >= 2
        ? "Dieser Track enthält keine Höhendaten."
        : "Höhenprofil erscheint, sobald ein Track mit Höhendaten geladen ist.";
    return;
  }

  hint.style.display = "none";
  canvas.style.display = "";

  // Datenpunkte als {x: km, y: Höhe} – so ist die X-Achse echt distanzbasiert.
  const dist = cumulativeDistances(points);
  const data = points.map((p, i) => ({ x: dist[i] / 1000, y: p.ele }));

  // Höhenmeter-Statistik über dem Diagramm anzeigen.
  const { gain, loss } = elevationGainLoss(points);
  statsEl.textContent = `▲ ${Math.round(gain)} m   ▼ ${Math.round(loss)} m`;

  if (!elevationChart) {
    // Erstes Mal: Chart erstellen.
    elevationChart = new Chart(canvas, {
      type: "line",
      data: {
        datasets: [
          {
            data,
            borderColor: "#5B73FF",
            backgroundColor: "rgba(61,90,254,0.16)",
            fill: true,
            pointRadius: 0,
            borderWidth: 2,
            tension: 0.1
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        parsing: false, // Daten liegen bereits als {x, y} vor
        interaction: { mode: "index", intersect: false },
        scales: {
          x: {
            type: "linear",
            title: { display: true, text: "Distanz (km)", color: "#9A9A9F" },
            ticks: { color: "#9A9A9F", maxTicksLimit: 8 },
            grid: { color: "rgba(255,255,255,0.07)" }
          },
          y: {
            title: { display: true, text: "Höhe (m)", color: "#9A9A9F" },
            ticks: { color: "#9A9A9F" },
            grid: { color: "rgba(255,255,255,0.07)" }
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => `${items[0].parsed.x.toFixed(2)} km`,
              label: (item) => `${Math.round(item.parsed.y)} m`
            }
          }
        },
        // Beim Überfahren den zugehörigen Punkt auf der Karte markieren (M3).
        onHover: (evt, elements) => {
          if (elements && elements.length) {
            const idx = elements[0].index;
            const p = state.trackPoints[idx];
            if (p) showHoverMarker(p);
          }
        }
      }
    });
  } else {
    // Folgeaufrufe: nur die Daten austauschen (schneller, kein Flackern).
    elevationChart.data.datasets[0].data = data;
    elevationChart.update();
  }
}
