/* Fase 0 da migração da Carteira v2 — testes de caracterização.
 *
 * Congela os números que o cálculo ATUAL do painel produz sobre uma fixture
 * 100% fictícia (tests/fixtures/carteira-fixture.json), para as fases seguintes
 * provarem paridade. Não reescreve o cálculo: extrai de carteira/v1/index.html o
 * cálculo real (carteira/js/calculo.js desde a Fase 2), o trecho do loader que descarta linhas
 * futuras (com relógio fixo em 16/03/2026, bolsas abertas) e os renderizadores
 * do bloco Dia e do Crescimento (DOM falso, Chart falso, BCB falso).
 *
 * Anti-circularidade: os números centrais também são conferidos por conta
 * independente a partir da fixture (soma das posições, peso, desvio, variação
 * da cota, ganho real, resultado do dia/mês, Crescimento), nos comentários.
 *
 * Não caracterizado aqui (precisa de navegador/login/clock real): login Google,
 * leitura real da Sheets API, zeragem do Resultado do Dia com bolsa fechada,
 * desenho dos gráficos e formatação visual. O comparador de período da tela
 * (compor/ibovRet/ganho real) é conferido à mão sobre retorno_mensal/curva
 * congelados, que são a entrada dele.
 *
 * Rodar da raiz do repositório:  node tests/carteira-caracterizacao.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "v1", "index.html"), "utf8");
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
function perto(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= (tol || 0.01), (msg || "") + " " + a + " != " + b);
}

/* ---------- harness: shims mínimos, cálculo real extraído ---------- */
function fakeSheet(v) {
  const nc = v.reduce((m, r) => Math.max(m, r.length), 0);
  return {
    getLastRow: () => v.length,
    getLastColumn: () => nc,
    getRange: (r, c, nr, ncol) => ({ getValues: () => {
      const out = [];
      for (let i = r - 1; i < r - 1 + nr; i++) {
        const row = v[i] || [], o = [];
        for (let j = c - 1; j < c - 1 + ncol; j++) o.push(row[j] === undefined ? "" : row[j]);
        out.push(o);
      }
      return out;
    } })
  };
}
function partes(d, tz) {
  const p = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
  return p;
}
const Utilities = {
  formatDate: (d, tz, f) => {
    const p = partes(d, tz);
    return f.replace("yyyy", p.year).replace("MM", p.month).replace("dd", p.day);
  },
  sleep: () => {}
};
const CacheService = { getScriptCache: () => ({ get: () => null, put: () => {} }) };
const UrlFetchApp = { fetch: (url) => {
  let dados = [];
  if (url.includes("bcdata.sgs.4391")) dados = fixture.bcb.cdiMensal4391;
  else if (url.includes("bcdata.sgs.433")) dados = fixture.bcb.ipcaMensal433;
  else if (url.includes("bcdata.sgs.12")) dados = fixture.bcb.cdiDiario12;
  return { getResponseCode: () => 200, getContentText: () => JSON.stringify(dados) };
} };

// Loader real (feriados + relógio + zeragem por bolsa fechada + descarte de
// linhas futuras), com o relógio fixo numa segunda-feira de bolsas abertas.
let abas = JSON.parse(JSON.stringify(fixture.abas));
const trechoLoader = html.slice(html.indexOf("var FER_B3"),
  html.indexOf("if (window.__validarAbas)"));
class DataFixa extends Date {
  constructor(...a) { super(...(a.length ? a : ["2026-03-16T15:00:00Z"])); }
  static now() { return Date.parse("2026-03-16T15:00:00Z"); }
}
const CarteiraModelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
abas = new Function("abas", "window", "Date", trechoLoader + ";return abas;")(
  abas, { CarteiraModelo }, DataFixa);

const SpreadsheetApp = {
  openById: () => ({ getSheetByName: (n) => fakeSheet(abas[n] || [[]]) })
};
// Fase 2: o cálculo mora em carteira/js/calculo.js (movido verbatim do
// index.html); as dependências falsas são injetadas na fábrica.
const CarteiraCalculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const getPainelDados = CarteiraCalculo.criar({
  SpreadsheetApp, Utilities, CacheService, UrlFetchApp,
  Logger: { log: () => {} }
}).getPainelDados;
const D = getPainelDados();

