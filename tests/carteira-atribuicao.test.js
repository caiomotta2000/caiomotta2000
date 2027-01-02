/* Atribuição de performance v2.9 — cálculo puro + superfície.
 * Dados 100% fictícios, contas conferidas à mão nos comentários.
 * Rodar da raiz: node tests/carteira-atribuicao.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const C = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const html = fs.readFileSync(path.join(__dirname, "..", "carteira",
  "index.html"), "utf8");
const versao = fs.readFileSync(path.join(__dirname, "..", "carteira",
  "js", "versao.js"), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
function perto(a, b, tol, msg) {
  assert.ok(a != null && Math.abs(a - b) <= (tol || 0.0001),
    (msg || "") + " " + a + " != " + b);
}

/* Dia fictício: base início = (545000-5000)+(405000+5000)+(50000-0)
 * = 1.000.000. RF +5.000 => +0,50 p.p.; RV -5.000 => -0,50 p.p.;
 * Caixa 0 => 0. Retorno do dia 0% (perto de zero de propósito). */
const modeloDia = { posicoes: [
  { ativo: "CDB FICT", classe: "Renda Fixa", objetivo: "Reserva",
    moeda: "Real", valor: 545000, resultadoDia: 5000 },
  { ativo: "ACAO FICT", classe: "Renda Variável", objetivo: "Índice",
    moeda: "Real", valor: 300000, resultadoDia: -9000 },
  { ativo: "ETF FICT", classe: "Renda Variável", objetivo: "Crescimento",
    moeda: "Dolar", valor: 105000, resultadoDia: 4000 },
  { ativo: "CAIXA FICT", classe: "Caixa", objetivo: "Caixa",
    moeda: "Real", valor: 50000, resultadoDia: 0 }
], alvos: { classes: [
  { classe: "Renda Fixa", alvo: 0.55 },
  { classe: "Renda Variável", alvo: 0.40 },
  { classe: "Caixa", alvo: 0.05 }
] } };
const diario = { ibovHoje: -2, ultimoFechamento: "2026-03-16" };
const D = { kpis: { patrimonio: 1005000, resultado_dia: 0 },
  retorno_mensal: [
    { mes: "2026-01", carteira: 2, cdi: 1, ipca: 0.5 },
    { mes: "2026-02", carteira: -1, cdi: 1, ipca: 0.4 },
    { mes: "2026-03", carteira: 3, cdi: 0.5, ipca: null }
  ],
  curva_base100: [
    { mes: "2025-12", carteira: 100, cdi: 100, ipca: 100, ibov: 100 },
    { mes: "2026-01", carteira: 102, cdi: 101, ipca: 100.5, ibov: 104 },
    { mes: "2026-02", carteira: 101, cdi: 102, ipca: 100.9, ibov: 102 },
    { mes: "2026-03", carteira: 104, cdi: 102.5, ipca: null, ibov: 106 }
  ] };

test("dia: impactos por classe fecham com retorno (sinal e caixa zero)", () => {
  const A = C.atribuicaoPerformance(D, modeloDia, diario, "dia", "classe",
    { resultadoExibido: 0 });
  assert.strictEqual(A.estado, "ok");
  perto(A.baseRs, 1000000); perto(A.retornoPp, 0);
  const por = {}; A.linhas.forEach((l) => { por[l.nome] = l; });
  perto(por["Renda Fixa"].impactoPp, 0.5);
  perto(por["Renda Variável"].impactoPp, -0.5);
  perto(por["Caixa"].impactoPp, 0);
  perto(por["Caixa"].pesoInicioPct, 5);
  perto(por["Renda Variável"].retornoGrupoPct, -5000 / 410000 * 100);
  assert.strictEqual(A.fechamento.fecha, true);
  perto(A.fechamento.somaPp + A.fechamento.residuoPp, A.retornoPp);
  assert.strictEqual(A.fechamento.toleranciaPp, 0.01);
  assert.strictEqual(A.denominador,
    "p.p. do patrimônio no início do dia");
});

test("dia perto de zero: p.p. válido, sem explodir (denominador é a base)", () => {
  const A = C.atribuicaoPerformance(D, modeloDia, diario, "dia", "classe",
    { resultadoExibido: 10 });
  perto(A.retornoPp, 0.001);
  A.linhas.forEach((l) => assert.ok(Math.abs(l.impactoPp) <= 0.5));
  perto(A.fechamento.residuoPp, 0.001);
  assert.strictEqual(A.fechamento.fecha, true);
});

