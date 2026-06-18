#!/usr/bin/env node
// RYD - Abhaengigkeitsfreier statischer Webserver
// Nutzt ausschliesslich eingebaute Node-Module: http, fs, path.
// Serviert das Verzeichnis dieser Datei unter http://localhost:8000
// (Port per Umgebungsvariable PORT ueberschreibbar).
// Notwendig, damit GraphHopper-fetch nicht an file://-CORS scheitert.

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

// Wurzelverzeichnis = Ordner, in dem diese Datei liegt.
const ROOT = __dirname;

// Port aus der Umgebung lesen, sonst Standard 8000.
const PORT = parseInt(process.env.PORT, 10) || 8000;

// Standard-Dokument, wenn ein Verzeichnis angefragt wird.
const INDEX = 'index.html';

// Zuordnung Dateiendung -> Content-Type.
// Wichtig: .gpx als application/gpx+xml, Text-Typen mit charset=utf-8.
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.gpx': 'application/gpx+xml',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

// Liefert den passenden Content-Type fuer eine Datei.
// Faellt auf application/octet-stream zurueck, wenn unbekannt.
function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

// Sendet eine saubere 404-Antwort.
function send404(res) {
  res.writeHead(404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end('<!doctype html><html lang="de"><meta charset="utf-8">' +
    '<title>404 - Nicht gefunden</title>' +
    '<h1>404 - Nicht gefunden</h1>' +
    '<p>Die angeforderte Ressource wurde nicht gefunden.</p></html>');
}

// Erstellt den HTTP-Server.
const server = http.createServer((req, res) => {
  // Nur die URL (ohne Query) verwenden und URL-Dekodierung durchfuehren.
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (err) {
    // Fehlerhafte URL-Kodierung -> 404.
    send404(res);
    return;
  }

  // Bei Verzeichnis-Anfrage das Standard-Dokument anhaengen.
  if (urlPath.endsWith('/')) {
    urlPath += INDEX;
  }

  // Sicheren absoluten Pfad innerhalb von ROOT bilden (Schutz gegen ../).
  const safePath = path.normalize(path.join(ROOT, urlPath));
  if (!safePath.startsWith(ROOT)) {
    // Versuch, aus dem Wurzelverzeichnis auszubrechen -> 404.
    send404(res);
    return;
  }

  // Datei-Status pruefen.
  fs.stat(safePath, (statErr, stats) => {
    if (statErr) {
      // Datei existiert nicht.
      send404(res);
      return;
    }

    // Falls ein Verzeichnis getroffen wurde, das Index-Dokument verwenden.
    let finalPath = safePath;
    if (stats.isDirectory()) {
      finalPath = path.join(safePath, INDEX);
    }

    // Datei lesen und ausliefern.
    fs.readFile(finalPath, (readErr, data) => {
      if (readErr) {
        send404(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentTypeFor(finalPath),
        // no-store: Aenderungen werden sofort sichtbar (kein Browser-Cache).
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });
});

// Server starten und die URL auf der Konsole ausgeben.
server.listen(PORT, () => {
  console.log('RYD Webserver laeuft.');
  console.log('Verzeichnis: ' + ROOT);
  console.log('URL: http://localhost:' + PORT + '/');
  console.log('Zum Beenden: Strg+C');
});
