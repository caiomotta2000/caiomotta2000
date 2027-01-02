/* Testes do resumo semanal por e-mail (montarCamposResumo/parseBackupTexto),
 * sem navegador e sem dependências: extrai as funções puras do index.html
 * entre os marcadores RESUMO-INICIO/FIM e as exercita direto.
 * Contexto: o endpoint AJAX do FormSubmit descarta o anexo (os 4 resumos de
 * 27/12/2026 chegaram sem arquivo), então o backup precisa ir como campo de
 * texto no corpo do e-mail — é isso que estes testes garantem.
 * Rodar da raiz do repositório:  node tests/resumo.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const trecho = html.split("/* === RESUMO-INICIO === */")[1]
  .split("/* === RESUMO-FIM === */")[0];
const { montarCamposResumo, parseBackupTexto } =
  new Function(trecho + "\nreturn {montarCamposResumo, parseBackupTexto};")();

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

const bancoExemplo = {
  usuarios: {
    Lucas: { avatar: "🦊", leituras: [{ data: "2026-12-21", paginas: 12, resumo: "Capítulo 1\nEle achou o mapa." }], livros: [] },
    Pedro: { avatar: "🐢", leituras: [{ data: "2026-12-22", paginas: 8 }], livros: [] },
  },
  ultimo: "Lucas",
};
const montar = (banco) => montarCamposResumo(
  "📚 Lili: resumo da semana 21/12 a 27/12", "Semana de 21/12 a 27/12\n...",
  banco || bancoExemplo, "2026-12-27T15:00:00.000Z", "2026-12-27");
const campo = (r, nome) => (r.campos.find(([k]) => k === nome) || [])[1];

test("o backup vai como campo de texto no corpo, com o JSON completo", () => {
  const r = montar();
  const json = campo(r, "Backup (JSON)");
  assert.strictEqual(typeof json, "string");
  assert.strictEqual(json, r.json);
  const j = JSON.parse(json);
  assert.strictEqual(j.app, "leituraDivertida");
  assert.strictEqual(j.versao, 1);               // formato leituraDivertida_v1
  assert.strictEqual(j.appVersao, "2.8");
  assert.strictEqual(j.salvoEm, "2026-12-27T15:00:00.000Z");
  assert.deepStrictEqual(j.dados, bancoExemplo); // histórico inteiro, sem corte
});

test("nenhum campo promete arquivo anexo; a instrução explica a restauração", () => {
  const r = montar();
  for (const [k, v] of r.campos) {
    assert.ok(!/arquivo anexo|histórico anexad/.test(v), `campo ${k} promete anexo`);
  }
  const instrucao = campo(r, "Backup");
  assert.ok(instrucao.includes("Backup (JSON)"));
  assert.ok(instrucao.includes("📂 Trazer histórico de um arquivo"));
  assert.ok(/salve como um arquivo \.json/.test(instrucao));
  assert.ok(/\(\d+ KB\)/.test(instrucao)); // tamanho visível para acompanhar o crescimento
});

test("assunto, resumo e campos do FormSubmit passam como antes", () => {
  const r = montar();
  assert.strictEqual(campo(r, "_subject"), "📚 Lili: resumo da semana 21/12 a 27/12");
  assert.strictEqual(campo(r, "_template"), "box");
  assert.strictEqual(campo(r, "_captcha"), "false");
  assert.ok(campo(r, "Resumo").startsWith("Semana de 21/12"));
  // ordem: instrução antes do JSON, para quem lê o e-mail de cima para baixo
  const nomes = r.campos.map(([k]) => k);
  assert.ok(nomes.indexOf("Backup") < nomes.indexOf("Backup (JSON)"));
});

test("o anexo continua sendo tentado, com o mesmo JSON do campo", () => {
  const r = montar();
  assert.strictEqual(r.anexo.nome, "historico-leitura-2026-12-27.json");
  assert.strictEqual(r.anexo.tipo, "application/json");
  assert.strictEqual(r.anexo.conteudo, campo(r, "Backup (JSON)"));
});

test("restauração: JSON copiado do e-mail volta igual, mesmo com quebras inseridas", () => {
  const r = montar();
  assert.deepStrictEqual(parseBackupTexto(r.json).dados, bancoExemplo);
  // cliente de e-mail quebrando a linha longa a cada 37 caracteres,
  // inclusive no meio de textos e de escapes
  const quebrado = r.json.replace(/(.{37})/g, "$1\r\n");
  assert.deepStrictEqual(parseBackupTexto(quebrado).dados, bancoExemplo);
  // backup antigo (arquivo salvo pelo app, sem appVersao) continua lendo
  const antigo = JSON.stringify({ app: "leituraDivertida", versao: 1, dados: bancoExemplo });
  assert.deepStrictEqual(parseBackupTexto(antigo).dados, bancoExemplo);
});

test("texto que não é backup retorna null (importação recusa sem quebrar)", () => {
  assert.strictEqual(parseBackupTexto("oi, isso não é JSON"), null);
  assert.strictEqual(parseBackupTexto(""), null);
  assert.strictEqual(parseBackupTexto("{quebrado"), null);
});

test("histórico grande vai inteiro no campo (sem truncar)", () => {
  const leituras = Array.from({ length: 1500 }, (_, i) => ({
    data: "2026-12-21", paginas: 10, minutos: 15,
    resumo: `Resumo do capítulo ${i}: a Lili leu com atenção e respondeu o quiz.`,
    quiz: [{ p: "O que aconteceu?", acertou: true }, { p: "Quem apareceu?", acertou: false }],
  }));
  const banco = { usuarios: { Lucas: { leituras, livros: [] }, Pedro: { leituras, livros: [] } }, ultimo: "Lucas" };
  const r = montar(banco);
  const json = campo(r, "Backup (JSON)");
  assert.ok(json.length > 400000, `JSON de ${json.length} caracteres`);
  assert.deepStrictEqual(JSON.parse(json).dados, banco);
  assert.ok(campo(r, "Backup").includes(`${Math.round(json.length / 1024)} KB`));
});

console.log(`\n${passed} testes passaram`);
