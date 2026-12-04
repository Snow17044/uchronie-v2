// Garde le jeu en mémoire pour qu'il marche aussi sans Internet une fois installé.
const VERSION = "uchronie-v2-10";
const FICHIERS = [
  "./", "index.html", "style.css", "manifest.webmanifest",
  "js/ui.js", "js/jeu.js", "js/carte.js", "js/donnees.js", "js/conteur.js", "js/ia.js", "js/organisations.js", "js/patron.js", "js/installer.js",
  "images/ecran-titre.png", "images/icone-192.png", "images/icone-512.png",
];
const EXTERNES = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Carte, bibliothèques et polices : elles ne changent jamais, on les garde.
  if (EXTERNES.includes(url.hostname)) {
    e.respondWith(
      caches.match(req).then((deja) => deja || fetch(req).then((rep) => {
        if (rep.ok || rep.type === "opaque") { const copie = rep.clone(); caches.open(VERSION).then((c) => c.put(req, copie)); }
        return rep;
      }))
    );
    return;
  }

  // Fichiers du jeu : la version en ligne d'abord (pour les mises à jour), la copie sinon.
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req).then((rep) => {
        if (rep.ok) { const copie = rep.clone(); caches.open(VERSION).then((c) => c.put(req, copie)); }
        return rep;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
  }
});
