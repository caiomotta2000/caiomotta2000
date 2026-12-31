/* Mesada v2.3.3: Mercadinho — 3 estrelas alcançáveis em todo cenário × dificuldade.
 * Bug: inflação fácil tinha sobra máxima 50 < limiar 80 (arredondamento sempre para cima).
 * Rodar da raiz: node tests/mesada-market.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

function carregarMarket(rel) {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler(rel), sandbox);
  return sandbox.Market;
}
const Market = carregarMarket("mesada/js/market.js");

function combos(round) {
  if (round.kind === "choice") return round.choices.map((c, i) => [i]);
  const out = [];
  (function rec(i, picks) {
    if (i === round.items.length) { out.push([...picks]); return; }
    round.items[i].options.forEach((o, j) => { picks[i] = j; rec(i + 1, picks); });
  })(0, []);
  return out;
}
function avaliarTudo(round) {
  return combos(round).map(picks => ({ picks, ...Market.evaluate(round, picks) }));
}

test("inflação fácil: ótimo tira 3 estrelas (sobra 100 >= limiar 80)", () => {
  const r = Market.resolve("inflation", "easy");
  assert.strictEqual(JSON.stringify(r.items.map(i => i.options.map(o => o.price))), "[[350,250],[450,700]]");
  const ev = Market.evaluate(r, [1, 0]); // água + pão de queijo: mais econômicos
  assert.strictEqual(ev.total, 700);
  assert.strictEqual(ev.leftover, 100);
  assert.strictEqual(ev.threeStarLeftover, 80);
  assert.strictEqual(ev.stars, 3);
});

test("inflação fácil: 3 estrelas não é trivial (1 de 4 combinações)", () => {
  const todos = avaliarTudo(Market.resolve("inflation", "easy"));
  assert.strictEqual(todos.filter(e => e.stars === 3).length, 1);
  assert.strictEqual(todos.filter(e => e.within).length, 2);
  const ruim = Market.evaluate(Market.resolve("inflation", "easy"), [0, 1]);
  assert.strictEqual(ruim.stars, 0, "estourar orçamento continua sem estrela");
  const mediano = Market.evaluate(Market.resolve("inflation", "easy"), [0, 0]);
  assert.strictEqual(mediano.leftover, 0);
  assert.strictEqual(mediano.stars, 2, "cabendo sem sobra continua 2 estrelas");
});

test("matriz cenário × dificuldade: máximo alcançável >= limiar de 3", () => {
  for (const sc of Market.SCENARIOS) {
    for (const lv of ["easy", "normal"]) {
      const r = Market.resolve(sc.id, lv);
      const todos = avaliarTudo(r);
      const melhor = todos.reduce((a, b) => (b.stars > a.stars || (b.stars === a.stars && b.leftover > a.leftover) ? b : a));
      assert.strictEqual(melhor.stars, 3, sc.id + "/" + lv + " alcança 3 estrelas");
      if (r.kind !== "choice") {
        const maxLeftover = Math.max(...todos.filter(e => e.within).map(e => e.leftover));
        assert.ok(maxLeftover >= Market.threeStarLeftover(r),
          sc.id + "/" + lv + " sobra máxima " + maxLeftover + " >= limiar " + Market.threeStarLeftover(r));
        assert.ok(todos.some(e => e.stars < 3), sc.id + "/" + lv + " nem tudo tira 3");
      }
    }
  }
});

test("limiares monotônicos: normal >= fácil e limiar = 10% do orçamento", () => {
  for (const sc of Market.SCENARIOS) {
    const e = Market.resolve(sc.id, "easy");
    const n = Market.resolve(sc.id, "normal");
    assert.ok(Market.threeStarLeftover(n) >= Market.threeStarLeftover(e), sc.id);
    if (sc.kind !== "choice") {
      assert.strictEqual(Market.threeStarLeftover(e), Math.round(e.budget * 0.1), sc.id + " easy");
      assert.strictEqual(Market.threeStarLeftover(n), Math.round(n.budget * 0.1), sc.id + " normal");
    }
  }
});

test("desempenho ruim continua abaixo em todo cenário de compra", () => {
  for (const sc of Market.SCENARIOS.filter(s => s.kind !== "choice")) {
    for (const lv of ["easy", "normal"]) {
      const r = Market.resolve(sc.id, lv);
      const pior = r.items.map(it => it.options.indexOf(it.options.reduce((a, b) => (b.price > a.price ? b : a))));
      assert.ok(Market.evaluate(r, pior).stars < 3, sc.id + "/" + lv);
      assert.strictEqual(Market.evaluate(r, []).stars, 0, sc.id + "/" + lv + " incompleto");
    }
  }
});

test("amigo replica market.js e versão 2.3.3 sincronizada", () => {
  assert.strictEqual(ler("mesada/js/market.js"), ler("mesada/amigo/js/market.js"));
  const MarketAmigo = carregarMarket("mesada/amigo/js/market.js");
  assert.strictEqual(MarketAmigo.evaluate(MarketAmigo.resolve("inflation", "easy"), [1, 0]).stars, 3);
  for (const root of ["mesada", "mesada/amigo"]) {
    assert.ok(ler(root + "/js/version.js").includes("APP_VERSION = '2.3.3'"), root);
    assert.ok(ler(root + "/js/version.js").includes("version: '2.3.3'"), root);
    assert.ok(ler(root + "/CHANGELOG.md").includes("## v2.3.3"), root);
    assert.ok(ler(root + "/index.html").includes("js/market.js?v=2.3.3"), root);
  }
  assert.ok(ler("mesada/sw.js").includes("mesada-lili-v2.3.3"));
  assert.ok(ler("mesada/amigo/sw.js").includes("mesada-amigo-v2.3.3"));
});

console.log("\n" + passed + " testes ok");
