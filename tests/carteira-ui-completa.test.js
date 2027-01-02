/* Auditoria completa de UI (30/12/2026): todos os conceitos das
 * referências salvas aplicados ao Painel da Carteira em vanilla —
 * Motion (transição direcional entre abas, FLIP ao ordenar/filtrar),
 * Liquid Glass (cabeçalho), BoardUI (sparkline em KPI, cabeçalho de
 * tabela fixo), React Bits pontual (estado vazio, gradiente sutil no
 * hero), dnd kit (arrastar cards da Hoje com persistência e teclado),
 * NumberFlow (Cenários e Crescimento), 60fps (durações calibradas).
 * Fundo animado/glow chamativo fora de propósito: ruído em painel
 * financeiro. Só apresentação — nenhum número muda, js/*.js intocados.
 * Rodar da raiz: node tests/carteira-ui-completa.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("Motion: troca de aba desliza na direção da barra", () => {
  assert.ok(html.includes("@keyframes entra-dir"));
  assert.ok(html.includes("@keyframes entra-esq"));
  assert.ok(html.includes('destino > anterior ? "entra-dir" : "entra-esq"'));
});

test("Motion: FLIP ao ordenar/filtrar/trocar base", () => {
  assert.ok(html.includes("function comFlip"));
  for (const uso of ['comFlip("tab-upside", renderUpside)',
    'comFlip("tab-fernando", renderFernando)',
    'comFlip("tab-alocacao", renderAlocacao)'])
    assert.ok(html.includes(uso), uso);
  assert.ok(html.includes('"transform .34s cubic-bezier(.22,1.25,.36,1)"'),
    "FLIP só em transform, com spring");
});

test("Liquid Glass: cabeçalho fixo em vidro com fallback sólido", () => {
  assert.ok(/\.topo\{[^}]*position:sticky/.test(html));
  assert.ok(/\.topo\{[^}]*backdrop-filter:blur\(18px\)/.test(html));
  assert.ok(html.includes(
    "nav,#pop,#info-pop,#toast,.seg,dialog,.olho,.topo{background:var(--card)}"),
    "fallback sem blur inclui o cabeçalho");
});

test("BoardUI: sparkline em KPI e cabeçalho de tabela fixo", () => {
  assert.ok(html.includes("function sparkline"));
  assert.ok(html.includes('class="spark money"'),
    "sparkline borra no modo privacidade");
  assert.ok(/thead th\{position:sticky/.test(html));
});

test("React Bits pontual: estado vazio e gradiente sutil, sem fundo animado", () => {
  assert.ok(html.includes(".vazio::after"));
  assert.ok(html.includes("@keyframes reticencias"));
  assert.ok(/\.hero\{[^}]*background-clip:text/.test(html));
  assert.ok(!/animation:[^;]*background-position[^;]*infinite/.test(
    html.replace(/\.skel i\{[^}]*\}/, "")), "sem fundo animado");
});

test("dnd kit: arrastar cards da Hoje, persistência e teclado", () => {
  assert.ok(html.includes("function ligarArrastoHoje"));
  assert.ok(html.includes('"carteira-hoje-ordem"'), "ordem persistida");
  assert.ok(html.includes('alca.className = "arrasta"'));
  assert.ok(html.includes('"ArrowUp"') && html.includes('"ArrowDown"'),
    "alternativa por teclado");
  for (const id of ["spark", "donut", "visita", "alertas", "foco",
    "resumo"])
    assert.ok(html.includes('data-card="' + id + '"'), "card " + id);
});

test("NumberFlow: Cenários e Crescimento rolam, sem empilhar pop-in", () => {
  assert.ok(html.includes('id="cen-melhor"'));
  assert.ok(html.includes('id="cen-pior"'));
  assert.ok(html.includes('id="fernando-hero"'));
  assert.ok(html.includes('animarNumero($("fernando-hero")'));
});

test("60fps: microinterações calibradas (~300ms)", () => {
  assert.ok(html.includes("animation:pop-in .32s"));
  assert.ok(html.includes("animation:alerta-in .35s"));
  assert.ok(html.includes("section.entra-dir{animation:entra-dir .3s"));
});

test("reduced-motion desliga o que é novo; módulos intocados", () => {
  const bloco = html.match(
    /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?\n  \}/)[0];
  for (const sel of ["section.entra-dir", "section.entra-esq",
    ".vazio::after", ".card.assentando", ".arrasta"])
    assert.ok(bloco.includes(sel), "reduced-motion cobre " + sel);
  assert.ok(html.includes('src="js/calculo.js?v=20270102-1"'),
    "?v= mantido, js/*.js intocados");
  assert.ok(!/react|tailwind/i.test(html.replace(/React Bits|affectUI/g, "")),
    "nada de React/Tailwind");
});

/* Superfície inteira em DOM falso, sem reduced-motion: as 8 abas
 * renderizam sem NaN, a navegação direcional marca a classe certa e
 * o clique a partir de seção oculta mostra só a aba clicada. */
