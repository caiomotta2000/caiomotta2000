/* Risco do portfólio na aba Alocação (30/12/2026): indicadores
 * históricos contra Ibovespa/CDI na mesma janela/metodologia e
 * risco da posição de hoje. Dados 100% fictícios; valores
 * conferidos à mão (contas nos comentários).
 * Rodar da raiz: node tests/carteira-risco.test.js */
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

/* 12 meses fictícios. Carteira: 2,-1,3,-4,1,2,-2,3,1,-1,2,1 (%).
 * Ibovespa: 4,-3,5,-8,2,3,-4,6,2,-2,3,2. CDI 0,5%/mês, IPCA 0,4%.
 * Contas à mão:
 *  - retorno composto carteira = 6,96%; Ibov = 9,41%; CDI = 6,17%
 *  - vol carteira = desvio amostral 2,152 × √12 = 7,45% a.a.;
 *    Ibov = 4,174 × √12 = 14,46% a.a. (relativa 0,52)
 *  - beta = cov/var(Ibov) = 0,51; correlação = 0,99
 *  - Sharpe: excesso médio 0,083, desvio do excesso 2,152
 *    → 0,083/2,152 × √12 = 0,13
 *  - drawdown máximo mensal: carteira −4% (mar→abr/26),
 *    Ibov −8%; atual 0 nos dois
 *  - VaR histórico 5%: ordenados −4,−2,−1,−1,1,... percentil 5
 *    (interpolação, posição 0,55) = −2,9%
 *  - pior mês −4% (abr/26); 4/12 = 33,3% de meses negativos
 *  - retorno real anualizado = 1,95%; /vol 7,45 = 0,26 */
function serie12() {
  const cart = [2, -1, 3, -4, 1, 2, -2, 3, 1, -1, 2, 1];
  const ib = [4, -3, 5, -8, 2, 3, -4, 6, 2, -2, 3, 2];
  const meses = [], curva = [{ mes: "2025-12", ibov: 100 }];
  let v = 100;
  cart.forEach((c, i) => {
    const m = "2026-" + String(i + 1).padStart(2, "0");
    meses.push({ mes: m, carteira: c, cdi: 0.5, ipca: 0.4 });
    v *= 1 + ib[i] / 100;
    curva.push({ mes: m, ibov: v });
  });
  return { retorno_mensal: meses, curva_base100: curva };
}
const MODELO_POS = { posicoes: [
  { ativo: "ACAO FICT", classe: "Renda Variável", valor: 300,
    moeda: "Dolar", regiao: "Exterior" },
  { ativo: "CDB FICT", classe: "Renda Fixa", valor: 500,
    moeda: "Real", regiao: "Brasil" },
  { ativo: "CAIXA FICT", classe: "Caixa", valor: 200,
    moeda: "Real", regiao: "Brasil" }
] };

test("indicadores históricos conferem com as contas à mão", () => {
  const R = Calculo.riscoPortfolio(serie12(), MODELO_POS, null, "12m");
  assert.strictEqual(R.meses, 12);
  assert.strictEqual(R.de, "2026-01");
  assert.strictEqual(R.ate, "2026-12");
  perto(R.carteira.retorno, 6.96, 0.01, "retorno carteira");
  perto(R.ibov.retorno, 9.41, 0.01, "retorno ibov");
  perto(R.cdi.retorno, 6.17, 0.01, "retorno cdi");
  perto(R.carteira.volatilidade, 7.45, 0.01, "vol carteira");
  perto(R.ibov.volatilidade, 14.46, 0.01, "vol ibov");
  perto(R.volRelativaIbov, 0.52, 0.01, "vol relativa");
  perto(R.betaIbov.beta, 0.51, 0.01, "beta");
  perto(R.betaIbov.correlacao, 0.99, 0.01, "correlação ibov");
  perto(R.sharpe, 0.13, 0.01, "sharpe");
  perto(R.carteira.drawdownMaximo.pct, -4, 0.01, "dd carteira");
  assert.strictEqual(R.carteira.drawdownMaximo.valeMes, "2026-04");
  perto(R.ibov.drawdownMaximo.pct, -8, 0.01, "dd ibov");
  perto(R.carteira.drawdownAtual.pct, 0, 0.01, "dd atual");
  perto(R.carteira.varHistorico5, -2.9, 0.01, "VaR histórico");
  perto(R.carteira.piorMes.valor, -4, 0.001, "pior mês");
  assert.strictEqual(R.carteira.piorMes.mes, "2026-04");
  perto(R.carteira.mesesNegativosPct, 33.3, 0.1, "meses negativos");
  perto(R.retornoRealAnualizado, 1.95, 0.01, "real anualizado");
  perto(R.realPorRisco, 0.26, 0.01, "real por risco");
  // CDI constante na fixture: correlação indefinida, declarada null.
  assert.strictEqual(R.correlacaoCdi.correlacao, null);
});

