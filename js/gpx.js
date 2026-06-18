/*
  gpx.js – GPX lesen & schreiben (ohne externe Bibliothek)
  --------------------------------------------------------
  GPX ist einfach XML. Zum Lesen nutzen wir den im Browser eingebauten
  DOMParser, zum Schreiben bauen wir den XML-String selbst zusammen.
*/

/**
 * Parst einen GPX-XML-String zu einer Trackpunkt-Liste.
 * Bevorzugt <trkpt> (Track), fällt auf <rtept> (Route) zurück.
 * @param {string} xmlString – Inhalt der .gpx-Datei
 * @returns {{lat:number, lon:number, ele:number|null}[]}
 */
function parseGpx(xmlString) {
  const doc = new DOMParser().parseFromString(xmlString, "application/xml");

  // DOMParser wirft keine Exception, sondern baut bei Fehlern ein
  // <parsererror>-Element. Das prüfen wir explizit.
  if (doc.querySelector("parsererror")) {
    throw new Error("Die Datei ist kein gültiges XML/GPX.");
  }

  // Erst Trackpunkte versuchen, sonst Routenpunkte.
  let nodes = doc.getElementsByTagName("trkpt");
  if (nodes.length === 0) nodes = doc.getElementsByTagName("rtept");

  const points = [];
  for (const node of nodes) {
    const lat = parseFloat(node.getAttribute("lat"));
    const lon = parseFloat(node.getAttribute("lon"));
    if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

    // <ele> ist optional – nicht jeder Track hat Höhendaten.
    const eleNode = node.getElementsByTagName("ele")[0];
    const eleVal = eleNode ? parseFloat(eleNode.textContent) : NaN;

    points.push({ lat, lon, ele: Number.isNaN(eleVal) ? null : eleVal });
  }
  return points;
}

/**
 * Baut aus Trackpunkten einen gültigen GPX-1.1-XML-String.
 * @param {{lat:number, lon:number, ele:number|null}[]} points
 * @param {string} trackName – Name, der in die Datei geschrieben wird
 * @returns {string} GPX-XML
 */
function buildGpx(points, trackName) {
  const name = trackName || "RYD Route";

  // Sonderzeichen in Texten XML-sicher machen.
  const esc = (s) =>
    String(s).replace(/[<>&'"]/g, (c) => ({
      "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;"
    }[c]));

  const trkpts = points
    .map((p) => {
      const ele = p.ele != null ? `<ele>${p.ele}</ele>` : "";
      return `      <trkpt lat="${p.lat}" lon="${p.lon}">${ele}</trkpt>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RYD" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${esc(name)}</name>
  </metadata>
  <trk>
    <name>${esc(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

/**
 * Löst im Browser einen Datei-Download aus, indem ein unsichtbarer
 * Download-Link erzeugt und programmatisch geklickt wird.
 */
function downloadFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url); // Speicher wieder freigeben
}
