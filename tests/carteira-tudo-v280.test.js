/* Pacote v2.8 — 16 frentes, dados fictícios. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const P = require(path.join(__dirname, "..", "carteira", "js", "pacote-v280.js"));
const html = fs.readFileSync(path.join(__dirname, "..", "carteira", "index.html"), "utf8");
const versao = fs.readFileSync(path.join(__dirname, "..", "carteira", "js", "versao.js"), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
const classes = [
  { nome: "Renda Variável", valor: 450000, atual: 45, meta: 40, desvio: 5, ajuste: -50000 },
  { nome: "Renda Fixa", valor: 450000, atual: 45, meta: 55, desvio: -10, ajuste: 100000 },
  { nome: "Caixa", valor: 100000, atual: 10, meta: 5, desvio: 5, ajuste: -50000 }
];
const posicoes = [
  { ativo: "ACAO1", classe: "Renda Variável", tipo: "Ação", objetivo: "Crescimento", moeda: "Dolar", valor: 250000, lucro: 50000, lotes: [{ precoAtual: 60, stopGain: 60, stopLoss: 58 }] },
  { ativo: "FUNDO1", classe: "Renda Variável", tipo: "Fundo", objetivo: "Índice", moeda: "Real", valor: 200000, lucro: -10000, lotes: [{ precoAtual: 10, stopGain: null, stopLoss: null }] },
  { ativo: "CDB1", classe: "Renda Fixa", tipo: "CDB", objetivo: "Reserva", moeda: "Real", valor: 450000, lucro: 20000, lotes: [{ precoAtual: 100, stopGain: 110, stopLoss: 90 }] },
  { ativo: "Caixa BRL", classe: "Caixa", tipo: "Caixa", objetivo: "Caixa", moeda: "Real", valor: 100000, lucro: 0, lotes: [] }
];

test("local schemaVersion, migração v0, export/import e rejeição", () => {
  const m = P.migrarLocal({ salarioBase: 10000, custoEstrutural: 14000, metaAnual: 120000 });
  assert.strictEqual(m.schemaVersion, 1);
  assert.strictEqual(m.liberdade.salarioBase, 10000);
  const imp = P.importarLocal(P.exportarLocal(m));
  assert.strictEqual(imp.aportes.metaAnual, 120000);
  assert.throws(() => P.importarLocal('{"app":"outro"}'));
});
test("bandas padrão ±3, fora da banda e ajuste mínimo", () => {
  const b = P.bandas(classes, { "Renda Fixa": 12 });
  assert.strictEqual(b[0].fora, true);
  assert.strictEqual(b[0].ajusteMinimo, -20000);
  assert.strictEqual(b[1].fora, false);
});
test("fila reúne desvio, caixa, stop, alvo, concentração e dado", () => {
  const f = P.filaDecisoes({ classes, posicoes, patrimonio: 1000000,
    concentracao: { top5: 90 }, qualidade: [{ severidade: "alta", titulo: "Aba falhou", detalhe: "x" }] });
  for (const tipo of ["desvio", "caixa", "stop", "alvo", "concentracao", "dado"])
    assert.ok(f.some((i) => i.tipo === tipo), tipo);
  assert.strictEqual(f[0].urgencia, "alta");
});
test("fila vazia é estado válido", () => {
  assert.deepStrictEqual(P.filaDecisoes({ classes: [{ nome: "Caixa", valor: 50000, atual: 5, meta: 5, desvio: 0, ajuste: 0 }], posicoes: [], patrimonio: 1000000 }), []);
});
test("rebalanceamento estima IR, compensa prejuízo e não executa", () => {
  const s = P.rebalanceamentoCusto(classes, posicoes, { aliquota: 15, prejuizoCompensar: 1000 });
  assert.ok(s.vendas.length >= 1 && s.compras.length >= 1);
  assert.ok(s.impostoEstimado >= 0);
  assert.strictEqual(s.execucao, false);
  assert.strictEqual(s.custoTotal, s.impostoEstimado);
});
test("não vender no prejuízo bloqueia classe e mínimo filtra ordem", () => {
  const cls = [{ nome: "Renda Variável", valor: 200000, atual: 20, meta: 10, desvio: 10, ajuste: -100000 }];
  const pos = [{ ativo: "X", classe: "Renda Variável", valor: 200000, lucro: -5000 }];
  const s = P.rebalanceamentoCusto(cls, pos, { naoVenderPrejuizo: true });
  assert.strictEqual(s.vendas.length, 0);
  assert.strictEqual(s.bloqueadas.length, 1);
  assert.strictEqual(P.rebalanceamentoCusto(classes, posicoes, { minimoOrdem: 200000 }).vendas.length, 0);
});
test("risco choque, câmbio, top5, moeda e liquidez", () => {
  const r = P.riscoChoque(classes, posicoes, { bolsa: -20, rendaFixa: 0, caixa: 0, cambio: 10 });
  assert.strictEqual(r.impactoClasses, -90000);
  assert.strictEqual(r.exposicaoCambial, 250000);
  assert.strictEqual(r.impactoCambio, 25000);
  assert.strictEqual(r.liquidez.d1, 100000);
  assert.strictEqual(r.liquidez.vencimento, 450000);
  assert.ok(r.top5 > 40);
});
test("qualidade declara lacunas e onde corrigir", () => {
  const q = P.qualidadeDados({ classes: [{ nome: "Renda Fixa", conflito: true }],
    subclasses: [{ nome: "Reserva", consistente: false }], posicoes,
    parciais: ["Cenários: erro"], frescor: { estado: "defasado", temPrecoComTimestamp: false },
    temRenda: false, temDarfPago: false });
  assert.ok(q.length >= 7);
  assert.ok(q.every((i) => i.onde));
});
test("fechamento marca sustentado, lacuna e marcação local", () => {
  const f = P.fechamentoMensal({ temCaixa: true, temRenda: false, temIr: true,
    aportesMes: 1000, metasDivergem: true, temSnapshot: false }, { snapshot: true });
  assert.strictEqual(f.total, 6);
  assert.strictEqual(f.itens.find((i) => i.id === "snapshot").pronto, true);
  assert.strictEqual(f.itens.find((i) => i.id === "proventos").pronto, false);
});
test("busca universal sem acento, prioridade e vazio", () => {
  const idx = [{ titulo: "Renda Fixa" }, { titulo: "ACAO1" }, { titulo: "Central de impostos" }];
  assert.strictEqual(P.buscaUniversal(idx, "renda")[0].titulo, "Renda Fixa");
  assert.strictEqual(P.buscaUniversal(idx, "impostos")[0].titulo, "Central de impostos");
  assert.deepStrictEqual(P.buscaUniversal(idx, "zzz"), []);
});
test("resumo de decisão respeita privacidade", () => {
  const s = P.rebalanceamentoCusto(classes, posicoes, {});
  assert.ok(P.resumoDecisao(s, { privacidade: true }).includes("R$ •••"));
  assert.ok(!P.resumoDecisao(s, { privacidade: true }).includes("50.000"));
  assert.ok(P.resumoDecisao(s, {}).includes("sem execução"));
});
test("liberdade calcula cobertura, alvo e cenários", () => {
  const l = P.liberdade({ salarioBase: 10000, custoEstrutural: 14000, gratificacaoPct: 40,
    aporteMensal: 5000, retornoReal: 5, horizonteAnos: 10, retiradaPct: 4 }, 500000, 2027);
  assert.strictEqual(l.coberturaSalarioBase, 71.4);
  assert.strictEqual(l.patrimonioAlvo, 1200000);
  assert.ok(l.cenarios.base.ano >= 2027);
  assert.strictEqual(P.liberdade({}, 0, 2027).configurado, false);
});
test("plano de aportes ritmo, progresso e projeção", () => {
  const a = P.planoAportes({ metaAnual: 120000, pisoMensal: 5000, aporteSimulado: 10000 }, 30000, 4);
  assert.strictEqual(a.falta, 90000);
  assert.strictEqual(a.ritmoNecessario, 10000);
  assert.strictEqual(a.projecaoSimulado, 120000);
});
test("renda só soma eventos sustentados e declara ausência", () => {
  const r = P.rendaCarteira([{ data: "2026-04-01", ativo: "ACAO1", classe: "RV", valor: 12000 }], 1000000, "2026-03-16");
  assert.strictEqual(r.total12m, 12000);
  assert.strictEqual(r.yield12m, 1.2);
  assert.strictEqual(P.rendaCarteira([], 1000000, "2026-03-16").sustentado, false);
});
test("central de impostos estima vencimento e declara lacunas", () => {
  const i = P.centralImpostos({ meses: [{ mes: "2026-03", darfEstimado: 1500, isento: false }],
    darfTotalEstimado: 1500, prejuizoAcumulado: 2000 });
  assert.strictEqual(i.vencimentoEstimado, "2026-04-30");
  assert.ok(i.lacunas.join(" ").includes("DARF já pago"));
});
test("radar primeira visita não inventa e depois detecta cruzamentos", () => {
  const atual = P.snapshotAtual({ patrimonio: 1100000, caixa: 80000, classes,
    posicoes, fernando: [{ ativo: "ACAO1", peso: 12 }] });
  assert.strictEqual(P.radarMudancas(atual, null).primeiraVisita, true);
  const anterior = JSON.parse(JSON.stringify(atual));
  anterior.patrimonio = 1000000; anterior.caixa = 100000;
  anterior.posicoes[0].preco = 50; anterior.fernando[0].peso = 10;
  const r = P.radarMudancas(atual, anterior);
  assert.ok(r.mudancas.some((m) => m.tipo === "alvo"));
  assert.ok(r.mudancas.some((m) => m.tipo === "fernando"));
});
test("relatório mensal com privacidade e lacunas", () => {
  const r = P.relatorioMensal({ mes: "2026-03", patrimonio: 1000000,
    rentabilidadeMes: 1.2, aportesMes: null, desvios: classes,
    pendencias: ["Revisar"], lacunas: ["Renda sem fonte"] }, { privacidade: true });
  assert.ok(r.includes("R$ •••"));
  assert.ok(r.includes("Lacuna: Renda sem fonte"));
  assert.ok(!r.includes("1.000.000"));
});
test("UI agrupa 16 frentes sem nova aba primária e Hoje enxuta", () => {
  for (const trecho of ["Fila de decisões", "Bandas e rebalanceamento com custo",
      "Risco, liquidez e moeda", "Liberdade sem gratificação", "Plano de aportes do ano",
      "Radar de mudanças", "Qualidade de dados", "Fechamento mensal guiado",
      "Renda da carteira", "Central de impostos", "Relatório mensal",
      "Diário de tese", "Busca universal", "Dados locais e backup",
      "Copiar resumo", "Imprimir / PDF"])
    assert.ok(html.includes(trecho), trecho);
  assert.strictEqual((html.match(/<button type="button" data-tab=/g) || []).length, 4);
  assert.ok(html.includes('data-mais aria-haspopup="dialog"'));
  assert.ok(html.includes("Mais da Hoje"));
});
test("versão, cache e módulo novo coerentes", () => {
  assert.ok(versao.includes('PAINEL_VERSAO = "2.8.0"'));
  assert.ok(html.includes('js/pacote-v280.js?v=20270102-1'));
  assert.ok(!html.includes("20270101-2"));
});
test("privacidade, reduced motion e alvos nas superfícies novas", () => {
  assert.ok(html.includes("privacidade: privacidade()"));
  assert.ok(html.includes("body.priv .money"));
  assert.ok(html.includes("prefers-reduced-motion:reduce"));
  assert.ok(html.includes(".busca-btn{min-height:44px"));
  assert.ok(html.includes("details.v280-details>summary{min-height:60px"));
});
console.log("\n" + passed + " testes do pacote v2.8 passaram");
