#!/usr/bin/env python3
# RYD - Statischer Webserver (Python-3-Alternative)
# Basiert auf der eingebauten http.server.
# Eigener Handler: ergaenzt no-store-Header und .gpx-MIME-Typ.
# Serviert das Skriptverzeichnis unter http://localhost:8000
# (Port per Umgebungsvariable PORT ueberschreibbar).
# Notwendig, damit GraphHopper-fetch nicht an file://-CORS scheitert.

import os
import sys
from http.server import HTTPServer, SimpleHTTPRequestHandler

# Verzeichnis = Ordner, in dem dieses Skript liegt.
ROOT = os.path.dirname(os.path.abspath(__file__))

# Port aus der Umgebung lesen, sonst Standard 8000.
PORT = int(os.environ.get("PORT", "8000"))


class RYDHandler(SimpleHTTPRequestHandler):
    """Eigener Handler mit no-store-Header und korrektem .gpx-MIME-Typ."""

    def __init__(self, *args, **kwargs):
        # Das auszuliefernde Verzeichnis fest auf ROOT setzen.
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        # no-store: Aenderungen werden sofort sichtbar (kein Browser-Cache).
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def guess_type(self, path):
        # .gpx korrekt als application/gpx+xml ausliefern,
        # sonst die Standard-Erkennung verwenden.
        if path.lower().endswith(".gpx"):
            return "application/gpx+xml"
        return super().guess_type(path)


# Zusaetzliche MIME-Typen sicherstellen (falls System-Defaults abweichen).
RYDHandler.extensions_map.update({
    ".gpx": "application/gpx+xml",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
})


def main():
    """Server starten und die URL auf der Konsole ausgeben."""
    httpd = HTTPServer(("", PORT), RYDHandler)
    print("RYD Webserver laeuft.")
    print("Verzeichnis: " + ROOT)
    print("URL: http://localhost:" + str(PORT) + "/")
    print("Zum Beenden: Strg+C")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer beendet.")
        httpd.server_close()
        sys.exit(0)


if __name__ == "__main__":
    main()
