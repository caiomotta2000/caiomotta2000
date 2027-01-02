/* Pacote de referências @neropursue (30/12/2026): transitions.dev
 * (number pop-in, badge de alerta, text-states swap, card resize,
 * backdrop/modal) e padrões BoardUI/Bencho (hierarquia de KPI, toast,
 * donut) reimplementados em vanilla. Só apresentação — nenhum número,
 * leitura ou login muda; módulos js/*.js intocados (?v= mantido).
 * Rodar da raiz do repositório:  node tests/carteira-transicoes.test.js */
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

test("transitions.dev: number pop-in sem empilhar no NumberFlow", () => {
  assert.ok(html.includes("@keyframes pop-in"));
  assert.ok(html.includes(".kpi b:not(#kpi-cresc-ret)"),
    "KPI que rola fica fora do pop-in");
  assert.ok(html.includes("function animarNumero"), "NumberFlow intacto");
  assert.ok(html.includes(".grid .kpi:nth-child(2) b{animation-delay:.05s}"),
    "pop-in escalonado");
});

test("transitions.dev: alerta e selo entram animados", () => {
  assert.ok(html.includes("@keyframes alerta-in"));
  assert.ok(/\.alerta\{[^}]*animation:alerta-in/.test(html));
  assert.ok(/\.selo\{[^}]*animation:pop-in/.test(html));
});

test("transitions.dev: text-states swap nos botões com estado", () => {
  assert.ok(html.includes("@keyframes troca-in"));
  assert.ok(html.includes("function trocarTextoBotao"));
  assert.ok(html.includes('<span class="troca">Ocultar</span>'));
  assert.ok(html.includes('<span class="troca">Copiar lista de ordens</span>'));
  assert.ok(html.includes('s.trocarTextoBotao(b, "✓ Copiado")'));
});

test("transitions.dev: card resize e backdrop do modal", () => {
  assert.ok(html.includes("#simulacao:not(:empty){animation:expande"));
  assert.ok(html.includes("@keyframes expande"));
  assert.ok(html.includes("dialog::backdrop{"));
  assert.ok(html.includes("animation:backdrop-in"));
  assert.ok(html.includes("dialog[open]{animation:sheet"),
    "bottom sheet com spring mantido");
});

test("BoardUI: hierarquia de KPI (rótulo em cima, valor embaixo)", () => {
  assert.ok(/\.kpi\{[^}]*flex-direction:column/.test(html));
  assert.ok(/\.kpi span\{order:-1;[^}]*text-transform:uppercase/.test(html));
  assert.ok(/\.kpi b\{[^}]*font-size:22px/.test(html));
});

test("Bencho: toast de confirmação em vidro, um por vez", () => {
  assert.ok(html.includes('id="toast" role="status" aria-live="polite"'));
  assert.ok(html.includes("function mostrarToast"));
  assert.ok(html.includes('s.mostrarToast("Lista de ordens copiada")'));
  assert.ok(html.includes('"Sinais agora seguem a " + rotuloBase()'));
  assert.ok(html.includes("bottom:calc(86px + env(safe-area-inset-bottom))"),
    "toast acima da barra de abas");
  assert.ok(html.includes("nav,#pop,#info-pop,#toast,.seg,dialog,.olho,.topo{background:var(--card)}"),
    "fallback sólido sem blur inclui o toast");
});

test("Bencho: donut com destaque ao toque/hover", () => {
  assert.ok(html.includes(".donut-wrap circle[data-pop]:hover"));
  assert.ok(html.includes(".donut-leg div:active{transform:scale(.985)}"));
});

test("reduced-motion desliga toda animação nova", () => {
  const bloco = html.match(
    /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?\n  \}/)[0];
  for (const sel of [".kpi b", ".alerta", ".selo", "#simulacao",
    ".trocando .troca", "dialog::backdrop", "#toast",
    ".donut-leg div", ".donut-wrap circle[data-pop]"])
    assert.ok(bloco.includes(sel), "reduced-motion cobre " + sel);
});

test("módulos intocados: ?v= mantido, sem framework novo", () => {
  assert.ok(html.includes('src="js/calculo.js?v=20270102-1"'));
  assert.ok(!/react|tailwind/i.test(html.replace(/React Bits|affectUI/g, "")),
    "nada de React/Tailwind");
});

/* Superfície inteira em DOM falso: as 8 abas renderizam sem NaN e a
 * navegação por clique, partindo de todas ocultas, mostra só a clicada
 * (lição do PR #21). Toast também é exercitado. */
test("8 abas em DOM falso, clique a partir de seção oculta, toast", () => {
  const elementos = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, offsetWidth: 60, offsetLeft: 0,
      classList: { _c: new Set(),
        add(c) { this._c.add(c); }, remove(c) { this._c.delete(c); },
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
      body: elemento("body")
    },
    navigator: {},
    setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: (fn) => { fn(); return 0; },
    matchMedia: () => ({ matches: true }),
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
  tabs.forEach((tab, i) => {
    tabs.forEach((t) => { elementos["tab-" + t].hidden = true; });
    navBtns[i].click();
    assert.strictEqual(elementos["tab-" + tab].hidden, false,
      "clique mostra " + tab);
    tabs.forEach((t) => {
      if (t !== tab)
        assert.strictEqual(elementos["tab-" + t].hidden, true,
          t + " oculta ao abrir " + tab);
    });
  });
  ctx.__v2.mostrarToast("Lista de ordens copiada");
  assert.strictEqual(elementos.toast.textContent, "Lista de ordens copiada");
  assert.strictEqual(elementos.toast.hidden, false);
  assert.ok(elementos.toast.classList.contains("on"), "toast visível");
});

console.log("\n" + passed + " testes do pacote de transições passaram");
