/* Leitura 2.7: glass/UX sem mudar regra, XP, ranking, backup ou schema.
 * Rodar da raiz: node tests/glass.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("versão, changelog e cache 2.7 sincronizados", () => {
  assert.ok(html.includes("Lili 2.7 · 02/01/2027"));
  assert.ok(html.includes("['2.7','02/01/2027'"));
  assert.ok(html.includes("appVersao:'2.7'"));
  assert.ok(sw.includes("const CACHE='lili-2.7'"));
});

test("glass vanilla com blur, brilho e fallback opaco", () => {
  assert.ok(html.includes("backdrop-filter:blur(18px) saturate(165%)"));
  assert.ok(html.includes("-webkit-backdrop-filter:blur(24px) saturate(180%)"));
  assert.ok(html.includes("@supports not ((backdrop-filter:blur(1px))"));
  assert.ok(html.includes("prefers-reduced-transparency:reduce"));
  assert.ok(!html.includes("liquid-glass-react"));
});

test("dock flutuante com 5 destinos e indicador deslizante", () => {
  for (const tela of ["painel", "registrar", "mapa", "medalhas", "ranking"]) {
    assert.ok(html.includes(`data-ir="${tela}"`), tela);
  }
  assert.ok(html.includes('id="dock-indicador"'));
  assert.ok(html.includes("ind.style.transform=`translateX(calc(${i} * (100% + 2px)))`"));
  assert.ok(html.includes("aria-current"));
  assert.ok(html.includes("env(safe-area-inset-bottom"));
});

test("ação principal sobe no painel sem reordenar dados", () => {
  assert.ok(html.includes("#tela-painel .atalhos{order:5}"));
  assert.ok(html.includes("#tela-painel .mes-cartao{order:8}"));
  assert.ok(html.includes('class="cartao nivel-cartao"'));
  assert.ok(html.includes('class="cartao mes-cartao"'));
  assert.ok(html.includes('class="cartao estante-cartao"'));
});

test("microinterações: mola, press, foco e números rolando", () => {
  assert.ok(html.includes("--mola:cubic-bezier(.34,1.45,.64,1)"));
  assert.ok(html.includes(".btn:active{transform:scale(.97)"));
  assert.ok(html.includes("button:focus-visible"));
  assert.ok(html.includes("function animarNumero"));
  assert.ok(html.includes("requestAnimationFrame(passo)"));
  assert.ok(html.includes("prefers-reduced-motion: reduce"));
});

test("escuro, contraste e alvos grandes para criança", () => {
  assert.ok(html.includes("@media (prefers-color-scheme:dark)"));
  assert.ok(html.includes("@media (prefers-contrast:more)"));
  assert.ok(html.includes(".btn{min-height:58px"));
  assert.ok(html.includes(".dock button{position:relative;z-index:1;min-height:62px"));
  assert.ok(html.includes(".idioma,.rk-periodo{min-height:58px"));
});

test("changelog 2.7 traduzido nos 4 idiomas", () => {
  for (const trecho of ["Version 2.7! Lili got real glass", "¡Versión 2.7! Lili tiene vidrio",
                        "Version 2.7 ! Lili a du vrai verre", "バージョン2.7だよ"]) {
    assert.ok(html.includes(trecho), trecho);
  }
});

test("regras e schema intocados pela camada visual", () => {
  assert.ok(html.includes("const CHAVE = 'leituraDivertida_v1'"));
  assert.ok(html.includes("/* === XP-INICIO === */"));
  assert.ok(html.includes("/* === RANKING-LOCAL-INICIO === */"));
  assert.ok(html.includes("/* === RESUMO-INICIO === */"));
  assert.ok(html.includes("/* === SEQUENCIA-INICIO === */"));
  assert.ok(html.includes("/* === MAPA-INICIO === */"));
});

console.log(`\n${passed} testes passaram.`);
