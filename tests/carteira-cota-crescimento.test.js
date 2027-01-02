/* Aba Crescimento: evolução da cota + aportes/retiradas (30/12/2026).
 * Mesma fonte da Perf. (abas "Cota Crescimento"/"Fluxos Crescimento"
 * via crescimentoResumo); dados 100% fictícios.
 * Rodar da raiz: node tests/carteira-cota-crescimento.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const Calculo = require("../carteira/js/calculo.js");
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

/* Mesma série sintética da Perf.: cota 100 -> 110 (+10%), CDI +4,58%,
 * aportes de 50 mil e retirada de 10 mil no caminho. */
const cresc = {
  cdi: 4.58,
  dias: [
    { data: "2025-10-31", cota: 100, patrimonio: 150000, capital: 150000, cdiFator: 1, ibov: 100000 },
    { data: "2025-11-28", cota: 102, patrimonio: 185000, capital: 180000, cdiFator: 1.01, ibov: 102000 },
    { data: "2025-12-31", cota: 101, patrimonio: 172000, capital: 170000, cdiFator: 1.0201, ibov: 99000 },
    { data: "2026-01-30", cota: 104, patrimonio: 195000, capital: 190000, cdiFator: 1.0303, ibov: 103000 },
    { data: "2026-02-27", cota: 104, patrimonio: 196000, capital: 190000, cdiFator: 1.0406, ibov: 104000 },
    { data: "2026-03-16", cota: 110, patrimonio: 200000, capital: 190000, cdiFator: 1.0458, ibov: 106000 }
  ],
  fluxos: [
    { data: "2025-11-10", valor: 30000, tipo: "Aporte" },
    { data: "2025-12-15", valor: -10000, tipo: "Resgate" },
    { data: "2026-01-20", valor: 20000, tipo: "Aporte" }
  ]
};

test("períodos saem dos meses que a série da cota sustenta", () => {
  const r = Calculo.crescimentoCotaResumo(cresc, "tudo");
  assert.deepStrictEqual(r.periodos.map((p) => p.id),
    ["1m", "3m", "6m", "ano", "tudo"]);
  assert.strictEqual(r.selecionado.id, "tudo");
  // Período inválido/ausente cai no Tudo, como na Perf.
  assert.strictEqual(
    Calculo.crescimentoCotaResumo(cresc, "12m").selecionado.id, "tudo");
  assert.strictEqual(
    Calculo.crescimentoCotaResumo(cresc, null).selecionado.id, "tudo");
});

test("Tudo: retorno da cota, curva base 100 e fluxos fecham", () => {
  const r = Calculo.crescimentoCotaResumo(cresc, "tudo");
  perto(r.retorno, 10, 0.001, "cota 100 -> 110");
  perto(r.cdi, 4.58, 0.001, "CDI do período");
  perto(r.excessoCdi, 5.42, 0.001, "excesso vs CDI");
  perto(r.ibov, 6, 0.001, "Ibov do período");
  assert.strictEqual(r.curva[0].cota, 100);
  perto(r.curva[r.curva.length - 1].cota, 110, 0.001, "curva renormalizada");
  assert.strictEqual(r.baseData, "2025-10-31");
  assert.strictEqual(r.fimData, "2026-03-16");
  assert.strictEqual(r.patrimonio, 200000);
  assert.strictEqual(r.capital, 190000);
  assert.strictEqual(r.lucroVsCapital, 10000);
  assert.strictEqual(r.fluxos.aportes, 50000);
  assert.strictEqual(r.fluxos.retiradas, 10000);
  assert.strictEqual(r.fluxos.liquido, 40000);
  assert.strictEqual(r.fluxos.n, 3);
  // Lista recente: mais novo primeiro.
  assert.deepStrictEqual(r.fluxos.lista.map((f) => f.data),
    ["2026-01-20", "2025-12-15", "2025-11-10"]);
  // Linha do tempo mensal com meses zerados no meio.
  assert.strictEqual(r.fluxos.agrupamento, "mes");
  assert.deepStrictEqual(r.fluxos.linhaTempo.map((b) => b.liquido),
    [0, 30000, -10000, 20000, 0, 0]);
});

test("1M e Ano recortam cota e fluxos pelo mesmo período", () => {
  const m1 = Calculo.crescimentoCotaResumo(cresc, "1m");
  perto(m1.retorno, 110 / 104 * 100 - 100, 0.001, "março 104 -> 110");
  assert.strictEqual(m1.fluxos.n, 0);
  assert.strictEqual(m1.fluxos.liquido, 0);
  const ano = Calculo.crescimentoCotaResumo(cresc, "ano");
  perto(ano.retorno, 110 / 101 * 100 - 100, 0.001, "ano desde dez (101)");
  assert.strictEqual(ano.fluxos.aportes, 20000);
  assert.strictEqual(ano.fluxos.retiradas, 0);
});

