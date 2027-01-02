/* Fases 3–5 da migração da Carteira v2 — v2 oficial + paridade + virada.
 * Dados 100% fictícios (fixture da Fase 0).
 * Rodar da raiz do repositório:  node tests/carteira-v2.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Contrato = require(path.join(__dirname, "..", "carteira", "js", "contrato.js"));
const Modelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
const Calculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));
const v2 = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");
const v1 = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "v1", "index.html"), "utf8");
const redir = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "v2", "index.html"), "utf8");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

function fakeSheet(v) {
  const nc = v.reduce((m, r) => Math.max(m, r.length), 0);
  return { getLastRow: () => v.length, getLastColumn: () => nc,
    getRange: (r, c, nr, ncol) => ({ getValues: () => {
      const out = [];
      for (let i = r - 1; i < r - 1 + nr; i++) {
        const row = v[i] || [], o = [];
        for (let j = c - 1; j < c - 1 + ncol; j++) o.push(row[j] === undefined ? "" : row[j]);
        out.push(o);
      }
      return out;
    } }) };
}
function partes(d, tz) {
  const p = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric",
    month: "2-digit", day: "2-digit" }).formatToParts(d)
    .forEach((x) => { p[x.type] = x.value; });
  return p;
}
const HOJE = Math.round((Date.UTC(2026, 2, 16) - Date.UTC(1899, 11, 30)) / 86400000);
const prep = Modelo.preparar(JSON.parse(JSON.stringify(fixture.abas)),
  { hojeSerial: HOJE, mercado: { b3: true, ny: true } });
const D = Calculo.criar({
  SpreadsheetApp: { openById: () => ({
    getSheetByName: (n) => fakeSheet(prep.abas[n] || [[]]) }) },
  Utilities: { formatDate: (d, tz, f) => {
      const p = partes(d, tz);
      return f.replace("yyyy", p.year).replace("MM", p.month).replace("dd", p.day);
    }, sleep: () => {} },
  CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
  UrlFetchApp: { fetch: (url) => {
    const dados = url.includes("4391") ? fixture.bcb.cdiMensal4391
      : url.includes("433") ? fixture.bcb.ipcaMensal433 : fixture.bcb.cdiDiario12;
    return { getResponseCode: () => 200,
      getContentText: () => JSON.stringify(dados) };
  } },
  Logger: { log: () => {} }
}).getPainelDados();
const diario = Calculo.diarioResumo(prep.abas);
const cdiF = {};
fixture.bcb.cdiDiario12.forEach((o) => {
  const p = o.data.split("/");
  cdiF[p[2] + p[1] + p[0]] = parseFloat(o.valor) / 100;
});
const cresc = Calculo.crescimentoResumo(prep.abas, cdiF);

test("paridade v2 x v1: todos os números conferem na fixture", () => {
  assert.deepStrictEqual(Contrato.validarAbas(prep.abas), []);
  const checks = Calculo.paridade(D, prep.modelo, diario, cresc);
  assert.ok(checks.length >= 8, "comparador cobre os números centrais");
  assert.deepStrictEqual(checks.filter((c) => !c.ok), []);
});

test("paridade detecta divergência plantada", () => {
  const D2 = JSON.parse(JSON.stringify(D));
  D2.kpis.patrimonio += 5000;
  const checks = Calculo.paridade(D2, prep.modelo, diario, cresc);
  const div = checks.filter((c) => !c.ok);
  assert.strictEqual(div.length, 1);
  assert.strictEqual(div[0].nome, "Patrimônio");
});

test("v2 oficial tem 8 abas, mesmo login, módulos e link da v1 congelada", () => {
  ["tab-hoje", "tab-alocacao", "tab-cenarios", "tab-performance", "tab-upside", "tab-fernando", "tab-decisoes", "tab-historico"].forEach((id) => {
    assert.ok(v2.includes('id="' + id + '"'), id);
  });
  assert.ok(v2.includes("accounts.google.com/gsi/client"));
  assert.ok(v2.includes("spreadsheets.readonly"));
  assert.ok(v2.includes('<script src="js/contrato.js?v=20270102-2"></script>'));
  assert.ok(v2.includes('<script src="js/modelo.js?v=20270102-2"></script>'));
  assert.ok(v2.includes('<script src="js/calculo.js?v=20270102-2"></script>'));
  assert.ok(v2.includes("CarteiraCalculo.paridade"));
  assert.ok(v2.includes("<title>Painel da Carteira</title>"), "oficial sem sufixo v2");
  assert.ok(v2.includes('href="v1/"'), "oficial linka a v1 congelada");
  assert.ok(v1.includes('href="../"'), "v1 congelada linka de volta à oficial");
  assert.ok(v1.includes('<script src="../js/calculo.js?v=20270102-2"></script>'));
  assert.ok(redir.includes('url=../') && redir.includes('location.replace("../")'),
    "carteira/v2/ redireciona para a oficial");
});

test("v2 de produção não carrega dado fictício embutido", () => {
  assert.ok(!v2.includes("CDB FICT1"));
  assert.ok(!v2.includes("carteira-fixture"));
  assert.ok(v2.includes("__V2_DEMO__"), "só o gancho de preview");
});

test("Fase 4: simulador, swing, caixa e IR estimado na v2", () => {
  assert.ok(v2.includes("Decisão assistida de aporte"));
  assert.ok(v2.includes("Copiar lista de ordens"));
  assert.ok(v2.includes("Caixa parado"));
  assert.ok(v2.includes("Swing — lotes abertos"));
  assert.ok(v2.includes("IR do swing — estimativa"));
  assert.ok(v2.includes("Não é apuração oficial"));
});

test("cache-busting: módulos versionados e consistentes nos dois index", () => {
  const versoes = (html, prefixo) => ["contrato", "modelo", "calculo"].map((m) => {
    const re = new RegExp('<script src="' + prefixo + 'js/' + m + '\\.js\\?v=([^"]+)"></script>');
    const achou = html.match(re);
    assert.ok(achou, prefixo + "js/" + m + ".js com ?v= (sem query, cache mistura página nova com módulo velho)");
    return achou[1];
  });
  const oficial = versoes(v2, "");
  const congelada = versoes(v1, "\\.\\./");
  assert.strictEqual(new Set(oficial.concat(congelada)).size, 1,
    "mesma versão ?v= nos 6 scripts (oficial + v1 congelada)");
});

console.log("\n" + passed + " testes da v2 passaram");
