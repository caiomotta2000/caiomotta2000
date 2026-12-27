/* Testes da sequência de dias com escudo (calcularSequencia), sem navegador
 * e sem dependências: extrai a função pura do index.html entre os marcadores
 * SEQUENCIA-INICIO/FIM e a exercita direto.
 * Rodar da raiz do repositório:  node tests/sequencia.test.js
 * Datas de referência: 2026-12-21 é segunda-feira; 2026-12-27 é domingo. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const trecho = html.split("/* === SEQUENCIA-INICIO === */")[1]
  .split("/* === SEQUENCIA-FIM === */")[0];
const calcularSequencia = new Function(trecho + "\nreturn calcularSequencia;")();

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

test("sequência simples terminando hoje", () => {
  const r = calcularSequencia(["2026-12-25", "2026-12-26", "2026-12-27"], "2026-12-27");
  assert.strictEqual(r.atual, 3);
  assert.strictEqual(r.recorde, 3);
  assert.strictEqual(r.leuHoje, true);
  assert.strictEqual(r.escudoSemana.disponivel, true);
});

test("ainda não leu hoje: sequência vale até ontem, sem gastar escudo", () => {
  const r = calcularSequencia(["2026-12-25", "2026-12-26"], "2026-12-27");
  assert.strictEqual(r.atual, 2);
  assert.strictEqual(r.leuHoje, false);
  assert.deepStrictEqual(r.diasEscudo, []);
});

test("um dia falhado consome o escudo e a sequência continua", () => {
  // seg 21, ter 22 lidos; qua 23 falhado (escudo); qui 24, sex 25 lidos
  const r = calcularSequencia(
    ["2026-12-21", "2026-12-22", "2026-12-24", "2026-12-25"], "2026-12-25");
  assert.strictEqual(r.atual, 5); // o dia do escudo conta na sequência
  assert.deepStrictEqual(r.diasEscudo, ["2026-12-23"]);
  assert.strictEqual(r.escudoSemana.disponivel, false);
  assert.strictEqual(r.escudoSemana.usadoEm, "2026-12-23");
});

test("dois dias falhados na mesma semana quebram a sequência", () => {
  // seg 21 lido; ter 22 escudo; qua 23 falhado de novo -> quebra; qui 24 recomeça
  const r = calcularSequencia(["2026-12-21", "2026-12-24"], "2026-12-24");
  assert.strictEqual(r.atual, 1);
  assert.strictEqual(r.recorde, 2); // seg + dia do escudo
  assert.deepStrictEqual(r.diasEscudo, ["2026-12-22"]);
});

test("não leu hoje nem ontem, com escudo livre ontem: sequência viva pelo escudo", () => {
  // sex 25 lido; sáb 26 falhado (escudo); dom 27 ainda não leu
  const r = calcularSequencia(["2026-12-25"], "2026-12-27");
  assert.strictEqual(r.atual, 2);
  assert.deepStrictEqual(r.diasEscudo, ["2026-12-26"]);
});

test("não leu hoje nem ontem, escudo já gasto na semana: sequência zerada", () => {
  // seg 21 lido; ter 22 escudo; qua 23 quebra; qui 24 e sex 25 sem ler
  const r = calcularSequencia(["2026-12-21"], "2026-12-25");
  assert.strictEqual(r.atual, 0);
  assert.strictEqual(r.recorde, 2);
});

test("dias falhados em semanas diferentes usam escudos diferentes", () => {
  // qua 23/12 escudo; seg 28/12 já é outra semana: novo escudo
  const dias = ["2026-12-21", "2026-12-22", "2026-12-24", "2026-12-25",
    "2026-12-26", "2026-12-27", "2026-12-29"];
  const r = calcularSequencia(dias, "2026-12-29");
  assert.deepStrictEqual(r.diasEscudo, ["2026-12-23", "2026-12-28"]);
  assert.strictEqual(r.atual, 9); // 21..29 sem buraco, com 2 escudos
  assert.strictEqual(r.escudoSemana.usadoEm, "2026-12-28");
});

