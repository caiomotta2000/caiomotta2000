/* Mesada v2.4.0: ideias da criança com envio direto ao desenvolvedor.
 * A criança confirma e envia via FormSubmit; settings.feedbackIdeas é só
 * histórico enviado/falha (sincroniza no meta). Rodar da raiz:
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
  await test("criança cria rascunho sem dado pessoal automático", () => {
    const idea = Feedback.createIdea({ category: "new", text: "  Queria um jogo de moedas!  " }, meta, "id1", 1000);
    assert.strictEqual(idea.status, "draft");
    assert.strictEqual(idea.text, "Queria um jogo de moedas!");
    assert.strictEqual(JSON.stringify(Object.keys(idea).sort()), JSON.stringify(
      ["app", "category", "id", "language", "platform", "status", "text", "ts", "updatedAt", "version"]));
    assert.strictEqual(Feedback.createIdea({ category: "new", text: "oi" }, meta, "id2", 1), null);
    const longa = Feedback.createIdea({ category: "x", text: "a".repeat(900) }, meta, "id3", 1);
    assert.strictEqual(longa.category, "other");
    assert.strictEqual(longa.text.length, Feedback.MAX_TEXT);
  });

  await test("histórico: teto poda antigas e nunca bloqueia o envio direto", () => {
    let list = [];
    for (let i = 0; i < Feedback.MAX_IDEAS; i++) {
      const idea = Feedback.createIdea({ category: "other", text: "ideia " + i }, meta, "i" + i, i);
      list = Feedback.addIdea(list, Object.assign({}, idea, { status: "sent" }));
    }
    assert.strictEqual(list.length, Feedback.MAX_IDEAS);
    const next = Feedback.addIdea(list, Feedback.createIdea({ category: "love", text: "adorei" }, meta, "ix", 99));
    assert.strictEqual(next.length, Feedback.MAX_IDEAS);
    assert.ok(next.some(i => i.id === "ix"), "ideia nova fica");
    assert.ok(!next.some(i => i.id === "i0"), "mais antiga enviada sai");
    // mesmo id atualiza no lugar (retry não duplica no histórico)
    const retry = Feedback.addIdea(next, Object.assign({}, next.find(i => i.id === "ix"), { status: "failed" }));
    assert.strictEqual(retry.length, Feedback.MAX_IDEAS);
    assert.strictEqual(retry.filter(i => i.id === "ix").length, 1);
    assert.strictEqual(retry.find(i => i.id === "ix").status, "failed");
    // legado pending vira failed
    assert.strictEqual(Feedback.normalizeStatus("pending"), "failed");
    assert.strictEqual(Feedback.historyIdeas([{ id: "z", ts: 1, status: "pending" }])[0].status, "failed");
  });

  await test("status enviado/falha e remoção do histórico", () => {
    let list = [Feedback.createIdea({ category: "broken", text: "botão sumiu" }, meta, "a", 10)];
    list = Feedback.setStatus(list, "a", "sent", 20);
    assert.strictEqual(list[0].status, "sent");
    assert.strictEqual(list[0].updatedAt, 20);
    assert.strictEqual(Feedback.setStatus(list, "a", "inventado", 30)[0].status, "sent");
    assert.strictEqual(Feedback.removeIdea(list, "a").length, 0);
  });

  await test("payload direto: só categoria, texto e metadados mínimos", () => {
    const idea = Feedback.createIdea({ category: "new", text: "Queria & mais <jogos>?" }, meta, "id1", 1000);
    const msg = Feedback.buildMessage(idea, labels);
    assert.ok(msg.subject.includes("Mesada (principal) v2.4.0"));
    const payload = Feedback.formSubmitPayload(idea, msg, labels);
    assert.deepStrictEqual(Object.keys(payload).sort(),
      ["App", "Aparelho", "Categoria", "Ideia", "Idioma", "Versao", "_captcha", "_subject", "_template"].sort());
    assert.strictEqual(payload.Ideia, "Queria & mais <jogos>?");
    assert.strictEqual(payload.Categoria, "Quero uma coisa nova");
    assert.strictEqual(payload.App, "Mesada (principal)");
    assert.strictEqual(payload.Versao, "2.4.0");
    assert.strictEqual(payload.Idioma, "pt");
    assert.strictEqual(payload.Aparelho, "iPad · Safari");
    assert.ok(!JSON.stringify(payload).includes("id1"), "sem id interno");
  });

  await test("envio FormSubmit com fetch injetado; falha não finge sucesso", async () => {
    const idea = Feedback.createIdea({ category: "love", text: "Adorei o mercadinho" }, meta, "id1", 1000);
    let seen = null;
    const okFetch = async (url, opts) => { seen = { url, body: JSON.parse(opts.body) }; return { ok: true, json: async () => ({ success: "true" }) }; };
    assert.strictEqual(await Feedback.send(idea, labels, okFetch), true);
    assert.strictEqual(seen.url, "https://formsubmit.co/ajax/caiomotta2000@gmail.com");
    assert.strictEqual(seen.body.Ideia, "Adorei o mercadinho");
    assert.strictEqual(seen.body.App, "Mesada (principal)");
    const badFetch = async () => ({ ok: true, json: async () => ({ success: "false", message: "não" }) });
    await assert.rejects(() => Feedback.send(idea, labels, badFetch));
    await assert.rejects(() => Feedback.send(idea, labels, async () => { throw new Error("offline"); }));
    await assert.rejects(() => Feedback.send(idea, labels, async () => ({ ok: false, json: async () => ({}) })));
  });

  await test("migração cria feedbackIdeas e preserva ideias válidas", () => {
    const antigo = Logic.emptyState();
    delete antigo.settings.feedbackIdeas;
    const migrado = Logic.migrate(JSON.parse(JSON.stringify(antigo)));
    assert.strictEqual(JSON.stringify(migrado.settings.feedbackIdeas), "[]");
    const comIdeia = Logic.emptyState();
    comIdeia.settings.feedbackIdeas = [
      Object.assign(Feedback.createIdea({ category: "new", text: "jogo novo" }, meta, "k1", 5), { status: "pending" }),
      { lixo: true }, null, { id: "k2" }
    ];
    const m2 = Logic.migrate(JSON.parse(JSON.stringify(comIdeia)));
    assert.strictEqual(m2.settings.feedbackIdeas.length, 1);
    assert.strictEqual(m2.settings.feedbackIdeas[0].id, "k1");
    assert.strictEqual(m2.settings.feedbackIdeas[0].status, "failed", "pending legado vira failed");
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
    // status enviado num aparelho; outro sem mudança não volta para rascunho
    const enviada = JSON.parse(JSON.stringify(state));
    enviada.settings.feedbackIdeas = Feedback.setStatus(enviada.settings.feedbackIdeas, "a", "sent", 3000);
    enviada.metaUpdatedAt = 3000;
    const merged2 = SyncCore.merge3(SyncCore.toCloud(state).core, SyncCore.toCloud(enviada).core, SyncCore.toCloud(state).core);
    const state2 = SyncCore.fromCloud(merged2, {}, {}, enviada);
    assert.strictEqual(state2.settings.feedbackIdeas.find(i => i.id === "a").status, "sent");
  });

  await test("criança envia direto com confirmação; pai só vê histórico", () => {
    const app = ler("mesada/js/app.js");
    const kid = app.slice(app.indexOf("SCREENS.ideas"), app.indexOf("// ---- 5. Mercadinho"));
    assert.ok(kid.includes("idea-confirm"), "confirmação antes do envio");
    assert.ok(kid.includes("ideaPrivacy"), "aviso de privacidade");
    assert.ok(kid.includes("ideaSend") && kid.includes("ideaBack"), "Enviar ideia / Voltar e mudar");
    assert.ok(kid.includes("Feedback.send"), "envio direto da criança");
    assert.ok(kid.includes("sending") && kid.includes("sent"), "anti-duplo-toque");
    assert.ok(kid.includes("record('failed')") && kid.includes("ideaRetry"), "falha guarda e tenta de novo");
    assert.ok(!/mailto/i.test(app), "sem mailto em nenhum fluxo");
    assert.ok(app.includes("ideasHistoryCardHTML"), "histórico na área do pai");
    assert.ok(!app.includes("ideasReviewCardHTML"), "sem fila de revisão");
    assert.ok(app.includes('data-to="ideas"'), "entrada na home da criança");
  });

  await test("i18n PT/EN completo e versão/cache/amigo 2.4.0", () => {
    const i18n = ler("mesada/js/i18n.js");
    for (const k of ["ideasTitle", "ideaCat_new", "ideaCat_broken", "ideaCat_love", "ideaCat_other",
      "ideaReview", "ideaConfirmTitle", "ideaPrivacy", "ideaSend", "ideaBack",
      "ideaSending", "ideaSent", "ideaSendFail", "ideaRetry",
      "ideasParentTitle", "ideasParentHint", "ideaStatus_sent", "ideaStatus_failed"]) {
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
