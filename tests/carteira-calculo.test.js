/* Fase 2 da migração da Carteira v2 — funções puras de calculo.js.
 * Dados 100% fictícios (fixture da Fase 0 + objetos montados à mão).
 * Rodar da raiz do repositório:  node tests/carteira-calculo.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Calculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const Modelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
function perto(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= (tol || 0.01), (msg || "") + " " + a + " != " + b);
}
const HOJE = Math.round((Date.UTC(2026, 2, 16) - Date.UTC(1899, 11, 30)) / 86400000);
const prep = Modelo.preparar(JSON.parse(JSON.stringify(fixture.abas)),
  { hojeSerial: HOJE, mercado: { b3: true, ny: true } });

/* D montado com os valores congelados na caracterização da Fase 0. */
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
    { mes: "2025-10", carteira: 100, cdi: 100, ipca: 100, ibov: 100 },
    { mes: "2025-11", carteira: 102, cdi: 101, ipca: 100.5, ibov: 102 },
    { mes: "2025-12", carteira: 101, cdi: 102, ipca: 101, ibov: 99 },
    { mes: "2026-01", carteira: 103, cdi: 103, ipca: 101.4, ibov: 103 },
    { mes: "2026-02", carteira: 103, cdi: 104.1, ipca: 101.7, ibov: 104 },
    { mes: "2026-03", carteira: 105.1, cdi: 104.6, ipca: null, ibov: 106 }
  ],
  alocacao_classe: [
    { classe: "Renda Fixa", atual: 50, alvo: 55, valor: 500400, ajuste_rs: 49600 },
    { classe: "Renda Variável", atual: 45, alvo: 40, valor: 450000, ajuste_rs: -50000 },
    { classe: "Caixa", atual: 5, alvo: 5, valor: 49600, ajuste_rs: 400 }
  ],
  subclasses: [
    { sub: "RF Reserva", atual: 30, alvo: 33 },
    { sub: "RF Longo Prazo", atual: 20, alvo: 22 },
    { sub: "RV Crescimento", atual: 20, alvo: 20 },
    { sub: "RV Índice", atual: 15, alvo: 10 },
    { sub: "RV Swing", atual: 10, alvo: 10 }
  ]
};

test("periodoResumo compõe carteira/CDI, Ibov pela curva e ganho real", () => {
  const r = Calculo.periodoResumo(D, "2025-11", "2026-03");
  perto(r.carteira, 5.08, 0.01, "carteira nov-mar");
  perto(r.cdi, 4.58, 0.01, "cdi nov-mar");
  perto(r.ibov, 6, 0.01, "ibov 100 -> 106");
  perto(r.ipca, 1.71, 0.01, "ipca nov-fev");
  assert.strictEqual(r.ipcaAte, "2026-02");
  perto(r.ganhoReal, 1.29, 0.01, "ganho real");
  const parcial = Calculo.periodoResumo(D, "2026-01", "2026-02");
  perto(parcial.carteira, 2, 0.01, "carteira jan-fev");
  perto(parcial.ibov, 104 / 99 * 100 - 100, 0.01, "ibov jan-fev pela curva");
});

test("diarioResumo e crescimentoResumo batem com a caracterização", () => {
  const dia = Calculo.diarioResumo(prep.abas);
  assert.strictEqual(dia.hoje.resultado, 700);
  perto(dia.mes.rs, 19400, 0.01, "mês do bloco Dia");
  assert.strictEqual(dia.positivos, 5);
  assert.strictEqual(dia.melhor.data, "2025-12-31");
  assert.strictEqual(dia.pior.data, "2025-12-10");
  const cdiDiario = {};
  fixture.bcb.cdiDiario12.forEach((o) => {
    const p = o.data.split("/");
    cdiDiario[p[2] + p[1] + p[0]] = parseFloat(o.valor) / 100;
  });
  const cr = Calculo.crescimentoResumo(prep.abas, cdiDiario);
  assert.strictEqual(cr.total, 200000);
  assert.strictEqual(cr.resultadoDia, 400);
  perto(cr.retorno, 10, 0.01, "retorno Crescimento");
  perto(cr.cdi, 4.58, 0.01, "cdi Crescimento");
  assert.strictEqual(cr.fluxoLiquido, 40000);
  assert.strictEqual(cr.ultimo.capital, 190000);
});

/* Aporte de 100 mil sobre patrimônio de 1 mi -> novo 1,1 mi.
 * Necessidades por classe: RF 0,55x1,1mi-500.400=104.600; RV acima do alvo;
 * Caixa 0,05x1,1mi-49.600=5.400. Soma 110.000 > aporte: distribui na
 * proporção da necessidade -> RF 95.091, Caixa 4.909. */