test("escudo na virada de semana: domingo e segunda são semanas distintas", () => {
  // sáb 26 lido; dom 27 escudo (semana de 21); seg 28 escudo (semana de 28); ter 29 lido
  const r = calcularSequencia(["2026-12-26", "2026-12-29"], "2026-12-29");
  assert.deepStrictEqual(r.diasEscudo, ["2026-12-27", "2026-12-28"]);
  assert.strictEqual(r.atual, 4);
});

test("faltar antes de começar ou depois de quebrar não gasta escudo", () => {
  // primeiro registro na quinta; seg–qua da mesma semana não gastam escudo
  const r = calcularSequencia(["2026-12-24"], "2026-12-24");
  assert.strictEqual(r.atual, 1);
  assert.strictEqual(r.escudoSemana.disponivel, true);
  // quebrou na quarta; quinta/sexta falhadas não gastam escudo novo da semana
  const r2 = calcularSequencia(["2026-12-21", "2026-12-26"], "2026-12-26");
  assert.deepStrictEqual(r2.diasEscudo, ["2026-12-22"]);
  assert.strictEqual(r2.atual, 1);
});

test("recorde histórico maior que a sequência atual", () => {
  const dias = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05",
    "2026-11-06", "2026-12-26", "2026-12-27"];
  const r = calcularSequencia(dias, "2026-12-27");
  assert.strictEqual(r.atual, 2);
  assert.strictEqual(r.recorde, 6); // 5 dias + escudo de sábado 07/11
});

test("perfil sem registros", () => {
  const r = calcularSequencia([], "2026-12-27");
  assert.strictEqual(r.atual, 0);
  assert.strictEqual(r.recorde, 0);
  assert.strictEqual(r.leuHoje, false);
  assert.strictEqual(r.escudoSemana.disponivel, true);
  assert.strictEqual(r.semana.length, 7);
  assert.strictEqual(r.semana[0].data, "2026-12-21"); // segunda
  assert.strictEqual(r.semana[6].data, "2026-12-27"); // domingo = hoje
  assert.strictEqual(r.semana[6].estado, "hoje");
});

test("registros duplicados no mesmo dia e fora de ordem contam uma vez", () => {
  const r = calcularSequencia(
    ["2026-12-27", "2026-12-26", "2026-12-27", "2026-12-26"], "2026-12-27");
  assert.strictEqual(r.atual, 2);
});

test("virada de mês e de ano", () => {
  // 30 e 31/12 lidos; 01/01 escudo (outra semana: seg 28/12–dom 03/01); 02/01 lido
  const r = calcularSequencia(["2026-12-30", "2026-12-31", "2027-01-02"], "2027-01-02");
  assert.deepStrictEqual(r.diasEscudo, ["2027-01-01"]);
  assert.strictEqual(r.atual, 4);
  assert.strictEqual(r.semana[0].data, "2026-12-28");
  assert.strictEqual(r.semana[6].data, "2027-01-03");
  assert.strictEqual(r.semana[6].estado, "futuro");
});

test("calendário da semana: estados leu/escudo/falhado/hoje/futuro", () => {
  // seg 21 leu, ter 22 escudo, qua 23 falhado (quebra), qui 24 leu, sex 25 hoje
  const r = calcularSequencia(["2026-12-21", "2026-12-24"], "2026-12-25");
  assert.deepStrictEqual(r.semana.map(d => d.estado),
    ["leu", "escudo", "falhado", "leu", "hoje", "futuro", "futuro"]);
  assert.strictEqual(r.atual, 1); // qui lido, sex ainda pendente
});

test("datas futuras e inválidas são ignoradas", () => {
  const r = calcularSequencia(
    ["2026-12-27", "2026-12-28", "lixo", "2026-02-30", ""], "2026-12-27");
  assert.strictEqual(r.atual, 1);
  assert.strictEqual(r.leuHoje, true);
});

console.log(`\n${passed} testes passaram.`);
