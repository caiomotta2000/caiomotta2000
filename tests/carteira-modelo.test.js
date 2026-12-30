/* Fase 1 da migração da Carteira v2 — contrato de dados + modelo.
 * Dados 100% fictícios (mesma fixture da Fase 0).
 * Rodar da raiz do repositório:  node tests/carteira-modelo.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Contrato = require(path.join(__dirname, "..", "carteira", "js", "contrato.js"));
const Modelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "v1", "index.html"), "utf8");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
const clone = (x) => JSON.parse(JSON.stringify(x));
const HOJE = Math.round((Date.UTC(2026, 2, 16) - Date.UTC(1899, 11, 30)) / 86400000);

test("contrato aceita a fixture e expõe schema com obrigatórias/opcionais", () => {
  assert.deepStrictEqual(Contrato.validarAbas(clone(fixture.abas)), []);
  assert.ok(Contrato.SCHEMA["Swing"].obrigatorias.includes("Status"));
  assert.ok(Contrato.SCHEMA["Swing"].opcionais.includes("Quantidade"));
  assert.strictEqual(Contrato.SCHEMA["Rentabilidade"].primeiraColuna, "Data");
});

test("contrato produz os mesmos erros do cpValidarAbas original", () => {
  const trecho = html.split("/* carteira-plus:helpers:start */")[1]
    .split("/* carteira-plus:helpers:end */")[0];
  const H = new Function(trecho + ";return { cpValidarAbas };")();
  const variantes = [];
  variantes.push(clone(fixture.abas));
  const v1 = clone(fixture.abas); v1["Swing"][0][8] = "Valor"; variantes.push(v1);
  const v2 = clone(fixture.abas); v2["Movimentações"] = [[]]; variantes.push(v2);
  const v3 = clone(fixture.abas);
  v3["Rentabilidade"][0] = ["Valor da Cota", "Data", "Total", "Preço iBOV", "Aporte Total"];
  variantes.push(v3);
  const v4 = clone(fixture.abas);
  v4["Referência Portfólio"] = [["Mercado", "Alvo"], ["Renda Fixa", "sessenta"]];
  variantes.push(v4);
  variantes.forEach((abas, i) => {
    assert.deepStrictEqual(Contrato.validarAbas(abas), H.cpValidarAbas(abas),
      "variante " + i);
  });
});

test("avisos apontam coluna opcional ausente sem bloquear", () => {
  const abas = clone(fixture.abas);
  const i = abas["Swing"][0].indexOf("Quantidade");
  abas["Swing"] = abas["Swing"].map((r) => r.filter((_, j) => j !== i));
  const avisos = Contrato.avisos(abas);
  assert.ok(avisos.some((a) => a.includes('"Quantidade"')));
  assert.deepStrictEqual(Contrato.validarAbas(abas), []);
});

test("prepararAbas descarta linha futura e não muta a entrada", () => {
  const abas = clone(fixture.abas);
  const prontas = Modelo.prepararAbas(abas,
    { hojeSerial: HOJE, mercado: { b3: true, ny: true } });
  assert.strictEqual(prontas["Rentabilidade"].length, 10);
  assert.strictEqual(prontas["Cota Crescimento"].length, 7);
  assert.strictEqual(abas["Rentabilidade"].length, 11); // entrada intacta
});

test("bolsa fechada zera Resultado do Dia só do mercado fechado", () => {
  const prontas = Modelo.prepararAbas(clone(fixture.abas),
    { hojeSerial: HOJE, mercado: { b3: false, ny: true } });
  const sh = prontas["Swing"][0];
  const iA = sh.indexOf("Ativo"), iR = sh.indexOf("Resultado do Dia");
  const dia = {};
  prontas["Swing"].slice(1).forEach((r) => { dia[r[iA]] = r[iR]; });
  assert.strictEqual(dia["CDB FICT1"], 0);   // Real, B3 fechada
  assert.strictEqual(dia["SWING1"], 0);
  assert.strictEqual(dia["ACAO1"], 1200);    // Dolar, NY aberta
  assert.strictEqual(dia["ACAO2"], -800);
});

test("modelo: posições abertas consolidadas, fechado fora, regras nomeadas", () => {
  const { modelo } = Modelo.preparar(clone(fixture.abas),
    { hojeSerial: HOJE, mercado: { b3: true, ny: true } });
  assert.strictEqual(modelo.posicoes.length, 10);
  assert.strictEqual(modelo.lotes.length, 11);
  assert.ok(!modelo.posicoes.some((p) => p.ativo === "SWING3"));
  assert.strictEqual(modelo.posicoes.reduce((s, p) => s + p.valor, 0), 1000000);
  const acao1 = modelo.posicoes.find((p) => p.ativo === "ACAO1");
  assert.strictEqual(acao1.crescimento, true);
  assert.strictEqual(acao1.classe, "Renda Variável");
  const caixa = modelo.posicoes.find((p) => p.ativo === "Caixa BRL");
  assert.strictEqual(caixa.classe, "Caixa");
  const swing1 = modelo.lotes.find((l) => l.ativo === "SWING1");
  assert.strictEqual(swing1.quantidade, 1000);
  assert.strictEqual(swing1.precoMedio, 50);
  assert.strictEqual(swing1.dataEntrada, "2026-02-02");
});

test("modelo: rentabilidade, alvos, movimentações e Crescimento", () => {
  const { modelo } = Modelo.preparar(clone(fixture.abas),
    { hojeSerial: HOJE, mercado: { b3: true, ny: true } });
  assert.strictEqual(modelo.rentabilidade.length, 9);
  assert.deepStrictEqual(modelo.rentabilidade[modelo.rentabilidade.length - 1],
    { data: "2026-03-16", serial: HOJE, cota: 105.0804, total: 1000000,
      ibov: 106000, aporteTotal: 940000 });
  assert.deepStrictEqual(modelo.alvos.classes, [
    { classe: "Renda Fixa", alvo: 0.55 },
    { classe: "Renda Variável", alvo: 0.4 },
    { classe: "Caixa", alvo: 0.05 }
  ]);
  assert.deepStrictEqual(
    modelo.alvos.subclasses.map((s) => [s.classe, s.objetivo, s.alvo]),
    [["Renda Fixa", "Reserva", 0.33], ["Renda Fixa", "Longo Prazo", 0.22],
     ["Renda Variável", "Crescimento", 0.2], ["Renda Variável", "Índice", 0.1],
     ["Renda Variável", "Swing", 0.1]]);
  assert.strictEqual(modelo.movimentacoes.length, 7);
  assert.strictEqual(modelo.crescimento.dias.length, 6);
  assert.strictEqual(
    modelo.crescimento.fluxos.reduce((s, f) => s + f.valor, 0), 40000);
});

test("painel carrega contrato/modelo e delega a validação", () => {
  assert.ok(html.includes('<script src="../js/contrato.js?v=20261230-5"></script>'));
  assert.ok(html.includes('<script src="../js/modelo.js?v=20261230-5"></script>'));
  assert.ok(html.includes("window.CarteiraModelo.preparar(abas"));
  assert.ok(html.includes("CarteiraContrato.validarAbas(abas)"));
});

console.log("\n" + passed + " testes de contrato/modelo passaram");