test("Tudo não perde fluxo anterior ao início da série da cota", () => {
  const comAntigo = {
    cdi: cresc.cdi, dias: cresc.dias,
    fluxos: cresc.fluxos.concat([
      { data: "2025-09-05", valor: 150000, tipo: "Aporte inicial" }])
  };
  const r = Calculo.crescimentoCotaResumo(comAntigo, "tudo");
  assert.strictEqual(r.selecionado.de, "2025-09");
  assert.strictEqual(r.fluxos.aportes, 200000);
  assert.strictEqual(r.fluxos.n, 4);
  perto(r.retorno, 10, 0.001, "retorno da cota não muda com o fluxo");
});

test("período longo agrupa fluxos por ano; sem cota, fluxos sobrevivem", () => {
  const dias = [], fluxos = [];
  for (let i = 0; i < 30; i++) {
    const ano = 2024 + Math.floor(i / 12), mes = (i % 12) + 1;
    const mm = String(mes).padStart(2, "0");
    dias.push({ data: ano + "-" + mm + "-28", cota: 100 + i,
      patrimonio: 100000 + i * 1000, capital: 100000,
      cdiFator: 1 + i * 0.01, ibov: 100000 });
    fluxos.push({ data: ano + "-" + mm + "-10", valor: 1000,
      tipo: "Aporte" });
  }
  const longo = Calculo.crescimentoCotaResumo(
    { cdi: 10, dias, fluxos }, "tudo");
  assert.strictEqual(longo.fluxos.agrupamento, "ano");
  assert.deepStrictEqual(longo.fluxos.linhaTempo.map((b) => b.chave),
    ["2024", "2025", "2026"]);
  assert.strictEqual(longo.fluxos.aportes, 30000);

  const semCota = Calculo.crescimentoCotaResumo(
    { dias: [], fluxos: cresc.fluxos }, "tudo");
  assert.strictEqual(semCota.retorno, null, "sem cota: —, não estimativa");
  assert.deepStrictEqual(semCota.curva, []);
  assert.strictEqual(semCota.fluxos.aportes, 50000);
  assert.strictEqual(semCota.fluxos.retiradas, 10000);
  assert.strictEqual(Calculo.crescimentoCotaResumo(null, "tudo"), null);
  assert.strictEqual(
    Calculo.crescimentoCotaResumo({ dias: [], fluxos: [] }, "tudo"), null);
});

test("blocos na aba Crescimento, privacidade e leitura intacta", () => {
  assert.ok(html.includes("CarteiraCalculo.crescimentoCotaResumo"));
  assert.ok(html.includes("Evolução da cota Crescimento"));
  assert.ok(html.includes("Aportes e retiradas"));
  assert.ok(html.includes("data-cresc-periodo"));
  assert.ok(html.includes("leitura-cota-cresc"));
  // Comparação com o Fernando preservada, abaixo dos blocos novos.
  assert.ok(html.indexOf("Evolução da cota Crescimento") <
    html.indexOf("Comparação ativo a ativo"));
  assert.ok(html.includes("Crescimento × Fernando"));
  assert.ok(html.includes("Você tem, ele não tem"));
  // R$ dos fluxos sempre em .money (borrado no modo privacidade),
  // inclusive pop-up das barras e lista.
  assert.ok(html.includes('linhaPop("#4da167", "Aportes", money(b.aportes))'));
  assert.ok(html.includes('linhaPop("#b23a2e", "Retiradas", money(b.retiradas))'));
  assert.ok(html.includes('\'<div class="money">\' + barras + "</div>"'),
    "gráfico de fluxos borrado inteiro no modo privacidade");
  // Nenhuma leitura nova da planilha.
  assert.ok(html.includes("\"'Cota Crescimento'!A1:H\""));
  assert.ok(html.includes("\"'Fluxos Crescimento'!A1:E\""));
  assert.ok(html.includes("spreadsheets.readonly"));
  assert.ok(html.includes('src="js/calculo.js?v=20270101-2"'),
    "cache-busting subiu junto com os módulos");
});

/* Renderização em DOM falso (mesmo harness da aba Fernando): os
 * blocos novos renderizam com a fixture, com e sem a aba Fernando,
 * e a navegação abre a aba Crescimento. */
