/* Aba Upside — funções puras de calculo.js + reconhecimento das
 * colunas reais da Swing no modelo. Dados 100% fictícios, contas
 * conferidas no comentário de cada teste.
 * Rodar da raiz do repositório:  node tests/carteira-upside.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Calculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const Modelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
const Contrato = require(path.join(__dirname, "..", "carteira", "js", "contrato.js"));
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
function perto(a, b, tol, msg) {
  assert.ok(a != null && Math.abs(a - b) <= (tol || 0.01),
    (msg || "") + " " + a + " != " + b);
}

/* À mão:
 * A: valor 120 mil, custo 100 mil, lucro 20 mil (+20% capturado,
 *    colchão 20/120 = 16,67%). Preço atual 60, Stop Gain 75 (+25% =>
 *    +30 mil), Stop Loss 48 (-20% => -24 mil), risco/retorno 1,25x.
 *    High52 72 => +20% até a máxima.
 * B: valor 80 mil, custo 100 mil, lucro -20 mil (-20%, breakeven
 *    20/80 = +25%). Atual 80, Stop Gain 100 (+25% => +20 mil),
 *    Stop Loss 64 (-20% => -16 mil), risco/retorno 1,25x.
 * C: 50 mil zerada, sem stops. Caixa: 50 mil (fora do ranking).
 * Patrimônio 300 mil; potencial total 50 mil = 16,67% do patrimônio;
 * downside total -40 mil; ganho bruto 20 mil, perda bruta -20 mil,
 * líquido 0, top5 = 100% do ganho bruto. */
const modelo = { swingTemAlvo: true, posicoes: [
  { ativo: "A", classe: "Renda Variável", objetivo: "Crescimento",
    corretora: "BTG", valor: 120000, entrada: 100000, lucro: 20000,
    resultadoDia: 500, lotes: [{ valor: 120000, precoAtual: 60,
      stopGain: 75, stopLoss: 48, posicaoFinal: 2000,
      ganhoEsperado: 30000, perdaEsperada: -24000, high52: 72 }] },
  { ativo: "B", classe: "Renda Variável", objetivo: "Swing",
    corretora: "BTG", valor: 80000, entrada: 100000, lucro: -20000,
    resultadoDia: -300, lotes: [{ valor: 80000, precoAtual: 80,
      stopGain: 100, stopLoss: 64, posicaoFinal: 1000,
      ganhoEsperado: 20000, perdaEsperada: -16000 }] },
  { ativo: "C", classe: "Renda Fixa", objetivo: "Reserva",
    corretora: "XP", valor: 50000, entrada: 50000, lucro: 0,
    resultadoDia: 0, lotes: [{ valor: 50000 }] },
  { ativo: "@@Caixa BRL", classe: "Caixa", objetivo: "Caixa",
    corretora: "BTG", valor: 50000, entrada: 50000, lucro: 0,
    resultadoDia: 0, lotes: [{ valor: 50000 }] }
] };

test("upsideResumo: potencial até o Stop Gain, downside e risco/retorno", () => {
  const U = Calculo.upsideResumo(modelo);
  const a = U.posicoes[0], b = U.posicoes[1];
  perto(a.potencialRs, 30000); perto(a.potencialPct, 25);
  perto(a.downsideRs, -24000); perto(a.downsidePct, -20);
  perto(a.riscoRetorno, 1.25); perto(a.ateMaximaPct, 20);
  perto(a.upsidePct, 20); perto(a.colchaoPct, 100 / 6);
  perto(b.potencialRs, 20000); perto(b.potencialPct, 25);
  perto(b.downsideRs, -16000); perto(b.riscoRetorno, 1.25);
  perto(b.upsidePct, -20); perto(b.breakevenPct, 25);
  perto(U.patrimonio, 300000);
  perto(U.potencialTotalRs, 50000);
  perto(U.potencialPctPatrimonio, 100 / 6);
  perto(U.downsideTotalRs, -40000);
  assert.strictEqual(U.comAlvo.length, 2);
  assert.strictEqual(U.semAlvo.length, 1);
  assert.strictEqual(U.semAlvo[0].ativo, "C");
  assert.strictEqual(U.lotesComAlvo, 2);
  assert.strictEqual(U.lotesAbertos, 3, "lotes sem caixa");
});

