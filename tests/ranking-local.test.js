/* Ranking local de leitores (sugestão de Pedro, 13/10/2026).
 * Rodar da raiz: node tests/ranking-local.test.js
 * 2026-12-31 é quinta; semana = seg 28/12 a dom 03/01. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
const trecho = html.split("/* === RANKING-LOCAL-INICIO === */")[1]
  .split("/* === RANKING-LOCAL-FIM === */")[0];
const rankingLocal = new Function(trecho + "\nreturn rankingLocal;")();
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
const leitor = (nome, leituras, livros = []) => ({ nome, avatar: "🦊", leituras, livros });
const HOJE = "2026-12-31";

test("semana: só segunda até hoje, páginas somam e ordenam", () => {
  const r = rankingLocal([
    leitor("Lia", [{ data: "2026-12-27", paginas: 100 }, { data: "2026-12-28", paginas: 10 }, { data: HOJE, paginas: 5 }]),
    leitor("Theo", [{ data: "2026-12-30", paginas: 20 }]),
  ], "semana", HOJE);
  assert.deepStrictEqual(r.map(x => [x.nome, x.paginas, x.posicao]), [["Theo", 20, 1], ["Lia", 15, 2]]);
  assert.strictEqual(r[1].dias, 2);
});
test("mês: fronteira do mês e futuro fora", () => {
  const r = rankingLocal([
    leitor("Lia", [{ data: "2026-11-30", paginas: 50 }, { data: "2026-12-01", paginas: 7 }, { data: "2027-01-01", paginas: 99 }]),
  ], "mes", HOJE);
  assert.strictEqual(r[0].paginas, 7);
});
test("total: histórico inteiro até hoje, sem futuro nem inválidos", () => {
  const r = rankingLocal([
    leitor("Lia", [{ data: "2025-01-01", paginas: 10 }, { data: "lixo", paginas: 50 }, { data: "2027-01-01", paginas: 50 }]),
  ], "total", HOJE);
  assert.strictEqual(r[0].paginas, 10);
});
test("empate em páginas = mesma posição; próximo pula o lugar", () => {
  const r = rankingLocal([
    leitor("Ana", [{ data: HOJE, paginas: 20 }]),
    leitor("Bia", [{ data: HOJE, paginas: 20 }, { data: "2026-12-30", paginas: 0 }]),
    leitor("Caio", [{ data: HOJE, paginas: 10 }]),
    leitor("Duda", [{ data: HOJE, paginas: 10 }]),
    leitor("Enzo", [{ data: HOJE, paginas: 1 }]),
  ], "semana", HOJE);
  assert.deepStrictEqual(r.map(x => x.posicao), [1, 1, 3, 3, 5]);
});
test("um leitor só e leitor sem leitura não quebram", () => {
  assert.deepStrictEqual(rankingLocal([leitor("Lia", [])], "total", HOJE),
    [{ nome: "Lia", avatar: "🦊", paginas: 0, dias: 0, terminados: 0, posicao: 1 }]);
  assert.deepStrictEqual(rankingLocal([], "total", HOJE), []);
  assert.deepStrictEqual(rankingLocal(null, "total", HOJE), []);
});
test("dias distintos e livros terminados por período", () => {
  const r = rankingLocal([leitor("Lia",
    [{ data: HOJE, paginas: 3 }, { data: HOJE, paginas: 4 }, { data: "2026-12-30", paginas: 2 }],
    [{ status: "terminado", terminadoEm: HOJE },
     { status: "terminado", terminadoEm: "2026-11-01" },
     { status: "terminado" },
     { status: "lendo", terminadoEm: HOJE }])], "semana", HOJE);
  assert.strictEqual(r[0].dias, 2);
  assert.strictEqual(r[0].terminados, 1);
  const total = rankingLocal([leitor("Lia", [], [
    { status: "terminado", terminadoEm: "2026-11-01" }, { status: "terminado" }])], "total", HOJE);
  assert.strictEqual(total[0].terminados, 2);
});
test("virada de ano na semana", () => {
  const r = rankingLocal([
    leitor("Lia", [{ data: "2026-12-28", paginas: 5 }, { data: "2027-01-02", paginas: 6 }, { data: "2027-01-04", paginas: 99 }]),
  ], "semana", "2027-01-02");
  assert.strictEqual(r[0].paginas, 11);
});
test("UI local, pódio, períodos e online preservado", () => {
  for (const trechoUI of ["ranking-local-caixa", "rk-podio", "data-periodo", "montarRankingTurma", "RANKING_DB"])
    assert.ok(html.includes(trechoUI), trechoUI);
  assert.ok(html.includes("Só leitores deste aparelho. Nada sai daqui."));
});
test("i18n das strings novas nos 4 idiomas traduzidos", () => {
  for (const trechoIdioma of ["Readers Ranking", "Ranking de lectores", "Classement des lecteurs", "どくしょランキング",
    "This week", "Esta semana", "Cette semaine", "こんしゅう"])
    assert.ok(html.includes(trechoIdioma), trechoIdioma);
});
test("versão 2.6 e cache sincronizados (backup que seria a 2.4 entra agora)", () => {
  assert.ok(html.includes("Lili 2.6"));
  assert.ok(html.includes("appVersao:'2.6'"));
  assert.ok(html.includes("['2.5'")); // histórico da 2.5 preservado
  assert.ok(sw.includes("lili-2.6"));
});
console.log(`\n${passed} testes passaram.`);
