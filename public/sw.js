const BUILD_ID = new URL(self.location.href).searchParams.get("build") ?? "dev";
const CACHE_NAME = `my-fuel-shell-${encodeURIComponent(BUILD_ID)}`;
const APP_SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);

    const index = await cache.match("/index.html");
    if (!index) return;
    const html = await index.text();
    const assets = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+\.(?:js|css))["']/g)]
      .map((match) => match[1]);
    if (assets.length) await cache.addAll(assets);
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith("my-fuel-shell-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && (url.pathname === "/" || url.pathname === "/index.html")) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put("/index.html", response.clone());
        }
        if (response.ok) return response;
        return (await caches.match("/index.html")) ?? response;
      } catch {
        return (await caches.match("/index.html")) ?? (await caches.match("/"));
      }
    })());
    return;
  }

  const isAppAsset = url.pathname.startsWith("/assets/")
    || url.pathname === "/manifest.webmanifest"
    || url.pathname === "/icon.svg";
  if (!isAppAsset) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
        return response;
      }
      return cached ?? response;
    } catch {
      return cached ?? Response.error();
    }
  })());
});
