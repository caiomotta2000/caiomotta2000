// Aba Crescimento x Fernando (pedido do Caio, 29/12/2026): comparação
// com a carteira de ações do Fernando Marx, gravada na aba "Fernando"
// da planilha pela consulta diária. Dados 100% fictícios.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
let passed = 0;
function test(nome, fn) { fn(); passed++; console.log("ok -", nome); }
function perto(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= tol, msg + ": " + a + " vs " + b);
}

const Modelo = require("../carteira/js/modelo.js");
const Calculo = require("../carteira/js/calculo.js");
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));

const ABA_FERNANDO = [
  ["Carteira Fernando Marx — composição consultada"],
  ["Fonte", "https://exemplo.invalid/fonte"],
  ["Aba de origem", "Fernando Marx (fictício)"],
  ["Última consulta", "29/12/2026 21:13 (America/Sao_Paulo)"],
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
  ["Pós fixado (LFT)", "-", 90],
  [],
  ["Histórico de consultas"],
  ["Data", "Soma ações", "Soma renda fixa", "Mudou? / resumo"],
  ["29/12/2026 21:13", 85, 90, "Primeira consulta."]
];

test("parser da aba Fernando lê blocos por rótulo e metadados", () => {
  const F = Modelo.normalizarFernando(ABA_FERNANDO);
  assert.ok(F);
  assert.strictEqual(F.ultimaConsulta,
    "29/12/2026 21:13 (America/Sao_Paulo)");
  assert.strictEqual(F.acoes.length, 4);
  assert.strictEqual(F.acoes[0].ativo, "ACAO1");
  assert.strictEqual(F.acoes[0].peso, 50);
  assert.strictEqual(F.acoes[0].detalhe, "10,5");
  assert.strictEqual(F.somaAcoes, 85);
  assert.strictEqual(F.rendaFixa.length, 1);
  assert.strictEqual(F.somaRendaFixa, 90);
  // Fração (0,5) também vira pontos percentuais.
  const frac = JSON.parse(JSON.stringify(ABA_FERNANDO));
  frac[9][2] = 0.5;
  assert.strictEqual(Modelo.normalizarFernando(frac).acoes[0].peso, 50);
});

test("aba Fernando ausente ou irreconhecível devolve null", () => {
  assert.strictEqual(Modelo.normalizarFernando(undefined), null);
  assert.strictEqual(Modelo.normalizarFernando([["x"]]), null);
  assert.strictEqual(Modelo.normalizarFernando(
    [["Fonte", "x"], ["outra", "coisa"]]), null);
  const modelo = Modelo.normalizar(fixture.abas);
  assert.strictEqual(modelo.fernando, null);
  assert.strictEqual(Calculo.fernandoResumo(modelo), null);
});

test("comparação: pesos, desvio, ajuste, sobreposição e lados únicos", () => {
  const abas = Object.assign({}, fixture.abas,
    { Fernando: ABA_FERNANDO });
  const modelo = Modelo.normalizar(abas);
  const F = Calculo.fernandoResumo(modelo);
  assert.ok(F);
  // Fixture: Crescimento ACAO1 120 mil + ACAO2 80 mil = 200 mil.
  perto(F.patrimonioCrescimento, 200000, 0.01, "patrimônio Crescimento");
  assert.strictEqual(F.nCaio, 2);
  assert.strictEqual(F.nFernando, 3, "caixa dele fora da contagem");
  perto(F.sobreposicaoPct, 60, 0.01, "só ACAO1 sobrepõe (60%)");
  const por = {};
  F.linhas.forEach((l) => { por[l.ativo] = l; });
  perto(por.ACAO1.pesoCaio, 60, 0.01, "peso ACAO1");
  perto(por.ACAO1.desvio, 10, 0.01, "desvio ACAO1");
  perto(por.ACAO1.ajusteRs, -20000, 0.01, "vender 20 mil p/ igualar");
  assert.strictEqual(por.ACAO1.precoMedioFernando, "10,5");
  perto(por.ACAO2.pesoFernando, 0, 0.01, "sem correspondência: peso 0");
  perto(por.ACAO2.ajusteRs, -80000, 0.01, "ajuste ACAO2");
  perto(por.ACAO3.pesoCaio, 0, 0.01, "ele tem, você não tem: peso 0");
  perto(por.ACAO3.ajusteRs, 40000, 0.01, "comprar 40 mil p/ igualar");
  assert.deepStrictEqual(F.soCaio.map((l) => l.ativo), ["ACAO2"]);
  assert.deepStrictEqual(F.soFernando.map((l) => l.ativo).sort(),
    ["ACAO3", "Caixa", "FICT11"]);
  perto(F.concentracaoCaio.top3, 100, 0.01, "top3 Caio");
  perto(F.concentracaoFernando.top3, 80, 0.01, "top3 Fernando c/ notional");
  perto(F.concentracaoFernando.top5, 80, 0.01, "top5 Fernando");
});

