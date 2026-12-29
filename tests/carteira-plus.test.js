/* Testes do Carteira Plus do Painel da Carteira (privacidade, última visita,
 * alertas, detalhe por ativo, reordenar seções, validação das abas), sem
 * navegador e sem dependências: extrai os helpers puros de
 * carteira/v1/index.html entre os marcadores carteira-plus:helpers e confere
 * garantias estáticas do bloco. Todos os dados aqui são fictícios.
 * Rodar da raiz do repositório:  node tests/carteira-plus.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "v1", "index.html"), "utf8");
const trecho = html.split("/* carteira-plus:helpers:start */")[1]
  .split("/* carteira-plus:helpers:end */")[0];
const H = new Function(trecho + `
  return { CP_DESVIO_MIN_PP, CP_POSICAO_MAX_PCT, CP_TOP5_MAX_PCT,
    cpValidarAbas, cpAlertas, cpCompararVisita, cpDeveRegravar,
    cpOrdenarSecoes, cpMoverNaOrdem, cpDetalheAtivo, cpNomeAtivo };`)();

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

/* ---------- validação do formato das abas ---------- */
function abasOk() {
  return {
    "Swing": [["Ativo", "Status", "Mercado", "Tipo de Ativo", "Objetivo Alocação",
      "Corretora", "Região", "Moeda de Compra", "Valor Atual", "Valor de Entrada",
      "Lucro Consolidado", "Resultado do Dia"]],
    "Rentabilidade": [["Data", "Valor da Cota", "Total", "Preço iBOV", "Aporte Total"]],
    "Movimentações": [["Data", "Ativo", "Operação", "Quantidade", "Preço",
      "Valor Líquido R$", "Corretora"]],
    "Referência Portfólio": [["Mercado", "Alvo", "Objetivo", "Fração"],
      ["Renda Fixa", 0.6, "Reserva", 0.5]]
  };
}

test("abas no formato esperado passam sem erro", () => {
  assert.deepStrictEqual(H.cpValidarAbas(abasOk()), []);
});

test("coluna renomeada na Swing gera erro claro com aba e coluna", () => {
  const a = abasOk();
  a["Swing"][0][8] = "Valor"; // era "Valor Atual"
  const erros = H.cpValidarAbas(a);
  assert.strictEqual(erros.length, 2); // o erro + o aviso final
  assert.ok(erros[0].includes('"Swing"') && erros[0].includes('"Valor Atual"'));
  assert.ok(erros[1].includes("não mostrar número errado"));
});

test("aba vazia e Data fora da coluna A são detectados", () => {
  const a = abasOk();
  a["Movimentações"] = [[]];
  a["Rentabilidade"][0] = ["Valor da Cota", "Data", "Total", "Preço iBOV", "Aporte Total"];
  const erros = H.cpValidarAbas(a).join(" ");
  assert.ok(erros.includes('"Movimentações" veio vazia'));
  assert.ok(erros.includes('coluna "Data" precisa ser a primeira'));
});

test("Referência Portfólio sem alvo numérico na coluna B é detectada", () => {
  const a = abasOk();
  a["Referência Portfólio"] = [["Mercado", "Alvo"], ["Renda Fixa", "sessenta"]];
  const erros = H.cpValidarAbas(a).join(" ");
  assert.ok(erros.includes('"Referência Portfólio" mudou de formato'));
});

/* ---------- alertas ---------- */
const D_ALERTA = {
  kpis: { patrimonio: 1000000 },
  alocacao_classe: [
    { classe: "Renda Variável", atual: 42, alvo: 35, ajuste_rs: -70000 },
    { classe: "Renda Fixa", atual: 55, alvo: 57, ajuste_rs: 20000 }, // 2 p.p.: sem alerta
    { classe: "Caixa", atual: 3, alvo: 8, ajuste_rs: 50000 }
  ],
  subclasses: [
    { sub: "RV Crescimento", atual: 30, alvo: 28 }, // 2 p.p.: sem alerta
    { sub: "RF Reserva", atual: 20, alvo: 25 }
  ],
  posicoes: [
    { ativo: "AAAA3", valor: 90000, peso: 9, classe: "Renda Variável" },
    { ativo: "BBBB4", valor: 40000, peso: 4, classe: "Renda Variável" },
    { ativo: "Caixa BRL", valor: 200000, peso: 20, classe: "Caixa" } // caixa não alerta
  ],
  concentracao: { top5: 45, top10: 62 }
};

