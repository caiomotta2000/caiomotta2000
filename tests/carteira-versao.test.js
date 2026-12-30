/* Controle de versão do Painel da Carteira (30/12/2026): fonte única em
 * carteira/js/versao.js, versão no cabeçalho, histórico ao tocar, aviso
 * de nova versão sem falso positivo. Regra em carteira/MIGRACAO.md:
 * toda entrega sobe a versão e adiciona entrada no changelog.
 * Rodar da raiz: node tests/carteira-versao.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
const html = ler("carteira/index.html");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(ler("carteira/js/versao.js"), sandbox);
const PV = sandbox.PainelVersao;

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("versão semântica válida e changelog começa nela, em ordem decrescente", () => {
  assert.match(PV.versao, /^\d+\.\d+\.\d+$/);
  assert.ok(Array.isArray(PV.changelog) && PV.changelog.length >= 3);
  assert.strictEqual(PV.changelog[0].versao, PV.versao,
    "topo do changelog é a versão atual (regra de toda entrega)");
  for (let i = 0; i < PV.changelog.length; i++) {
    const e = PV.changelog[i];
    assert.match(e.versao, /^\d+\.\d+\.\d+$/);
    assert.match(e.data, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.itens.length >= 1 && e.itens.every(x => typeof x === "string" && x.length > 8));
    if (i > 0) assert.ok(PV.comparar(PV.changelog[i - 1].versao, e.versao) > 0,
      "changelog em ordem decrescente");
  }
});

test("compararVersao: maior, menor, igual e formato inválido sem falso positivo", () => {
  assert.strictEqual(PV.comparar("2.2.1", "2.2.0"), 1);
  assert.strictEqual(PV.comparar("2.3.0", "2.2.9"), 1);
  assert.strictEqual(PV.comparar("3.0.0", "2.9.9"), 1);
  assert.strictEqual(PV.comparar("2.2.0", "2.2.0"), 0);
  assert.strictEqual(PV.comparar("2.1.9", "2.2.0"), -1);
  assert.strictEqual(PV.comparar("lixo", "2.2.0"), -1);
  assert.strictEqual(PV.comparar("", "2.2.0"), -1);
  assert.strictEqual(PV.comparar("2.2", "2.2.0"), -1);
});

test("versão na tela: botão no cabeçalho, login e diálogo do histórico", () => {
  assert.ok(html.includes('id="versao-btn"'));
  assert.ok(html.includes('id="gate-versao"'));
  assert.ok(html.includes('<dialog id="versoes"'));
  assert.ok(html.includes('$("versao-btn").textContent = "v" + PV.versao'));
  assert.ok(html.includes("Histórico de versões"));
});

test("aviso de nova versão: fetch sem cache, compara e só avisa se maior", () => {
  assert.ok(html.includes('fetch("js/versao.js?check=" + Date.now(), { cache: "no-store" })'));
  assert.ok(html.includes("PV.comparar(m[1], PV.versao) > 0"));
  assert.ok(html.includes('id="nova-versao"') && html.includes("location.reload()"));
  assert.ok(html.includes("catch(function () { /* offline: sem aviso */ })"));
});

test("versao.js carregado com ?v= igual ao dos outros módulos", () => {
  const versoes = [...html.matchAll(/js\/\w+\.js\?v=([\d-]+)/g)].map(m => m[1]);
  assert.ok(versoes.length >= 4, "versao + contrato + modelo + calculo");
  assert.ok(versoes.every(v => v === versoes[0]), "mesma query em todos: " + versoes.join(","));
  assert.ok(html.includes('<script src="js/versao.js?v=' + versoes[0] + '"></script>'));
  const v1 = ler("carteira/v1/index.html");
  assert.ok(!v1.includes("versao.js"), "v1 congelada não ganha módulo novo");
  assert.ok(v1.includes("../js/calculo.js?v=" + versoes[0]), "v1 só sobe o ?v=");
});

test("regra registrada no MIGRACAO.md", () => {
  const mig = ler("carteira/MIGRACAO.md");
  assert.ok(mig.includes("## Controle de versão"));
  assert.ok(mig.includes("toda entrega sobe a versão"));
});

console.log(`\n${passed} testes ok`);
