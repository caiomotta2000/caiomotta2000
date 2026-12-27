/* Testes do guarda-roupa da Lili (premiosVisiveis/alternarPremio), sem
 * navegador e sem dependências: extrai as funções puras do index.html
 * entre os marcadores ROUPAS-INICIO/FIM e as exercita direto.
 * Rodar da raiz do repositório:  node tests/roupas.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const trecho = html.split("/* === ROUPAS-INICIO === */")[1]
  .split("/* === ROUPAS-FIM === */")[0];
const { premiosVisiveis, alternarPremio } =
  new Function(trecho + "\nreturn {premiosVisiveis, alternarPremio};")();

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("padrão: tudo que foi ganho está vestido", () => {
  assert.deepStrictEqual(premiosVisiveis(1, []), []);
  assert.deepStrictEqual(premiosVisiveis(5, []), [2, 3, 4, 5]);
  assert.deepStrictEqual(premiosVisiveis(20, []),
    [2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20]);
});

test("perfil antigo sem o campo (undefined/null) = tudo vestido", () => {
  assert.deepStrictEqual(premiosVisiveis(5, undefined), [2, 3, 4, 5]);
  assert.deepStrictEqual(premiosVisiveis(5, null), [2, 3, 4, 5]);
  assert.deepStrictEqual(alternarPremio(5, undefined, 4), [4]);
});

test("tirar e colocar de volta", () => {
  let ocultos = alternarPremio(5, [], 5);            // tira a coroa
  assert.deepStrictEqual(ocultos, [5]);
  assert.deepStrictEqual(premiosVisiveis(5, ocultos), [2, 3, 4]);
  ocultos = alternarPremio(5, ocultos, 5);           // veste de novo
  assert.deepStrictEqual(ocultos, []);
  assert.deepStrictEqual(premiosVisiveis(5, ocultos), [2, 3, 4, 5]);
});

test("vários guardados ao mesmo tempo, lista ordenada", () => {
  let o = alternarPremio(10, [], 10);
  o = alternarPremio(10, o, 2);
  o = alternarPremio(10, o, 7);
  assert.deepStrictEqual(o, [2, 7, 10]);
  assert.deepStrictEqual(premiosVisiveis(10, o), [3, 4, 5, 6, 8, 9]);
});

test("prêmio ainda não ganho não alterna (continua bloqueado)", () => {
  assert.deepStrictEqual(alternarPremio(5, [], 6), []);
  assert.deepStrictEqual(alternarPremio(5, [3], 20), [3]);
  assert.deepStrictEqual(alternarPremio(1, [], 2), []);
});

test("nível 1 não tem prêmio e valores inválidos são ignorados", () => {
  assert.deepStrictEqual(alternarPremio(20, [], 1), []);
  assert.deepStrictEqual(alternarPremio(20, [], 21), []);
  assert.deepStrictEqual(alternarPremio(20, [], 0), []);
});

test("ao subir de nível, o prêmio novo entra vestido", () => {
  const ocultos = [2, 3, 4, 5];                      // guardou tudo até o 5
  assert.deepStrictEqual(premiosVisiveis(5, ocultos), []);
  assert.deepStrictEqual(premiosVisiveis(6, ocultos), [6]); // lupa nova vestida
});

test("guardado continua ganho: só some da Lili, não da lista de visíveis futuros", () => {
  const ocultos = alternarPremio(20, [], 20);        // guarda a coroa cósmica
  const vis = premiosVisiveis(20, ocultos);
  assert.ok(!vis.includes(20));
  assert.ok(vis.includes(15));                       // coroa anterior volta a aparecer
  assert.strictEqual(vis.length, 18);
});

console.log(`\n${passed} testes passaram.`);
