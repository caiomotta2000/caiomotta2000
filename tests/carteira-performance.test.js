/* Aba Performance — funções puras de calculo.js.
 * Dados 100% fictícios (fixture da Fase 0 + objetos montados à mão,
 * com contas conferidas no comentário de cada teste).
 * Rodar da raiz do repositório:  node tests/carteira-performance.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Calculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const Modelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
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

/* Mesma série sintética de carteira-calculo.test.js:
 * retornos mensais nov/25..mar/26 e curva base 100 de out/25. */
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
  retorno_anual: [
    { ano: "2025*", carteira: 1, cdi: 2, ibov: -1 },
    { ano: "2026 até 16/03", carteira: 4, cdi: 2.5, ibov: 7.1 }
  ]
};
const modelo = { rentabilidade: [
  { data: "2025-10-31", cota: 100 }, { data: "2025-11-28", cota: 102 },
  { data: "2025-12-31", cota: 101 }, { data: "2026-01-30", cota: 103.02 },
  { data: "2026-02-27", cota: 103.02 }, { data: "2026-03-16", cota: 105.0804 }
] };
/* Crescimento sintético: cota 100 -> 110 (+10%), CDI fator 1 -> 1,0458
 * (+4,58%), capital 150 mil -> 190 mil com aportes de 50 mil e resgate
 * de 10 mil no caminho. */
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

test("periodosPerformance só oferece o que a série sustenta", () => {
  const ps = Calculo.periodosPerformance(D.retorno_mensal);
  assert.deepStrictEqual(ps.map((p) => p.id), ["1m", "3m", "ano", "tudo"]);
  assert.deepStrictEqual(ps.map((p) => [p.de, p.ate]), [
    ["2026-03", "2026-03"], ["2026-01", "2026-03"],
    ["2026-01", "2026-03"], ["2025-11", "2026-03"]
  ]);
  const longa = Array.from({ length: 14 }, (_, i) => {
    const t = 2025 * 12 + i;
    return { mes: Math.floor(t / 12) + "-" + String(t % 12 + 1).padStart(2, "0"),
      carteira: 1, cdi: 1, ipca: 0.4 };
  });
  assert.deepStrictEqual(
    Calculo.periodosPerformance(longa).map((p) => p.id),
    ["1m", "3m", "6m", "12m", "ano", "tudo"]);
  assert.deepStrictEqual(Calculo.periodosPerformance([]), []);
});

test("riscoSerie: drawdown com datas, volatilidade e retorno/vol", () => {
  // Cota 100 -> 110 -> 99 -> 108,9: queda máxima 99/110-1 = -10%,
  // drawdown atual 108,9/110-1 = -1%.
  const r = Calculo.riscoSerie([
    { data: "2026-01-01", valor: 100 }, { data: "2026-02-01", valor: 110 },
    { data: "2026-03-01", valor: 99 }, { data: "2026-04-01", valor: 108.9 }
  ], [
    { mes: "2026-02", valor: 10 }, { mes: "2026-03", valor: -10 },
    { mes: "2026-04", valor: 10 }
  ]);
  perto(r.drawdownMaximo.pct, -10, 0.001, "drawdown máximo");
  assert.strictEqual(r.drawdownMaximo.picoData, "2026-02-01");
  assert.strictEqual(r.drawdownMaximo.valeData, "2026-03-01");
  perto(r.drawdownAtual.pct, -1, 0.001, "drawdown atual");
  // Retornos [10,-10,10]: média 3,33; desvio amostral 11,547;
  // vol anualizada = 11,547 x raiz(12) = 40,0.
  perto(r.volatilidadeAnualizada, 40, 0.01, "vol anualizada");
  // Composto 1,1x0,9x1,1 = 1,089 em 3 meses; anualizado = 1,089^4-1.
  perto(r.retornoAnualizado, 40.64, 0.01, "retorno anualizado");
  perto(r.retornoVolatilidade, 1.016, 0.01, "retorno/vol");
  assert.strictEqual(r.melhorMes.valor, 10);
  assert.strictEqual(r.piorMes.mes, "2026-03");
  // Menos de 3 meses: sem volatilidade inventada.
  const curto = Calculo.riscoSerie(
    [{ data: "2026-01-01", valor: 100 }, { data: "2026-02-01", valor: 101 }],
    [{ mes: "2026-02", valor: 1 }]);
  assert.strictEqual(curto.volatilidadeAnualizada, null);
  assert.strictEqual(curto.retornoVolatilidade, null);
});

