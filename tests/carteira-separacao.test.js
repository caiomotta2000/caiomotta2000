// Alocação e Cenários em abas separadas (pedido do Caio, pós-PR #15):
// posição atual de um lado, projeção futura do outro, sem duplicar.
const fs = require("fs");
const path = require("path");
const assert = require("assert");
let passed = 0;
function test(nome, fn) { fn(); passed++; console.log("ok -", nome); }

const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
function trecho(inicio, fim) {
  const a = html.indexOf(inicio), b = html.indexOf(fim, a);
  assert.ok(a >= 0 && b > a, inicio);
  return html.slice(a, b);
}

test("barra de 8 itens com rolagem horizontal e indicador deslizante", () => {
  const nav = html.match(/<nav id="nav"[\s\S]*?<\/nav>/)[0];
  const rotulos = [...nav.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)]
    .map((m) => [m[1], m[2]]);
  assert.deepStrictEqual(rotulos, [
    ["hoje", "Hoje"], ["alocacao", "Alocação"], ["cenarios", "Cenários"],
    ["performance", "Perf."], ["upside", "Upside"],
    ["fernando", "Crescimento"], ["decisoes", "Decisões"],
    ["historico", "Histórico"]
  ]);
  assert.ok(html.includes("overflow-x:auto"), "barra rola na horizontal");
  assert.ok(html.includes("min-width:60px"), "área de toque decente");
  assert.ok(html.includes("b.offsetLeft"), "indicador segue o botão real");
  assert.ok(html.includes('id="tab-alocacao"'));
  assert.ok(html.includes('id="tab-cenarios"'));
  assert.ok(!html.includes('id="tab-carteira"'), "aba Portfólio saiu");
  assert.ok(!html.includes(">Portfólio</button>"));
});

test("Alocação: top-down com uma base de meta, sem projeção futura", () => {
  const aloc = trecho("function renderAlocacao", "function renderCenarios");
  assert.ok(aloc.includes("alocacaoTopDown(D, MODELO, BASE_META)"));
  assert.ok(aloc.includes("data-base-meta"), "seletor de base de meta");
  assert.ok(aloc.includes("Nível 1 · Grandes classes"));
  assert.ok(aloc.includes("Nível 2 · Subclasses"));
  assert.ok(aloc.includes("Nível 3 · Posições · top5"));
  assert.ok(aloc.includes("concentracaoBarras()"));
  assert.ok(!aloc.includes("cenariosHtml()"),
    "projeção não entra na Alocação");
  assert.ok(!aloc.includes("data-cen-horizonte"));
  assert.ok(!html.includes("alocacaoMetaHtml"),
    "bloco antigo atual x meta x oficial saiu (sinais contraditórios)");
  const topo = trecho("function seloConflito", "function renderCenarios");
  assert.ok(topo.includes("metas divergem: oficial"));
  assert.ok(topo.includes("Meta oficial (referência)"));
  assert.ok(topo.includes("Meta do simulador (referência)"));
});

test("Cenários: projeção futura, sem tabela de posições", () => {
  const cen = trecho("function renderCenarios", "function ficha");
  assert.ok(cen.includes("cenariosHtml()"));
  assert.ok(cen.includes("data-cen-horizonte"));
  assert.ok(cen.includes("data-cen-cenario"));
  assert.ok(!cen.includes("Posições"));
  const corpo = trecho("function cenariosHtml", "/* Alocação top-down");
  assert.ok(corpo.includes("Cenários e retorno esperado"));
  assert.ok(corpo.includes("não é previsão"));
  assert.ok(corpo.includes("Retorno real ao ano por cenário"));
  assert.ok(corpo.includes("Patrimônio final por cenário"));
  assert.ok(corpo.includes("Premissas do cenário escolhido"));
  assert.ok(!corpo.includes("Nível 1 · Grandes classes"),
    "bloco de alocação não duplica em Cenários");
});

test("Hoje linka para a aba certa e leitura segue intacta", () => {
  assert.ok(html.includes('data-ir="alocacao"'));
  assert.ok(html.includes('data-ir="cenarios"'));
  assert.ok(html.includes('"' + "'Cenários'!A1:AZ400" + '"'));
  assert.ok(html.includes("spreadsheets.readonly"));
  assert.ok(html.includes('src="js/calculo.js?v=20261230-1"'),
    "cache-busting na versão desta entrega");
});

console.log("\n" + passed + " testes da separação Alocação/Cenários passaram");
