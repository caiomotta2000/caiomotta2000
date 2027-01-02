/* Leitura 2.8: Claro/Escuro/Automático sem tocar progresso ou backup. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

function boot({saved=null, systemDark=false, storageThrows=false}={}) {
  const store = new Map(saved ? [["leituraDivertida_tema_v1", saved]] : []);
  const listeners = {};
  const meta = {attrs:{}, setAttribute(k,v){ this.attrs[k]=v; }};
  const documentElement = {dataset:{}, style:{}};
  const mq = {matches:systemDark, addEventListener:(ev,fn)=>{ listeners[ev]=fn; }};
  const sandbox = {
    window:{matchMedia:()=>mq},
    document:{
      documentElement,
      querySelector:()=>meta,
      dispatchEvent:(ev)=>{ sandbox.lastEvent=ev; return true; }
    },
    localStorage:{
      getItem:(k)=>{ if(storageThrows) throw new Error("blocked"); return store.get(k) ?? null; },
      setItem:(k,v)=>{ if(storageThrows) throw new Error("blocked"); store.set(k,v); }
    },
    CustomEvent:function(type,init){ this.type=type; this.detail=init.detail; }
  };
  sandbox.window.localStorage = sandbox.localStorage;
  const start = html.indexOf("/* Tema antes da pintura");
  const scriptStart = html.lastIndexOf("<script>", start);
  const scriptEnd = html.indexOf("</script>", start);
  vm.runInNewContext(html.slice(scriptStart + 8, scriptEnd), sandbox);
  return {sandbox, store, listeners, meta, documentElement, mq};
}

test("versão, changelog e cache 2.8 sincronizados", () => {
  assert.ok(html.includes("Lili 2.8 · 02/01/2027"));
  assert.ok(html.includes("['2.8','02/01/2027'"));
  assert.ok(html.includes("appVersao:'2.8'"));
  assert.ok(sw.includes("const CACHE='lili-2.8'"));
});

test("tema é aplicado no head, antes do CSS e do body", () => {
  const tema = html.indexOf("leituraDivertida_tema_v1");
  assert.ok(tema > 0 && tema < html.indexOf("<style>"));
  assert.ok(tema < html.indexOf("<body"));
  assert.ok(html.includes("raiz.dataset.temaEfetivo=e"));
  assert.ok(html.includes("raiz.style.colorScheme"));
});

test("Automático é o padrão e segue o aparelho", () => {
  let x = boot({systemDark:true});
  assert.strictEqual(x.sandbox.window.LiliTema.preferencia(), "auto");
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "escuro");
  assert.strictEqual(x.meta.attrs.content, "#171233");
  x.mq.matches = false; x.listeners.change();
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "claro");
  assert.strictEqual(x.meta.attrs.content, "#8fd3ff");
});

test("Claro e Escuro manuais vencem o aparelho e persistem separados", () => {
  let x = boot({saved:"claro", systemDark:true});
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "claro");
  x.sandbox.window.LiliTema.definir("escuro");
  assert.strictEqual(x.store.get("leituraDivertida_tema_v1"), "escuro");
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "escuro");
  x.mq.matches = false; x.listeners.change();
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "escuro");
  assert.ok(!x.store.has("leituraDivertida_v1"));
});

test("valor inválido e storage bloqueado caem para Automático sem quebrar", () => {
  assert.strictEqual(boot({saved:"roxo", systemDark:false}).documentElement.dataset.temaEfetivo, "claro");
  const x = boot({storageThrows:true, systemDark:true});
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "escuro");
  assert.doesNotThrow(() => x.sandbox.window.LiliTema.definir("claro"));
  assert.strictEqual(x.documentElement.dataset.temaEfetivo, "claro");
});

test("controle visível, grande, selecionado e acessível", () => {
  for (const trecho of ['id="btn-tema"','id="menu-tema"','data-tema-opcao="claro"',
    'data-tema-opcao="escuro"','data-tema-opcao="auto"','role="menuitemradio"',
    'aria-checked','aria-expanded','width:56px;height:56px','min-height:56px',
    "e.key==='Escape'"]) assert.ok(html.includes(trecho), trecho);
});

test("textos do tema e changelog nos 5 idiomas", () => {
  for (const trecho of ['"Tema do app":"App theme"','"Claro":"Light"','"Escuro":"Dark"','"Automático":"Automatic"',
    '"Tema do app":"Tema de la app"','"Escuro":"Oscuro"',
    '"Tema do app":"Thème de l\'appli"','"Claro":"Clair"','"Escuro":"Sombre"','"Automático":"Automatique"',
    '"Tema do app":"アプリの テーマ"','"Claro":"あかるい"','"Escuro":"くらい"','"Automático":"じどう"',
    'Version 2.8! Now you choose','¡Versión 2.8! Ahora eliges','Version 2.8 ! Maintenant','バージョン2.8だよ']) {
    assert.ok(html.includes(trecho), trecho);
  }
});

test("glass escuro manual, fallback opaco e transparência reduzida", () => {
  assert.ok(html.includes('html[data-tema-efetivo="escuro"] body'));
  assert.ok(html.includes('html[data-tema-efetivo="escuro"] .dock'));
  assert.ok(html.includes('html[data-tema-efetivo="escuro"] .menu-tema'));
  assert.ok(html.includes("@supports not ((backdrop-filter:blur(1px))"));
  assert.ok(html.includes("@media (prefers-reduced-transparency:reduce)"));
  assert.ok(html.includes("env(safe-area-inset-bottom"));
  assert.ok(!html.includes("@media (prefers-color-scheme:dark){"));
});

test("gráfico segue tema efetivo e progresso/schema ficam intocados", () => {
  assert.ok(html.includes("document.documentElement.dataset.temaEfetivo==='escuro'"));
  assert.ok(html.includes("const CHAVE = 'leituraDivertida_v1'"));
  assert.ok(html.includes("/* === XP-INICIO === */"));
  assert.ok(html.includes("/* === RANKING-LOCAL-INICIO === */"));
  assert.ok(html.includes("/* === RESUMO-INICIO === */"));
});

test("script principal inteiro compila sem erro de sintaxe", () => {
  const ini = html.indexOf("<script>\n/* ============ MASCOTE");
  const fim = html.lastIndexOf("</script>");
  assert.ok(ini > 0 && fim > ini);
  assert.doesNotThrow(() => new vm.Script(html.slice(ini + 8, fim)));
});

console.log(`\n${passed} testes passaram.`);
