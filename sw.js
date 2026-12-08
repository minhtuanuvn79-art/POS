const CACHE_NAME = "fnb-pos-app-v11";
const CORE_ASSETS = [
  "./",
  "index.html",
  "style.css",
  "manifest.json",
  "icon-192.png",
  "icon-512.png",
  "utils.js",
  "storage.js",
  "tables.js",
  "pos.js",
  "dashboard.js",
  "invoices.js",
  "menu.js",
  "inventory.js",
  "stockin.js",
  "stocktake.js",
  "categories.js",
  "backup.js",
  "settings.js",
  "p2p.js",
  "app.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Chỉ cache tài nguyên cùng nguồn gốc (tránh ảnh hưởng PeerJS / VietQR)
  if (url.origin !== self.location.origin) return;

  // Network-first để luôn nhận bản cập nhật mới nhất trên GitHub Pages, mất mạng tự lấy từ cache
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match("index.html")))
  );
});
