/* Mesada v2.3.3: atualização automática/forçada de versão.
 * Rodar da raiz: node tests/mesada-update.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log("ok -", name); }

function carregarSW(rel, cacheAtual, prefixo) {
  const handlers = {};
  const estado = {
    added: null, skipWaiting: 0, claimed: 0, deleted: [],
    keys: [prefixo + "v2.3.1", cacheAtual, "outro-app-v1"],
  };
  const cache = { addAll: async reqs => { estado.added = reqs; }, put: async () => {} };
  const sandbox = {
    console, URL, Promise,
    location: { origin: "https://example.test" },
    Request: class { constructor(url, opts) { this.url = url; this.cache = opts && opts.cache; } },
    caches: {
      open: async () => cache,
      keys: async () => estado.keys,
      delete: async k => { estado.deleted.push(k); return true; },
      match: async () => undefined,
    },
    fetch: async () => ({ ok: true, clone() { return this; } }),
  };
  sandbox.self = {
    addEventListener: (nome, fn) => { handlers[nome] = fn; },
    skipWaiting: () => { estado.skipWaiting++; },
    clients: { claim: async () => { estado.claimed++; } },
  };
  vm.createContext(sandbox);
  vm.runInContext(ler(rel), sandbox);
  return { handlers, estado };
}

(async () => {
  for (const [rel, cacheAtual, prefixo] of [
    ["mesada/sw.js", "mesada-lili-v2.3.3", "mesada-lili-"],
    ["mesada/amigo/sw.js", "mesada-amigo-v2.3.3", "mesada-amigo-"],
  ]) {
    await test(rel + ": install popula com reload, cache-busting e skipWaiting", async () => {
      const { handlers, estado } = carregarSW(rel, cacheAtual, prefixo);
      let espera;
      handlers.install({ waitUntil: p => { espera = p; } });
      await espera;
      assert.ok(estado.added.length >= 20, "assets populados");
      assert.ok(estado.added.every(r => r.cache === "reload"), "HTTP cache ignorado");
      assert.ok(estado.added.some(r => r.url === "./js/version.js?v=2.3.3"));
      assert.ok(estado.added.some(r => r.url === "./js/sounds.js?v=2.3.3"));
      assert.ok(estado.added.some(r => r.url === "./index.html?v=2.3.3"));
      assert.strictEqual(estado.skipWaiting, 1, "ativa sem esperar clique");
    });

    await test(rel + ": activate limpa só caches antigos do app e claim", async () => {
      const { handlers, estado } = carregarSW(rel, cacheAtual, prefixo);
      let espera;
      handlers.activate({ waitUntil: p => { espera = p; } });
      await espera;
      assert.deepStrictEqual(estado.deleted, [prefixo + "v2.3.1"]);
      assert.strictEqual(estado.claimed, 1);
    });
  }

  await test("app: updateViaCache none, reg.update e gatilhos de checagem", async () => {
    for (const root of ["mesada", "mesada/amigo"]) {
      const app = ler(root + "/js/app.js");
      assert.ok(app.includes("register('sw.js', { updateViaCache: 'none' })"), root);
      assert.ok(app.includes("registration.update()"), root);
      assert.ok(app.includes("checkForUpdate(true)"), root);
      assert.ok(app.includes("document.visibilityState === 'visible') checkForUpdate(false)"), root);
      assert.ok(app.includes("window.addEventListener('focus'"), root);
      assert.ok(app.includes("window.addEventListener('pageshow'"), root);
      assert.ok(app.includes("15 * 60 * 1000"), root);
    }
  });

  await test("app: waiting/installed aplica sozinho; banner é feedback com som", async () => {
    const app = ler("mesada/js/app.js");
    assert.ok(app.includes("if (reg.waiting) applyUpdate(reg.waiting)"));
    assert.ok(app.includes("if (nw.state === 'installed') applyUpdate(nw)"));
    assert.ok(app.includes("worker.postMessage('skipWaiting')"));
    assert.ok(app.includes("document.querySelector('.update-banner')"));
    assert.ok(app.includes("Sounds.notifyVisible()"));
    const i18n = ler("mesada/js/i18n.js");
    assert.ok(i18n.includes("Nova versão encontrada! Atualizando…"));
    assert.ok(i18n.includes("New version found! Updating…"));
  });

  await test("controllerchange: só com controller prévio, uma vez, anti-loop", async () => {
    const app = ler("mesada/js/app.js");
    assert.ok(app.includes("const hadController = !!navigator.serviceWorker.controller"));
    assert.ok(app.includes("if (!hadController || reloaded) return"));
    assert.ok(app.includes("mesada-sw-reloaded-at"));
    assert.ok(app.includes("Date.now() - last < 60000"));
    assert.strictEqual((app.match(/location\.reload\(\)/g) || []).length, 1);
  });

  await test("nada limpa storage/dados do usuário", async () => {
    for (const rel of ["mesada/js/app.js", "mesada/sw.js", "mesada/amigo/js/app.js", "mesada/amigo/sw.js"]) {
      const s = ler(rel);
      assert.ok(!s.includes("localStorage.clear"), rel);
      assert.ok(!s.includes("indexedDB.deleteDatabase"), rel);
      assert.ok(!s.includes("sessionStorage.clear"), rel);
    }
  });

  await test("versão/cache/index/amigo sincronizados v2.3.3", async () => {
    for (const root of ["mesada", "mesada/amigo"]) {
      assert.ok(ler(root + "/js/version.js").includes("APP_VERSION = '2.3.3'"), root);
      assert.ok(ler(root + "/js/version.js").includes("version: '2.3.3'"), root);
      assert.ok(ler(root + "/CHANGELOG.md").includes("## v2.3.3"), root);
      assert.ok(ler(root + "/README.md").includes("v2.3.3"), root);
      const index = ler(root + "/index.html");
      for (const asset of ["css/app.css", "js/version.js", "js/sounds.js", "js/app.js", "manifest.webmanifest"])
        assert.ok(index.includes(asset + "?v=2.3.3"), root + " " + asset);
      assert.ok(!/src="js\/[^"]+\.js"/.test(index), root + " sem script sem cache-busting");
    }
    assert.ok(ler("mesada/sw.js").includes("mesada-lili-v2.3.3"));
    assert.ok(ler("mesada/amigo/sw.js").includes("mesada-amigo-v2.3.3"));
    for (const f of ["index.html", "js/app.js", "js/i18n.js", "js/sounds.js", "js/version.js", "CHANGELOG.md", "README.md"])
      assert.strictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " igual nos dois");
    for (const f of ["js/store.js", "js/sync.js", "sw.js"])
      assert.notStrictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " segue diferente");
  });

  console.log("\n" + passed + " testes ok");
})().catch(e => { console.error(e); process.exit(1); });