test("simularAporte só compra, fecha o aporte e aproxima do alvo", () => {
  const s = Calculo.simularAporte(D, 100000);
  assert.strictEqual(s.patrimonioDepois, 1100000);
  assert.deepStrictEqual(s.ordensClasse.map((o) => [o.nome, o.comprar]),
    [["Renda Fixa", 95091], ["Caixa", 4909]]);
  assert.strictEqual(
    s.ordensSubclasse.reduce((x, o) => x + o.comprar, 0), 100000);
  assert.ok(!s.ordensSubclasse.some((o) => o.nome === "RV Índice"),
    "subclasse acima do alvo não recebe aporte");
  const zero = Calculo.simularAporte(D, 0);
  assert.deepStrictEqual(zero.ordensClasse, []);
});

test("swingResumo: idade dos abertos e realizado FIFO por mês", () => {
  const s = Calculo.swingResumo(prep.modelo, "2026-03-16");
  assert.deepStrictEqual(s.abertos.map((a) => [a.ativo, a.idadeDias]),
    [["SWING1", 42], ["SWING2", 14]]);
  assert.strictEqual(s.realizado.length, 1);
  assert.strictEqual(s.realizado[0].ativo, "SWING3");
  assert.strictEqual(s.realizado[0].lucro, 2000); // vendeu 12.000, custou 10.000
  assert.deepStrictEqual(s.realizadoPorMes, [{ mes: "2026-02", lucro: 2000 }]);
  assert.strictEqual(s.realizadoTotal, 2000);
});

test("caixaParado: excesso sobre o alvo e custo de oportunidade", () => {
  const c = Calculo.caixaParado(D, 1);
  assert.strictEqual(c.valor, 49600);
  assert.strictEqual(c.excesso, 0); // 49.600 < 5% de 1 mi
  assert.strictEqual(c.custoOportunidadeMes, 0);
  const D2 = JSON.parse(JSON.stringify(D));
  D2.alocacao_classe[2].alvo = 3;
  const c2 = Calculo.caixaParado(D2, 1);
  assert.strictEqual(c2.excesso, 19600);
  assert.strictEqual(c2.custoOportunidadeMes, 196);
});

test("painel roda sobre calculo.js e não embute mais getPainelDados", () => {
  const html = fs.readFileSync(
    path.join(__dirname, "..", "carteira", "v1", "index.html"), "utf8");
  assert.ok(html.includes('<script src="../js/calculo.js?v=20270101-2"></script>'));
  assert.ok(!html.includes("function getPainelDados()"),
    "cálculo saiu do index.html");
  assert.ok(html.includes("CarteiraCalculo.periodoResumo"));
  assert.ok(html.includes("CarteiraCalculo.diarioResumo"));
  assert.ok(html.includes("CarteiraCalculo.crescimentoResumo"));
});

test("irSwingResumo: isenção de 20 mil, 15% e compensação de prejuízo", () => {
  // Fixture: venda de fev/2026 de 12.000 com lucro de 2.000 -> isenta.
  const ir = Calculo.irSwingResumo(prep.modelo);
  assert.strictEqual(ir.meses.length, 1);
  assert.strictEqual(ir.meses[0].isento, true);
  assert.strictEqual(ir.meses[0].darfEstimado, 0);
  // Modelo sintético: prejuízo em jan, lucro tributável em fev.
  const modelo = {
    lotes: [{ ativo: "FICT", objetivo: "Swing", aberto: false }],
    movimentacoes: [
      { data: "2025-12-10", ativo: "FICT", operacao: "Compra", quantidade: 1000, liquido: -50000 },
      { data: "2026-01-15", ativo: "FICT", operacao: "Venda", quantidade: 500, liquido: 20000 },
      { data: "2026-02-15", ativo: "FICT", operacao: "Venda", quantidade: 500, liquido: 40000 }
    ]
  };
  const ir2 = Calculo.irSwingResumo(modelo);
  // Jan: vendeu 20.000 (isento), lucro -5.000 vira prejuízo acumulado.
  assert.strictEqual(ir2.meses[0].isento, true);
  assert.strictEqual(ir2.meses[0].lucro, -5000);
  // Fev: vendeu 40.000, lucro 15.000 - 5.000 compensados = base 10.000.
  assert.strictEqual(ir2.meses[1].isento, false);
  assert.strictEqual(ir2.meses[1].darfEstimado, 1500);
  assert.strictEqual(ir2.prejuizoAcumulado, 0);
});

console.log("\n" + passed + " testes de cálculo passaram");
