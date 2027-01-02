/* Controle de versão do Painel da Carteira (30/12/2026): fonte única em
 * carteira/js/versao.js, versão discreta no rodapé da Hoje (sem botão
 * constante no cabeçalho), histórico ao tocar, aviso
 * de nova versão sem falso positivo. Regra em carteira/MIGRACAO.md:
 * toda entrega sobe a versão e adiciona entrada no changelog.
 * Rodar da raiz: node tests/carteira-versao.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
const html = ler("carteira/index.html");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(ler("carteira/js/versao.js"), sandbox);
const PV = sandbox.PainelVersao;

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("versão semântica válida e changelog começa nela, em ordem decrescente", () => {
  assert.match(PV.versao, /^\d+\.\d+\.\d+$/);
  assert.ok(Array.isArray(PV.changelog) && PV.changelog.length >= 3);
  assert.strictEqual(PV.changelog[0].versao, PV.versao,
    "topo do changelog é a versão atual (regra de toda entrega)");
  for (let i = 0; i < PV.changelog.length; i++) {
    const e = PV.changelog[i];
    assert.match(e.versao, /^\d+\.\d+\.\d+$/);
    assert.match(e.data, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.itens.length >= 1 && e.itens.every(x => typeof x === "string" && x.length > 8));
    if (i > 0) assert.ok(PV.comparar(PV.changelog[i - 1].versao, e.versao) > 0,
      "changelog em ordem decrescente");
  }
});

test("compararVersao: maior, menor, igual e formato inválido sem falso positivo", () => {
  assert.strictEqual(PV.comparar("2.2.1", "2.2.0"), 1);
  assert.strictEqual(PV.comparar("2.3.0", "2.2.9"), 1);
  assert.strictEqual(PV.comparar("3.0.0", "2.9.9"), 1);
  assert.strictEqual(PV.comparar("2.2.0", "2.2.0"), 0);
  assert.strictEqual(PV.comparar("2.1.9", "2.2.0"), -1);
  assert.strictEqual(PV.comparar("lixo", "2.2.0"), -1);
  assert.strictEqual(PV.comparar("", "2.2.0"), -1);
  assert.strictEqual(PV.comparar("2.2", "2.2.0"), -1);
});

test("versão na tela: rodapé da Hoje, fora do cabeçalho, login e diálogo", () => {
  const cabecalho = html.slice(html.indexOf('<header class="topo">'),
    html.indexOf("</header>"));
  assert.ok(!cabecalho.includes("versao-btn"),
    "sem botão de versão constante no cabeçalho (pedido do Caio)");
  assert.ok(!html.includes('class="versao"'), "pílula antiga removida");
  assert.ok(html.includes('class="versao-rodape"') &&
    html.includes('class="versao-link" id="versao-btn"'),
    "versão discreta no rodapé da Hoje");
  assert.ok(html.includes(" · histórico</button>"));
  assert.ok(html.includes('e.target.id !== "versao-btn"'),
    "clique do rodapé por delegação (Hoje re-renderiza)");
  assert.ok(html.includes('id="gate-versao"'));
  assert.ok(html.includes('<dialog id="versoes"'));
  assert.ok(html.includes("Histórico de versões"));
  assert.ok(html.includes('<div id="nova-versao" hidden>'),
    "aviso de atualização nasce oculto: só aparece com versão maior");
  /* Regressão 30/12/2026: #nova-versao é display:flex e isso vencia
   * o [hidden] do navegador — botões Recarregar/Agora não visíveis
   * desde o primeiro paint mesmo com versão igual à publicada. */
  assert.ok(/#nova-versao\{[^}]*display:flex/.test(html),
    "aviso usa display:flex quando visível (premissa da regressão)");
  assert.ok(html.includes("[hidden]{display:none!important}"),
    "hidden vence display de componente: aviso oculto até haver versão maior");
});

test("aviso de nova versão: abertura + voltar ao app, throttle, dispensa, reload sem cache", () => {
  assert.ok(html.includes('fetch("js/versao.js?check=" + Date.now(), { cache: "no-store" })'));
  assert.ok(html.includes("checador.deveAvisar(m[1], PV.versao)"));
  assert.ok(html.includes('id="nova-versao"') && html.includes('id="nova-versao-x"'));
  assert.ok(html.includes("visibilitychange") && html.includes('"focus"'));
  assert.ok(html.includes("PV.criarChecador(30 * 60 * 1000)"));
  assert.ok(html.includes("location.replace(location.pathname"));
  assert.ok(html.includes("catch(function () { /* offline: sem aviso */ })"));
});