test("janelas: seletor só oferece o que a série sustenta", () => {
  const D = serie12();
  // Estica para 30 meses repetindo o padrão (valores fictícios).
  const base = D.retorno_mensal.slice();
  for (let i = 12; i < 30; i++) {
    const ano = 2026 + Math.floor(i / 12);
    const m = ano + "-" + String(i % 12 + 1).padStart(2, "0");
    D.retorno_mensal.push({ mes: m,
      carteira: base[i % 12].carteira, cdi: 0.5, ipca: 0.4 });
    const ult = D.curva_base100[D.curva_base100.length - 1];
    D.curva_base100.push({ mes: m, ibov: ult.ibov * 1.01 });
  }
  const R = Calculo.riscoPortfolio(D, MODELO_POS, null, "24m");
  assert.deepStrictEqual(R.janelas.map((j) => j.id),
    ["12m", "24m", "tudo"]);
  assert.strictEqual(R.janela.id, "24m");
  assert.strictEqual(R.meses, 24);
  const R2 = Calculo.riscoPortfolio(D, MODELO_POS, null, "36m");
  assert.strictEqual(R2.janela.id, "12m",
    "janela inexistente cai para 12M, sem quebrar");
});

test("série curta: VaR omitido e declarado, nada inventado", () => {
  const D = { retorno_mensal: [
      { mes: "2026-01", carteira: 1, cdi: 0.5, ipca: 0.4 },
      { mes: "2026-02", carteira: -2, cdi: 0.5, ipca: null },
      { mes: "2026-03", carteira: 0.5, cdi: 0.5, ipca: null }],
    curva_base100: [] };
  const R = Calculo.riscoPortfolio(D, MODELO_POS, null, "tudo");
  assert.strictEqual(R.carteira.varHistorico5, null, "VaR exige 12+");
  assert.strictEqual(R.ibov, null, "sem curva, Ibov indisponível");
  assert.strictEqual(R.betaIbov.beta, null);
  assert.strictEqual(R.volRelativaIbov, null);
  const vazio = Calculo.riscoPortfolio({}, {}, null, "12m");
  assert.strictEqual(vazio.carteira, null);
  assert.strictEqual(vazio.meses, 0);
});

test("risco da posição de hoje: exposição, concentração, HHI", () => {
  // Pesos 30/50/20: HHI = .09+.25+.04 = .38 → 3800; nº efetivo 2,63.
  const A = { base: "oficial", nivel1: [
    { classe: "Renda Variável", meta: 25, desvio: 5,
      sinal: "vender", ajuste: -50 }] };
  const R = Calculo.riscoPortfolio(serie12(), MODELO_POS, A, "12m");
  const P = R.posicao;
  perto(P.rendaVariavelPct, 30, 0.001, "RV %");
  perto(P.caixaPct, 20, 0.001, "caixa %");
  perto(P.exteriorPct, 30, 0.001, "exterior %");
  perto(P.moedaEstrangeiraPct, 30, 0.001, "moeda estrangeira %");
  perto(P.top5Pct, 80, 0.001, "top5 sem caixa");
  assert.strictEqual(P.maior.ativo, "CDB FICT");
  perto(P.maior.pesoPct, 50, 0.001, "maior posição");
  perto(P.hhi, 3800, 0.1, "HHI");
  perto(P.numeroEfetivo, 2.63, 0.01, "nº efetivo");
  assert.strictEqual(P.rvMeta.meta, 25);
  assert.strictEqual(P.rvMeta.sinal, "vender",
    "sinal da RV segue a base escolhida");
});

test("bloco na Alocação: superfície limpa, metodologia no (i)", () => {
  assert.ok(html.includes("Risco do portfólio"), "título do bloco");
  assert.ok(html.includes("riscoPortfolioHtml(A, rotuloMeta)"),
    "bloco entra na Alocação com a base da aba");
  assert.ok(html.includes("data-risco-janela"), "seletor de janela");
  assert.ok(html.includes("VaR histórico mensal 5%"),
    "VaR rotulado histórico");
  assert.ok(html.includes("Você</th>") && html.includes("Ibovespa</th>") &&
    html.includes("CDI</th>"), "tabela Você × Ibovespa × CDI");
  // Metodologia integral registrada no (i), não na superfície.
  assert.ok(html.includes("percentil 5 dos retornos mensais"),
    "metodologia do VaR no (i)");
  assert.ok(html.includes("nunca estimado"),
    "benchmark indisponível declarado");
  const versoes = [...html.matchAll(/\?v=([\d-]+)/g)].map((m) => m[1]);
  assert.ok(versoes.length >= 3 &&
    versoes.every((v) => v === "20270102-2"),
    "cache-busting subiu com calculo.js");
});

/* Superfície inteira em DOM falso: 8 abas sem NaN, bloco de risco
 * renderizado na Alocação e navegação partindo de seções ocultas. */
test("8 abas sem NaN, bloco de risco na Alocação", () => {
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
  for (const mod of ["contrato", "modelo", "calculo"])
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
  const aloc = elementos["tab-alocacao"].innerHTML;
  assert.ok(aloc.includes("Risco do portfólio"), "bloco de risco presente");
  assert.ok(aloc.indexOf("Nível 1") < aloc.indexOf("Risco do portfólio") &&
    aloc.indexOf("Risco do portfólio") < aloc.indexOf("Nível 2"),
    "bloco depois do Nível 1, antes do Nível 2");
  assert.ok(aloc.includes("Risco da posição de hoje"),
    "risco da posição presente");
  assert.ok(!aloc.includes("percentil 5 dos retornos"),
    "metodologia fora da superfície");
  tabs.forEach((tab, i) => {
    tabs.forEach((t) => { elementos["tab-" + t].hidden = true; });
    navBtns[i].click();
    assert.strictEqual(elementos["tab-" + tab].hidden, false,
      "clique mostra " + tab);
  });
});

console.log("\n" + passed + " testes de risco do portfólio passaram");