// Renderizadores Dia/Crescimento com DOM falso capturando textos e gráficos.
function renderizar(nome) {
  const i = html.indexOf("window." + nome);
  const src = html.slice(html.lastIndexOf("<script>", i) + 8, html.indexOf("</script>", i));
  const els = {};
  const document = {
    documentElement: {},
    getElementById: (id) => els[id] || (els[id] = {
      textContent: "", innerHTML: "", style: {}, nextElementSibling: null,
      value: id === "dd-janela" ? "30" : "", addEventListener: () => {}
    })
  };
  const charts = [];
  class Chart {
    constructor(el, cfg) {
      charts.push({ labels: cfg.data.labels,
        datasets: cfg.data.datasets.map((d) => ({ label: d.label, data: d.data })) });
    }
    destroy() {}
  }
  class XHR {
    open(m, u) { this.url = u; }
    send() { this.status = 200; this.responseText = JSON.stringify(fixture.bcb.cdiDiario12); }
  }
  const Hark = { labels: { values: false, ends: false } };
  const window = { Hark, CarteiraCalculo, matchMedia: () => ({ matches: false }) };
  new Function("window", "document", "Chart", "getComputedStyle", "matchMedia",
    "XMLHttpRequest", "Hark", src + ";return window." + nome + ";")(
    window, document, Chart, () => ({ getPropertyValue: () => " " }),
    () => ({ matches: false }), XHR, Hark)(abas);
  return { els, charts };
}
const diario = renderizar("__renderDiario");
const cresc = renderizar("__renderCresc");

/* ---------- fixture e loader ---------- */
test("fixture é fictícia e o loader descarta as linhas futuras", () => {
  assert.ok(fixture._descricao.includes("fictícia"));
  // Rentabilidade: cabeçalho + 9 linhas reais; a de 2099 sai. Idem Crescimento.
  assert.strictEqual(abas["Rentabilidade"].length, 10);
  assert.strictEqual(abas["Cota Crescimento"].length, 7);
  assert.strictEqual(D.asof, "16/03/2026");
});

/* ---------- KPIs: snapshot + conta à mão ----------
 * Posições abertas da fixture (R$): 300.000 + 200.000 + 400 + 100.000 +
 * 50.000 + 120.000 + 80.000 + 60.000 + 40.000 + 49.600 (caixa) = 1.000.000.
 * O lote SWING3 está Fechado e não entra. Lucro: 20+10+0+10+0+20-10+10-5
 * (mil) = 55.000. Dia: 300+100+0-300-200+1200-800+600-200 = 700.
 * Aportes finais 940.000 -> ganho vs. aportes 60.000. Cota final 105,0804.
 * Drawdown: pico 102 (nov) -> fundo 98 (10/dez) = -3,92% -> -3,9. */
test("KPIs congelados e conferidos à mão", () => {
  assert.deepStrictEqual(D.kpis, {
    patrimonio: 1000000, aportes: 940000, ganho_vs_aportes: 60000,
    lucro_consolidado: 55000, cota: 105.08, rent_2026: 4, cdi_2026: 2.5,
    ibov_2026: 7.1, resultado_dia: 700, max_drawdown: -3.9
  });
  const sw = fixture.abas["Swing"];
  const ix = (n) => sw[0].indexOf(n);
  const soma = sw.slice(1)
    .filter((r) => r[ix("Status")] === "Aberto")
    .reduce((s, r) => s + r[ix("Valor Atual")], 0);
  assert.strictEqual(soma, D.kpis.patrimonio);
  perto(98 / 102 - 1, D.kpis.max_drawdown / 100, 0.001, "drawdown à mão");
});

/* ---------- séries: mensal, anual, curva, patrimônio x aportes ----------
 * Cota fecha out 100, nov 102 (+2%), dez 101 (-0,98%), jan 103,02 (+2%),
 * fev 103,02 (0%), mar 105,0804 (+2%). Aporte de nov tem outlier 999.999
 * no meio do mês: o fechamento usa 880.000 (limparAportes_).
 * 2026: 105,0804/101 - 1 = 4,04% -> 4,0; Ibov 106/99 - 1 = 7,07% -> 7,1;
 * CDI jan-mar 1,01 x 1,01 x 1,005 - 1 = 2,52% -> 2,5. */
