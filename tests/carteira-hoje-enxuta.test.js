/* Hoje enxuta + navegação em 5 destinos (01/01/2027).
 * Regressões da auditoria de design: primeira dobra acionável,
 * Mais sem rolagem escondida, alvos de 44px, privacidade da cota,
 * rentabilidade por seletor e reordenação explícita dos detalhes.
 * Rodar da raiz: node tests/carteira-hoje-enxuta.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(raiz, "carteira", "index.html"), "utf8");
const versao = fs.readFileSync(path.join(raiz, "carteira", "js", "versao.js"), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("navegação primária tem 5 destinos visíveis, sem rolagem nem ellipsis", () => {
  const nav = html.match(/<nav id="nav"[\s\S]*?<\/nav>/)[0];
  const botoes = [...nav.matchAll(/<button[^>]*>([^<]+)<\/button>/g)]
    .map((m) => m[1]);
  assert.deepStrictEqual(botoes,
    ["Hoje", "Alocação", "Performance", "Decisões", "Mais"]);
  assert.ok(!nav.includes("Crescimento"), "Crescimento saiu da barra");
  assert.ok(html.includes("overflow:visible"), "barra não rola escondida");
  assert.ok(!/nav button\{[^}]*text-overflow:ellipsis/.test(html),
    "rótulo primário sem ellipsis");
});

test("Mais agrupa Cenários, Upside, Crescimento e Histórico com estado ativo", () => {
  for (const tab of ["cenarios", "upside", "fernando", "historico"]) {
    assert.ok(html.includes('data-mais-tab="' + tab + '"'), tab + " em Mais");
    assert.ok(html.includes('id="tab-' + tab + '"'), tab + " preservada");
  }
  assert.ok(html.includes('ABAS_MAIS = ["cenarios", "upside", "fernando", "historico"]'));
  assert.ok(html.includes('"Você está aqui"'), "estado ativo compreensível");
  assert.ok(html.includes("ativarAba(alvo.dataset.ir)"),
    "atalhos internos alcançam também abas de Mais");
});

test("Hoje enxuta: foco antes da rentabilidade e detalhe recolhido", () => {
  const foco = html.indexOf('data-card="foco"');
  const rent = html.indexOf("foco + rentabilidadeHtml() + diaOrigemHtml()");
  const detalhes = html.indexOf('class="hoje-detalhes"');
  assert.ok(foco >= 0 && rent > foco, "foco entra na primeira dobra");
  assert.ok(detalhes > rent, "detalhe depois do essencial");
  for (const id of ["spark", "donut", "visita", "alertas", "resumo"])
    assert.ok(html.includes('data-card="' + id + '"'), id + " preservado");
  assert.ok(html.includes("Mais da Hoje"), "detalhe nomeado, sem caça ao toque");
});

test("rentabilidade compacta por seletor, um período por vez", () => {
  assert.ok(html.includes("data-rent-periodo"));
  assert.ok(html.includes("carteira-rent-periodo"), "período persistido");
  assert.ok(html.includes("var blocos = [selecionado].map"),
    "não empilha quatro blocos");
  assert.ok(html.includes('nome: "Ibov", nomeLongo: "Ibovespa"'),
    "Ibov consistente na barra, nome inteiro no detalhe");
});

test("alvos de toque de 44px e alça separada do (i)", () => {
  for (const trecho of [
    "nav button{flex:1 1 0;min-width:0;min-height:44px",
    ".seg button{flex:1 1 auto;min-width:48px;min-height:44px",
    ".info-btn{margin-left:auto;flex:none;width:44px;height:44px",
    ".arrasta{position:absolute;top:8px;left:8px;width:44px;height:44px",
    ".dia-nome{min-height:44px",
    ".olho{min-height:44px"
  ]) assert.ok(html.includes(trecho), trecho);
  assert.ok(html.includes("Reordenar detalhes"),
    "reordenação explícita, alça não disputa com o (i)");
  assert.ok(html.includes(".reordenando .arrasta{display:inline-flex}"),
    "alça só no modo reordenar");
});

test("cabeçalho em uma linha, vidro opaco e hero que escala", () => {
  assert.ok(html.includes('class="topo-titulo"'));
  assert.ok(html.includes('"lida " + horaLeitura(F.lidaEm)'),
    "cabeçalho curto com hora da leitura");
  assert.ok(html.includes('" · fech. "'), "fechamento curto");
  assert.ok(html.includes("var(--card) 94%"), "vidro mais opaco ao rolar");
  assert.ok(html.includes(".hero.longo"), "número longo reduz a escala");
  assert.ok(html.includes("heroTxt.length > 15"), "classe por comprimento");
});

test("privacidade borra também a cota em R$, percentuais ficam", () => {
  assert.ok(html.includes('<span class="money">cota R$ '),
    "cota dentro de .money");
  assert.ok(html.includes("body.priv .money{filter:blur(9px)"));
  assert.ok(html.includes('" contra CDI "'), "percentuais seguem legíveis");
});

test("menos card dentro de card e rótulos curtos", () => {
  assert.ok(html.includes(".kpi{background:transparent;border:0"));
  assert.ok(html.includes(".rent-per{background:transparent;border:0"));
  for (const rotulo of ["<span>Lucro</span>", "<span>Aportado</span>",
    "<span>Maior queda</span>", "<span>Total a realocar</span>",
    "<span>Maior desvio</span>", "<span>Metas em conflito</span>"])
    assert.ok(html.includes(rotulo), rotulo);
});

test("tabelas largas têm pista de rolagem", () => {
  assert.ok(html.includes("box-shadow:inset -22px 0 18px -18px"),
    "sombra interna indica conteúdo à direita");
});

test("versão 2.8.0, changelog e cache-busting coerentes", () => {
  assert.ok(versao.includes('PAINEL_VERSAO = "2.8.0"'));
  assert.ok(versao.includes('versao: "2.8.0"'));
  const queries = [...html.matchAll(/js\/\w+\.js\?v=([\d-]+)/g)].map((m) => m[1]);
  assert.ok(queries.length >= 4 && queries.every((q) => q === "20270102-1"));
});

console.log("\n" + passed + " testes da Hoje enxuta passaram");