test("crescimentoPerformance: retorno, CDI, fluxos e drawdown", () => {
  const tudo = Calculo.crescimentoPerformance(cresc, "2025-11", "2026-03");
  perto(tudo.retorno, 10, 0.001, "cota 100 -> 110");
  perto(tudo.cdi, 4.58, 0.001, "CDI do período");
  perto(tudo.excessoCdi, 5.42, 0.001, "excesso vs CDI");
  perto(tudo.ibov, 6, 0.001, "Ibov 100k -> 106k");
  assert.strictEqual(tudo.patrimonio, 200000);
  assert.strictEqual(tudo.capital, 190000);
  assert.strictEqual(tudo.lucroVsCapital, 10000);
  assert.strictEqual(tudo.fluxos.aportes, 50000);
  assert.strictEqual(tudo.fluxos.resgates, 10000);
  assert.strictEqual(tudo.fluxos.liquido, 40000);
  // Queda da cota de 102 (nov) para 101 (dez) = -0,98%.
  perto(tudo.risco.drawdownMaximo.pct, -0.98, 0.01, "drawdown Crescimento");
  assert.strictEqual(tudo.curva[0].cota, 100);
  perto(tudo.curva[tudo.curva.length - 1].cota, 110, 0.001, "curva renormalizada");
  // Janeiro isolado: base é o fechamento de dezembro (101 -> 104).
  const jan = Calculo.crescimentoPerformance(cresc, "2026-01", "2026-01");
  perto(jan.retorno, 104 / 101 * 100 - 100, 0.001, "janeiro do Crescimento");
  assert.strictEqual(jan.fluxos.aportes, 20000);
  assert.strictEqual(
    Calculo.crescimentoPerformance(cresc, "2024-01", "2024-06"), null);
  assert.strictEqual(Calculo.crescimentoPerformance(null, "2026-01", "2026-03"), null);
});

test("performanceResumo: tabela, curva renormalizada e comparação", () => {
  const p = Calculo.performanceResumo(D, modelo, cresc, "tudo");
  assert.strictEqual(p.selecionado.id, "tudo");
  const desde = p.total.tabela.filter((l) => l.de === "2025-11")[0];
  // 1,02 x 0,9902 x 1,02 x 1,00 x 1,02 - 1 = 5,08%; CDI 4,58%.
  perto(desde.carteira, 5.08, 0.01, "carteira desde o início");
  perto(desde.cdi, 4.58, 0.01, "CDI desde o início");
  perto(desde.excessoCdi, 0.50, 0.01, "excesso em p.p.");
  perto(desde.ibov, 6, 0.01, "Ibov desde o início");
  assert.strictEqual(desde.selecionado, true);
  // Sem linha de 12 meses: a série só tem 5.
  assert.ok(!p.total.tabela.some((l) => l.rotulo === "12 meses"));
  assert.strictEqual(p.total.curva[0].carteira, 100);
  perto(p.total.curva[p.total.curva.length - 1].carteira, 105.1, 0.01,
    "curva base 100 no fim");
  // Risco do período: pico nov (102), vale dez (101) = -0,98%.
  perto(p.total.risco.drawdownMaximo.pct, -0.98, 0.01, "drawdown total");
  perto(p.total.risco.drawdownAtual.pct, 0, 0.001, "no topo, sem drawdown");
  assert.strictEqual(p.total.risco.piorMes.mes, "2025-12");
  // Comparação lado a lado nos períodos comuns.
  const compTudo = p.comparacao.filter((c) => c.id === "tudo")[0];
  perto(compTudo.total, 5.08, 0.01, "comparação total");
  perto(compTudo.crescimento, 10, 0.001, "comparação Crescimento");
  perto(compTudo.cdi, 4.58, 0.01, "comparação CDI");
  const comp1m = p.comparacao.filter((c) => c.id === "1m")[0];
  perto(comp1m.crescimento, 110 / 104 * 100 - 100, 0.001,
    "Crescimento em março (104 -> 110)");
  // Contribuição por classe não é sustentada pelos dados: fica fora.
  assert.strictEqual(p.contribuicao, null);
  // Período inválido cai no "tudo".
  assert.strictEqual(
    Calculo.performanceResumo(D, modelo, cresc, "12m").selecionado.id, "tudo");
});