test("retorno mensal, anual, curva base 100 e patrimônio x aportes", () => {
  assert.deepStrictEqual(D.retorno_mensal, [
    { mes: "2025-11", carteira: 2, cdi: 1, ipca: 0.5 },
    { mes: "2025-12", carteira: -0.98, cdi: 1, ipca: 0.5 },
    { mes: "2026-01", carteira: 2, cdi: 1, ipca: 0.4 },
    { mes: "2026-02", carteira: 0, cdi: 1, ipca: 0.3 },
    { mes: "2026-03", carteira: 2, cdi: 0.5, ipca: null }
  ]);
  assert.deepStrictEqual(D.retorno_anual, [
    { ano: "2025*", carteira: 1, ibov: -1, cdi: 2 },
    { ano: "2026 até 16/03", carteira: 4, ibov: 7.1, cdi: 2.5 }
  ]);
  assert.deepStrictEqual(D.curva_base100, [
    { mes: "2025-10", carteira: 100, cdi: 100, ipca: 100, ibov: 100 },
    { mes: "2025-11", carteira: 102, cdi: 101, ipca: 100.5, ibov: 102 },
    { mes: "2025-12", carteira: 101, cdi: 102, ipca: 101, ibov: 99 },
    { mes: "2026-01", carteira: 103, cdi: 103, ipca: 101.4, ibov: 103 },
    { mes: "2026-02", carteira: 103, cdi: 104.1, ipca: 101.7, ibov: 104 },
    { mes: "2026-03", carteira: 105.1, cdi: 104.6, ipca: null, ibov: 106 }
  ]);
  assert.deepStrictEqual(D.patrimonio_vs_aportes, [
    { mes: "2025-10", patrimonio: 900000, aportes: 850000 },
    { mes: "2025-11", patrimonio: 930000, aportes: 880000 },
    { mes: "2025-12", patrimonio: 915000, aportes: 880000 },
    { mes: "2026-01", patrimonio: 960000, aportes: 910000 },
    { mes: "2026-02", patrimonio: 965000, aportes: 910000 },
    { mes: "2026-03", patrimonio: 1000000, aportes: 940000 }
  ]);
  // variação da cota num trecho simples, à mão: jan = 103,02/101 - 1 = 2%
  perto(103.02 / 101 - 1, 0.02, 1e-9, "cota de janeiro à mão");
});

/* Período e ganho real são compostos na tela a partir de retorno_mensal
 * (compor/real em __renderPainel). Conferência à mão sobre a série congelada:
 * carteira nov-fev = 1,02 x 0,9902 x 1,02 x 1 = 1,03020; IPCA nov-fev =
 * 1,005 x 1,005 x 1,004 x 1,003 = 1,01709; ganho real = 1,03020/1,01709-1
 * = 1,29%. Março fica fora do ganho real porque o IPCA de mar não saiu. */
test("ganho real do período conferido à mão sobre a série congelada", () => {
  const compor = (rows, k) =>
    (rows.reduce((p, d) => p * (1 + d[k] / 100), 1) - 1) * 100;
  const comIpca = D.retorno_mensal.filter((d) => d.ipca != null);
  const ip = compor(comIpca, "ipca"), cart = compor(comIpca, "carteira");
  const real = ((1 + cart / 100) / (1 + ip / 100) - 1) * 100;
  perto(cart, 3.02, 0.01, "carteira nov-fev");
  perto(ip, 1.71, 0.01, "ipca nov-fev");
  perto(real, 1.29, 0.01, "ganho real nov-fev");
  // período inteiro nov-mar: carteira 1,02 x 0,9902 x 1,02 x 1 x 1,02
  perto(compor(D.retorno_mensal, "carteira"), 5.08, 0.01, "carteira nov-mar");
  perto(compor(D.retorno_mensal, "cdi"), 4.58, 0.01, "cdi nov-mar");
});