test("upsideResumo: capturado, concentração, placar e conferência da planilha", () => {
  const U = Calculo.upsideResumo(modelo);
  perto(U.ganhoBruto, 20000); perto(U.perdaBruta, -20000);
  perto(U.ganhoLiquido, 0); perto(U.concentracaoTop5, 100);
  assert.strictEqual(U.placar.ganhadoras.n, 1);
  assert.strictEqual(U.placar.perdedoras.n, 1);
  assert.strictEqual(U.placar.zeradas.n, 1);
  perto(U.posicoes[0].contribuicaoPct, 100);
  perto(U.posicoes[1].contribuicaoPct, -100);
  perto(U.ganhoEsperadoPlanilha, 50000);
  perto(U.perdaEsperadaPlanilha, -40000);
  perto(U.divergenciaGanhoPct, 0);
  perto(U.divergenciaPerdaPct, 0);
  const obj = U.porObjetivo.filter((g) => g.nome === "Crescimento")[0];
  perto(obj.potencialRs, 30000);
});

test("upsideResumo: posição em dólar usa a conversão implícita do lote", () => {
  // Valor em R$ 60 mil, preço atual US$ 10, Stop Gain US$ 12 (+20%),
  // 1.000 unidades: potencial é 20% de 60 mil = R$ 12 mil, não
  // (12-10) x 1.000 = 2 mil na moeda errada.
  const U = Calculo.upsideResumo({ swingTemAlvo: true, posicoes: [
    { ativo: "USD1", classe: "Renda Variável", objetivo: "Crescimento",
      corretora: "Avenue", valor: 60000, entrada: 50000, lucro: 10000,
      resultadoDia: 0, lotes: [{ valor: 60000, precoAtual: 10,
        stopGain: 12, stopLoss: 9, posicaoFinal: 1000 }] }
  ] });
  perto(U.posicoes[0].potencialRs, 12000);
  perto(U.posicoes[0].downsideRs, -6000);
  perto(U.posicoes[0].riscoRetorno, 2);
});

test("upsideResumo sem coluna de alvo: potencial null, nada inventado", () => {
  const U = Calculo.upsideResumo({ swingTemAlvo: false, posicoes: [
    { ativo: "X", classe: "Renda Variável", objetivo: "Swing",
      corretora: "BTG", valor: 90000, entrada: 100000, lucro: -10000,
      resultadoDia: 0, lotes: [{ valor: 90000 }] }
  ] });
  assert.strictEqual(U.temAlvo, false);
  assert.strictEqual(U.potencialTotalRs, null);
  assert.strictEqual(U.posicoes[0].potencialRs, null);
  assert.strictEqual(U.posicoes[0].riscoRetorno, null);
  perto(U.posicoes[0].breakevenPct, 100 / 9);
  assert.strictEqual(U.semAlvo.length, 1);
});

test("modelo reconhece as colunas reais da Swing e variantes seguras", () => {
  const cab = fixture.abas["Swing"][0];
  ["Stop Loss", "Stop Gain", "Preço Atual", "Posição Final",
   "Perda Esperada", "Ganho Esperado", "High52", "Low52"]
    .forEach((c) => assert.ok(cab.includes(c), c));
  assert.ok(Contrato.SCHEMA["Swing"].opcionais.includes("Stop Gain"));
  const m = Modelo.normalizar(fixture.abas);
  assert.strictEqual(m.swingTemAlvo, true);
  const acao1 = m.lotes.filter((l) => l.ativo === "ACAO1")[0];
  assert.strictEqual(acao1.stopGain, 75);
  assert.strictEqual(acao1.stopLoss, 48);
  assert.strictEqual(acao1.precoAtual, 60);
  assert.strictEqual(acao1.posicaoFinal, 2000);
  assert.strictEqual(acao1.ganhoEsperado, 30000);
  assert.strictEqual(acao1.high52, 72);
  // "Objetivo Alocação" nunca é alvo; "Alvo %" também não.
  assert.strictEqual(Modelo.indiceAlvo(["Objetivo Alocação", "Alvo %"]), -1);
  assert.strictEqual(Modelo.indiceAlvo(["Ativo", "Preço Alvo"]), 1);
  assert.strictEqual(Modelo.indiceAlvo(["Ativo", "Stop Gain"]), 1);
  // Layout sem as colunas opcionais continua válido.
  assert.deepStrictEqual(Contrato.validarAbas(fixture.abas), []);
});

test("upsideResumo sobre a fixture: potencial total conferido à mão", () => {
  // CDB 15 mil + Tesouro 10 + ETF 20 + ACAO1 30 + ACAO2 20 +
  // SWING1 12 + SWING2 12 = 119 mil sobre patrimônio de 1 milhão.
  const U = Calculo.upsideResumo(Modelo.normalizar(fixture.abas));
  perto(U.patrimonio, 1000000);
  perto(U.potencialTotalRs, 119000);
  perto(U.potencialPctPatrimonio, 11.9);
  perto(U.ganhoEsperadoPlanilha, 119000);
  perto(U.divergenciaGanhoPct, 0);
  assert.strictEqual(U.comAlvo.length, 7);
  assert.ok(U.semAlvo.some((p) => p.ativo === "ETFINT FICT"));
});