test("dia positivo e negativo: sinal acompanha a contribuição", () => {
  const m = { posicoes: [
    { ativo: "A", classe: "Renda Variável", moeda: "Real",
      valor: 110000, resultadoDia: 10000 },
    { ativo: "B", classe: "Renda Fixa", moeda: "Real",
      valor: 890000, resultadoDia: -10000 }
  ], alvos: { classes: [] } };
  const pos = C.atribuicaoPerformance(D, m, diario, "dia", "classe",
    { resultadoExibido: 20000 });
  assert.ok(pos.linhas[0].impactoPp > 0);
  assert.ok(pos.linhas[pos.linhas.length - 1].impactoPp < 0);
  perto(pos.fechamento.somaPp, 0); perto(pos.fechamento.residuoPp, 2);
  perto(pos.retornoPp, 2);
  const neg = C.atribuicaoPerformance(D, m, diario, "dia", "classe",
    { resultadoExibido: -20000 });
  perto(neg.retornoPp, -2); perto(neg.fechamento.residuoPp, -2);
  assert.strictEqual(neg.fechamento.fecha, true);
});

test("dia por moeda: preço+câmbio juntos, fechamento igual", () => {
  const A = C.atribuicaoPerformance(D, modeloDia, diario, "dia", "moeda",
    { resultadoExibido: 0 });
  const por = {}; A.linhas.forEach((l) => { por[l.nome] = l; });
  perto(por["Dolar"].impactoPp, 0.4);
  perto(por["Real"].impactoPp, -0.4);
  assert.strictEqual(A.fechamento.fecha, true);
  assert.ok(A.efeitosNaoSeparaveis.some((e) =>
    e.nome === "Câmbio puro" && e.estado === "lacuna" &&
    /PTAX/.test(e.serieNecessaria)));
});

test("benchmarks do dia: Ibov referência, CDI/IPCA null, alvo governante", () => {
  const A = C.atribuicaoPerformance(D, modeloDia, diario, "dia", "classe",
    { resultadoExibido: 0,
      alvosClasse: { "Renda Variável": 35 } });
  perto(A.benchmarks.ibov, -2);
  assert.strictEqual(A.benchmarks.cdi, null);
  assert.strictEqual(A.benchmarks.ipca, null);
  perto(A.benchmarks.excessoIbovPp, 2);
  const rv = A.linhas.find((l) => l.nome === "Renda Variável");
  perto(rv.alvoPct, 35);
  perto(rv.desvioPesoPp, 41 - 35);
  perto(rv.benchmark.excessoGrupoPp, rv.retornoGrupoPct + 2);
  const rf = A.linhas.find((l) => l.nome === "Renda Fixa");
  assert.strictEqual(rf.benchmark.retornoPct, null);
  assert.ok(/CDI do dia/.test(rf.benchmark.nome));
});

test("mês: CDI + excesso não decomposto = retorno da cota, R$ aprox.", () => {
  const A = C.atribuicaoPerformance(D, modeloDia, diario, "mes", "classe");
  assert.strictEqual(A.estado, "ok");
  perto(A.retornoPp, 3);
  perto(A.linhas[0].impactoPp, 0.5);
  perto(A.linhas[1].impactoPp, 2.5);
  assert.strictEqual(A.linhas[1].lacuna, true);
  assert.strictEqual(A.fechamento.fecha, true);
  const base = 1005000 / 1.03;
  perto(A.baseRs, base, 0.01);
  perto(A.linhas[0].contribuicaoRs + A.linhas[1].contribuicaoRs,
    A.totalRs, 0.01);
  perto(A.benchmarks.excessoCdiPp, 2.5);
  assert.ok(A.serieNecessariaClasse.includes("valor por classe"));
});

test("ano: composto jan–mar, IPCA só até fev, parcial declarado se falta mês", () => {
  const A = C.atribuicaoPerformance(D, modeloDia, diario, "ano", "classe");
  const cart = (1.02 * 0.99 * 1.03 - 1) * 100;
  const cdi = (1.01 * 1.01 * 1.005 - 1) * 100;
  perto(A.retornoPp, cart, 0.0001);
  perto(A.benchmarks.cdi, cdi, 0.0001);
  perto(A.benchmarks.excessoCdiPp, cart - cdi, 0.0001);
  assert.strictEqual(A.benchmarks.ipcaAte, "2026-02");
  assert.strictEqual(A.completo, true);
  const curto = { kpis: D.kpis, retorno_mensal: D.retorno_mensal.slice(1),
    curva_base100: D.curva_base100 };
  const B = C.atribuicaoPerformance(curto, modeloDia, diario, "ano",
    "classe");
  assert.strictEqual(B.completo, false);
});