test("performanceResumo sobre a fixture bate com a caracterização", () => {
  const HOJE = Math.round((Date.UTC(2026, 2, 16) - Date.UTC(1899, 11, 30)) / 86400000);
  const prep = Modelo.preparar(JSON.parse(JSON.stringify(fixture.abas)),
    { hojeSerial: HOJE, mercado: { b3: true, ny: true } });
  function fakeSheet(v) {
    const nc = v.reduce((m, r) => Math.max(m, r.length), 0);
    return { getLastRow: () => v.length, getLastColumn: () => nc,
      getRange: (r, c, nr, ncol) => ({ getValues: () => {
        const out = [];
        for (let i = r - 1; i < r - 1 + nr; i++) {
          const row = v[i] || [], o = [];
          for (let j = c - 1; j < c - 1 + ncol; j++) {
            o.push(row[j] === undefined ? "" : row[j]);
          }
          out.push(o);
        }
        return out;
      } }) };
  }
  function partes(d, tz) {
    const o = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric",
      month: "2-digit", day: "2-digit" }).formatToParts(d)
      .forEach((x) => { o[x.type] = x.value; });
    return o;
  }
  const Df = Calculo.criar({
    SpreadsheetApp: { openById: () => ({
      getSheetByName: (n) => fakeSheet(prep.abas[n] || [[]]) }) },
    Utilities: { formatDate: (d, tz, f) => {
        const o = partes(d, tz);
        return f.replace("yyyy", o.year).replace("MM", o.month).replace("dd", o.day);
      }, sleep: () => {} },
    CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
    UrlFetchApp: { fetch: (url) => {
      const dados = url.includes("4391") ? fixture.bcb.cdiMensal4391
        : url.includes("433") ? fixture.bcb.ipcaMensal433
        : fixture.bcb.cdiDiario12;
      return { getResponseCode: () => 200,
        getContentText: () => JSON.stringify(dados) };
    } },
    Logger: { log: () => {} }
  }).getPainelDados();
  const cdiF = {};
  fixture.bcb.cdiDiario12.forEach((o) => {
    const q = o.data.split("/");
    cdiF[q[2] + q[1] + q[0]] = parseFloat(o.valor) / 100;
  });
  const cr = Calculo.crescimentoResumo(prep.abas, cdiF);
  const p = Calculo.performanceResumo(Df, prep.modelo, cr, "tudo");
  const desde = p.total.tabela.filter((l) => l.de === "2025-11")[0];
  perto(desde.carteira, 5.08, 0.01, "fixture: carteira desde o início");
  perto(p.crescimento.retorno, 10, 0.001, "fixture: Crescimento +10%");
  perto(p.crescimento.cdi, 4.58, 0.01, "fixture: CDI do Crescimento");
});

test("aba Performance na barra de 8 itens, Histórico coerente", () => {
  const nav = html.match(/<nav id="nav"[\s\S]*?<\/nav>/)[0];
  const rotulos = [...nav.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)]
    .map((m) => [m[1], m[2]]);
  assert.deepStrictEqual(rotulos, [
    ["hoje", "Hoje"], ["alocacao", "Alocação"], ["cenarios", "Cenários"],
    ["performance", "Perf."], ["upside", "Upside"],
    ["fernando", "Crescimento"], ["decisoes", "Decisões"],
    ["historico", "Histórico"]
  ]);
  assert.ok(html.includes('id="tab-performance"'));
  assert.ok(html.includes("CarteiraCalculo.performanceResumo"));
  assert.ok(html.includes("Crescimento — performance própria"));
  assert.ok(html.includes("Comparativo: total x Crescimento x CDI"));
  // Histórico e IR mantém IR e paridade; curva/retornos migraram.
  assert.ok(html.includes("IR do swing — estimativa"));
  assert.ok(html.includes("Paridade com a v1"));
  const historico = html.slice(html.indexOf("function renderHistorico"),
    html.indexOf("function renderTudo"));
  assert.ok(!historico.includes("Retorno mensal"),
    "retorno mensal saiu do Histórico");
  assert.ok(!historico.includes("Curva base 100"),
    "curva saiu do Histórico");
  // Leitura da planilha intacta: mesmos intervalos e escopo somente-leitura.
  assert.ok(html.includes('"Swing!A1:BZ"'));
  assert.ok(html.includes("spreadsheets.readonly"));
});

console.log("\n" + passed + " testes de performance passaram");
