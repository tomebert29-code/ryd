/*
  sw.js – Service Worker für die RYD-PWA
  --------------------------------------
  Macht die App installierbar und startet schneller/offline-tolerant: die
  eigenen Dateien (App-Shell) werden gecacht. Karten-Kacheln, Routing- und
  Geocoding-Anfragen (fremde Hosts) laufen immer übers Netz.

  Hinweis: Service Worker funktionieren nur über http(s) (localhost oder
  Deployment), NICHT über file://. Beim Doppelklick-Start ist das ok – dann
  läuft die App einfach ohne Service Worker.
*/

const CACHE = "ryd-v2";

/* App-Shell, die beim Installieren in den Cache wandert. */
const SHELL = [
  "./",
  "./index.html",
  "./css/style.css",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-180.png",
  "./icons/maskable-512.png",
  "./js/state.js",
  "./js/geo.js",
  "./js/gpx.js",
  "./js/surface.js",
  "./js/stats.js",
  "./js/elevation.js",
  "./js/mock.js",
  "./js/brouter.js",
  "./js/routing.js",
  "./js/geocode.js",
  "./js/storage.js",
  "./js/rides.js",
  "./js/map.js",
  "./js/navigation.js",
  "./js/mobile.js",
  "./js/app.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  // Alte Cache-Versionen aufräumen.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Fremde Hosts (Karten, BRouter, GraphHopper, Nominatim, CDN) immer übers Netz.
  if (url.origin !== self.location.origin) return;

  // Eigene Dateien: NETWORK-FIRST – immer die frische Version laden (Updates
  // erscheinen sofort). Der Cache ist nur der Offline-Fallback.
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
  );
});