/* ---------- alocação, subclasses, posições, concentração ----------
 * RF = 500.400 (50,0%), alvo 55% -> ajuste +49.600. RV = 450.000 (45%),
 * alvo 40% -> -50.000. Caixa = 49.600 (5,0%), alvo 5% -> +400.
 * Peso da ACAO1 = 120.000/1.000.000 = 12%. Top5 sem caixa =
 * 300+200+120+100+80 = 800 mil = 80%. Top10 sem caixa = 950.400 = 95,0%.
 * n_ativos = 8 (sem caixa e sem a posição de R$ 400, abaixo de 0,05%). */
test("alocação por classe e subclasse, com desvios e ajustes", () => {
  assert.deepStrictEqual(D.alocacao_classe, [
    { classe: "Renda Fixa", atual: 50, alvo: 55, valor: 500400, ajuste_rs: 49600 },
    { classe: "Renda Variável", atual: 45, alvo: 40, valor: 450000, ajuste_rs: -50000 },
    { classe: "Caixa", atual: 5, alvo: 5, valor: 49600, ajuste_rs: 400 }
  ]);
  assert.deepStrictEqual(D.subclasses, [
    { sub: "RF Reserva", atual: 30, alvo: 33 },
    { sub: "RF Longo Prazo", atual: 20, alvo: 22 },
    { sub: "RV Crescimento", atual: 20, alvo: 20 },
    { sub: "RV Índice", atual: 15, alvo: 10 },
    { sub: "RV Swing", atual: 10, alvo: 10 }
  ]);
  const rf = D.alocacao_classe[0];
  perto(rf.atual - rf.alvo, -5, 0.01, "desvio RF à mão");
  assert.strictEqual(rf.ajuste_rs, Math.round(0.55 * 1000000 - 500400));
});

test("posições, concentração e distribuições", () => {
  assert.deepStrictEqual(
    D.posicoes.map((p) => [p.ativo, p.valor, p.peso, p.lucro, p.lucro_pct]),
    [["CDB FICT1", 300000, 30, 20000, 7.1],
     ["TESOURO FICT", 200000, 20, 10000, 5.3],
     ["ACAO1", 120000, 12, 20000, 20],
     ["ETF FICT11", 100000, 10, 10000, 11.1],
     ["ACAO2", 80000, 8, -10000, -11.1],
     ["SWING1", 60000, 6, 10000, 20],
     ["ETFINT FICT", 50000, 5, 0, 0],
     ["@@Caixa BRL", 49600, 5, 0, 0],
     ["SWING2", 40000, 4, -5000, -11.1]]);
  assert.ok(!D.posicoes.some((p) => p.ativo === "TROCO FICT"),
    "posição abaixo do peso mínimo fica fora da lista");
  assert.ok(!D.posicoes.some((p) => p.ativo === "SWING3"),
    "lote fechado não vira posição");
  assert.deepStrictEqual(D.concentracao, { top5: 80, top10: 95, n_ativos: 8 });
  perto(120000 / 1000000 * 100, D.posicoes[2].peso, 0.01, "peso ACAO1 à mão");
  assert.deepStrictEqual(D.corretora, [["BTG", 55], ["Avenue", 25], ["XP", 20]]);
  assert.deepStrictEqual(D.moeda, [["Real", 75], ["Dólar", 25]]);
  assert.deepStrictEqual(D.regiao, [["Brasil", 75], ["Exterior", 25]]);
  assert.deepStrictEqual(D.tipo, [["CDB/LCI/LCA", 30], ["Ação", 30],
    ["Tesouro Direto", 20], ["ETF", 15], ["Caixa", 5]]);
});

/* ---------- movimentações ---------- */
test("fluxo mensal e últimas ordens", () => {
  const comMovimento = D.fluxo_mensal.filter((f) => f.ordens > 0);
  assert.deepStrictEqual(comMovimento, [
    { mes: "2025-11", compras: 30000, vendas: 0, ordens: 1 },
    { mes: "2026-01", compras: 30000, vendas: 0, ordens: 2 },
    { mes: "2026-02", compras: 50000, vendas: 12000, ordens: 2 },
    { mes: "2026-03", compras: 45000, vendas: 5000, ordens: 2 }
  ]);
  assert.strictEqual(D.ultimas_ordens.length, 7);
  assert.deepStrictEqual(D.ultimas_ordens[0], {
    data: "10/03/2026", ativo: "ETF FICT11", operacao: "Venda", qtd: 200,
    preco: 25, liquido_rs: 5000, corretora: "BTG"
  });
});

