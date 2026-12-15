// All code needed for an offline install ships with the app. No network imports at startup.
const entries = self.__WB_MANIFEST || [];
const scope = self.registration.scope;
const index = new URL("index.html", scope).href;
const pointer = new URL(".offline-build", scope).href;
const metaName = `fmg-offline-${scope}`;
const prefix = `fmg-release-${scope}-`;
const runtimeName = `fmg-runtime-${scope}`;
const assets = new Map(entries.map(({url, revision}) => [new URL(url, scope).href, revision]));
let download;

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

async function digest(bytes) {
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2, "0")).join("");
}

const build = digest(new TextEncoder().encode(JSON.stringify(entries))).then(hash => prefix + hash);

async function installed() {
  const meta = await caches.open(metaName);
  const record = await meta.match(pointer);
  return record ? record.json() : {};
}

self.addEventListener("message", event => {
  if (event.data?.type !== "CACHE_OFFLINE") return;
  download ||= cacheOffline().finally(() => { download = undefined; });
  event.waitUntil(download.then(
    () => event.ports[0]?.postMessage({type: "CACHE_OFFLINE", ok: true}),
    error => {
      console.warn("Offline caching failed: ", error);
      event.ports[0]?.postMessage({type: "CACHE_OFFLINE", ok: false});
    }
  ));
});

async function cacheOffline() {
  if (!assets.has(index)) throw new Error("Offline manifest missing");
  const name = await build;
  const target = await caches.open(name);
  const files = assets.entries();
  async function fill() {
    for (const [url, revision] of files) {
      if (await target.match(url)) continue;
      const response = await fetch(url, {cache: "reload", credentials: "same-origin"});
      if (response.status !== 200 || !(await digest(await response.clone().arrayBuffer())).startsWith(revision)) {
        throw new Error(`Incomplete download of ${url}`);
      }
      await target.put(url, response);
    }
  }
  // Finish all in-flight writes before reporting failure. An interrupted download is resumable.
  const results = await Promise.allSettled(Array.from({length: 6}, fill));
  const failure = results.find(result => result.status === "rejected");
  if (failure) throw failure.reason;
  const meta = await caches.open(metaName);
  const {current, previous} = await installed();
  const keep = current === name ? previous : current;
  // A single cache write publishes the new build. Retain the previous one for still-open tabs.
  await meta.put(pointer, new Response(JSON.stringify({current: name, previous: keep})));
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== name && key !== keep) await caches.delete(key);
  }
}

async function offline(url) {
  const {current, previous} = await installed();
  for (const key of [current, previous]) {
    if (!key) continue;
    const hit = await caches.match(url, {cacheName: key});
    if (hit) return hit;
  }
  // Older installs used a separate entry page and Workbox revision keys.
  if (!current) {
    if (url === index) {
      const page = await caches.match(index, {cacheName: metaName});
      if (page) return page;
    }
    for (const name of await caches.keys()) {
      if (!name.startsWith("workbox-precache")) continue;
      const response = await caches.match(url, {cacheName: name, ignoreSearch: true});
      if (response) return response;
    }
  }
}

async function navigate(request) {
  try {
    const response = await fetch(request, {signal: AbortSignal.timeout(15000)});
    if (response.ok) return response;
    return (await offline(index)) || response;
  } catch {
    return (await offline(index)) || Response.error();
  }
}

async function bundled(request, url) {
  const {current} = await installed();
  if (current === await build) {
    const cached = await caches.match(url, {cacheName: current});
    if (cached) return cached;
  }
  try {
    const response = await fetch(request);
    if (response.ok) return response;
    return (await offline(url)) || response;
  } catch {
    return (await offline(url)) || Response.error();
  }
}

// Keep optional styles, fonts and images already used online, separate from the essential app files.
async function runtime(request) {
  const cache = await caches.open(runtimeName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.status === 200 || response.type === "opaque") {
    try {
      await cache.put(request, response.clone());
      const keys = await cache.keys();
      for (const key of keys.slice(0, -100)) await cache.delete(key);
    } catch { /* A storage quota must not prevent online use. */ }
  }
  return response;
}

self.addEventListener("fetch", event => {
  const {request} = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!["http:", "https:"].includes(url.protocol)) return;
  url.search = "";
  if (request.mode === "navigate") {
    if (url.href === scope || url.href === index) event.respondWith(navigate(request));
  } else if (assets.has(url.href) || (url.href.startsWith(scope) && ["script", "style", "image", "font"].includes(request.destination))) {
    event.respondWith(bundled(request, url.href));
  } else if (["font", "style", "image"].includes(request.destination)) {
    event.respondWith(runtime(request));
  }
});
