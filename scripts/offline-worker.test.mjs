import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { injectManifest } from "./pwa-precache.mjs";

const scope = "https://example.test/maps/";
const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

function cacheStorage() {
  const stores = new Map();
  return {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        match: async url => store.get(url)?.clone(),
        put: async (url, response) => store.set(url, response)
      };
    },
    match: async (url, { cacheName }) => stores.get(cacheName)?.get(url)?.clone(),
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name)
  };
}

function worker(version, caches) {
  const files = new Map([
    ["index.html", "page " + version],
    ["editor-" + version + ".js", "editor " + version]
  ]);
  const entries = [...files].map(([url, text]) => ({
    url, revision: createHash("sha256").update(text).digest("hex").slice(0, 8)
  }));
  const handlers = {};
  let online = true;
  vm.runInNewContext(injectManifest(source, entries), {
    self: { registration: { scope }, addEventListener: (event, fn) => { handlers[event] = fn; } },
    caches, URL, Response, TextEncoder, AbortSignal, crypto: webcrypto,
    console: { warn() {} },
    fetch: async request => {
      if (!online) throw new Error("offline");
      const path = (request.url || request).slice(scope.length);
      return new Response(files.get(path), { status: files.has(path) ? 200 : 404 });
    }
  });
  return {
    files,
    async download() {
      online = true;
      let finished, success;
      handlers.message({
        data: {type: "CACHE_OFFLINE"},
        ports: [{postMessage: result => {success = result.ok;}}],
        waitUntil: promise => {finished = promise;}
      });
      await finished;
      return success;
    },
    async offline(file = "") {
      online = false;
      let response;
      handlers.fetch({
        request: {url: scope + file, method: "GET", mode: file ? "cors" : "navigate", destination: file ? "script" : "document"},
        respondWith: promise => {response = promise;}
      });
      return (await response).text();
    }
  };
}

test("a bad lazy chunk cannot replace the working offline page, and the same update can retry", async () => {
  const storage = cacheStorage();
  const first = worker(1, storage);
  assert.equal(await first.download(), true);
  const second = worker(2, storage);
  second.files.set("editor-2.js", "interrupted");
  assert.equal(await second.download(), false);
  assert.equal(await second.offline(), "page 1");
  assert.equal(await second.offline("editor-1.js"), "editor 1");
  second.files.set("editor-2.js", "editor 2");
  assert.equal(await second.download(), true);
  assert.equal(await second.offline(), "page 2");
  assert.equal(await second.offline("editor-2.js"), "editor 2");
  assert.equal(await second.offline("editor-1.js"), "editor 1");
});
