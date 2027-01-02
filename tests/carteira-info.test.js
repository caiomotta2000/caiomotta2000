/* Limpeza visual (30/12/2026): textos explicativos saem da
 * superfície e vão para popover (i) em vidro — Liquid Glass +
 * spring Motion/Bézier, microinteração Magic UI/Animate UI,
 * hierarquia BoardUI. Nenhum número muda; o que é rótulo de base,
 * selo, estimativa, notional, data e aviso continua visível.
 * Rodar da raiz do repositório:  node tests/carteira-info.test.js */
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

test("popover (i): vidro, spring, microinteração, fallback", () => {
  assert.ok(html.includes('id="info-pop" role="dialog"'));
  const pop = html.match(/#info-pop\{[^}]*\}/)[0];
  for (const decl of ["backdrop-filter:blur(20px) saturate(1.7)",
    "background:color-mix(in srgb,var(--card) 92%,transparent)",
    "transform .4s var(--spring)", "transform-origin:top right",
    "width:min(340px,90vw)"])
    assert.ok(pop.includes(decl), "#info-pop contém " + decl);
  const btn = html.match(/\.info-btn\{[^}]*\}/)[0];
  assert.ok(btn.includes("width:44px") && btn.includes("height:44px"),
    "área de toque confortável");
  assert.ok(html.includes(".info-btn:active{transform:scale(.9)}"),
    "microinteração elástica");
  assert.ok(html.includes('.info-btn[aria-expanded="true"]'),
    "estado aberto visível");
  assert.ok(html.includes(
    "nav,#pop,#info-pop,#toast,.seg,dialog,.olho,.topo{background:var(--card)}"),
    "fallback sólido sem blur");
  const bloco = html.match(
    /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?\n  \}/)[0];
  assert.ok(bloco.includes("#info-pop") && bloco.includes(".info-btn"),
    "reduced-motion desliga popover e botão");
  assert.ok(html.includes("body.priv .money"),
    "privacidade borra R$ também dentro do popover");
});

test("textos migrados: fora da superfície, dentro do (i)", () => {
  // O texto integral continua no código, registrado via infoBtn.
  for (const frase of ["sem impostos e sem aportes/resgates",
    "Volatilidade: desvio-padrão dos retornos mensais",
    "Não é apuração oficial",
    "Capturado = lucro aberto sobre o custo",
    "Todos os sinais desta aba seguem",
    "Contribuição por classe no período longo não entra aqui",
    "Teto estimado: supõe caixa rendendo zero",
    "filtro de sanidade (upside plausível entre -80% e ",
    "Toque numa posição para ver os lotes"])
    assert.ok(html.includes(frase), "texto preservado: " + frase);
  assert.ok(!html.includes("<caption>"), "sem caption explicativa");
  assert.ok(!html.includes("para ver os valores.</p>');"),
    "leitura do gráfico sem texto permanente");
});

/* Superfície inteira em DOM falso: 8 abas sem NaN, (i) em todas,
 * explicações fora do HTML renderizado, essenciais visíveis, e o
 * popover abrindo/fechando por clique, clique fora e Esc. */
