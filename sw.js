/* ==========================================================================
   日算集｜輕量級離線快取 Service Worker（Network-First 策略）
   - 有網路時優先抓最新版並自動更新本機快取
   - 無網路（如搭高鐵進隧道、地下室）自動回傳本機快取，所有試算照常秒算
   - 外部 API（如 Web3Forms 回饋表單）絕不快取
   ========================================================================== */
var CACHE_NAME = "risuanji-offline-v1.5.2";

var PRECACHE_URLS = [
  "/",
  "/invoice",
  "/electricity",
  "/car-tax",
  "/postage",
  "/ticket-date",
  "/rail-fare",
  "/stock-fee",
  "/ping-area",
  "/ac-btu",
  "/water-bill",
  "/etc-toll",
  "/roc-year",
  "/workdays",
  "/tw-weight",
  "/bmi-tdee",
  "/dca-compound",
  "/about",
  "/privacy",
  "/contact",
  "/css/style.css",
  "/js/layout.js",
  "/js/tools.js",
  "/js/tools-extra.js",
  "/favicon.svg",
  "/manifest.json",
  "/images/logo-d-nova.svg",
  "/images/ecpay-qr.png",
  "/images/icon-192.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE_URLS).catch(function () {});
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) { return k !== CACHE_NAME; })
          .map(function (k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      })
      .catch(function () {
        return caches.match(req).then(function (cached) {
          if (cached) return cached;
          if (req.mode === "navigate") {
            return caches.match("/");
          }
          return new Response("目前處於離線狀態，請連線後再試。", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
        });
      })
  );
});
