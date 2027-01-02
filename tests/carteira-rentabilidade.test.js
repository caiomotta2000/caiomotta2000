/* Rentabilidade na Hoje (30/12/2026): dia/mês/trimestre/ano, ganho
 * % e total em R$ contra CDI/Ibovespa/IPCA. Dados 100% fictícios;
 * valores conferidos à mão (contas nos comentários).
 * Rodar da raiz: node tests/carteira-rentabilidade.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const Calculo = require(path.join(__dirname, "..", "carteira", "js",
  "calculo.js"));
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
function perto(a, b, tol, msg) {
  assert.ok(a != null && Math.abs(a - b) <= (tol || 0.01),
    (msg || "") + " " + a + " != " + b);
}

/* Série fictícia (mesma base da caracterização): referência mar/26.
 * Carteira jan +2%, fev 0%, mar +2% → trimestre/ano compostos
 * 1,02×1,00×1,02−1 = 4,04%. CDI 1/1/0,5 → 2,52%. IPCA jan/fev
 * 0,4/0,3 (mar não publicado) → 0,70% até fev. Ibov pela curva:
 * mês 106/104−1 = 1,92%; trimestre/ano 106/99−1 = 7,07%.
 * Ganho R$ (aprox. sem fluxos, patrimônio 1 mi): mês
 * 1.000.000×0,02/1,02 = 19.607,84; trimestre/ano
 * 1.000.000×0,0404/1,0404 = 38.831,22. */
const D = {
  kpis: { patrimonio: 1000000 },
  retorno_mensal: [
    { mes: "2025-11", carteira: 2, cdi: 1, ipca: 0.5 },
    { mes: "2025-12", carteira: -0.98, cdi: 1, ipca: 0.5 },
    { mes: "2026-01", carteira: 2, cdi: 1, ipca: 0.4 },
    { mes: "2026-02", carteira: 0, cdi: 1, ipca: 0.3 },
    { mes: "2026-03", carteira: 2, cdi: 0.5, ipca: null }
  ],
  curva_base100: [
    { mes: "2025-10", ibov: 100 }, { mes: "2025-11", ibov: 102 },
    { mes: "2025-12", ibov: 99 }, { mes: "2026-01", ibov: 103 },
    { mes: "2026-02", ibov: 104 }, { mes: "2026-03", ibov: 106 }
  ]
};
const DIARIO = { hoje: { pct: 0.5, resultado: 5000 }, ibovHoje: 1.2,
  ultimoFechamento: "2026-03-16" };

test("dia/mês/trimestre/ano conferem com as contas à mão", () => {
  const R = Calculo.rentabilidadeResumo(D, DIARIO);
  assert.strictEqual(R.referencia, "2026-03");
  assert.strictEqual(R.periodos.length, 4);
  const [dia, mes, tri, ano] = R.periodos;
  perto(dia.carteira, 0.5, 0.001, "dia %");
  assert.strictEqual(dia.ganhoRs, 5000, "R$ do dia é o calculado");
  perto(dia.ibov, 1.2, 0.001, "ibov do dia");
  assert.strictEqual(dia.cdi, null, "CDI do dia não lido: —");
  assert.strictEqual(dia.ipca, null, "IPCA do dia não lido: —");
  perto(mes.carteira, 2, 0.01, "mês %");
  perto(mes.cdi, 0.5, 0.01, "mês CDI");
  perto(mes.ibov, 1.92, 0.01, "mês Ibov");
  assert.strictEqual(mes.ipca, null, "IPCA de mar não publicado: —");
  perto(mes.ganhoRs, 19607.84, 0.01, "mês R$ aprox. sem fluxos");
  assert.strictEqual(tri.de, "2026-01", "trimestre calendário corrente");
  perto(tri.carteira, 4.04, 0.01, "trimestre composto");
  perto(tri.cdi, 2.52, 0.01, "trimestre CDI");
  perto(tri.ibov, 7.07, 0.01, "trimestre Ibov");
  perto(tri.ipca, 0.70, 0.01, "trimestre IPCA até fev");
  assert.strictEqual(tri.ipcaAte, "2026-02");
  perto(tri.ganhoRs, 38831.22, 0.01, "trimestre R$");
  assert.strictEqual(ano.rotulo, "Ano (2026)");
  perto(ano.carteira, 4.04, 0.01, "ano composto");
  assert.ok([mes, tri, ano].every(p => p.completo), "períodos completos");
});

test("série parcial e benchmark ausente são declarados, não estimados", () => {
  const curto = { kpis: { patrimonio: 500000 },
    retorno_mensal: [{ mes: "2026-02", carteira: 1, cdi: 1, ipca: null }],
    curva_base100: [] };
  const R = Calculo.rentabilidadeResumo(curto, null);
  const tri = R.periodos.find(p => p.id === "trimestre");
  const ano = R.periodos.find(p => p.id === "ano");
  assert.strictEqual(tri.completo, false, "trimestre parcial declarado");
  assert.strictEqual(tri.meses, 1);
  assert.strictEqual(tri.mesesEsperados, 2);
  assert.strictEqual(ano.completo, false);
  assert.strictEqual(tri.ibov, null, "sem curva, Ibov —");
  assert.strictEqual(tri.ipca, null, "sem IPCA publicado, —");
  const dia = R.periodos[0];
  assert.strictEqual(dia.carteira, null, "sem diário, dia —");
  const vazio = Calculo.rentabilidadeResumo({}, null);
  assert.strictEqual(vazio.periodos.length, 1, "só o dia, sem inventar mês");
  assert.strictEqual(vazio.referencia, null);
});