test("checador: throttle de 30 min e dispensa não repete na sessão", () => {
  const c = PV.criarChecador(30 * 60 * 1000);
  const t0 = 1000000000;
  assert.strictEqual(c.deveChecar(t0), true, "primeira checagem na abertura");
  c.registrar(t0);
  assert.strictEqual(c.deveChecar(t0 + 5 * 60 * 1000), false, "voltar logo não recheca");
  assert.strictEqual(c.deveChecar(t0 + 30 * 60 * 1000), true, "após 30 min recheca");
  assert.strictEqual(c.deveAvisar("2.10.0", PV.versao), true);
  c.dispensar("2.10.0");
  assert.strictEqual(c.deveAvisar("2.10.0", PV.versao), false, "dispensado não repete");
  assert.strictEqual(c.deveAvisar("3.0.0", PV.versao), true, "versão mais nova volta a avisar");
  assert.strictEqual(c.deveAvisar(PV.versao, PV.versao), false, "igual não avisa");
  assert.strictEqual(c.deveAvisar("lixo", PV.versao), false, "formato inválido não avisa");
});

test("versao.js carregado com ?v= igual ao dos outros módulos", () => {
  const versoes = [...html.matchAll(/js\/\w+\.js\?v=([\d-]+)/g)].map(m => m[1]);
  assert.ok(versoes.length >= 4, "versao + contrato + modelo + calculo");
  assert.ok(versoes.every(v => v === versoes[0]), "mesma query em todos: " + versoes.join(","));
  assert.ok(html.includes('<script src="js/versao.js?v=' + versoes[0] + '"></script>'));
  const v1 = ler("carteira/v1/index.html");
  assert.ok(!v1.includes("versao.js"), "v1 congelada não ganha módulo novo");
  assert.ok(v1.includes("../js/calculo.js?v=" + versoes[0]), "v1 só sobe o ?v=");
});

test("regra registrada no MIGRACAO.md", () => {
  const mig = ler("carteira/MIGRACAO.md");
  assert.ok(mig.includes("## Controle de versão"));
  assert.ok(mig.includes("toda entrega sobe a versão"));
});


test("abertura sem login preenche a versão do gate sem chamar fetch", () => {
  /* Regressão 30/12/2026: o bloco de controle de versão estava
   * aninhado em UrlFetchApp.fetch; numa abertura limpa sem login,
   * #gate-versao ficava em branco e listeners podiam duplicar. */
  const elementos = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, ouvintes: {},
      classList: { add() {}, remove() {}, toggle() { return false; } },
      addEventListener(tipo, fn) {
        (this.ouvintes[tipo] = this.ouvintes[tipo] || []).push(fn);
      },
      setAttribute() {}, getAttribute() { return null; },
      querySelectorAll() { return []; }, querySelector() { return null; }
    };
    return elementos[id];
  }
  const ouvintesDocumento = {}, ouvintesJanela = {};
  let fetches = 0, xhrs = 0;
  const ctx = {
    console, Intl, Date, Math, JSON,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: {
      getElementById: elemento,
      querySelectorAll: () => [],
      addEventListener(tipo, fn) {
        (ouvintesDocumento[tipo] = ouvintesDocumento[tipo] || []).push(fn);
      },
      createEvent: () => ({ initEvent() {} }),
      body: elemento("body")
    },
    navigator: {},
    location: { protocol: "file:", pathname: "/carteira/", hash: "",
      replace() {} },
    fetch: () => { fetches++; throw new Error("fetch não devia rodar"); },
    XMLHttpRequest: function () { xhrs++; },
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: true }),
    addEventListener(tipo, fn) {
      (ouvintesJanela[tipo] = ouvintesJanela[tipo] || []).push(fn);
    },
    dispatchEvent() {}, scrollTo() {},
    innerWidth: 390, innerHeight: 844
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ler("carteira/js/versao.js"), ctx);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  inline.forEach((codigo) => vm.runInContext(codigo, ctx));

  assert.strictEqual(elementos["gate-versao"].textContent,
    "v" + PV.versao, "versão preenchida já na inicialização");
  assert.strictEqual(fetches, 0, "sem fetch para mostrar a versão");
  assert.strictEqual(xhrs, 0, "UrlFetchApp.fetch não foi chamado");
  assert.strictEqual((ouvintesDocumento.visibilitychange || []).length, 1,
    "checagem ao voltar registrada uma única vez");
  assert.strictEqual((ouvintesJanela.focus || []).length, 1,
    "checagem no foco registrada uma única vez");
  assert.strictEqual(elementos["nova-versao-btn"].ouvintes.click.length, 1);
  assert.strictEqual(elementos["nova-versao-x"].ouvintes.click.length, 1);
  const fetchApp = html.indexOf("var UrlFetchApp = { fetch: function (url) {");
  assert.ok(html.indexOf('$("gate-versao")') < fetchApp,
    "controle de versão fora de UrlFetchApp.fetch");
  assert.ok(html.slice(fetchApp).startsWith(
    "var UrlFetchApp = { fetch: function (url) {\n    if (DEMO) {"),
    "fetch volta a começar pelo ramo DEMO");
});

console.log(`\n${passed} testes ok`);
