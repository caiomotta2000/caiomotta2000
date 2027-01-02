/* Pacote v2.7: frescor, meta governante, aporte assistido,
 * listas mobile, iPad e gate. Dados 100% fictícios.
 * Rodar da raiz: node tests/carteira-pacote-v270.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Calculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
const versao = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "js", "versao.js"), "utf8");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

const D = {
  kpis: { patrimonio: 1000000 },
  alocacao_classe: [
    { classe: "Renda Variável", atual: 27, alvo: 25, valor: 270000, ajuste_rs: -20000 },
    { classe: "Renda Fixa", atual: 58, alvo: 62, valor: 580000, ajuste_rs: 40000 },
    { classe: "Multimercado", atual: 8, alvo: 8, valor: 80000, ajuste_rs: 0 },
    { classe: "Previdência", atual: 5.5, alvo: 5, valor: 55000, ajuste_rs: -5000 },
    { classe: "Caixa", atual: 8, alvo: 0, valor: 80000, ajuste_rs: -80000 }
  ],
  subclasses: [
    { sub: "RV Crescimento", atual: 21, alvo: 18.8 },
    { sub: "RV Índice", atual: 6, alvo: 6.2 },
    { sub: "RF Pós-Fixado", atual: 26, alvo: 27.9 }
  ]
};
const MODELO = { cenarios: { classes: [
  { classe: "Crescimento", mercado: "Renda Variável", valor: 210000, pctAtual: 21, meta: 24, metaOficial: 18.8, ajuste: 30000 },
  { classe: "Índice", mercado: "Renda Variável", valor: 60000, pctAtual: 6, meta: 6, metaOficial: 6.2, ajuste: 0 },
  { classe: "RF Pré-Fixado", mercado: "Renda Fixa", valor: 120000, pctAtual: 12, meta: 12, metaOficial: 11.2, ajuste: 0 },
  { classe: "RF Pós-Fixado", mercado: "Renda Fixa", valor: 260000, pctAtual: 26, meta: 26, metaOficial: 27.9, ajuste: 0 },
  { classe: "RF Inflação", mercado: "Renda Fixa", valor: 200000, pctAtual: 20, meta: 19, metaOficial: 22.9, ajuste: -10000 },
  { classe: "Multimercado", mercado: "Multimercado", valor: 80000, pctAtual: 8, meta: 7, metaOficial: 8, ajuste: -10000 },
  { classe: "Previdência", mercado: "Previdência", valor: 55000, pctAtual: 5.5, meta: 6, metaOficial: 5, ajuste: 5000 }
] } };

test("frescor ok separa leitura de fechamento sem inventar preço", () => {
  const f = Calculo.frescorDados({
    lidaEm: Date.parse("2027-01-01T20:32:00Z"),
    ultimoFechamento: "31/12/2026", hoje: "2027-01-01"
  });
  assert.strictEqual(f.estado, "ok");
  assert.strictEqual(f.ultimoFechamento, "2026-12-31");
  assert.strictEqual(f.idadeDias, 1);
  assert.strictEqual(f.temPrecoComTimestamp, false);
});

test("frescor parcial, defasado e erro têm estados próprios", () => {
  const base = { lidaEm: 1000, ultimoFechamento: "2026-12-31",
    hoje: "2027-01-01" };
  assert.strictEqual(Calculo.frescorDados(
    { ...base, parciais: ["Cenários: erro 404"] }).estado, "parcial");
  assert.strictEqual(Calculo.frescorDados(
    { ...base, hoje: "2027-01-08" }).estado, "defasado");
  assert.strictEqual(Calculo.frescorDados(
    { ...base, erro: "falha de rede" }).estado, "erro");
  assert.strictEqual(Calculo.frescorDados({}).estado, "parcial");
});

test("Hoje mostra frescor honesto e preserva última leitura boa", () => {
  assert.ok(html.includes("planilha lida às"));
  assert.ok(html.includes("último fechamento da série"));
  assert.ok(html.includes("não trazem timestamp de preço por posição"));
  assert.ok(html.includes("última leitura boa preservada"));
  assert.ok(html.includes("if (D) {"), "erro não derruba leitura boa");
  assert.ok(html.includes("anterior.D"), "processamento restaura estado");
  assert.ok(html.includes("resp.getContentText()"), "wrapper BCB correto");
  assert.ok(!html.includes("resp.getResponseText()"));
});

test("meta governante padrão oficial e seletor claro", () => {
  assert.ok(html.includes('var BASE_META = "oficial"'));
  assert.ok(html.includes('data-base-meta="oficial"'));
  assert.ok(html.includes('data-base-meta="simulador"'));
  assert.ok(html.includes(">Meta oficial</button>"));
  assert.ok(html.includes(">Meta do simulador</button>"));
  assert.ok(html.includes("resumoMetasHtml"));
  assert.ok(html.includes("Se alinhar na planilha"));
  assert.ok(html.includes("altera a planilha nem escolhe"));
});

test("todos os sinais usam a meta governante", () => {
  for (const trecho of [
    "alocacaoAtual().nivel1.forEach",       // alertas
    "var alocHoje = alocacaoAtual()",       // foco/donut
    "var A = alocacaoAtual()",              // Decisões
    "s.baseMeta()",                         // aporte
    "caixaItem.meta",                       // caixa
    "renderTudo();\n          mostrarToast(\"Sinais agora seguem a \""
  ]) assert.ok(html.includes(trecho), trecho);
  assert.ok(html.includes("meta do simulador é referência de projeção"));
});

test("aporte oficial só compra, fecha total e deixa sobra em caixa", () => {
  const s = Calculo.simularAporteDecisao(D, MODELO, 100000, "oficial");
  assert.strictEqual(s.base, "oficial");
  assert.strictEqual(s.patrimonioDepois, 1100000);
  assert.strictEqual(s.comprado + s.sobra, 100000);
  assert.ok(s.ordensClasse.every((o) => o.comprar > 0));
  assert.ok(s.ordensClasse.some((o) => o.nome === "Renda Fixa"));
  assert.strictEqual(s.ativoIndividualSustentado, false);
});

test("aporte segue meta do simulador quando ela governa", () => {
  const s = Calculo.simularAporteDecisao(D, MODELO, 100000, "simulador");
  assert.strictEqual(s.base, "simulador");
  assert.ok(s.ordensClasse.some((o) => o.nome === "Renda Variável"));
  assert.ok(s.classes.every((o) => o.alvo == null ||
    Math.abs(o.desvioDepois - (o.pctDepois - o.alvo)) < 0.001));
});

test("aporte respeita não mexer e ordem mínima", () => {
  const s = Calculo.simularAporteDecisao(D, MODELO, 100000, "oficial", {
    naoMexerClasses: ["Renda Fixa"], minimoOrdem: 5000
  });
  assert.ok(!s.ordensClasse.some((o) => o.nome === "Renda Fixa"));
  assert.ok(s.ordensClasse.every((o) => o.comprar >= 5000));
  assert.strictEqual(s.comprado + s.sobra, 100000);
});

test("aporte pode usar caixa excedente sem inflar patrimônio", () => {
  const s = Calculo.simularAporteDecisao(D, MODELO, 0, "oficial", {
    usarCaixaExcedente: true
  });
  assert.ok(s.caixaExcedente > 0);
  assert.strictEqual(s.patrimonioDepois, 1000000);
  assert.strictEqual(s.comprado + s.sobra, s.caixaUsado);
  assert.ok(s.caixaDepois >= 0);
});

test("aporte zero e restrições totais viram sobra, sem ordem inventada", () => {
  const zero = Calculo.simularAporteDecisao(D, MODELO, 0, "oficial");
  assert.deepStrictEqual(zero.ordensClasse, []);
  assert.strictEqual(zero.sobra, 0);
  const tudo = Calculo.simularAporteDecisao(D, MODELO, 50000, "oficial", {
    naoMexerClasses: ["Renda Variável", "Renda Fixa", "Multimercado",
      "Previdência", "Caixa"]
  });
  assert.deepStrictEqual(tudo.ordensClasse, []);
  assert.strictEqual(tudo.sobra, 50000);
  assert.strictEqual(tudo.caixaDepois, 130000);
});

test("subclasses não compram mais que a classe-mãe", () => {
  const s = Calculo.simularAporteDecisao(D, MODELO, 100000, "simulador");
  for (const classe of s.ordensClasse) {
    const soma = s.ordensSubclasse
      .filter((o) => o.classe === classe.nome)
      .reduce((t, o) => t + o.comprar, 0);
    assert.ok(soma <= classe.comprar + 1, classe.nome);
  }
});

test("subclasse inconsistente com a classe não vira ordem detalhada", () => {
  const modelo = JSON.parse(JSON.stringify(MODELO));
  modelo.cenarios.classes.forEach((c) => {
    if (c.classe === "Caixa") { c.valor = 150000; c.pctAtual = 15; }
  });
  const d = JSON.parse(JSON.stringify(D));
  d.alocacao_classe.forEach((c) => {
    if (c.classe === "Caixa") {
      c.valor = 49600; c.atual = 4.96; c.alvo = 5; c.ajuste_rs = 400;
    }
  });
  const s = Calculo.simularAporteDecisao(d, modelo, 100000, "oficial");
  assert.ok(s.classesSemSubclasseConsistente.includes("Caixa"));
  assert.ok(!s.ordensSubclasse.some((o) => o.classe === "Caixa"));
});

test("UI do aporte declara premissas, sobra e ausência de execução", () => {
  for (const trecho of ["Decisão assistida de aporte", "excedente sobre a ",
      "Não mexer:", "Ordem mínima", "Sobra", "Caixa depois",
      "ativo individual não é", "Simulação, sem execução",
      "Ordens sugeridas por classe", "Ordens sugeridas por subclasse"])
    assert.ok(html.includes(trecho), trecho);
});

test("tabelas largas viram lista empilhada no iPhone", () => {
  assert.ok(html.includes("@media (max-width:640px)"));
  assert.ok(html.includes(".tabela-desktop{display:none!important}"));
  assert.ok(html.includes(".lista-empilhada{display:grid}"));
  assert.ok(html.includes("function listaEmpilhadaHtml"));
  assert.ok(html.includes("principais || []).slice(0, 3)"));
  for (const rotulo of ["Retornos por período",
      "Comparativo total, Crescimento e CDI", "Desvio por classe",
      "Swing, lotes abertos", "IR do swing por mês", "Paridade com a v1"])
    assert.ok(html.includes(rotulo), rotulo);
});

test("iPad usa largura maior e grade de duas colunas", () => {
  assert.ok(html.includes("@media (min-width:700px)"));
  assert.ok(html.includes("body{max-width:1120px"));
  assert.ok(html.includes("grid-template-columns:repeat(2,minmax(0,1fr))"));
  assert.ok(html.includes("section:not([hidden])"));
  assert.ok(html.includes("#decisoes-extra,#historico-ir"));
  assert.ok(html.includes(".card-largo{grid-column:1/-1}"));
});

test("gate tem identidade, somente leitura e versão sem login", () => {
  assert.ok(html.includes('class="gate-marca"'));
  assert.ok(html.includes("Carteira do Caio"));
  assert.ok(html.includes("Somente leitura da planilha"));
  assert.ok(html.includes('id="gate-versao"'));
  assert.ok(html.includes('spreadsheets.readonly'));
});

test("privacidade e reduced motion cobrem superfícies novas", () => {
  assert.ok(html.includes("body.priv .money{filter:blur(9px)"));
  assert.ok(html.includes("s.money(o.comprar)"));
  assert.ok(html.includes("s.money(sim.sobra)"));
  assert.ok(html.includes("@media (prefers-reduced-motion:reduce)"));
  assert.ok(html.includes("min-height:64px"), "summary tocável");
  assert.ok(html.includes("min-height:44px"), "controles tocáveis");
});

test("versão 2.8.0, changelog e cache-busting coerentes", () => {
  assert.ok(versao.includes('PAINEL_VERSAO = "2.8.0"'));
  assert.ok(versao.includes('versao: "2.8.0"'));
  const queries = [...html.matchAll(/js\/\w+\.js\?v=([\d-]+)/g)]
    .map((m) => m[1]);
  assert.ok(queries.length >= 4 &&
    queries.every((q) => q === "20270102-1"));
});

console.log("\n" + passed + " testes do pacote v2.7 passaram");