test("diarioResumo expõe Ibovespa do último fechamento", () => {
  const Modelo = require(path.join(__dirname, "..", "carteira", "js",
    "modelo.js"));
  const HOJE = Math.round((Date.UTC(2026, 2, 16) -
    Date.UTC(1899, 11, 30)) / 86400000);
  const prep = Modelo.preparar(JSON.parse(JSON.stringify(fixture.abas)),
    { hojeSerial: HOJE, mercado: { b3: true, ny: true } });
  const dia = Calculo.diarioResumo(prep.abas);
  assert.ok(dia.ibovHoje != null, "ibovHoje presente na fixture");
  assert.ok(dia.ibovData, "data do fechamento do Ibov");
  assert.strictEqual(dia.hoje.resultado, 700, "número existente intacto");
});

test("bloco na Hoje: gráficos, paleta fixa, metodologia no (i)", () => {
  assert.ok(html.includes('data-card="rentabilidade"'), "card na Hoje");
  assert.ok(html.includes("rentabilidadeHtml() +"), "entra na Hoje");
  assert.ok(html.includes("rentabilidadeResumo(D, DIARIO)"),
    "cálculo puro reaproveitado");
  for (const cor of ["#3b82c4", "#8a94a6", "#c08a3e", "#9b7ec8"])
    assert.ok(html.includes(cor), "paleta fixa " + cor);
  assert.ok(html.includes("aproximação sem fluxos"),
    "fórmula do R$ declarada no (i)");
  assert.ok(html.includes("nunca estimado"),
    "benchmark ausente declarado");
  assert.ok(html.includes("série parcial"), "parcial declarado na tela");
  const versoes = [...html.matchAll(/\?v=([\d-]+)/g)].map(m => m[1]);
  assert.ok(versoes.length >= 3 &&
    versoes.every(v => v === "20270102-2"),
    "cache-busting subiu com calculo.js");
});

/* Superfície inteira em DOM falso: 8 abas sem NaN, bloco de
 * rentabilidade na Hoje e navegação partindo de seções ocultas. */
test("8 abas sem NaN, rentabilidade na Hoje", () => {
  const elementos = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, offsetWidth: 320, offsetHeight: 140, offsetLeft: 0,
      _attrs: {},
      classList: { _c: new Set(),
        add(c) { this._c.add(c); }, remove(c) { this._c.delete(c); },
        contains(c) { return this._c.has(c); },
        toggle() { return false; } },
      addEventListener() {},
      setAttribute(n, v) { this._attrs[n] = v; },
      getAttribute(n) { return this._attrs[n] || null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      focus() {}
    };
    return elementos[id];
  }
  const tabs = ["hoje", "alocacao", "cenarios", "performance",
    "upside", "fernando", "decisoes", "historico"];
  const navBtns = tabs.map((tab) => ({
    dataset: { tab }, _ouvintes: [],
    _sel: tab === "hoje" ? "true" : "false",
    getAttribute(n) { return n === "aria-selected" ? this._sel : null; },
    setAttribute(n, v) { if (n === "aria-selected") this._sel = v; },
    addEventListener(ev, fn) { this._ouvintes.push(fn); },
    click() { this._ouvintes.forEach((fn) => fn()); },
    offsetWidth: 60, offsetLeft: 0
  }));
  const ctx = {
    console, Intl, Date, Math, JSON,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      getElementById: elemento,
      querySelectorAll: (sel) => sel === "#nav button[data-tab]" ? navBtns : [],
      addEventListener() {},
      createEvent: () => ({ initEvent() {} }),
      body: elemento("body")
    },
    navigator: {},
    setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: (fn) => { fn(); return 0; },
    matchMedia: () => ({ matches: true }),
    addEventListener() {}, dispatchEvent() {}, scrollTo() {},
    innerWidth: 390, innerHeight: 700
  };
  ctx.window = ctx;
  ctx.__V2_DEMO__ = JSON.parse(JSON.stringify(fixture));
  vm.createContext(ctx);
  for (const mod of ["versao", "contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .forEach((m) => vm.runInContext(m[1], ctx));

  for (const tab of tabs) {
    const conteudo = elementos["tab-" + tab].innerHTML +
      (tab === "decisoes" ? elementos["decisoes-extra"].innerHTML : "") +
      (tab === "historico" ? elementos["historico-ir"].innerHTML : "");
    assert.ok(conteudo.length > 100, "aba " + tab + " renderizou");
    assert.ok(!/NaN|undefined/.test(conteudo), "aba " + tab + " sem NaN");
  }
  const hoje = elementos["tab-hoje"].innerHTML;
  assert.ok(hoje.includes("Rentabilidade"), "bloco presente");
  for (const rotulo of ["Dia", "Mês", "Trimestre", "Ano ("])
    assert.ok(hoje.includes(rotulo), "período " + rotulo);
  for (const bench of ["CDI", "Ibovespa", "IPCA"])
    assert.ok(hoje.includes(bench), "benchmark " + bench);
  assert.ok(!hoje.includes("aproximação sem fluxos"),
    "metodologia fora da superfície");
  tabs.forEach((tab, i) => {
    tabs.forEach((t) => { elementos["tab-" + t].hidden = true; });
    navBtns[i].click();
    assert.strictEqual(elementos["tab-" + tab].hidden, false,
      "clique mostra " + tab);
  });
});

console.log("\n" + passed + " testes de rentabilidade passaram");
