/* Testes do Mapa da Aventura (progressoMapa), sem navegador e sem
 * dependências: extrai a função pura e os lugares do index.html entre os
 * marcadores MAPA-INICIO/FIM e os exercita direto.
 * Rodar da raiz do repositório:  node tests/mapa.test.js
 * Limiares = XP dos 20 níveis (const NIVEIS no index.html). */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const trecho = html.split("/* === MAPA-INICIO === */")[1]
  .split("/* === MAPA-FIM === */")[0];
const { MAPA_LUGARES, progressoMapa } =
  new Function(trecho + "\nreturn {MAPA_LUGARES, progressoMapa};")();

const LIMIARES = [0, 60, 180, 400, 750, 1200, 1750, 2400, 3150, 4000,
  5000, 6100, 7300, 8600, 10000, 11500, 13100, 14800, 16600, 18500];

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("são 20 lugares, um por nível, sem repetir", () => {
  assert.strictEqual(MAPA_LUGARES.length, 20);
  assert.strictEqual(new Set(MAPA_LUGARES).size, 20);
  assert.ok(MAPA_LUGARES[0].includes("Vila das Primeiras Páginas"));
  assert.ok(MAPA_LUGARES[19].includes("Reino dos Grandes Leitores"));
});

test("XP zero: primeiro lugar, faltam 60 XP, barra vazia", () => {
  const r = progressoMapa(0, LIMIARES);
  assert.strictEqual(r.nivel, 1);
  assert.strictEqual(r.indice, 0);
  assert.strictEqual(r.proximoIndice, 1);
  assert.strictEqual(r.faltam, 60);
  assert.strictEqual(r.fracao, 0);
  assert.strictEqual(r.maximo, false);
});

test("meio de um nível: fração e falta proporcionais", () => {
  const r = progressoMapa(30, LIMIARES); // metade de 0→60
  assert.strictEqual(r.nivel, 1);
  assert.strictEqual(r.faltam, 30);
  assert.strictEqual(r.fracao, 0.5);
  const r2 = progressoMapa(290, LIMIARES); // nível 3 (180), próximo 400
  assert.strictEqual(r2.nivel, 3);
  assert.strictEqual(r2.indice, 2);
  assert.strictEqual(r2.faltam, 110);
  assert.strictEqual(r2.fracao, 0.5);
});

test("exatamente na fronteira sobe de lugar e zera a barra", () => {
  const r = progressoMapa(60, LIMIARES);
  assert.strictEqual(r.nivel, 2);
  assert.strictEqual(r.indice, 1);
  assert.strictEqual(r.fracao, 0);
  assert.strictEqual(r.faltam, 120); // 180 - 60
  const r2 = progressoMapa(4000, LIMIARES);
  assert.strictEqual(r2.nivel, 10);
  assert.strictEqual(r2.faltam, 1000);
});

test("um XP antes da fronteira ainda está no lugar anterior", () => {
  const r = progressoMapa(59, LIMIARES);
  assert.strictEqual(r.nivel, 1);
  assert.strictEqual(r.faltam, 1);
  assert.ok(r.fracao > 0.98 && r.fracao < 1);
});

test("nível máximo: destino final, sem próximo, barra cheia", () => {
  const r = progressoMapa(18500, LIMIARES);
  assert.strictEqual(r.nivel, 20);
  assert.strictEqual(r.indice, 19);
  assert.strictEqual(r.proximoIndice, null);
  assert.strictEqual(r.faltam, 0);
  assert.strictEqual(r.fracao, 1);
  assert.strictEqual(r.maximo, true);
});

test("XP acima do máximo continua no destino final", () => {
  const r = progressoMapa(99999, LIMIARES);
  assert.strictEqual(r.nivel, 20);
  assert.strictEqual(r.maximo, true);
  assert.strictEqual(r.fracao, 1);
});

test("XP inválido ou negativo vira zero, sem quebrar", () => {
  for (const xp of [-50, NaN, undefined, null, "abc", Infinity]) {
    const r = progressoMapa(xp, LIMIARES);
    assert.strictEqual(r.xp, 0, "xp=" + xp);
    assert.strictEqual(r.nivel, 1);
    assert.strictEqual(r.faltam, 60);
  }
});

test("limiares vazios ou inválidos não quebram", () => {
  const r = progressoMapa(100, []);
  assert.strictEqual(r.nivel, 1);
  assert.strictEqual(r.maximo, true);
  const r2 = progressoMapa(100, null);
  assert.strictEqual(r2.nivel, 1);
});

test("XP como texto numérico é aceito", () => {
  const r = progressoMapa("750", LIMIARES);
  assert.strictEqual(r.nivel, 5);
  assert.strictEqual(r.faltam, 450); // 1200 - 750
});

console.log(`\n${passed} testes passaram.`);
