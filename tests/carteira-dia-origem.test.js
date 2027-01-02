/* De onde veio o dia (30/12/2026): atribuição do resultado do dia
 * por ativo/classe/objetivo. Dados fictícios, contas à mão.
 * Rodar da raiz: node tests/carteira-dia-origem.test.js */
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
function perto(a, b, msg) {
  assert.ok(a != null && Math.abs(a - b) <= 0.01, (msg || "") + " " + a + " != " + b);
}
/* Total do dia = 1200-800+600+300+100-300-200-200 = 700.
 * ACAO1: 1200/700 = 171,4% do dia; variação 1200/(120000-1200)=1,01%.
 * Classe RV = 1200-800+600-200-300-200 = 300; RF = 400; Caixa = 0. */
const MODELO = { posicoes: [
  { ativo: "ACAO1", classe: "Renda Variável", objetivo: "Crescimento", valor: 120000, resultadoDia: 1200 },
  { ativo: "ACAO2", classe: "Renda Variável", objetivo: "Crescimento", valor: 80000, resultadoDia: -800 },
  { ativo: "SWING1", classe: "Renda Variável", objetivo: "Swing", valor: 60000, resultadoDia: 600 },
  { ativo: "CDB1", classe: "Renda Fixa", objetivo: "Reserva", valor: 300000, resultadoDia: 300 },
  { ativo: "TESOURO", classe: "Renda Fixa", objetivo: "Longo Prazo", valor: 200000, resultadoDia: 100 },
  { ativo: "ETF11", classe: "Renda Variável", objetivo: "Índice", valor: 100000, resultadoDia: -300 },
  { ativo: "ETFINT", classe: "Renda Variável", objetivo: "Índice", valor: 50000, resultadoDia: -200 },
  { ativo: "SWING2", classe: "Renda Variável", objetivo: "Swing", valor: 40000, resultadoDia: -200 },
  { ativo: "@@Caixa BRL", classe: "Caixa", objetivo: "Caixa", valor: 49600, resultadoDia: 0 }
]};

test("por ativo: soma fecha, ordem, % do dia e variação", () => {
  const A = Calculo.atribuicaoDia(MODELO, 700, "ativo", 12);
  assert.strictEqual(A.total, 700);
  assert.strictEqual(A.diferenca, 0);
  assert.strictEqual(A.semMovimento, 1, "caixa fora das barras");
  assert.strictEqual(A.linhas.length, 8);
  assert.strictEqual(A.linhas[0].ativo || A.linhas[0].nome, "ACAO1");
  perto(A.linhas[0].pctResultado, 171.43, "% do dia pode passar de 100");
  perto(A.linhas[0].variacaoPct, 1.01, "variação sobre ontem");
  assert.strictEqual(A.linhas.reduce((s, l) => s + l.contribuicao, 0), 700);
});

test("por classe e objetivo agrupam certo", () => {
  const C = Calculo.atribuicaoDia(MODELO, 700, "classe", 12);
  const porNome = Object.fromEntries(C.linhas.map(l => [l.nome, l.contribuicao]));
  assert.strictEqual(porNome["Renda Variável"], 300);
  assert.strictEqual(porNome["Renda Fixa"], 400);
  const O = Calculo.atribuicaoDia(MODELO, 700, "objetivo", 12);
  const obj = Object.fromEntries(O.linhas.map(l => [l.nome, l.contribuicao]));
  assert.strictEqual(obj["Crescimento"], 400);
  assert.strictEqual(obj["Swing"], 400);
  assert.strictEqual(obj["Índice"], -500);
});

test("Outros agrupa o meio e a soma continua fechando", () => {
  const muitos = { posicoes: Array.from({ length: 20 }, (_, i) => ({
    ativo: "A" + i, classe: "RV", objetivo: "Swing",
    valor: 10000, resultadoDia: 210 - i * 20 })) };
  const A = Calculo.atribuicaoDia(muitos, null, "ativo", 12);
  assert.strictEqual(A.linhas.length, 13, "6 topo + Outros + 6 fundo");
  const outros = A.linhas.find(l => l.outros);
  assert.strictEqual(outros.n, 8);
  assert.strictEqual(A.linhas.reduce((s, l) => s + l.contribuicao, 0), A.total);
});

