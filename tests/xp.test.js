/* Regressão do bug reportado por Pedro (31/12/2026):
 * "O aplicativo fala que vc consegue 1 xp por pagina mas vc não ganha!"
 * Causa: leitura nova tinha xpQuiz e o total ignorava as páginas.
 * Rodar da raiz: node tests/xp.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
const trecho = html.split("/* === XP-INICIO === */")[1].split("/* === XP-FIM === */")[0];
const { xpDaLeitura, xpLeituras } = new Function(trecho + "\nreturn {xpDaLeitura, xpLeituras};")();
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("1 página sem quiz = +1 XP", () => {
  assert.strictEqual(xpDaLeitura({ paginas: 1, xpQuiz: 0 }), 1);
});
test("N páginas sem quiz = +N XP", () => {
  assert.strictEqual(xpDaLeitura({ paginas: 17, xpQuiz: 0 }), 17);
});
test("páginas somam com o quiz do capítulo, sem substituir", () => {
  assert.strictEqual(xpDaLeitura({ paginas: 12, xpQuiz: 20 }), 32);
  assert.strictEqual(xpDaLeitura({ paginas: 12, xpQuiz: 30 }), 42);
});
test("leitura antiga sem xpQuiz continua valendo as páginas", () => {
  assert.strictEqual(xpDaLeitura({ paginas: 9 }), 9);
});
test("correção retroativa: páginas já registradas entram, nunca reduz", () => {
  const leituras = [
    { paginas: 10, xpQuiz: 0 },
    { paginas: 15, xpQuiz: 20 },
    { paginas: 5 },
  ];
  const antes = leituras.reduce((s, l) => s + (typeof l.xpQuiz === "number" ? l.xpQuiz : l.paginas), 0);
  assert.strictEqual(antes, 25);
  assert.strictEqual(xpLeituras(leituras), 50);
  assert.ok(xpLeituras(leituras) >= antes);
});
test("recalcular/reabrir não duplica: função pura e idempotente", () => {
  const l = { paginas: 8, xpQuiz: 10 };
  assert.strictEqual(xpDaLeitura(l), 18);
  assert.strictEqual(xpDaLeitura(l), 18);
  assert.deepStrictEqual(l, { paginas: 8, xpQuiz: 10 });
});
test("excluir um registro tira só o XP dele", () => {
  const a = { paginas: 10, xpQuiz: 20 }, b = { paginas: 3, xpQuiz: 0 };
  assert.strictEqual(xpLeituras([a, b]) - xpLeituras([a]), 3);
});
test("valores inválidos não quebram nem geram XP negativo", () => {
  assert.strictEqual(xpDaLeitura(null), 0);
  assert.strictEqual(xpDaLeitura({ paginas: -5, xpQuiz: -10 }), 0);
  assert.strictEqual(xpDaLeitura({ paginas: "abc", xpQuiz: NaN }), 0);
  assert.strictEqual(xpLeituras(null), 0);
});
test("UI promete e mostra a mesma regra nos 5 idiomas", () => {
  assert.ok(html.includes("1 XP cada"));
  assert.ok(html.includes("XP pelas páginas"));
  assert.ok(html.includes("Páginas ${c.paginas} XP + Quiz"));
  for (const trechoIdioma of ["1 XP each", "1 XP cada una", "1 XP chacune", "1ページ 1 XP"])
    assert.ok(html.includes(trechoIdioma), trechoIdioma);
  assert.ok(!html.includes("Leituras novas (com xpQuiz) valem 10 XP por acerto; as antigas continuam"));
});
test("versão e cache sincronizados", () => {
  assert.ok(html.includes("Lili 2.6"));
  assert.ok(html.includes("appVersao:'2.6'"));
  assert.ok(html.includes("['2.3.1'"));
  assert.ok(sw.includes("lili-2.6"));
});
console.log(`\n${passed} testes passaram.`);