test("lacunas: alocação/seleção/câmbio/caixa nunca viram número", () => {
  for (const per of ["dia", "mes", "ano"]) {
    const A = C.atribuicaoPerformance(D, modeloDia, diario, per, "classe",
      { resultadoExibido: 0 });
    assert.strictEqual(A.efeitosNaoSeparaveis.length, 4);
    A.efeitosNaoSeparaveis.forEach((e) => {
      assert.strictEqual(e.estado, "lacuna");
      assert.ok(e.serieNecessaria.length > 10);
      assert.strictEqual(e.impactoPp, undefined);
    });
  }
});

test("vazio/lacuna sem fonte: estado declarado, sem throw", () => {
  const A = C.atribuicaoPerformance({}, { posicoes: [] }, null, "mes",
    "classe");
  assert.strictEqual(A.estado, "vazio");
  assert.deepStrictEqual(A.linhas, []);
  const B = C.atribuicaoPerformance(D, { posicoes: [
    { ativo: "X", classe: "Caixa", moeda: "Real", valor: 0,
      resultadoDia: 0 }] }, diario, "dia", "classe");
  assert.strictEqual(B.estado, "lacuna");
  const Cc = C.atribuicaoPerformance(null, null, null, "lixo", "lixo");
  assert.strictEqual(Cc.estado, "vazio");
});

test("períodos só os sustentados e contexto atual rotulado", () => {
  const A = C.atribuicaoPerformance({ kpis: {} }, modeloDia, diario,
    "mes", "classe");
  assert.deepStrictEqual(A.periodos.map((p) => p.id), ["dia"]);
  assert.strictEqual(A.estado, "vazio");
  const B = C.atribuicaoPerformance(D, modeloDia, diario, "mes", "classe");
  perto(B.contextoAtual.caixaPesoAtualPct, 5);
  perto(B.contextoAtual.moedaEstrangeiraPesoAtualPct,
    10.5);
});

test("não altera cálculo existente: atribuicaoDia e % do resultado intactos", () => {
  const A = C.atribuicaoDia(modeloDia, 0, "classe", 12);
  perto(A.total, 0);
  A.linhas.forEach((l) => assert.strictEqual(l.pctResultado, null));
  assert.ok(html.includes("contribuição / |resultado líquido|") ||
    html.includes("% do resultado"));
});

test("superfície: card em Performance, seletores, detalhe, lacuna, (i)", () => {
  for (const trecho of ["Atribuição de performance", "data-atr-periodo",
    "data-atr-grupo", "data-atr-linha", "aria-expanded",
    "esc(A.denominador)", "Não separável na fonte",
    "Fechamento: soma dos", "tolerância 0,01 p.p.",
    "CDI/IPCA do dia —", "atribuicaoHtml()"])
    assert.ok(html.includes(trecho), trecho);
  const iPerf = html.indexOf("function renderPerformance()");
  const iCard = html.indexOf("atribuicaoHtml()", iPerf);
  const iRet = html.indexOf("Retornos por período", iPerf);
  assert.ok(iRet > iPerf && iCard > iRet,
    "atribuição abaixo do resumo de retornos");
});

test("privacidade: R$ da atribuição via sMoney/.money, alvos 44px+", () => {
  const ini = html.indexOf("function atribuicaoHtml()");
  const fim = html.indexOf("function ligarAtribuicao", ini);
  const trecho = html.slice(ini, fim);
  assert.ok(trecho.includes("sMoney(A.totalRs)"));
  assert.ok(trecho.includes("sMoney(l.contribuicaoRs)"));
  assert.ok(!/brl\(/.test(trecho), "sem R$ cru fora de .money");
  assert.ok(html.includes("body.priv .money{filter:blur(9px)"));
  assert.ok(/\.atr-linha\{[^}]*min-height:52px/.test(html));
  assert.ok(html.includes(".atr-fill,") &&
    /prefers-reduced-motion:reduce/.test(html));
});

test("versão 2.9.0, changelog e cache-busting coerentes", () => {
  assert.ok(versao.includes('PAINEL_VERSAO = "2.9.0"'));
  assert.ok(versao.includes('versao: "2.9.0"'));
  assert.ok(versao.includes("Atribuição de performance na aba Performance"));
  const queries = [...html.matchAll(/js\/[\w-]+\.js\?v=([\d-]+)/g)]
    .map((m) => m[1]);
  assert.ok(queries.length >= 5 &&
    queries.every((q) => q === "20270102-2"), queries.join(","));
});

console.log("\n" + passed + " testes de atribuição passaram");