function renderizarDemo(comFernando) {
  const elementos = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, offsetWidth: 60, offsetLeft: 0,
      classList: { add() {}, remove() {}, toggle() { return false; } },
      addEventListener() {}, setAttribute() {},
      getAttribute() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; }
    };
    return elementos[id];
  }
  const navBtns = ["hoje", "alocacao", "cenarios", "performance",
    "upside", "fernando", "decisoes", "historico"].map((tab) => ({
      dataset: { tab }, _ouvintes: [],
      getAttribute(n) { return n === "aria-selected"
        ? (tab === "hoje" ? "true" : "false") : null; },
      setAttribute() {}, addEventListener(ev, fn) {
        this._ouvintes.push(fn); },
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
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    dispatchEvent() {},
    scrollTo() {},
    innerWidth: 390, innerHeight: 844
  };
  ctx.window = ctx;
  const demo = JSON.parse(JSON.stringify(fixture));
  demo.hojeSerial = 46097; // 16/03/2026, como no preview fictício
  if (comFernando) {
    demo.abas.Fernando = [
      ["Carteira Fernando Marx — composição consultada"],
      ["Fonte", "https://exemplo.invalid/fonte"],
      ["Última consulta", "30/12/2026 09:47 (America/Sao_Paulo)"],
      ["Soma ações (% Alocado)", 85],
      ["Soma renda fixa (% Alocado)", 90],
      [],
      ["Ações — composição atual"],
      ["Ativo", "Preço Médio", "% Alocado", "Observação"],
      ["ACAO1", "10,5", 50, ""],
      ["ACAO3", "7", 20, ""],
      ["FICT11", "(Seagull pra Jan)", 10, "notional put vendida"],
      ["Caixa", "", 5, ""],
      [],
      ["Renda Fixa — composição atual"],
      ["Ativo", "Taxa e prazo", "% Alocado"],
      ["Pós fixado (LFT)", "-", 90]
    ];
  }
  ctx.__V2_DEMO__ = demo;
  vm.createContext(ctx);
  for (const mod of ["versao", "contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  inline.forEach((codigo) => vm.runInContext(codigo, ctx));
  return { elementos, navBtns };
}

test("renderiza cota + fluxos acima da comparação, sem NaN", () => {
  const { elementos, navBtns } = renderizarDemo(true);
  const c = elementos["tab-fernando"].innerHTML;
  assert.ok(c.length > 500, "aba Crescimento renderizou");
  assert.ok(!/NaN|undefined/.test(c), "sem NaN/undefined");
  assert.ok(c.includes("Evolução da cota Crescimento"));
  assert.ok(c.includes("Aportes e retiradas"));
  assert.ok(c.includes("Retorno da cota (Tudo)"));
  assert.ok(c.includes("+10,00%"), "retorno fictício da fixture");
  assert.ok(c.includes("R$ 50.000"), "aportes fictícios");
  assert.ok(c.includes("R$ 10.000"), "retiradas fictícias");
  assert.ok(c.includes("Fluxos recentes"));
  assert.ok(c.includes("12/01/2026"), "fluxo mais recente na lista");
  assert.ok(c.includes("Comparação ativo a ativo"),
    "comparação com o Fernando continua na aba");
  assert.ok(c.indexOf("Evolução da cota Crescimento") <
    c.indexOf("Comparação ativo a ativo"), "blocos novos acima");
  // Seletor de período presente e tocável.
  assert.ok(c.includes('data-cresc-periodo="tudo"'));
  assert.ok(c.includes('data-cresc-periodo="1m"'));
  // Navegação abre a aba Crescimento (regressão da aba em branco).
  elementos["tab-fernando"].hidden = true;
  elementos["tab-hoje"].hidden = false;
  navBtns[5].click();
  assert.strictEqual(elementos["tab-fernando"].hidden, false);
  assert.strictEqual(elementos["tab-hoje"].hidden, true);
  // Demais abas principais também renderizaram.
  for (const aba of ["tab-hoje", "tab-alocacao", "tab-cenarios",
    "tab-performance", "tab-upside", "tab-decisoes", "tab-historico"]) {
    assert.ok(elementos[aba].innerHTML.length > 100, aba + " renderizou");
    assert.ok(!/NaN|undefined/.test(elementos[aba].innerHTML),
      aba + " sem NaN/undefined");
  }
});

test("sem a aba Fernando, cota e fluxos continuam aparecendo", () => {
  const { elementos } = renderizarDemo(false);
  const c = elementos["tab-fernando"].innerHTML;
  assert.ok(c.includes("Evolução da cota Crescimento"));
  assert.ok(c.includes("Aportes e retiradas"));
  assert.ok(c.includes("comparação com a carteira do"),
    "aviso da comparação indisponível preservado");
  assert.ok(!/NaN|undefined/.test(c), "sem NaN/undefined");
});

console.log("\n" + passed + " testes da cota do Crescimento passaram");