test("alertas respeitam os limiares (3 p.p., 5%, top5 40%)", () => {
  const alertas = H.cpAlertas(D_ALERTA);
  const titulos = alertas.map((a) => a.titulo).join(" | ");
  assert.ok(titulos.includes("Renda Variável 7,0 p.p. acima do alvo"));
  assert.ok(titulos.includes("Caixa 5,0 p.p. abaixo do alvo"));
  assert.ok(titulos.includes("RF Reserva 5,0 p.p. abaixo do alvo"));
  assert.ok(titulos.includes("AAAA3 é 9,0% do patrimônio"));
  assert.ok(titulos.includes("5 maiores posições somam 45,0%"));
  assert.ok(!titulos.includes("Renda Fixa 2"), "desvio de 2 p.p. não alerta");
  assert.ok(!titulos.includes("BBBB4"), "posição de 4% não alerta");
  assert.ok(!titulos.includes("Caixa BRL"), "caixa não alerta por concentração");
  assert.strictEqual(alertas.length, 5);
});

test("alerta diz o tamanho do ajuste em R$", () => {
  const alertas = H.cpAlertas(D_ALERTA);
  const rv = alertas.find((a) => a.titulo.startsWith("Renda Variável"));
  assert.ok(rv.detalhe.includes("vender R$ 70.000"));
  const reserva = alertas.find((a) => a.titulo.startsWith("RF Reserva"));
  assert.ok(reserva.detalhe.includes("faltam R$ 50.000")); // 5% de 1 mi
  const aaaa = alertas.find((a) => a.titulo.startsWith("AAAA3"));
  assert.ok(aaaa.detalhe.includes("excesso de R$ 40.000")); // 90 mil - 5% de 1 mi
});

test("sem desvio relevante, nenhum alerta", () => {
  const alertas = H.cpAlertas({
    kpis: { patrimonio: 500000 },
    alocacao_classe: [{ classe: "Renda Fixa", atual: 60, alvo: 60, ajuste_rs: 0 }],
    subclasses: [],
    posicoes: [{ ativo: "CCCC3", valor: 10000, peso: 2, classe: "Renda Variável" }],
    concentracao: { top5: 20, top10: 30 }
  });
  assert.deepStrictEqual(alertas, []);
});

/* ---------- última visita ---------- */
test("primeira visita não compara; regra de regravaçao é 1h", () => {
  const atual = { ts: 100000, patrimonio: 1100, cota: 2.2, posicoes: {} };
  assert.strictEqual(H.cpCompararVisita(null, atual), null);
  assert.strictEqual(H.cpDeveRegravar(null, atual.ts), true);
  const prev = { ts: atual.ts - 30 * 60 * 1000 }; // há 30 min: não regrava
  assert.strictEqual(H.cpDeveRegravar(prev, atual.ts), false);
  const velho = { ts: atual.ts - 2 * 60 * 60 * 1000 }; // há 2h: regrava
  assert.strictEqual(H.cpDeveRegravar(velho, atual.ts), true);
});

test("comparação calcula patrimônio, cota e maiores movimentos", () => {
  const prev = { ts: 1, patrimonio: 1000000, cota: 2.0,
    posicoes: { AAAA3: 50000, BBBB4: 30000, DDDD3: 10000 } };
  const atual = { ts: 2, patrimonio: 1030000, cota: 2.06,
    posicoes: { AAAA3: 62000, BBBB4: 29000, EEEE3: 8000 } };
  const c = H.cpCompararVisita(prev, atual);
  assert.strictEqual(c.dPatrimonio, 30000);
  assert.ok(Math.abs(c.dPatrimonioPct - 3) < 1e-9);
  assert.ok(Math.abs(c.dCotaPct - 3) < 1e-9);
  assert.deepStrictEqual(c.movers.map((m) => [m.ativo, m.delta, m.tag]), [
    ["AAAA3", 12000, ""], ["DDDD3", -10000, "saiu"], ["EEEE3", 8000, "novo"]
  ]);
});