test("aba Upside na barra de 8 itens, leitura e privacidade intactas", () => {
  const nav = html.match(/<nav id="nav"[\s\S]*?<\/nav>/)[0];
  const rotulos = [...nav.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)]
    .map((m) => [m[1], m[2]]);
  assert.deepStrictEqual(rotulos, [
    ["hoje", "Hoje"], ["alocacao", "Alocação"], ["cenarios", "Cenários"],
    ["performance", "Perf."], ["upside", "Upside"],
    ["fernando", "Crescimento"], ["decisoes", "Decisões"],
    ["historico", "Histórico"]
  ]);
  assert.ok(html.includes('id="tab-upside"'));
  assert.ok(html.includes("CarteiraCalculo.upsideResumo"));
  assert.ok(html.includes("Potencial até o Stop Gain"));
  assert.ok(html.includes("Sem alvo definido"));
  assert.ok(html.includes("Melhores risco/retorno"));
  assert.ok(html.includes('"Swing!A1:BZ"'), "mesmo intervalo lido");
  assert.ok(html.includes("spreadsheets.readonly"));
  assert.ok(html.includes('src="js/calculo.js?v=20261230-1"'),
    "cache-busting subiu junto com os módulos");
});


test("consenso Preço Alvo: cruzamento, fontes e filtro de sanidade", () => {
  const U = Calculo.upsideResumo(Modelo.normalizar(fixture.abas));
  // ACAO1 120 mil x +30% = 36 mil; ACAO2 80 mil x +20% = 16 mil;
  // SWING1 60 mil x +10% = 6 mil. Total 58 mil.
  perto(U.consensoTotalRs, 58000);
  assert.deepStrictEqual(U.comConsenso.map((p) => p.ativo).sort(),
    ["ACAO1", "ACAO2", "SWING1"]);
  const acao1 = U.posicoes.filter((p) => p.ativo === "ACAO1")[0];
  perto(acao1.consenso.upsidePct, 30);
  assert.ok(acao1.consenso.fontes.some((f) => f.nome === "Caio" &&
    Math.abs(f.upsidePct - 50) < 0.01), "fonte Caio 90 vs 60 = +50%");
  // ETF (escala errada, +19.100%) e Tesouro (Preço Hoje 10x menor que
  // o da Swing) são suspeitos: fora do total e do ranking de consenso.
  assert.deepStrictEqual(U.suspeitos.map((x) => x.ativo).sort(),
    ["ETF FICT11", "TESOURO FICT"]);
  const etf = U.posicoes.filter((p) => p.ativo === "ETF FICT11")[0];
  assert.strictEqual(etf.consenso, null);
  assert.ok(etf.alvoSuspeito.motivos.length >= 1);
  assert.ok(html.includes("Alvo suspeito — conferir planilha"));
  assert.ok(html.includes("Consenso de analistas (aba Preço Alvo)"));
});

test("cenariosResumo: leitura de risco/retorno por horizonte", () => {
  const m = Modelo.normalizar(fixture.abas);
  assert.ok(m.cenarios, "blocos da aba Cenários reconhecidos por rótulo");
  assert.strictEqual(m.cenarios.cenarios.length, 4);
  const S = Calculo.cenariosResumo(m.cenarios, 12);
  assert.strictEqual(S.melhor.nome, "Pouso suave global");
  perto(S.melhor.retornoRealAtual, 14);
  assert.strictEqual(S.pior.nome, "Crise fiscal Brasil");
  perto(S.pior.retornoRealAtual, -2.9);
  perto(S.dispersaoPp, 16.9);
  assert.strictEqual(S.bateCdi, 2, "Base e Pouso suave batem o CDI");
  assert.strictEqual(S.metaPositiva, 3, "meta só tira na Recessão");
  const base = S.linhas[0];
  perto(base.metaAdicionaRs, 20000);
  perto(base.premissas["CDI médio no período"], 11);
  const S60 = Calculo.cenariosResumo(m.cenarios, 60);
  assert.strictEqual(S60.horizonte, 60);
  perto(S60.linhas[0].patrimonioAtual, 1762341);
  assert.strictEqual(Calculo.cenariosResumo(null, 12), null);
  assert.strictEqual(Modelo.normalizarCenarios([["x"]]), null,
    "layout irreconhecível vira null, não quebra");
  assert.ok(html.includes("Cenários e retorno esperado"));
  assert.ok(html.includes("não é previsão"));
  assert.ok(html.includes("'Preço Alvo'!A1:M200"));
  assert.ok(html.includes("'Cenários'!A1:AZ400"));
  assert.ok(html.includes(">Cenários</button>"));
});

console.log("\n" + passed + " testes da aba Upside passaram");
