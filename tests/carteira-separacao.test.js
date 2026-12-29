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

test("barra de 7 itens com rolagem horizontal e indicador deslizante", () => {
  const nav = html.match(/<nav id="nav"[\s\S]*?<\/nav>/)[0];
  const rotulos = [...nav.matchAll(/data-tab="(\w+)"[^>]*>([^<]+)</g)]
    .map((m) => [m[1], m[2]]);
  assert.deepStrictEqual(rotulos, [
    ["hoje", "Hoje"], ["alocacao", "Alocação"], ["cenarios", "Cenários"],
    ["performance", "Perf."], ["upside", "Upside"],
    ["decisoes", "Decisões"], ["historico", "Histórico"]
  ]);
  assert.ok(html.includes("overflow-x:auto"), "barra rola na horizontal");
  assert.ok(html.includes("min-width:60px"), "área de toque decente");
  assert.ok(html.includes("b.offsetLeft"), "indicador segue o botão real");
  assert.ok(html.includes('id="tab-alocacao"'));
  assert.ok(html.includes('id="tab-cenarios"'));
  assert.ok(!html.includes('id="tab-carteira"'), "aba Portfólio saiu");
  assert.ok(!html.includes(">Portfólio</button>"));
});

test("Alocação: posição atual, sem projeção futura", () => {
  const aloc = trecho("function renderAlocacao", "function renderCenarios");
  assert.ok(aloc.includes("alocacaoMetaHtml()"),
    "atual x meta editável x oficial fica na Alocação");
  assert.ok(aloc.includes("barrasAlocacao()"));
  assert.ok(aloc.includes("desvioDivergente()"));
  assert.ok(aloc.includes("concentracaoBarras()"));
  assert.ok(aloc.includes("Subclasses"));
  assert.ok(aloc.includes("Posições · top5"));
  assert.ok(!aloc.includes("cenariosHtml()"),
    "projeção não entra na Alocação");
  assert.ok(!aloc.includes("data-cen-horizonte"));
  const meta = trecho("function alocacaoMetaHtml", "function renderAlocacao");
  assert.ok(meta.includes("Alocação atual x meta x oficial"));
  assert.ok(meta.includes("Meta (editável)"));
  assert.ok(meta.includes("Meta oficial"));
});

test("Cenários: projeção futura, sem tabela de posições", () => {
  const cen = trecho("function renderCenarios", "function ficha");
  assert.ok(cen.includes("cenariosHtml()"));
  assert.ok(cen.includes("data-cen-horizonte"));
  assert.ok(cen.includes("data-cen-cenario"));
  assert.ok(!cen.includes("Posições"));
  const corpo = trecho("function cenariosHtml", "function alocacaoMetaHtml");
  assert.ok(corpo.includes("Cenários e retorno esperado"));
  assert.ok(corpo.includes("não é previsão"));
  assert.ok(corpo.includes("Retorno real ao ano por cenário"));
  assert.ok(corpo.includes("Patrimônio final por cenário"));
  assert.ok(corpo.includes("Premissas do cenário escolhido"));
  assert.ok(!corpo.includes("Alocação atual x meta x oficial"),
    "bloco de alocação não duplica em Cenários");
});

test("Hoje linka para a aba certa e leitura segue intacta", () => {
  assert.ok(html.includes('data-ir="alocacao"'));
  assert.ok(html.includes('data-ir="cenarios"'));
  assert.ok(html.includes('"' + "'Cenários'!A1:M210" + '"'));
  assert.ok(html.includes("spreadsheets.readonly"));
  assert.ok(html.includes('src="js/calculo.js?v=20261229-4"'),
    "módulos intocados, sem bump de versão");
});

console.log("\n" + passed + " testes da separação Alocação/Cenários passaram");
