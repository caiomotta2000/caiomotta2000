/* Conceitos de UI na Mesada da Lili v2.3.1 (30/12/2026): NumberFlow,
 * transição direcional + indicador deslizante, liquid glass, press
 * elástico, text-swap, donut dos potes, celebração. Só apresentação —
 * regra de negócio e store.js intocados; amigo/ replica respeitando as
 * 3 diferenças (store.js, sync.js, sw.js).
 * Rodar da raiz: node tests/mesada-ui.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

function carregarUI(reduce) {
  const sandbox = {
    console, setTimeout, Intl,
    requestAnimationFrame: fn => fn(),
    document: { documentElement: {}, getElementById: () => null, createElement: () => ({}) },
    matchMedia: () => ({ matches: !!reduce }),
    navigator: {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler("mesada/js/i18n.js"), sandbox);
  vm.runInContext(ler("mesada/js/ui.js"), sandbox);
  return sandbox;
}
function fakeEl(count, from) {
  return {
    dataset: { count: String(count), from: String(from) },
    attrs: {}, innerHTML: "", textContent: "",
    setAttribute(k, v) { this.attrs[k] = v; },
    querySelectorAll() {
      // extrai as colunas geradas no innerHTML para conferir o destino
      const cols = [];
      const re = /data-to="(\d)"/g; let m;
      while ((m = re.exec(this.innerHTML))) cols.push({ dataset: { to: m[1] }, style: {} });
      return cols;
    },
  };
}

test("NumberFlow: dígitos rolando do valor anterior ao novo, aria-label final", () => {
  const g = carregarUI(false);
  const el = fakeEl(123456, 100000);
  g.UI.animateCounts({ querySelectorAll: () => [el] });
  assert.ok(el.innerHTML.includes('class="nf"'), "reels gerados");
  assert.ok(el.innerHTML.includes('aria-hidden="true"'), "reels decorativos");
  const destinos = [...el.innerHTML.matchAll(/data-to="(\d)"/g)].map(m => m[1]).join("");
  assert.strictEqual(destinos, "123456", "dígitos finais = valor alvo");
  assert.strictEqual(el.attrs["aria-label"], g.i18n.money(123456));
});

test("NumberFlow: reduced-motion e valor igual mostram direto", () => {
  const g = carregarUI(true);
  const el = fakeEl(5000, 0);
  g.UI.animateCounts({ querySelectorAll: () => [el] });
  assert.strictEqual(el.textContent, g.i18n.money(5000));
  assert.strictEqual(el.innerHTML, "");
  const g2 = carregarUI(false);
  const el2 = fakeEl(5000, 5000);
  g2.UI.animateCounts({ querySelectorAll: () => [el2] });
  assert.strictEqual(el2.textContent, g2.i18n.money(5000));
});

test("text-swap troca o rótulo com classe de animação", () => {
  const g = carregarUI(false);
  const classes = new Set();
  const el = { textContent: "Fiz!", offsetWidth: 10,
    classList: { add: c => classes.add(c), remove: c => classes.delete(c) } };
  g.UI.swapText(el, "⏳");
  assert.strictEqual(el.textContent, "⏳");
  assert.ok(classes.has("swap-in"));
});

test("transição direcional e indicador deslizante na tabbar", () => {
  const app = ler("mesada/js/app.js"), css = ler("mesada/css/app.css");
  assert.ok(app.includes("TAB_ORDER") && app.includes("ui.navDir"));
  assert.ok(app.includes('class="tab-thumb"') && app.includes("--tab-i:"));
  assert.ok(css.includes(".tab-thumb") && css.includes("translateX(calc(var(--tab-i) * 100%))"));
  assert.ok(css.includes('@keyframes screenFwd') && css.includes('@keyframes screenBack'));
});

test("liquid glass com fallback sólido e contraste", () => {
  const css = ler("mesada/css/app.css");
  assert.ok(css.includes("backdrop-filter: blur(18px) saturate(1.6)"));
  assert.ok(css.includes("@supports not ((backdrop-filter: blur(1px))"));
  assert.ok(css.includes(".tabbar, .seg-tabs { background: #fff; }"), "fallback sólido");
});

test("donut dos potes com legenda e total, sem tocar nos dados", () => {
  const app = ler("mesada/js/app.js");
  assert.ok(app.includes("function potsDonutCard"));
  assert.ok(app.includes("conic-gradient("));
  assert.ok(app.includes("${potsDonutCard(c)}"));
  const i18n = ler("mesada/js/i18n.js");
  assert.ok(i18n.includes("potsDonutTitle: 'Onde meu dinheiro está'"));
  assert.ok(i18n.includes("potsDonutTitle: 'Where my money is'"));
});

test("press elástico, celebração e reduced-motion global", () => {
  const css = ler("mesada/css/app.css");
  assert.ok(css.includes("--spring: cubic-bezier(.34, 1.56, .64, 1)"));
  assert.ok(css.includes(".btn:active:not(:disabled) { transform: translateY(3px) scale(.965); }"));
  assert.ok(css.includes("@keyframes celebBob") && css.includes("@keyframes medalPop"));
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"));
});

test("versão 2.3.1 sincronizada: APP_VERSION, changelog, CACHE_NAME x2", () => {
  assert.ok(ler("mesada/js/version.js").includes("APP_VERSION = '2.3.1'"));
  assert.ok(ler("mesada/js/version.js").includes("version: '2.3.1'"));
  assert.ok(ler("mesada/CHANGELOG.md").includes("## v2.3.1"));
  assert.ok(ler("mesada/sw.js").includes("mesada-lili-v2.3.1"));
  assert.ok(ler("mesada/amigo/sw.js").includes("mesada-amigo-v2.3.1"));
});

test("amigo/ replica a UI e mantém só as 3 diferenças", () => {
  for (const f of ["js/ui.js", "js/app.js", "js/sounds.js", "index.html", "js/i18n.js", "js/version.js", "js/logic.js", "css/app.css", "CHANGELOG.md", "README.md"])
    assert.strictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " igual nos dois");
  for (const f of ["js/store.js", "js/sync.js", "sw.js"])
    assert.notStrictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " segue diferente");
});

test("regra de negócio intocada: store.js sem NumberFlow/UI nova", () => {
  const store = ler("mesada/js/store.js");
  assert.ok(!store.includes("nf-col") && !store.includes("potsDonut"));
  const app = ler("mesada/js/app.js");
  assert.ok(app.includes("L.WISH_WAIT_DAYS"), "espera de 7 dias preservada");
});

console.log(`\n${passed} testes ok`);
