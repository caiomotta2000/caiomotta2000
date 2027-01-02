/* Revisão visual do Painel da Carteira (29/12/2026): sistema visual,
 * gráficos novos e pop-up de números em vidro em todos os gráficos.
 * Só apresentação — nenhum número, leitura ou login muda.
 * Rodar da raiz do repositório:  node tests/carteira-visual.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("tokens e paleta fixa por série", () => {
  for (const t of ["--s-carteira", "--s-cdi", "--s-ibov", "--s-ipca",
    "--s-cresc", "--r-card", "--shadow", "--glass", "--spring"])
    assert.ok(html.includes(t), t);
  assert.ok(html.includes('carteira: "#3b82c4"'));
  assert.ok(html.includes('ipca: "#9b7ec8"'), "IPCA distinto do Crescimento");
  assert.ok(html.includes('cota: "#4da167"'));
});

test("pop-up único em vidro, toque/hover/teclado, fecha fora e no Esc", () => {
  assert.ok(html.includes('id="pop"'));
  assert.ok(html.includes("backdrop-filter:blur(20px) saturate(1.7)"));
  assert.ok(html.includes("function mostrarPop"));
  assert.ok(html.includes("function ligarPops"));
  assert.ok(html.includes('addEventListener("mouseenter"'));
  assert.ok(html.includes('addEventListener("focus"'));
  assert.ok(html.includes('e.key === "Escape"'));
  assert.ok(html.includes('document.addEventListener("click", esconderPop)'));
  assert.ok(html.includes("window.innerWidth - pw - 8"), "não vaza da tela");
  assert.ok(html.includes('class="cross"'), "crosshair no ponto");
});

test("privacidade borra R$ também dentro do pop-up", () => {
  assert.ok(html.includes("body.priv .money"));
  assert.ok(html.includes('opts.dinheiro'), "gráficos em R$ marcam money");
  assert.ok(html.includes("money(d.valor)"), "pop de alocação usa money()");
  assert.ok(html.includes("s.money(m.vendas)"), "pop do IR usa money()");
});

test("gráficos novos por aba", () => {
  for (const s of ["Patrimônio x aportado", "Alocação por classe",
    "Nível 1 · Grandes classes", "Nível 2 · Subclasses",
    "Nível 3 · Concentração",
    "Drawdown da cota no período", "Retorno anual", "Últimos 12 meses",
    "Desvio depois (p.p. vs. ", "Idade do lote",
    "DARF estimado por mês", "function donut", "function graficoBarras",
    "function barrasDivergentes"])
    assert.ok(html.includes(s), s);
});

test("conceitos das referências aplicados em vanilla", () => {
  assert.ok(html.includes("function animarNumero"), "NumberFlow");
  assert.ok(html.includes('class="nav-ind"'), "indicador animado da aba");
  assert.ok(html.includes("moverIndicador"));
  assert.ok(html.includes('class="skel"'), "skeleton de loading");
  assert.ok(html.includes("✓ Copiado"), "feedback de copiar");
  assert.ok(html.includes('class="draw"'), "curva desenhando (Motion)");
  assert.ok(html.includes("cubic-bezier(.22,1.25,.36,1)"), "Bézier/spring");
  assert.ok(!html.includes("react"), "sem dependência nova");
});

test("reduced-motion respeitado", () => {
  assert.ok(html.includes("@media (prefers-reduced-motion:reduce)"));
  assert.ok(html.includes('matchMedia("(prefers-reduced-motion: reduce)")'));
});

test("leitura, login e módulos intocados; bug do caixa corrigido", () => {
  assert.ok(html.includes('"Swing!A1:BZ"'));
  assert.ok(html.includes("spreadsheets.readonly"));
  assert.ok(html.includes('<script src="js/calculo.js?v=20270101-2"></script>'),
    "cache-busting na versão desta entrega");
  assert.ok(html.includes("s.num(caixaItem.meta, 1)"), "meta governante do caixa sem NaN");
  assert.ok(!html.includes("caixa.alvoPct"));
});

test("filtros .seg dimensionados pelo texto, sem comer as bordas", () => {
  const seg = html.match(/\.seg\{[^}]*\}/)[0];
  const btn = html.match(/\.seg button\{[^}]*\}/)[0];
  assert.ok(btn.includes("flex:1 1 auto"),
    "base auto: botão nasce do tamanho do rótulo, não de fatia igual");
  assert.ok(!/(^|[^-])flex:1;/.test(btn), "sem flex:1 de base zero");
  assert.ok(btn.includes("padding:9px 13px"), "respiro lateral do texto");
  assert.ok(btn.includes("max-width:100%"), "rótulo gigante não vaza");
  assert.ok(seg.includes("border-radius:20px"),
    "raio moderado não come os cantos em várias linhas");
  assert.ok(seg.includes("flex-wrap:wrap"), "quebra de linha preservada");
});

test("barra de abas opaca e legível sobre o conteúdo", () => {
  const nav = html.match(/\n  nav\{[^}]*\}/)[0];
  for (const decl of ["background:color-mix(in srgb,var(--card) 88%,transparent)",
    "backdrop-filter:blur(22px)", "border:1px solid", "box-shadow:",
    "z-index:50", "env(safe-area-inset-bottom)", "overflow:visible"])
    assert.ok(nav.includes(decl), "nav contém " + decl);
  assert.ok(!html.includes("scroll-behavior:smooth}\n    background:"),
    "sem chave fechando a regra antes do fundo (bug da barra transparente)");
  assert.ok(html.includes("@supports not ((backdrop-filter:blur(1px))"),
    "fallback sólido sem blur");
  assert.ok(html.includes("nav,#pop,#info-pop,#toast,.seg,dialog,.olho,.topo{background:var(--card)}"));
  assert.ok(html.includes("color:color-mix(in srgb,var(--ink) 72%,var(--mut))"),
    "rótulo inativo com contraste");
  assert.ok(html.includes('nav button[aria-selected="true"]{color:var(--bg);font-weight:750}'),
    "aba ativa legível sobre o indicador");
  assert.ok(html.includes("padding:20px 16px calc(110px + env(safe-area-inset-bottom))"),
    "conteúdo não fica atrás da barra");
  assert.ok(html.includes("background:color-mix(in srgb,var(--card) 92%,transparent)"),
    "pop-up mais opaco");
});

console.log(passed + " testes da revisão visual passaram");