test("dia negativo: % acompanha o sinal da contribuição", () => {
  const neg = { posicoes: [
    { ativo: "X", classe: "RV", objetivo: "Swing", valor: 1000, resultadoDia: -300 },
    { ativo: "Y", classe: "RV", objetivo: "Swing", valor: 1000, resultadoDia: 100 }] };
  const A = Calculo.atribuicaoDia(neg, -200, "ativo", 12);
  assert.strictEqual(A.total, -200);
  const porNome = Object.fromEntries(A.linhas.map(l => [l.nome, l.pctResultado]));
  perto(porNome.Y, 50, "ganho em dia negativo: % positivo");
  perto(porNome.X, -150, "perda maior que o líquido: % negativo");
  perto(A.linhas.reduce((s2, l) => s2 + l.pctResultado, 0), -100,
    "soma dos % fecha em -100 em dia negativo");
});

test("print do Caio 30/12/2026: líquido -312, sinais corrigidos", () => {
  const dados = [["EQTL3", 306], ["MCHI", 109], ["IEF", 2],
    ["IEUR", -74], ["CWI", -78], ["ARKK", -204], ["IVV", -373]];
  const modelo = { posicoes: dados.map(([ativo, resultadoDia]) => ({
    ativo, classe: "RV", objetivo: "Crescimento",
    valor: 10000, resultadoDia })) };
  const A = Calculo.atribuicaoDia(modelo, -312, "ativo", 12);
  assert.strictEqual(A.total, -312);
  const pct = Object.fromEntries(A.linhas.map(l =>
    [l.nome, Math.round(l.pctResultado)]));
  assert.deepStrictEqual(pct, { EQTL3: 98, MCHI: 35, IEF: 1,
    IEUR: -24, CWI: -25, ARKK: -65, IVV: -120 });
  perto(A.linhas.reduce((s2, l) => s2 + l.pctResultado, 0), -100,
    "soma fecha em -100");
  // Agrupamentos usam a mesma fórmula: classe única = -100%.
  const C = Calculo.atribuicaoDia(modelo, -312, "classe", 12);
  perto(C.linhas[0].pctResultado, -100, "classe em dia negativo");
  const O = Calculo.atribuicaoDia(modelo, -312, "objetivo", 12);
  perto(O.linhas[0].pctResultado, -100, "objetivo em dia negativo");
});

test("dia positivo: soma dos % fecha em +100", () => {
  const A = Calculo.atribuicaoDia(MODELO, 700, "ativo", 12);
  perto(A.linhas.reduce((s2, l) => s2 + l.pctResultado, 0), 100,
    "soma fecha em +100 em dia positivo");
});

test("líquido zero ou quase zero: % null (tela mostra —), sem NaN", () => {
  const zero = Calculo.atribuicaoDia({ posicoes: [
    { ativo: "X", classe: "RV", objetivo: "S", valor: 1000, resultadoDia: 50 },
    { ativo: "Y", classe: "RV", objetivo: "S", valor: 1000, resultadoDia: -50 }] },
    0, "ativo", 12);
  assert.strictEqual(zero.linhas[0].pctResultado, null, "total zero: sem %");
  const quase = Calculo.atribuicaoDia({ posicoes: [
    { ativo: "X", classe: "RV", objetivo: "S", valor: 1000, resultadoDia: 100 },
    { ativo: "Y", classe: "RV", objetivo: "S", valor: 1000, resultadoDia: -99.6 }] },
    0.4, "ativo", 12);
  assert.ok(quase.linhas.every(l => l.pctResultado === null),
    "líquido de R$ 0,40 não sustenta % absurdo");
});

test("card na Hoje: seletor, pop-up, ficha e metodologia no (i)", () => {
  assert.ok(html.includes('data-card="dia-origem"'));
  assert.ok(html.includes("De onde veio o dia"));
  assert.ok(html.includes("data-dia-grupo"));
  assert.ok(html.includes("data-ficha-ativo"));
  assert.ok(html.includes("carteira-dia-grupo"), "escolha persistida");
  assert.ok(html.includes("rentabilidadeHtml() + diaOrigemHtml()"));
  assert.ok(html.includes("módulo"), "(i) explica o módulo do líquido");
  assert.ok(html.includes('" do resultado</small>'),
    "rótulo visível é % do resultado, não % do dia");
  assert.ok(!html.includes('" do dia</small>'), "sem rótulo ambíguo");
  assert.ok(html.includes("não é a variação percentual do ativo"),
    "(i) separa % do resultado de variação");
  assert.ok(html.includes('"—"'), "sem % sustentado aparece —");
});

