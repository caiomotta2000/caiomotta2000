/* Mesada v2.4.0: ideias da criança com revisão do pai.
 * A criança só guarda (pendente em settings.feedbackIdeas, sincroniza no meta);
 * quem envia ao desenvolvedor é o adulto. Rodar da raiz:
 * node tests/mesada-feedback.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
let passed = 0;
function test(name, fn) { return Promise.resolve().then(fn).then(() => { passed++; console.log("ok -", name); }); }

function carregar(rel, extras) {
  const sandbox = Object.assign({ console }, extras || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler(rel), sandbox);
  return sandbox;
}
const Feedback = carregar("mesada/js/feedback.js").Feedback;
const Logic = carregar("mesada/js/logic.js").Logic;
const SyncCore = carregar("mesada/js/sync-core.js").SyncCore;

const labels = { category: "Categoria", language: "Idioma", platform: "Aparelho",
  categories: { new: "Quero uma coisa nova", broken: "Algo não funcionou", love: "Adorei isso", other: "Outra ideia" } };
const meta = { app: "principal", version: "2.4.0", language: "pt", platform: "iPad · Safari" };

(async () => {
  await test("criança cria ideia pendente sem dado pessoal automático", () => {
    const idea = Feedback.createIdea({ category: "new", text: "  Queria um jogo de moedas!  " }, meta, "id1", 1000);
    assert.strictEqual(idea.status, "pending");
    assert.strictEqual(idea.text, "Queria um jogo de moedas!");
    assert.strictEqual(JSON.stringify(Object.keys(idea).sort()), JSON.stringify(
      ["app", "category", "id", "language", "platform", "status", "text", "ts", "updatedAt", "version"]));
    assert.strictEqual(Feedback.createIdea({ category: "new", text: "oi" }, meta, "id2", 1), null);
    const longa = Feedback.createIdea({ category: "x", text: "a".repeat(900) }, meta, "id3", 1);
    assert.strictEqual(longa.category, "other");
    assert.strictEqual(longa.text.length, Feedback.MAX_TEXT);
  });

  await test("fila: teto preserva pendentes e poda enviadas/arquivadas", () => {
    let list = [];
    for (let i = 0; i < Feedback.MAX_IDEAS; i++) {
      list = Feedback.addIdea(list, Feedback.createIdea({ category: "other", text: "ideia " + i }, meta, "i" + i, i));
    }
    assert.strictEqual(list.length, Feedback.MAX_IDEAS);
    assert.strictEqual(Feedback.addIdea(list, Feedback.createIdea({ category: "other", text: "mais uma" }, meta, "ix", 99)), null);
    list = Feedback.setStatus(list, "i0", "archived", 5000);
    const next = Feedback.addIdea(list, Feedback.createIdea({ category: "love", text: "adorei" }, meta, "ix", 99));
    assert.strictEqual(next.length, Feedback.MAX_IDEAS);
    assert.ok(!next.some(i => i.id === "i0"));
    assert.strictEqual(Feedback.pendingIdeas(next).length, Feedback.MAX_IDEAS);
  });

  await test("status e remoção pelo adulto", () => {
    let list = [Feedback.createIdea({ category: "broken", text: "botão sumiu" }, meta, "a", 10)];
    list = Feedback.setStatus(list, "a", "sent", 20);
    assert.strictEqual(list[0].status, "sent");
    assert.strictEqual(list[0].updatedAt, 20);
    assert.strictEqual(Feedback.setStatus(list, "a", "inventado", 30)[0].status, "sent");
    assert.strictEqual(Feedback.removeIdea(list, "a").length, 0);
  });

  await test("mensagem do adulto: só texto + metadados mínimos, mailto codificado", () => {
    const idea = Feedback.createIdea({ category: "new", text: "Queria & mais <jogos>?" }, meta, "id1", 1000);
    const msg = Feedback.buildMessage(idea, labels);
    assert.ok(msg.subject.includes("Mesada (principal) v2.4.0"));
    assert.ok(msg.body.includes("Queria & mais <jogos>?"));
    assert.ok(msg.body.includes("Categoria: Quero uma coisa nova"));
    assert.ok(msg.body.includes("Aparelho: iPad · Safari"));
    const url = Feedback.mailtoUrl(msg);
    assert.ok(url.startsWith("mailto:caiomotta2000@gmail.com?subject="));
    assert.ok(!url.includes(" "));
    assert.ok(decodeURIComponent(url.split("body=")[1]).includes("Queria & mais <jogos>?"));
  });

  await test("envio FormSubmit com fetch injetado; falha não finge sucesso", async () => {
    const idea = Feedback.createIdea({ category: "love", text: "Adorei o mercadinho" }, meta, "id1", 1000);
    let seen = null;
    const okFetch = async (url, opts) => { seen = { url, body: JSON.parse(opts.body) }; return { ok: true, json: async () => ({ success: "true" }) }; };
    assert.strictEqual(await Feedback.send(idea, labels, okFetch), true);
    assert.strictEqual(seen.url, "https://formsubmit.co/ajax/caiomotta2000@gmail.com");
    assert.strictEqual(seen.body.Ideia, "Adorei o mercadinho");
    const badFetch = async () => ({ ok: true, json: async () => ({ success: "false", message: "não" }) });
    await assert.rejects(() => Feedback.send(idea, labels, badFetch));
  });

  await test("copiar usa clipboard injetado com assunto+corpo", async () => {
    const idea = Feedback.createIdea({ category: "other", text: "outra ideia" }, meta, "id1", 1000);
    let copied = "";
    await Feedback.copy(Feedback.buildMessage(idea, labels), { writeText: async t => { copied = t; } });
    assert.ok(copied.includes("outra ideia") && copied.includes("v2.4.0"));
  });

  await test("migração cria feedbackIdeas e preserva ideias válidas", () => {
    const antigo = Logic.emptyState();
    delete antigo.settings.feedbackIdeas;
    const migrado = Logic.migrate(JSON.parse(JSON.stringify(antigo)));
    assert.strictEqual(JSON.stringify(migrado.settings.feedbackIdeas), "[]");
    const comIdeia = Logic.emptyState();
    comIdeia.settings.feedbackIdeas = [
      Feedback.createIdea({ category: "new", text: "jogo novo" }, meta, "k1", 5),
      { lixo: true }, null, { id: "k2" }
    ];
    const m2 = Logic.migrate(JSON.parse(JSON.stringify(comIdeia)));
    assert.strictEqual(m2.settings.feedbackIdeas.length, 1);
    assert.strictEqual(m2.settings.feedbackIdeas[0].id, "k1");
  });

  await test("sync: ideia vai no meta e merge por id junta os dois aparelhos", () => {
    const base = Logic.emptyState();
    const local = JSON.parse(JSON.stringify(base));
    const remote = JSON.parse(JSON.stringify(base));
    local.settings.feedbackIdeas = [Feedback.createIdea({ category: "new", text: "do iPad" }, meta, "a", 100)];
    remote.settings.feedbackIdeas = [Feedback.createIdea({ category: "love", text: "do iPhone" }, meta, "b", 200)];
    local.metaUpdatedAt = 1000; remote.metaUpdatedAt = 900;
    const merged = SyncCore.merge3(SyncCore.toCloud(base).core, SyncCore.toCloud(local).core, SyncCore.toCloud(remote).core);
    const state = SyncCore.fromCloud(merged, {}, {}, local);
    assert.strictEqual(JSON.stringify(state.settings.feedbackIdeas.map(i => i.id).sort()), JSON.stringify(["a", "b"]));
    // pai arquiva num aparelho; outro aparelho sem mudança não ressuscita como pendente
    const arquivada = JSON.parse(JSON.stringify(state));
    arquivada.settings.feedbackIdeas = Feedback.setStatus(arquivada.settings.feedbackIdeas, "a", "archived", 3000);
    arquivada.metaUpdatedAt = 3000;
    const merged2 = SyncCore.merge3(SyncCore.toCloud(state).core, SyncCore.toCloud(arquivada).core, SyncCore.toCloud(state).core);
    const state2 = SyncCore.fromCloud(merged2, {}, {}, arquivada);
    assert.strictEqual(state2.settings.feedbackIdeas.find(i => i.id === "a").status, "archived");
  });

  await test("criança não tem mailto/envio direto; pai revisa", () => {
    const app = ler("mesada/js/app.js");
    const kidScreen = app.slice(app.indexOf("SCREENS.ideas"), app.indexOf("AFTER.ideas"));
    assert.ok(!/mailto|Feedback\.send|formsubmit/i.test(kidScreen), "tela da criança sem canal externo");
    assert.ok(app.includes("ideasReviewCardHTML"), "revisão na área do pai");
    assert.ok(app.includes("data-to=\"ideas\""), "entrada na home da criança");
  });

  await test("i18n PT/EN completo e versão/cache/amigo 2.4.0", () => {
    const i18n = ler("mesada/js/i18n.js");
    for (const k of ["ideasTitle", "ideaCat_new", "ideaCat_broken", "ideaCat_love", "ideaCat_other",
      "ideaSaved", "ideasParentTitle", "ideaSendDev", "ideaEmailHint"]) {
      assert.strictEqual(i18n.split(k + ":").length - 1, 2, k + " em PT e EN");
    }
    for (const root of ["mesada", "mesada/amigo"]) {
      assert.ok(ler(root + "/js/version.js").includes("APP_VERSION = '2.4.0'"), root);
      assert.ok(ler(root + "/js/version.js").includes("version: '2.4.0'"), root);
      assert.ok(ler(root + "/CHANGELOG.md").includes("## v2.4.0"), root);
      assert.ok(ler(root + "/index.html").includes("js/feedback.js?v=2.4.0"), root);
      assert.ok(ler(root + "/sw.js").includes("feedback.js?v=2.4.0"), root);
    }
    assert.ok(ler("mesada/sw.js").includes("mesada-lili-v2.4.0"));
    assert.ok(ler("mesada/amigo/sw.js").includes("mesada-amigo-v2.4.0"));
    for (const f of ["js/app.js", "js/i18n.js", "js/logic.js", "js/feedback.js", "js/version.js", "index.html", "css/app.css"]) {
      assert.strictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " igual nos dois");
    }
    for (const f of ["js/store.js", "js/sync.js", "sw.js"]) {
      assert.notStrictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f + " segue diferente");
    }
  });

  console.log("\n" + passed + " testes ok");
})().catch(e => { console.error(e); process.exit(1); });