test("8 abas em DOM falso, direção da troca, sem NaN", () => {
  const elementos = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, offsetWidth: 60, offsetLeft: 0,
      classList: { _c: new Set(),
        add(...c) { c.forEach((x) => this._c.add(x)); },
        remove(...c) { c.forEach((x) => this._c.delete(x)); },
        contains(c) { return this._c.has(c); },
        toggle() { return false; } },
      addEventListener() {}, setAttribute() {},
      getAttribute() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; }
    };
    return elementos[id];
  }
  const tabs = ["hoje", "alocacao", "cenarios", "performance",
    "upside", "fernando", "decisoes", "historico"];
  const navBtns = tabs.map((tab) => ({
    dataset: { tab }, _ouvintes: [], _sel: tab === "hoje" ? "true" : "false",
    getAttribute(n) { return n === "aria-selected" ? this._sel : null; },
    setAttribute(n, v) { if (n === "aria-selected") this._sel = v; },
    addEventListener(ev, fn) { this._ouvintes.push(fn); },
    click() { this._ouvintes.forEach((fn) => fn()); },
    offsetWidth: 60, offsetLeft: 0
  }));
  const ctx = {
    console, Intl, Date, Math, JSON,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      getElementById: elemento,
      querySelectorAll: (sel) => sel === "#nav button[data-tab]" ? navBtns : [],
      addEventListener() {},
      createEvent: () => ({ initEvent() {} }),
      createElement: () => elemento("criado"),
      body: elemento("body")
    },
    navigator: {},
    setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: (fn) => { fn(); return 0; },
    matchMedia: () => ({ matches: false }),
    addEventListener() {}, dispatchEvent() {}, scrollTo() {},
    innerWidth: 800, innerHeight: 600
  };
  ctx.window = ctx;
  ctx.__V2_DEMO__ = JSON.parse(JSON.stringify(fixture));
  vm.createContext(ctx);
  for (const mod of ["contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  inline.forEach((codigo) => vm.runInContext(codigo, ctx));

  for (const tab of tabs) {
    const conteudo = elementos["tab-" + tab].innerHTML;
    assert.ok(conteudo.length > 100, "aba " + tab + " renderizou");
    assert.ok(!/NaN|undefined/.test(conteudo),
      "aba " + tab + " sem NaN/undefined");
  }
  assert.ok(elementos["tab-hoje"].innerHTML.includes('class="spark money"'),
    "sparkline no KPI da Hoje");
  assert.ok(elementos["tab-hoje"].innerHTML.includes('data-card="resumo"'),
    "cards da Hoje arrastáveis");

  tabs.forEach((t) => { elementos["tab-" + t].hidden = true; });
  navBtns[4].click(); /* hoje -> upside: desliza para a direita */
  assert.strictEqual(elementos["tab-upside"].hidden, false);
  assert.ok(elementos["tab-upside"].classList.contains("entra-dir"),
    "avanço na barra entra pela direita");
  tabs.forEach((t) => { elementos["tab-" + t].hidden = true; });
  navBtns[1].click(); /* upside -> alocacao: volta pela esquerda */
  assert.strictEqual(elementos["tab-alocacao"].hidden, false);
  assert.ok(elementos["tab-alocacao"].classList.contains("entra-esq"),
    "retorno na barra entra pela esquerda");
});

console.log("\n" + passed + " testes da auditoria completa de UI passaram");