test("notional de put e caixa dele ficam fora do ajuste", () => {
  const abas = Object.assign({}, fixture.abas,
    { Fernando: ABA_FERNANDO });
  const F = Calculo.fernandoResumo(Modelo.normalizar(abas));
  const fict = F.linhas.filter((l) => l.ativo === "FICT11")[0];
  assert.strictEqual(fict.notional, true);
  assert.strictEqual(fict.ajusteRs, null, "notional sem ajuste de compra");
  const caixa = F.linhas.filter((l) => l.ativo === "Caixa")[0];
  assert.strictEqual(caixa.caixaRef, true);
  assert.strictEqual(caixa.ajusteRs, null, "caixa é referência");
});

test("aba Fernando na barra de 8, leitura opcional e privacidade", () => {
  const nav = html.match(/<nav id="nav"[\s\S]*?<\/nav>/)[0];
  const rotulos = [...nav.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)]
    .map((m) => [m[1], m[2]]);
  assert.deepStrictEqual(rotulos, [
    ["hoje", "Hoje"], ["alocacao", "Alocação"], ["cenarios", "Cenários"],
    ["performance", "Perf."], ["upside", "Upside"],
    ["fernando", "Crescimento"], ["decisoes", "Decisões"],
    ["historico", "Histórico"]
  ]);
  assert.ok(html.includes('id="tab-fernando"'));
  assert.ok(html.includes("CarteiraCalculo.fernandoResumo"));
  assert.ok(html.includes("\"'Fernando'!A1:D200\""),
    "leitura somente-leitura da aba Fernando");
  assert.ok(html.includes("spreadsheets.readonly"));
  assert.ok(html.includes("notional de put"));
  assert.ok(html.includes("Você tem, ele não tem"));
  assert.ok(html.includes("Ele tem, você não tem"));
  assert.ok(html.includes("Renda fixa do Fernando (referência)"));
  assert.ok(html.includes('src="js/calculo.js?v=20261229-6"'),
    "cache-busting subiu junto com os módulos");
});

/* Renderização em DOM falso com a aba Fernando fictícia injetada na
 * fixture: a aba nova renderiza sem NaN e com os blocos esperados. */
const vm = require("node:vm");
test("renderiza a aba Fernando em DOM falso, sem NaN/undefined", () => {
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
      querySelectorAll: (sel) => sel === "#nav button" ? navBtns : [],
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
    innerWidth: 800, innerHeight: 600
  };
  ctx.window = ctx;
  const demo = JSON.parse(JSON.stringify(fixture));
  demo.abas.Fernando = ABA_FERNANDO;
  ctx.__V2_DEMO__ = demo;
  vm.createContext(ctx);
  for (const mod of ["contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  inline.forEach((codigo) => vm.runInContext(codigo, ctx));
  const conteudo = elementos["tab-fernando"].innerHTML;
  assert.ok(conteudo.length > 500, "aba Fernando renderizou");
  assert.ok(!/NaN|undefined/.test(conteudo), "sem NaN/undefined");
  assert.ok(conteudo.includes("<h2>Crescimento") &&
    conteudo.includes("info-btn"), "título com botão (i)");
  assert.ok(conteudo.includes("sobreposição"));
  assert.ok(conteudo.includes("ACAO3"));
  assert.ok(conteudo.includes("notional de put"));
  assert.ok(conteudo.includes("Renda fixa do Fernando (referência)"));
  assert.ok(conteudo.includes("29/12/2026 21:13"),
    "data da última consulta exibida");
  elementos["tab-fernando"].hidden = true;
  elementos["tab-hoje"].hidden = false;
  navBtns[5].click();
  assert.strictEqual(elementos["tab-fernando"].hidden, false);
  assert.strictEqual(elementos["tab-hoje"].hidden, true);
});

console.log("\n" + passed + " testes da aba Fernando passaram");
