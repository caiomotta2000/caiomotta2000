/* Testes do UI motion do Painel da Carteira (NumberFlow/Motion/microinterações),
 * sem navegador e sem dependências: extrai os helpers puros de
 * carteira/v1/index.html entre os marcadores ui-motion:helpers e confere as
 * garantias estáticas do bloco (reduced-motion, KPIs existentes, sem React).
 * Rodar da raiz do repositório:  node tests/carteira-ui.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "v1", "index.html"), "utf8");
const trecho = html.split("/* ui-motion:helpers:start */")[1]
  .split("/* ui-motion:helpers:end */")[0];
const { uiTokenize, uiDigitSteps } =
  new Function(trecho + "\nreturn {uiTokenize, uiDigitSteps};")();

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("tokeniza moeda pt-BR com sinal e separador de milhar", () => {
  assert.deepStrictEqual(uiTokenize("+R$ 234.567"),
    { pre: "+R$ ", num: "234.567", post: "" });
  assert.deepStrictEqual(uiTokenize("R$ 1.234.567"),
    { pre: "R$ ", num: "1.234.567", post: "" });
});

test("tokeniza percentual negativo, zero e com decimais", () => {
  assert.deepStrictEqual(uiTokenize("−12,3%"),
    { pre: "−", num: "12,3", post: "%" });
  assert.deepStrictEqual(uiTokenize("+0,0%"),
    { pre: "+", num: "0,0", post: "%" });
  assert.deepStrictEqual(uiTokenize("R$ 2,43"),
    { pre: "R$ ", num: "2,43", post: "" });
});

test("tokeniza contagem com sufixo e rejeita texto sem número", () => {
  assert.deepStrictEqual(uiTokenize("143 de 231"),
    { pre: "", num: "143", post: " de 231" });
  assert.strictEqual(uiTokenize("—"), null);
  assert.strictEqual(uiTokenize(""), null);
});

test("dígito rola para cima, com volta 9 -> 0 e parado se igual", () => {
  assert.strictEqual(uiDigitSteps(0, 7), 7);
  assert.strictEqual(uiDigitSteps(8, 2), 4); // 8,9,0,1,2
  assert.strictEqual(uiDigitSteps(5, 5), 0);
  assert.strictEqual(uiDigitSteps(9, 0), 1);
  assert.strictEqual(uiDigitSteps(0, 0), 0);
});

test("todos os KPIs animados existem no HTML do painel", () => {
  const ids = ["h-patr", "k-lucro", "k-cota", "k-dd", "k-ret-p", "k-cdi-p",
    "k-ibov-p", "k-real-p", "k-ipca-p", "k-cdireal-p", "dd-hoje", "dd-mes",
    "dd-pos", "cr-patr", "cr-cota", "cr-dia", "cr-ret", "cr-cdi", "cr-ibov",
    "k-top5", "k-top10", "k-n"];
  ids.forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), "falta #" + id);
    assert.ok(html.includes('"' + id + '"'), "bloco não anima #" + id);
  });
});

test("respeita prefers-reduced-motion e mantém valor acessível", () => {
  assert.ok(html.includes("@media (prefers-reduced-motion: reduce)"));
  assert.ok(html.includes('matchMedia("(prefers-reduced-motion: reduce)")'));
  assert.ok(html.includes('setAttribute("aria-label", finalText)'));
  assert.ok(html.includes("tabular-nums"));
});

test("sem dependência nova: nada de React nem CDN no bloco", () => {
  const bloco = html.split("UI motion (29/12/2026)")[1];
  assert.ok(bloco, "bloco de UI motion presente");
  assert.ok(!/react|unpkg|cdn\./i.test(bloco), "bloco deve ser vanilla");
});

console.log("\n" + passed + " testes passaram.");
