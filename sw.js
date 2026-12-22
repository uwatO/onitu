const CACHE_NAME = "onitu-mu-offline-v4";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./bku.html",
  "./lhp.html",
  "./rill.html",
  "./spd.html",
  "./manifest.json",
  "./onitu-kumbang.webp",
  "./Lambang_Kabupaten_Kolaka_Timur.png",
  "./INDONESIA.png"
];

const EXTERNAL_ASSETS = [
  "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
  "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
  "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/caladea/Caladea-Regular.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/caladea/Caladea-Bold.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/caladea/Caladea-Italic.ttf",
  "https://raw.githubusercontent.com/google/fonts/main/ofl/caladea/Caladea-BoldItalic.ttf",
  "https://uwato.github.io/onitu/onitu-kumbang.webp",
  "https://uwato.github.io/onitu/Lambang_Kabupaten_Kolaka_Timur.png",
  "https://uwato.github.io/onitu/INDONESIA.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Cache aset lokal utama
      await Promise.allSettled(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      );
      // Cache aset eksternal (CDN library PDF, font Caladea/Cambria, logo)
      await Promise.allSettled(
        EXTERNAL_ASSETS.map(async (url) => {
          try {
            const resp = await fetch(url, { mode: "cors" });
            if (resp && resp.ok) {
              await cache.put(url, resp);
            }
          } catch (_) {
            // Coba mode no-cors sebagai cadangan untuk gambar/font lintas domain
            try {
              const opaqueResp = await fetch(url, { mode: "no-cors" });
              if (opaqueResp) await cache.put(url, opaqueResp);
            } catch (__) {}
          }
        })
      );
      self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Jangan cache API request langsung ke Supabase agar data database tidak basi
  if (url.hostname.endsWith("supabase.co")) {
    return;
  }

  // Untuk navigasi halaman (index.html, bku.html, lhp.html, rill.html, spd.html): Network-First dengan fallback ke cache offline
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const networkResp = await fetch(req);
          if (networkResp && networkResp.ok) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(req, networkResp.clone());
          }
          return networkResp;
        } catch (_) {
          const cachedPage =
            (await caches.match(req, { ignoreSearch: true })) ||
            (await caches.match("./index.html")) ||
            (await caches.match("./"));
          return cachedPage || Response.error();
        }
      })()
    );
    return;
  }

  // Untuk aset statis (JS library, font TTF/WOFF2, gambar, CSS): Cache-First + update di latar belakang
  event.respondWith(
    (async () => {
      const cached = await caches.match(req, { ignoreSearch: false });
      if (cached) {
        // Segarkan cache di latar belakang bila online
        fetch(req)
          .then(async (freshResp) => {
            if (freshResp && (freshResp.ok || freshResp.type === "opaque")) {
              const cache = await caches.open(CACHE_NAME);
              cache.put(req, freshResp);
            }
          })
          .catch(() => {});
        return cached;
      }

      try {
        const networkResp = await fetch(req);
        if (networkResp && (networkResp.ok || networkResp.type === "opaque")) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, networkResp.clone());
        }
        return networkResp;
      } catch (_) {
        const fallback = await caches.match(req, { ignoreSearch: true });
        return fallback || Response.error();
      }
    })()
  );
});