/* Renderização comportamental da Hoje com fixture fictícia (demo):
 * prova card presente com e sem contribuições, total repetido,
 * privacidade e ordem padrão Rentabilidade -> De onde veio o dia. */
function renderHojeDemo(dados) {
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
  ctx.__V2_DEMO__ = dados;
  vm.createContext(ctx);
  for (const mod of ["versao", "contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .forEach((m) => vm.runInContext(m[1], ctx));
  return elementos["tab-hoje"].innerHTML;
}
function trechoCardDia(hoje) {
  const ini = hoje.indexOf('data-card="dia-origem"');
  assert.ok(ini >= 0, "card De onde veio o dia presente");
  const fim = hoje.indexOf('data-card="spark"', ini);
  return hoje.slice(ini, fim > ini ? fim : undefined);
}

test("com contribuições: total no card, barras/% e ordem na Hoje", () => {
  const hoje = renderHojeDemo(JSON.parse(JSON.stringify(fixture)));
  const card = trechoCardDia(hoje);
  assert.ok(hoje.indexOf('data-card="rentabilidade"') <
    hoje.indexOf('data-card="dia-origem"'),
    "Rentabilidade antes de De onde veio o dia");
  assert.ok(card.includes("Resultado líquido do dia"),
    "total repetido no cabeçalho do card");
  assert.ok(/Resultado líquido do dia <b class="[^"]*"><span class="money">\+R\$ 700/.test(card),
    "total é o mesmo resultado_dia da fixture");
  assert.ok(card.includes("data-dia-grupo"), "seletor presente com linhas");
  assert.ok(card.includes("dia-linha"), "barras presentes");
  assert.ok(card.includes("do resultado</small>"), "% do resultado preservado");
  assert.ok(!/NaN|undefined/.test(hoje), "Hoje sem NaN/undefined");
});

test("sem contribuições: card visível, total, estado vazio, sem seletor", () => {
  const dados = JSON.parse(JSON.stringify(fixture));
  const swing = dados.abas.Swing;
  const col = swing[0].indexOf("Resultado do Dia");
  swing.slice(1).forEach((linha) => { linha[col] = 0; });
  const hoje = renderHojeDemo(dados);
  const card = trechoCardDia(hoje);
  assert.ok(hoje.indexOf('data-card="rentabilidade"') <
    hoje.indexOf('data-card="dia-origem"'),
    "ordem padrão preservada também no estado vazio");
  assert.ok(/Resultado líquido do dia <b class="[^"]*"><span class="money">R\$ 0/.test(card),
    "total zero exibido no card");
  assert.ok(card.includes("Sem contribuições diferentes de zero hoje."),
    "estado vazio claro");
  assert.ok(/(\d+) de \1 posições ficaram sem movimento/.test(card),
    "todas as posições contadas sem movimento");
  assert.ok(!card.includes("data-dia-grupo"),
    "seletor oculto sem linhas (preferência salva preservada)");
  assert.ok(!card.includes("dia-linha"), "sem barras no estado vazio");
  assert.ok(!/mercado fechado/i.test(card),
    "não afirma mercado fechado sem fonte");
  assert.ok(!/NaN|undefined/.test(hoje), "Hoje sem NaN/undefined");
});

test("privacidade borra o total do card como os demais R$", () => {
  assert.ok(html.includes("body.priv .money{filter:blur(9px)"),
    "CSS de privacidade borra .money");
  assert.ok(html.includes('sMoney(D.kpis.resultado_dia)'),
    "total usa sMoney, que envolve o valor em .money");
  const hoje = renderHojeDemo(JSON.parse(JSON.stringify(fixture)));
  const card = trechoCardDia(hoje);
  assert.ok(/dia-total[\s\S]*?<span class="money">/.test(card),
    "total renderizado dentro de .money");
  assert.ok(html.includes("carteira-hoje-ordem"),
    "ordem manual salva continua respeitada pelo arrastar");
});

console.log(`\n${passed} testes ok`);