test("8 abas limpas, (i) funcional, essenciais visíveis", () => {
  const elementos = {}, ouvintesDoc = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, offsetWidth: 320, offsetHeight: 140, offsetLeft: 0,
      _attrs: {},
      classList: { _c: new Set(),
        add(c) { this._c.add(c); }, remove(c) { this._c.delete(c); },
        contains(c) { return this._c.has(c); },
        toggle() { return false; } },
      addEventListener() {},
      setAttribute(n, v) { this._attrs[n] = v; },
      getAttribute(n) { return this._attrs[n] || null; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
      focus() { this._foco = true; }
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
      addEventListener(ev, fn) {
        (ouvintesDoc[ev] = ouvintesDoc[ev] || []).push(fn);
      },
      createEvent: () => ({ initEvent() {} }),
      body: elemento("body")
    },
    navigator: {},
    setTimeout: () => 0, clearTimeout() {},
    requestAnimationFrame: (fn) => { fn(); return 0; },
    matchMedia: () => ({ matches: true }),
    addEventListener() {}, dispatchEvent() {}, scrollTo() {},
    innerWidth: 390, innerHeight: 700
  };
  ctx.window = ctx;
  const demo = JSON.parse(JSON.stringify(fixture));
  demo.abas.Fernando = [
    ["Carteira Fernando Marx — composição consultada"],
    ["Fonte", "https://exemplo.invalid/fonte"],
    ["Aba de origem", "Fernando Marx (fictício)"],
    ["Última consulta", "29/12/2026 21:13 (America/Sao_Paulo)"],
    ["Soma ações (% Alocado)", 85],
    ["Soma renda fixa (% Alocado)", 90], [],
    ["Ações — composição atual"],
    ["Ativo", "Preço Médio", "% Alocado", "Observação"],
    ["ACAO1", "10,5", 50, ""], ["ACAO3", "7", 20, ""],
    ["FICT11", "(Seagull pra Jan)", 10, "notional put vendida"],
    ["Caixa", "", 5, ""], [],
    ["Renda Fixa — composição atual"],
    ["Ativo", "Taxa e prazo", "% Alocado"],
    ["Pós fixado (LFT)", "-", 90]
  ];
  ctx.__V2_DEMO__ = demo;
  vm.createContext(ctx);
  for (const mod of ["contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  inline.forEach((codigo) => vm.runInContext(codigo, ctx));

  let totalInfo = 0;
  const superficie = {};
  for (const tab of tabs) {
    const conteudo = elementos["tab-" + tab].innerHTML +
      (tab === "decisoes" ? elementos["decisoes-extra"].innerHTML : "") +
      (tab === "historico" ? elementos["historico-ir"].innerHTML : "");
    superficie[tab] = conteudo;
    assert.ok(conteudo.length > 100, "aba " + tab + " renderizou");
    assert.ok(!/NaN|undefined/.test(conteudo), "aba " + tab + " sem NaN");
    const n = (conteudo.match(/class="info-btn"/g) || []).length;
    assert.ok(n >= 2, "aba " + tab + " tem botões (i): " + n);
    totalInfo += n;
  }
  assert.ok(totalInfo >= 25, "total de (i): " + totalInfo);

  // Explicações longas fora da superfície renderizada.
  const tudo = tabs.map((t) => superficie[t]).join("");
  for (const frase of ["sem impostos e sem aportes",
    "Volatilidade: desvio-padrão", "Não é apuração oficial",
    "Capturado = lucro aberto", "Todos os sinais desta aba seguem",
    "Contribuição por classe no período longo não entra aqui",
    "Teto estimado: supõe", "Toque numa posição para ver os lotes",
    "filtro de sanidade"])
    assert.ok(!tudo.includes(frase), "fora da superfície: " + frase);

  // Essenciais continuam visíveis.
  assert.ok(superficie.hoje.includes("meta oficial"), "base na Hoje");
  assert.ok(superficie.alocacao.includes("Meta oficial") &&
    superficie.alocacao.includes("Meta do simulador"),
    "bases na Alocação");
  assert.ok(superficie.cenarios.includes("Meta do simulador"),
    "base em Cenários");
  assert.ok(superficie.fernando.includes("Última consulta"),
    "data da consulta visível");
  assert.ok(superficie.fernando.includes("notional de put"),
    "notional visível");
  assert.ok(superficie.historico.includes("IR do swing — estimativa"),
    "rótulo de estimativa visível");

  // Navegação a partir de seções ocultas (lição do PR #21).
  tabs.forEach((tab, i) => {
    tabs.forEach((t) => { elementos["tab-" + t].hidden = true; });
    navBtns[i].click();
    assert.strictEqual(elementos["tab-" + tab].hidden, false,
      "clique mostra " + tab);
  });

  // Popover: abre no clique do (i), fecha no segundo clique,
  // no clique fora e no Esc (devolvendo o foco).
  const idInfo = superficie.alocacao.match(/data-info="(info\d+)"/)[1];
  const btn = {
    _attrs: { "data-info": idInfo, "aria-expanded": "false" },
    getAttribute(n) { return this._attrs[n] || null; },
    setAttribute(n, v) { this._attrs[n] = v; },
    getBoundingClientRect() {
      return { left: 320, right: 356, top: 100, bottom: 136,
        width: 36, height: 36 };
    },
    focus() { this._foco = true; }
  };
  btn.closest = (sel) => sel === ".info-btn" ? btn : null;
  const clique = (alvo) => ouvintesDoc.click.forEach((fn) =>
    fn({ target: alvo, stopPropagation() {} }));
  const pop = elementos["info-pop"];
  clique(btn);
  assert.strictEqual(pop.hidden, false, "popover abre");
  assert.ok(pop.classList.contains("on"), "popover com spring (.on)");
  assert.ok(pop.innerHTML.includes("Meta governante"), "título no popover");
  assert.ok(pop.innerHTML.includes("Referência Portfólio"),
    "texto integral no popover");
  assert.strictEqual(btn.getAttribute("aria-expanded"), "true");
  clique(btn);
  assert.strictEqual(pop.hidden, true, "segundo clique fecha");
  clique(btn);
  clique({ closest: () => null });
  assert.strictEqual(pop.hidden, true, "clique fora fecha");
  clique(btn);
  ouvintesDoc.keydown.forEach((fn) => fn({ key: "Escape" }));
  assert.strictEqual(pop.hidden, true, "Esc fecha");
  assert.ok(btn._foco, "foco volta ao botão no Esc");
});

console.log("\n" + passed + " testes da limpeza (i) passaram");