/* ---------- bloco Dia ----------
 * Hoje = soma do Resultado do Dia aberto = 700; % = 700/(1.000.000-700).
 * Histórico: R$ do dia = Total do dia anterior x variação da cota.
 * Março: 13/03 cota parada (0) e 16/03 970.000 x 2% = 19.400.
 * Melhor dia 31/12: 890.000 x (101/98-1) = 27.245. Pior 10/12:
 * 930.000 x (98/102-1) = -36.471. Dias positivos: 5 de 8. */
test("bloco Dia: hoje, mês, melhor/pior dia e série histórica", () => {
  assert.strictEqual(diario.els["dd-hoje"].textContent, "+R$ 700");
  assert.strictEqual(diario.els["dd-hoje-l"].textContent, "Hoje, ao vivo (+0,07%)");
  assert.strictEqual(diario.els["dd-mes"].textContent, "+R$ 19.400");
  assert.strictEqual(diario.els["dd-mes-l"].textContent, "No mês até 16/03 (+2,00%)");
  assert.strictEqual(diario.els["dd-pos"].textContent, "5 de 8");
  assert.ok(diario.els["cap-dd-hist"].innerHTML.includes("Melhor dia 31/12 (+R$ 27.245)"));
  assert.ok(diario.els["cap-dd-hist"].innerHTML.includes("pior 10/12 (−R$ 36.471)"));
  assert.deepStrictEqual(diario.charts[0].labels,
    ["Crescimento", "Swing", "Reserva", "Longo Prazo", "Caixa", "Índice"]);
  assert.deepStrictEqual(diario.charts[0].datasets[0].data, [400, 400, 300, 100, 0, -500]);
  assert.deepStrictEqual(diario.charts[1].datasets[0].data,
    [9000, 9059, -36471, 27245, 18300, 0, 0, 19400]);
  perto(970000 * 0.02, 19400, 0.01, "resultado de março à mão");
});

/* ---------- Crescimento ----------
 * Posições Crescimento abertas: 120.000 + 80.000 = 200.000; dia 1200-800=400.
 * Cota 100 -> 110 = +10%. Ibov 100.000 -> 106.000 = +6%.
 * CDI diário fictício: 1,01^4 x 1,005 - 1 = 4,58%.
 * Capital investido: 150.000 +30.000 -10.000 +20.000 = 190.000.
 * Fluxos líquidos: +30.000 -10.000 +20.000 = +40.000. */
test("Crescimento: patrimônio, cota, resultado, fluxos e capital", () => {
  assert.strictEqual(cresc.els["cr-patr"].textContent, "R$ 200.000");
  assert.strictEqual(cresc.els["cr-cota"].textContent, "110,00");
  assert.strictEqual(cresc.els["cr-dia"].textContent, "+R$ 400");
  assert.strictEqual(cresc.els["cr-ret"].textContent, "+10,0%");
  assert.strictEqual(cresc.els["cr-cdi"].textContent, "+4,58%");
  assert.strictEqual(cresc.els["cr-ibov"].textContent, "+6,0%");
  assert.ok(cresc.els["cap-cr-fl"].textContent.includes("líquido +R$ 40.000"));
  assert.deepStrictEqual(cresc.charts[0].datasets.map((d) => d.data), [
    [100, 102, 101, 104, 104, 110],
    [100, 101, 102.01, 103.03, 104.06, 104.58],
    [100, 102, 99, 103, 104, 106]
  ]);
  assert.deepStrictEqual(cresc.charts[1].datasets.map((d) => d.data), [
    [150000, 185000, 172000, 195000, 196000, 200000],
    [150000, 180000, 170000, 190000, 190000, 190000]
  ]);
  perto(Math.pow(1.01, 4) * 1.005 - 1, 0.0458, 0.0001, "CDI Crescimento à mão");
});

console.log("\n" + passed + " testes de caracterização passaram");
