/* Mesada v2.4.0: transferência entre potes + double-check do donut.
 * Rodar da raiz: node tests/mesada-transferencia.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const raiz = path.join(__dirname, "..");
const ler = p => fs.readFileSync(path.join(raiz, p), "utf8");
let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }

function carregar() {
  const sandbox = { console, Intl, setTimeout, document: { documentElement: {} } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ler("mesada/js/i18n.js"), sandbox);
  vm.runInContext(ler("mesada/js/logic.js"), sandbox);
  return sandbox;
}
function estado(L, type) {
  const s = L.emptyState();
  const c = L.createChild(s, { name: "Teste", type, allowance: 10000 });
  return { s, c };
}
function completo(L) {
  const { s, c } = estado(L, "complete");
  c.pots = { tithe: 1000, save: 0, spend: 0, emergency: 3000, goals: 2000, free: 4000 };
  c.bank.liquid.balance = 5000;
  c.bank.deposits = [{ id: "dep1", tier: "lock3", principal: 10000, rate: 2, months: 3, start: L.now() }];
  c.goals = [
    { id: "g1", name: "Bike", target: 20000, saved: 6000, purchasedAt: null },
    { id: "g2", name: "Comprado", target: 5000, saved: 5000, purchasedAt: L.now() },
  ];
  return { s, c };
}

test("completo: transfere, total invariante e histórico único sem sinal no resumo", () => {
  const { Logic: L } = carregar();
  const { s, c } = completo(L);
  const antes = L.totalBalance(c);
  const h = L.transferPot(s, c.id, "free", "emergency", 1500);
  assert.strictEqual(c.pots.free, 2500);
  assert.strictEqual(c.pots.emergency, 4500); // acima da meta é permitido, sem redirect
  assert.strictEqual(L.totalBalance(c), antes);
  assert.deepStrictEqual(
    { kind: h.kind, from: h.from, to: h.to, amount: h.amount },
    { kind: "transfer", from: "free", to: "emergency", amount: 1500 });
  assert.strictEqual(c.history.filter(x => x.kind === "transfer").length, 1);
  const r = L.monthSummary(c, L.monthKey(L.now()));
  assert.strictEqual(r.income, 0); assert.strictEqual(r.spent, 0); assert.strictEqual(r.tithe, 0);
});

test("dízimo e emergência protegidos como origem e aceitos como destino", () => {
  const { Logic: L } = carregar();
  const { s, c } = completo(L);
  assert.throws(() => L.transferPot(s, c.id, "tithe", "free", 100), /tithe/);
  assert.strictEqual(c.pots.tithe, 1000);
  L.transferPot(s, c.id, "free", "tithe", 250);
  assert.strictEqual(c.pots.tithe, 1250);
  assert.strictEqual(L.transferableBalance(c, "tithe"), 0);
  const histAntes = c.history.length, totalAntes = L.totalBalance(c);
  for (const destino of ["free", "goals", "invest", "tithe"]) {
    assert.throws(() => L.transferPot(s, c.id, "emergency", destino, 100), /emergency/);
  }
  assert.strictEqual(c.pots.emergency, 3000);
  assert.strictEqual(c.history.length, histAntes);
  assert.strictEqual(L.totalBalance(c), totalAntes);
  assert.strictEqual(L.transferableBalance(c, "emergency"), 0);
  L.transferPot(s, c.id, "free", "emergency", 250);
  assert.strictEqual(c.pots.emergency, 3250);
});

test("destino Emergência: enche até a meta e excedente manual vai para Livre", () => {
  const { Logic: L } = carregar();
  // enche no meio (meta = 3 x 10000 = 30000; saldo 29500, transfere 1000)
  let { s, c } = completo(L);
  c.pots.emergency = 29500; c.pots.free = 4000;
  let antes = L.totalBalance(c);
  let h = L.transferPot(s, c.id, "goals", "emergency", 1000);
  assert.strictEqual(c.pots.emergency, 30000);
  assert.strictEqual(c.pots.free, 4500);
  assert.strictEqual(c.pots.goals, 1000);
  assert.strictEqual(h.emergencyAmount, 500);
  assert.strictEqual(h.overflowAmount, 500);
  assert.strictEqual(h.overflowTo, "free");
  assert.strictEqual(L.totalBalance(c), antes);
  // já cheia, vindo de outro pote: tudo vai para Livre
  ({ s, c } = completo(L));
  c.pots.emergency = 30000;
  antes = L.totalBalance(c);
  h = L.transferPot(s, c.id, "goals", "emergency", 700);
  assert.strictEqual(c.pots.emergency, 30000);
  assert.strictEqual(c.pots.free, 4700);
  assert.strictEqual(h.emergencyAmount, 0); assert.strictEqual(h.overflowAmount, 700);
  assert.strictEqual(L.totalBalance(c), antes);
  // já cheia, vindo de Livre: bloqueado, sem histórico nem mudança
  const hist = c.history.length;
  assert.throws(() => L.transferPot(s, c.id, "free", "emergency", 100), /emergencyFull/);
  assert.strictEqual(c.history.length, hist); assert.strictEqual(c.pots.free, 4700);
  // Livre -> Emergência parcial: só o que cabe sai do Livre
  c.pots.emergency = 29800;
  h = L.transferPot(s, c.id, "free", "emergency", 1000);
  assert.strictEqual(c.pots.emergency, 30000);
  assert.strictEqual(c.pots.free, 4500);
  assert.strictEqual(h.emergencyAmount, 200); assert.strictEqual(h.overflowAmount, 800);
  // abaixo da meta, sem excedente; centavos exatos
  ({ s, c } = completo(L));
  c.pots.emergency = 29999;
  h = L.transferPot(s, c.id, "free", "emergency", 1);
  assert.strictEqual(c.pots.emergency, 30000);
  assert.strictEqual(h.emergencyAmount, 1); assert.strictEqual(h.overflowAmount, 0);
});

test("divisão automática de renda continua mandando excesso da Emergência para Investir", () => {
  const { Logic: L } = carregar();
  const { s, c } = completo(L);
  c.pots.emergency = 29900; // meta 30000, room 100
  const liquidAntes = c.bank.liquid.balance, freeAntes = c.pots.free;
  const split = L.computeSplit(c, 10000); // emergência 10% = 1000, overflow 900
  assert.strictEqual(split.emergency, 100);
  assert.strictEqual(split.overflow, 900);
  L.applyIncome(s, c.id, 10000, "extra", "teste");
  assert.strictEqual(c.pots.emergency, 30000);
  assert.strictEqual(c.bank.liquid.balance, liquidAntes + split.invest);
  assert.strictEqual(c.pots.free, freeAntes + split.free); // só os 20% do Livre, sem overflow
});

test("invest só líquido e goals só não alocado", () => {
  const { Logic: L } = carregar();
  const { s, c } = completo(L);
  assert.strictEqual(L.transferableBalance(c, "invest"), 5000);
  assert.strictEqual(L.potDisplayBalance(c, "invest"), 15000); // líquido + travado atual
  assert.throws(() => L.transferPot(s, c.id, "invest", "free", 5001), /balance/);
  L.transferPot(s, c.id, "invest", "free", 5000);
  assert.strictEqual(c.bank.liquid.balance, 0);
  assert.strictEqual(c.bank.deposits.length, 1);
  assert.strictEqual(L.transferableBalance(c, "goals"), 2000);
  assert.strictEqual(L.potDisplayBalance(c, "goals"), 8000); // não alocado + objetivo aberto
  assert.throws(() => L.transferPot(s, c.id, "goals", "free", 2001), /balance/);
  L.transferPot(s, c.id, "goals", "free", 2000);
  assert.strictEqual(c.goals[0].saved, 6000); // alocado intacto
  L.transferPot(s, c.id, "free", "invest", 700);
  assert.strictEqual(c.bank.liquid.balance, 700); // destino entra no líquido
});

test("simples: save/spend/tithe e validações", () => {
  const { Logic: L } = carregar();
  const { s, c } = estado(L, "simple");
  c.pots = { tithe: 500, save: 3000, spend: 2000, emergency: 0, goals: 0, free: 0 };
  const antes = L.totalBalance(c);
  L.transferPot(s, c.id, "spend", "save", 800);
  assert.strictEqual(c.pots.spend, 1200); assert.strictEqual(c.pots.save, 3800);
  assert.strictEqual(L.totalBalance(c), antes);
  assert.throws(() => L.transferPot(s, c.id, "save", "save", 100), /samePot/);
  assert.throws(() => L.transferPot(s, c.id, "save", "spend", 0), /amount/);
  assert.throws(() => L.transferPot(s, c.id, "save", "spend", -100), /amount/);
  assert.throws(() => L.transferPot(s, c.id, "save", "spend", 999999), /balance/);
  assert.throws(() => L.transferPot(s, c.id, "save", "free", 100), /pot/);
  assert.throws(() => L.transferPot(s, c.id, "tithe", "save", 100), /tithe/);
});

test("donut completo reconcilia fatias, centro, cards e totalBalance", () => {
  const { Logic: L } = carregar();
  const { c } = completo(L);
  c.contribs = [{ id: "x1", challengeId: "ch1", amount: 1234, pot: "goals", ts: L.now() }];
  const d = L.donutSlices(c);
  const esperado = { tithe: 1000, emergency: 3000, invest: 15000, goals: 8000, free: 4000 };
  for (const v of d.vals) {
    assert.strictEqual(v.v, esperado[v.k], v.k);
    assert.strictEqual(v.v, L.potDisplayBalance(c, v.k), "card " + v.k);
  }
  assert.strictEqual(d.total, 31000);
  assert.strictEqual(d.total, L.totalBalance(c));
  assert.strictEqual(d.slices.reduce((s, x) => s + x.v, 0), d.total);
  assert.strictEqual(d.slices.reduce((s, x) => s + x.pct, 0), 100);
  assert.ok(Math.abs(d.slices[d.slices.length - 1].to - 100) < 1e-9);
  // desafio fora do total/donut por desenho atual (card próprio), não some da tela
  assert.ok(!d.vals.some(v => v.v === 1234));
});

test("donut simples, total zero e percentuais fracionários fecham 100", () => {
  const { Logic: L } = carregar();
  const { c } = estado(L, "simple");
  c.pots = { tithe: 1, save: 1, spend: 1, emergency: 0, goals: 0, free: 0 };
  let d = L.donutSlices(c);
  assert.strictEqual(d.total, 3);
  assert.strictEqual(d.total, L.totalBalance(c));
  assert.strictEqual([100/3, 100/3, 100/3].reduce((s, x) => s + Math.round(x), 0), 99); // antes
  assert.strictEqual(d.slices.map(x => x.pct).sort((a, b) => b - a).join(","), "34,33,33"); // depois
  assert.strictEqual(d.slices.reduce((s, x) => s + x.pct, 0), 100);
  // caso em que Math.round por fatia somaria 101
  c.pots.tithe = 335; c.pots.save = 335; c.pots.spend = 330;
  d = L.donutSlices(c);
  assert.strictEqual([33.5, 33.5, 33].reduce((s, x) => s + Math.round(x), 0), 101);
  assert.strictEqual(d.slices.reduce((s, x) => s + x.pct, 0), 100);
  // fatia pequena positiva não vira 0% na legenda
  c.pots.tithe = 1; c.pots.save = 999; c.pots.spend = 0;
  d = L.donutSlices(c);
  assert.strictEqual(d.slices.map(x => x.pct).join(","), "1,99");
  assert.strictEqual(d.slices.reduce((s, x) => s + x.pct, 0), 100);
  c.pots = { tithe: 0, save: 0, spend: 0, emergency: 0, goals: 0, free: 0 };
  d = L.donutSlices(c);
  assert.strictEqual(d.total, 0); assert.strictEqual(d.slices.length, 0);
});

test("backup/migração preserva histórico transfer e saldos", () => {
  const { Logic: L } = carregar();
  const { s, c } = completo(L);
  L.transferPot(s, c.id, "free", "goals", 900);
  const copia = L.migrate(JSON.parse(JSON.stringify(s)));
  const cc = copia.children[0];
  assert.strictEqual(cc.history[0].kind, "transfer");
  assert.strictEqual(cc.history[0].from, "free");
  assert.strictEqual(cc.history[0].to, "goals");
  assert.strictEqual(L.totalBalance(cc), L.totalBalance(c));
  assert.strictEqual(copia.schemaVersion, L.SCHEMA_VERSION);
});

test("i18n PT/EN tem as mesmas chaves de transferência e histórico", () => {
  const g = carregar();
  const chaves = ["transferBtn", "transferTitle", "transferFrom", "transferTo", "transferAvailable",
    "transferHalf", "transferAll", "transferPreview", "transferConfirmBtn", "transferDone",
    "transferSamePot", "transferTitheProtected", "transferEmergencyProtected", "transferEmergencyOverflow", "transferEmergencyFull", "transferInvestHint", "transferGoalsHint",
    "transferSwap", "h_transfer"];
  for (const lang of ["pt", "en"]) {
    g.i18n.setLang(lang);
    for (const k of chaves) assert.notStrictEqual(g.t(k), k, lang + " " + k);
  }
});

test("UI: botão, modal, histórico/filtro e donut por maior resto", () => {
  const app = ler("mesada/js/app.js"), css = ler("mesada/css/app.css");
  assert.ok(app.includes('data-act="transfer"'));
  assert.ok(app.includes("function transferModal"));
  assert.ok(app.includes("L.transferPot(s, c.id, fromKey, toKey, v)"));
  assert.ok(app.includes("k !== 'tithe' && k !== 'emergency'"), "origens sem dízimo/emergência");
  assert.ok(app.includes("transfer: '🔁'"));
  assert.ok(app.includes("'withdraw', 'transfer', 'wishBuy'"));
  assert.ok(app.includes("L.donutSlices(c)"));
  assert.ok(!app.includes("Math.round(pct)"), "legenda não arredonda fatia a fatia");
  assert.ok(css.includes(".transfer-select { width: 100%"));
  assert.ok(css.includes(".transfer-open { min-height: 52px; }"));
});

test("versão 2.4.0 e amigo replica mantendo só 3 diferenças", () => {
  assert.ok(ler("mesada/js/version.js").includes("APP_VERSION = '2.4.0'"));
  assert.ok(ler("mesada/js/version.js").includes("version: '2.4.0'"));
  assert.ok(ler("mesada/CHANGELOG.md").includes("## v2.4.0"));
  assert.ok(ler("mesada/sw.js").includes("mesada-lili-v2.4.0"));
  assert.ok(ler("mesada/amigo/sw.js").includes("mesada-amigo-v2.4.0"));
  for (const f of ["js/logic.js", "js/app.js", "js/i18n.js", "js/version.js", "css/app.css", "CHANGELOG.md", "README.md"])
    assert.strictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f);
  for (const f of ["js/store.js", "js/sync.js", "sw.js"])
    assert.notStrictEqual(ler("mesada/" + f), ler("mesada/amigo/" + f), f);
});

console.log(`\n${passed} testes ok`);