/* ---------- ordem das seções ---------- */
test("ordem salva é saneada e mover respeita as pontas", () => {
  const padrao = ["resumo", "diario", "posicoes", "risco"];
  assert.deepStrictEqual(
    H.cpOrdenarSecoes(["posicoes", "resumo", "lixo", "posicoes"], padrao),
    ["posicoes", "resumo", "diario", "risco"]);
  assert.deepStrictEqual(H.cpOrdenarSecoes(null, padrao), padrao);
  assert.deepStrictEqual(H.cpMoverNaOrdem(padrao, "diario", -1),
    ["diario", "resumo", "posicoes", "risco"]);
  assert.deepStrictEqual(H.cpMoverNaOrdem(padrao, "resumo", -1), padrao);
  assert.deepStrictEqual(H.cpMoverNaOrdem(padrao, "risco", 1), padrao);
});

/* ---------- detalhe por ativo ---------- */
const D_DET = {
  posicoes: [{ ativo: "AAAA3", valor: 62000, peso: 6.2, lucro: 12000, lucro_pct: 24,
    classe: "Renda Variável", tipo: "Ação", objetivo: "Crescimento",
    corretora: "BTG", regiao: "Brasil", moeda: "Real" }],
  ultimas_ordens: [
    { data: "10/12/2026", ativo: "AAAA3", operacao: "Compra", qtd: 100,
      preco: 40, liquido_rs: 4000, corretora: "BTG" },
    { data: "11/12/2026", ativo: "BBBB4", operacao: "Compra", qtd: 10,
      preco: 10, liquido_rs: 100, corretora: "XP" }
  ]
};
const ABAS_DET = {
  "Swing": [
    ["Ativo", "Status", "Objetivo Alocação", "Corretora", "Valor Atual",
      "Valor de Entrada", "Lucro Consolidado", "Resultado do Dia",
      "Quantidade", "Data de Entrada"],
    ["B3:AAAA3", "Aberto", "Crescimento", "BTG", 38000, 30000, 8000, 500,
      600, 45658], // serial Sheets = 01/01/2025
    ["AAAA3", "Aberto", "Crescimento", "BTG", 24000, 20000, 4000, 300,
      400, 46023], // 01/01/2026
    ["AAAA3", "Fechado", "Crescimento", "BTG", 9999, 9000, 999, 0, 100, 45000]
  ]
};

test("ficha junta posição, lotes abertos, preço médio e ordens", () => {
  const hoje = Date.UTC(2026, 11, 29, 12);
  const det = H.cpDetalheAtivo(D_DET, ABAS_DET, "AAAA3", hoje);
  assert.strictEqual(det.pos.valor, 62000);
  assert.strictEqual(det.lotes.length, 2, "lote fechado fica fora");
  assert.strictEqual(det.entrada, 50000);
  assert.strictEqual(det.dia, 800);
  assert.strictEqual(det.qtdTotal, 1000);
  assert.strictEqual(det.precoMedio, 50);
  assert.strictEqual(det.desde.getUTCFullYear(), 2025);
  assert.ok(det.diasPosicao > 700);
  assert.strictEqual(det.nOrdens, 1);
  assert.strictEqual(det.ordens[0].operacao, "Compra");
});

test("ativo sem dados devolve ficha vazia, sem inventar campo", () => {
  const det = H.cpDetalheAtivo(D_DET, ABAS_DET, "ZZZZ3", Date.now());
  assert.strictEqual(det.pos, null);
  assert.deepStrictEqual(det.lotes, []);
  assert.strictEqual(det.precoMedio, null);
  assert.strictEqual(det.desde, null);
  assert.strictEqual(H.cpNomeAtivo("@@Caixa BRL"), "Caixa BRL");
});

/* ---------- garantias estáticas do bloco ---------- */
test("privacidade, barra de vidro e ficha têm os ganchos acessíveis", () => {
  assert.ok(html.includes('aria-pressed'), "toggle com aria-pressed");
  assert.ok(html.includes("safe-area-inset-bottom"), "barra respeita safe-area");
  assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'));
  assert.ok(html.includes("prefers-reduced-motion: reduce"));
  assert.ok(html.includes("window.__validarAbas"), "validação ligada ao carregamento");
  assert.ok(html.includes("window.__carteiraPlus"), "bloco recebe D e abas");
  assert.ok(html.includes('class="cp-ativo-btn"'), "posição clicável na tabela");
  assert.ok(html.includes("el.dataset.ativo = p.ativo"), "treemap clicável");
});

test("sem dependência nova no bloco Plus", () => {
  const bloco = html.split("Carteira Plus (29/12/2026)")[1];
  assert.ok(bloco, "bloco Plus presente");
  assert.ok(!/react|unpkg|cdn\./i.test(bloco), "bloco deve ser vanilla");
});

console.log("\n" + passed + " testes passaram.");
