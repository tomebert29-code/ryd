/*
  geocode.js – Ortssuche (Geocoding) über Nominatim (OpenStreetMap)
  ----------------------------------------------------------------
  Tippe einen Ort oder eine Adresse ein -> die Karte springt dorthin. Nutzt den
  kostenlosen Nominatim-Dienst von OpenStreetMap (kein API-Key, CORS erlaubt).

  Nominatim-Nutzungsregeln: höchstens ~1 Anfrage/Sekunde, keine Massenabfragen.
  Deshalb suchen wir NUR auf Klick bzw. Enter – nicht bei jedem Tastendruck.
  Zur Identifikation genügt für so eine kleine Browser-App der vom Browser
  automatisch gesendete User-Agent/Referer. Wer den Dienst stark oder gehostet
  nutzt, sollte einen echten Kontakt per &email=… mitsenden oder selbst hosten.
*/

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

/**
 * Sucht Orte zu einem Text. Verwirft Treffer mit ungültigen Koordinaten.
 * @returns {Promise<{name:string, lat:number, lon:number, bbox:number[]|null}[]>}
 */
async function geocodeSearch(query) {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    limit: "5",
    addressdetails: "0"
  });

  const resp = await fetch(`${NOMINATIM_URL}?${params.toString()}`);
  if (!resp.ok) throw new Error("HTTP " + resp.status);

  const data = await resp.json();
  return data
    .map((d) => {
      // boundingbox = [südLat, nordLat, westLon, ostLon] (als Strings)
      let bbox = null;
      if (Array.isArray(d.boundingbox) && d.boundingbox.length === 4) {
        const b = d.boundingbox.map(parseFloat);
        if (b.every(Number.isFinite)) bbox = b;
      }
      return {
        name: d.display_name,
        lat: parseFloat(d.lat),
        lon: parseFloat(d.lon),
        bbox
      };
    })
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
}

/** Verdrahtet Suchfeld + Button + Ergebnisliste (einmalig beim Start). */
function initGeocode() {
  const input = document.getElementById("searchInput");
  const button = document.getElementById("searchBtn");

  async function run() {
    const q = input.value.trim();
    if (!q) return;
    document.getElementById("searchResults").innerHTML = "";
    flashStatus(`Suche „${q}“ …`);
    try {
      const results = await geocodeSearch(q);
      if (!results.length) {
        flashStatus("Kein Ort gefunden.", "warn");
        return;
      }
      renderSearchResults(results);
      flashStatus(`${results.length} Treffer – auf einen klicken.`);
    } catch (err) {
      flashStatus("Suche fehlgeschlagen: " + err.message, "warn");
    }
  }

  button.addEventListener("click", run);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run();
  });
}

/**
 * Zeigt die Trefferliste. Jeder Treffer hat zwei echte (tastatur-bedienbare)
 * Buttons: den Namen (fliegt zum Ort) und "+" (übernimmt ihn als Wegpunkt).
 */
function renderSearchResults(results) {
  const list = document.getElementById("searchResults");
  list.innerHTML = "";
  results.forEach((r) => {
    const li = document.createElement("li");
    li.className = "result";

    const nameBtn = document.createElement("button");
    nameBtn.className = "result__name";
    nameBtn.textContent = r.name;
    nameBtn.title = r.name;
    nameBtn.addEventListener("click", () => {
      flyToResult(r);
      list.innerHTML = ""; // Liste nach Auswahl schließen
    });

    const addBtn = document.createElement("button");
    addBtn.className = "result__add";
    addBtn.textContent = "+";
    addBtn.title = "Als Wegpunkt übernehmen";
    addBtn.addEventListener("click", () => {
      addWaypoint({ lat: r.lat, lon: r.lon });
      list.innerHTML = "";
      flashStatus("Wegpunkt hinzugefügt.");
    });

    li.append(nameBtn, addBtn);
    list.appendChild(li);
  });
}

/** Fliegt zur Bounding-Box (oder zum Punkt) eines Suchtreffers. */
function flyToResult(r) {
  if (!state.map) return;
  try {
    if (r.bbox) {
      // bbox = [südLat, nordLat, westLon, ostLon] -> [[westLon,südLat],[ostLon,nordLat]]
      const sw = [r.bbox[2], r.bbox[0]];
      const ne = [r.bbox[3], r.bbox[1]];
      state.map.fitBounds([sw, ne], { padding: 40, maxZoom: 15, duration: 800 });
    } else {
      state.map.flyTo({ center: [r.lon, r.lat], zoom: 13 });
    }
    flashStatus(`Springe zu: ${r.name.split(",")[0]}`);
  } catch (err) {
    flashStatus("Konnte nicht zum Ort springen: " + err.message, "warn");
  }
}

/* ===== Route per Adresse (Von -> Nach) ===== */

/** Geocodet einen Text und gibt den besten Treffer zurück (oder null). */
async function geocodeFirst(query) {
  const results = await geocodeSearch(query);
  return results.length ? results[0] : null;
}

/**
 * Liest die Felder "Von" und "Nach", sucht beide Adressen und berechnet die
 * Route dazwischen (setzt Start + Ziel als Wegpunkte und startet das Routing).
 */
async function routeByAddress() {
  const from = document.getElementById("fromInput").value.trim();
  const to = document.getElementById("toInput").value.trim();
  if (!from || !to) {
    flashStatus("Bitte Start UND Ziel eingeben.", "warn");
    return;
  }

  flashStatus("Adressen werden gesucht …");
  try {
    // Sequentiell (nicht parallel) – schont die Nominatim-Nutzungsregel (~1/s).
    const a = await geocodeFirst(from);
    if (!a) {
      flashStatus(`Start „${from}“ nicht gefunden.`, "warn");
      return;
    }
    const b = await geocodeFirst(to);
    if (!b) {
      flashStatus(`Ziel „${to}“ nicht gefunden.`, "warn");
      return;
    }

    // Start + Ziel als Wegpunkte setzen und Route berechnen.
    state.waypoints = [
      { lat: a.lat, lon: a.lon },
      { lat: b.lat, lon: b.lon }
    ];
    renderWaypointMarkers();
    if (typeof pushWpHistory === "function") pushWpHistory();
    requestRoute(); // zeichnet + zoomt über applyRoutePath()
  } catch (err) {
    flashStatus("Adress-Routing fehlgeschlagen: " + err.message, "warn");
  }
}

/** Verdrahtet das Von/Nach-Adressrouting (einmalig beim Start). */
function initAddressRoute() {
  document.getElementById("routeByAddress").addEventListener("click", routeByAddress);
  // Enter im Zielfeld löst die Berechnung aus.
  document.getElementById("toInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") routeByAddress();
  });
}
