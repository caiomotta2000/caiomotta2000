/* De onde veio o dia (30/12/2026): atribuição do resultado do dia
 * por ativo/classe/objetivo. Dados fictícios, contas à mão.
 * Rodar da raiz: node tests/carteira-dia-origem.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Calculo = require(path.join(__dirname, "..", "carteira", "js",
  "calculo.js"));
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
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

console.log(`\n${passed} testes ok`);
