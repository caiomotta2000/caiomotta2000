/* Alocação top-down com uma base de meta por vez + parser dinâmico
 * de Cenários (nome/número de cenários livres).
 * Dados 100% fictícios, contas conferidas nos comentários.
 * Rodar da raiz: node tests/carteira-alocacao.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const Calculo = require(path.join(__dirname, "..", "carteira", "js", "calculo.js"));
const Modelo = require(path.join(__dirname, "..", "carteira", "js", "modelo.js"));
const html = fs.readFileSync(
  path.join(__dirname, "..", "carteira", "index.html"), "utf8");

let passed = 0;
function test(name, fn) { fn(); passed++; console.log("ok -", name); }
function perto(a, b, tol, msg) {
  assert.ok(a != null && Math.abs(a - b) <= (tol || 0.01),
    (msg || "") + " " + a + " != " + b);
}

/* Fixture do conflito (patrimônio fictício de R$ 1.000.000):
 * Crescimento atual 21% está ENTRE a meta oficial 18,8% (vende
 * R$ 22 mil) e a do simulador 24% (compra R$ 30 mil). Idem RF
 * Inflação 20% entre 22,9% oficial (compra 29 mil) e 19% do
 * simulador (vende 10 mil), e Previdência 5,5% entre 5% e 6%.
 * Caixa 1,5% não tem meta no simulador (as outras somam 100%). */
const D = {
  kpis: { patrimonio: 1000000 },
  alocacao_classe: [
    { classe: "Renda Variável", atual: 27, alvo: 25, valor: 270000, ajuste_rs: -20000 },
    { classe: "Renda Fixa", atual: 58, alvo: 62, valor: 580000, ajuste_rs: 40000 },
    { classe: "Multimercado", atual: 8, alvo: 8, valor: 80000, ajuste_rs: 0 },
    { classe: "Previdência", atual: 5.5, alvo: 5, valor: 55000, ajuste_rs: -5000 },
    { classe: "Caixa", atual: 1.5, alvo: 0, valor: 15000, ajuste_rs: -15000 }
  ],
  subclasses: [
    { sub: "RV Crescimento", atual: 21, alvo: 18.8 },
    { sub: "RV Índice", atual: 6, alvo: 6.2 },
    { sub: "RF Pós-Fixado", atual: 26, alvo: 27.9 }
  ]
};
const MODELO = { cenarios: { classes: [
  { classe: "Crescimento", mercado: "Renda Variável", valor: 210000, pctAtual: 21, meta: 24, metaOficial: 18.8, ajuste: 30000 },
  { classe: "Índice", mercado: "Renda Variável", valor: 60000, pctAtual: 6, meta: 6, metaOficial: 6.2, ajuste: 0 },
  { classe: "RF Pré-Fixado", mercado: "Renda Fixa", valor: 120000, pctAtual: 12, meta: 12, metaOficial: 11.2, ajuste: 0 },
  { classe: "RF Pós-Fixado", mercado: "Renda Fixa", valor: 260000, pctAtual: 26, meta: 26, metaOficial: 27.9, ajuste: 0 },
  { classe: "RF Inflação", mercado: "Renda Fixa", valor: 200000, pctAtual: 20, meta: 19, metaOficial: 22.9, ajuste: -10000 },
  { classe: "Multimercado", mercado: "Multimercado", valor: 80000, pctAtual: 8, meta: 7, metaOficial: 8, ajuste: -10000 },
  { classe: "Previdência", mercado: "Previdência", valor: 55000, pctAtual: 5.5, meta: 6, metaOficial: 5, ajuste: 5000 }
] } };
const folha = (A, nome) => A.nivel2.filter((f) => f.nome === nome)[0];
const grande = (A, nome) => A.nivel1.filter((f) => f.nome === nome)[0];

test("conflito: sinal único por base, selo onde as metas divergem", () => {
  const ofi = Calculo.alocacaoTopDown(D, MODELO, "oficial");
  const sim = Calculo.alocacaoTopDown(D, MODELO, "simulador");
  assert.strictEqual(ofi.base, "oficial");
  assert.strictEqual(sim.base, "simulador");
  // Crescimento: oficial vende 22 mil; simulador compra 30 mil.
  assert.strictEqual(folha(ofi, "Crescimento").sinal, "vender");
  assert.strictEqual(folha(ofi, "Crescimento").ajuste, -22000);
  assert.strictEqual(folha(sim, "Crescimento").sinal, "comprar");
  assert.strictEqual(folha(sim, "Crescimento").ajuste, 30000);
  // RF Inflação: oficial compra 29 mil; simulador vende 10 mil.
  assert.strictEqual(folha(ofi, "RF Inflação").ajuste, 29000);
  assert.strictEqual(folha(sim, "RF Inflação").ajuste, -10000);
  // Previdência idem; Índice/Multimercado sem conflito de sinal.
  assert.deepStrictEqual(
    ofi.resumo.conflitosNivel2.map((f) => f.nome).sort(),
    ["Crescimento", "Previdência", "RF Inflação"]);
  assert.ok(folha(ofi, "Crescimento").conflito);
  assert.ok(!folha(ofi, "Índice").conflito);
  // Nenhum item carrega dois sinais: o sinal exibido é o da base.
  for (const A of [ofi, sim])
    for (const it of A.nivel1.concat(A.nivel2))
      assert.strictEqual(it.sinal,
        A.base === "oficial" ? it.sinalOficial : it.sinalSimulador,
        it.nome);
});

test("top-down soma 100% nos níveis 1 e 2, nas duas bases", () => {
  for (const base of ["oficial", "simulador"]) {
    const A = Calculo.alocacaoTopDown(D, MODELO, base);
    perto(A.resumo.somaAtualNivel1, 100, 0.01, base + " atual N1");
    perto(A.resumo.somaMetaNivel1, 100, 0.01, base + " meta N1");
    perto(A.resumo.somaAtualNivel2, 100, 0.01, base + " atual N2");
    perto(A.resumo.somaMetaNivel2, 100, 0.01, base + " meta N2");
    // Ordem macro fixa e folhas sob a classe-mãe.
    assert.deepStrictEqual(A.nivel1.map((d) => d.nome),
      ["Renda Variável", "Renda Fixa", "Multimercado", "Previdência", "Caixa"]);
    assert.strictEqual(folha(A, "Crescimento").classe, "Renda Variável");
    assert.strictEqual(folha(A, "RF Inflação").classe, "Renda Fixa");
  }
  // Meta do simulador do nível 1 = soma das folhas (RV 24+6, RF 12+26+19).
  const sim = Calculo.alocacaoTopDown(D, MODELO, "simulador");
  assert.strictEqual(grande(sim, "Renda Variável").meta, 30);
  assert.strictEqual(grande(sim, "Renda Fixa").meta, 57);
  // Caixa sem meta no simulador: sem sinal inventado.
  assert.strictEqual(grande(sim, "Caixa").meta, null);
  assert.strictEqual(grande(sim, "Caixa").sinal, null);
});

test("resumo: maior desvio e total a realocar por base", () => {
  const ofi = Calculo.alocacaoTopDown(D, MODELO, "oficial");
  assert.strictEqual(ofi.resumo.maiorDesvio.nome, "Renda Fixa");
  perto(ofi.resumo.maiorDesvio.desvio, -4);
  // Compras oficiais: só RF +40 mil (= metade dos módulos: 80/2).
  assert.strictEqual(ofi.resumo.totalRealocar, 40000);
  assert.strictEqual(ofi.resumo.totalVender, 40000);
  const sim = Calculo.alocacaoTopDown(D, MODELO, "simulador");
  assert.strictEqual(sim.resumo.maiorDesvio.nome, "Renda Variável");
  // Compras no simulador: RV 30 mil + Previdência 5 mil.
  assert.strictEqual(sim.resumo.totalRealocar, 35000);
});

test("números existentes preservados (ajuste oficial e do simulador)", () => {
  const ofi = Calculo.alocacaoTopDown(D, MODELO, "oficial");
  for (const d of D.alocacao_classe)
    assert.strictEqual(grande(ofi, d.classe).ajuste, d.ajuste_rs, d.classe);
  const sim = Calculo.alocacaoTopDown(D, MODELO, "simulador");
  for (const c of MODELO.cenarios.classes)
    assert.strictEqual(folha(sim, c.classe).ajuste, c.ajuste, c.classe);
});

test("sem aba Cenários (ou formato quebrado): só meta oficial", () => {
  for (const modelo of [{ cenarios: null }, {},
      { cenarios: { classes: [
        { classe: "X", mercado: "Renda Fixa", valor: 1, pctAtual: 1,
          meta: 10, metaOficial: 10, ajuste: 0 }] } }]) {
    const A = Calculo.alocacaoTopDown(D, modelo, "simulador");
    assert.strictEqual(A.temSimulador, false);
    assert.strictEqual(A.base, "oficial", "base cai para a oficial");
    assert.ok(A.nivel2.length >= 3, "nível 2 vem das subclasses de D");
    assert.ok(A.nivel1.every((d) => d.metaSimulador === null));
  }
});

/* ---- parser dinâmico de Cenários: nome/número livres ---- */
function montarCenarios(nomes, opts) {
  opts = opts || {};
  const n = nomes.length;
  const nomesBloco = opts.nomesBloco || nomes;
  const lacuna = opts.lacuna == null ? -1 : opts.lacuna;
  const comLacuna = (vals) => {
    const out = vals.slice();
    if (lacuna >= 0) out.splice(lacuna, 0, "");
    return out;
  };
  const classes = MODELO.cenarios.classes.map((c) => [
    c.classe, c.mercado, c.valor, c.pctAtual / 100, c.meta / 100,
    c.metaOficial / 100, c.ajuste]);
  const premissas = [
    ["Premissas", "Unidade"].concat(comLacuna(nomes)),
    ["O que é", ""].concat(comLacuna(nomes.map((_, i) => "desc " + i))),
    ["CDI médio no período", "% a.a."].concat(
      comLacuna(nomes.map((_, i) => 0.08 + i * 0.01))),
    ["Premissa nova inventada", "pontos"].concat(
      comLacuna(nomes.map((_, i) => 100 + i)))
  ];
  const blocoClasses = [["Classe", "Mercado", "Valor atual (R$)", "% atual",
    "Meta % (edite)", "Meta oficial", "Ajuste até a meta (R$)"]]
    .concat(classes).concat([["Total", "", 1000000, 1, 1, 1, ""]]);
  const blocoPat = [["Patrimônio final (R$)", "12 meses", "", "",
      "24 meses", "", ""],
    ["Cenário", "Carteira atual", "Carteira na meta", "Tudo no CDI",
      "Carteira atual", "Carteira na meta", "Tudo no CDI"]]
    .concat(nomesBloco.map((nome, i) => {
      const atual = 1100000 + i * 10000;
      const meta = atual + (i % 2 === 0 ? 5000 : -5000);
      return [nome, atual, meta, 1090000, atual * 1.1, meta * 1.1, 1180000];
    }));
  const blocoRet = [["Retorno real ao ano (acima do IPCA)", "12 meses", "",
      "24 meses", ""],
    ["Cenário", "Carteira atual", "Carteira na meta",
      "Carteira atual", "Carteira na meta"]]
    .concat(nomesBloco.map((nome, i) => {
      const r = 0.05 + i * 0.01;
      return [nome, r, r + 0.01, r, r + 0.01];
    }));
  const cab = [["Simulador de Cenários da Carteira"], ["nota fictícia"], [],
    ["Patrimônio hoje", 1000000], []];
  const blocos = opts.ordemTrocada
    ? [blocoClasses, [[]], premissas, [[]], blocoRet, [[]], blocoPat]
    : [premissas, [[]], blocoClasses, [[]], blocoPat, [[]], blocoRet];
  return cab.concat([].concat.apply([], blocos));
}

for (const n of [5, 10]) {
  test("cenários dinâmicos: " + n + " cenários renomeados calculam certo", () => {
    const nomes = Array.from({ length: n },
      (_, i) => "Cenário inventado " + (i + 1));
    const cen = Modelo.normalizarCenarios(montarCenarios(nomes));
    assert.ok(cen, "parser reconhece");
    assert.deepStrictEqual(cen.cenarios.map((c) => c.nome), nomes);
    const S = Calculo.cenariosResumo(cen, 12);
    assert.strictEqual(S.totalCenarios, n);
    assert.strictEqual(S.linhas.length, n);
    // Meta adiciona +5 mil nos pares, −5 mil nos ímpares.
    assert.strictEqual(S.metaPositiva, Math.ceil(n / 2));
    assert.strictEqual(S.bateCdi, n, "todos batem o CDI fictício");
    assert.strictEqual(S.melhor.nome, nomes[n - 1]);
    assert.strictEqual(S.pior.nome, nomes[0]);
    perto(S.dispersaoPp, n - 1, 0.01, "dispersão em p.p.");
    // Premissa por cenário acompanha a coluna: CDI 8% + i p.p.
    perto(S.linhas[n - 1].premissas["CDI médio no período"],
      8 + (n - 1), 0.01);
    // Premissa nova entra com unidade própria.
    assert.ok(S.premissasNomes.includes("Premissa nova inventada"));
    assert.strictEqual(S.premissasUnidades["Premissa nova inventada"],
      "pontos");
    // Horizontes dinâmicos.
    assert.deepStrictEqual(S.horizontes, [12, 24]);
    const S24 = Calculo.cenariosResumo(cen, 24);
    perto(S24.linhas[0].patrimonioAtual, 1100000 * 1.1, 1);
  });
}

test("cenários: coluna vazia no meio não desloca valores", () => {
  const nomes = ["Alfa", "Beta", "Gama", "Delta"];
  const cen = Modelo.normalizarCenarios(
    montarCenarios(nomes, { lacuna: 1 }));
  assert.deepStrictEqual(cen.cenarios.map((c) => c.nome), nomes);
  const S = Calculo.cenariosResumo(cen, 12);
  // Beta é a 2ª coluna de cenário (depois da lacuna): CDI 9%.
  perto(S.linhas[1].premissas["CDI médio no período"], 9, 0.01);
  perto(S.linhas[3].premissas["CDI médio no período"], 11, 0.01);
  assert.strictEqual(cen.cenarios[1].descricao, "desc 1");
});

test("cenários: renomear só o cabeçalho casa pela ordem das linhas", () => {
  const nomes = ["Novo nome A", "Novo nome B", "Novo nome C"];
  const cen = Modelo.normalizarCenarios(montarCenarios(nomes,
    { nomesBloco: ["Antigo A", "Antigo B", "Antigo C"] }));
  const S = Calculo.cenariosResumo(cen, 12);
  assert.deepStrictEqual(S.linhas.map((l) => l.nome), nomes);
  perto(S.linhas[2].patrimonioAtual, 1120000, 1);
  perto(S.linhas[2].retornoRealAtual, 7, 0.01);
});

test("cenários: mover blocos de linha continua reconhecido", () => {
  const nomes = ["Um", "Dois", "Três"];
  const cen = Modelo.normalizarCenarios(
    montarCenarios(nomes, { ordemTrocada: true }));
  assert.ok(cen);
  assert.strictEqual(Calculo.cenariosResumo(cen, 12).totalCenarios, 3);
  assert.strictEqual(cen.classes.length, 7);
});

test("cenários: blocos encostados (sem linha em branco) não se misturam", () => {
  const rows = montarCenarios(["Um", "Dois", "Três"])
    .filter((r) => r.length);
  const cen = Modelo.normalizarCenarios(rows);
  assert.ok(cen);
  const S = Calculo.cenariosResumo(cen, 12);
  perto(S.linhas[1].patrimonioAtual, 1110000, 1);
  assert.strictEqual(S.metaPositiva, 2);
});

test("cenários: renomear rótulo de bloco faz a seção sumir (null)", () => {
  const rows = montarCenarios(["Um", "Dois"]);
  rows.forEach((r) => { if (r[0] === "Premissas") r[0] = "Hipóteses"; });
  assert.strictEqual(Modelo.normalizarCenarios(rows), null);
  assert.strictEqual(Modelo.normalizarCenarios(null), null);
  assert.strictEqual(Modelo.normalizarCenarios([["x"]]), null);
});

test("UI: seletor persistido, selo, privacidade e rótulos de base", () => {
  assert.ok(html.includes('data-base-meta'), "seletor de base");
  assert.ok(html.includes('"carteira-base-meta"'),
    "escolha persiste no aparelho");
  assert.ok(html.includes("metas divergem: oficial"));
  assert.ok(html.includes('class="selo"'));
  // R$ do item e do pop-up passam por money() (borra na privacidade).
  const item = html.slice(html.indexOf("function alocItemHtml"),
    html.indexOf("function renderAlocacao"));
  assert.ok(item.includes("money(it.valor)"));
  assert.ok(item.includes("ajusteTexto(it)"));
  assert.ok(html.includes("body.priv .money"), "privacidade global");
  // Auditoria: cada aba diz a base que usa.
  assert.ok(html.includes("da \" + rotuloBase()"), "alertas da Hoje");
  assert.ok(html.includes("Ajuste pela \" + rotuloBase()"), "próxima decisão");
  assert.ok(html.includes("Desvio por classe — ' + rotuloBase()"), "Decisões");
  assert.ok(html.includes("aproximando classes e subclasses da <b>"),
    "simulador de aporte");
  assert.ok(html.includes("Sem excesso sobre a \" + s.esc(s.rotuloBase())"), "caixa parado");
  assert.ok(html.includes("meta do simulador é referência de projeção"), "Cenários");
  assert.ok(html.includes("Real na meta (simulador)"), "tabela Cenários");
  assert.ok(!html.includes("do alvo ·"), "sem 'alvo' sem base nos alertas");
  // Leitura larga da aba Cenários (nome/número podem crescer).
  assert.ok(html.includes("'Cenários'!A1:AZ400"));
  // Seletor .seg sem comer bordas (bug do PR #17).
  assert.ok(/\.seg button\{flex:1 1 auto/.test(html));
});

/* Renderização das 8 abas em DOM falso, com a fixture fictícia,
 * nas duas bases de meta (localStorage presetado). */
const vm = require("node:vm");
const fixture = JSON.parse(fs.readFileSync(
  path.join(__dirname, "fixtures", "carteira-fixture.json"), "utf8"));
function renderizar(baseSalva) {
  const elementos = {};
  function elemento(id) {
    if (!elementos[id]) elementos[id] = {
      id, innerHTML: "", textContent: "", hidden: false, style: {},
      dataset: {}, offsetWidth: 60, offsetLeft: 0,
      classList: { add() {}, remove() {}, toggle() { return false; } },
      addEventListener() {}, setAttribute() {},
      getAttribute() { return null; },
      querySelectorAll() { return []; },
      querySelector() { return null; }
    };
    return elementos[id];
  }
  const navBtns = ["hoje", "alocacao", "cenarios", "performance",
    "upside", "fernando", "decisoes", "historico"].map((tab) => ({
      dataset: { tab }, _ouvintes: [],
      getAttribute(n) { return n === "aria-selected"
        ? (tab === "hoje" ? "true" : "false") : null; },
      setAttribute() {}, addEventListener(ev, fn) {
        this._ouvintes.push(fn); },
      click() { this._ouvintes.forEach((fn) => fn()); },
      offsetWidth: 60, offsetLeft: 0
    }));
  const armazenamento = {};
  if (baseSalva) armazenamento["carteira-base-meta"] = baseSalva;
  const ctx = {
    console, Intl, Date, Math, JSON,
    localStorage: {
      getItem: (k) => armazenamento[k] || null,
      setItem: (k, v) => { armazenamento[k] = v; },
      removeItem: (k) => { delete armazenamento[k]; }
    },
    document: {
      getElementById: elemento,
      querySelectorAll: (sel) => sel === "#nav button[data-tab]" ? navBtns : [],
      addEventListener() {},
      createEvent: () => ({ initEvent() {} }),
      body: elemento("body")
    },
    navigator: {},
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    dispatchEvent() {},
    scrollTo() {},
    innerWidth: 800, innerHeight: 600
  };
  ctx.window = ctx;
  ctx.__V2_DEMO__ = JSON.parse(JSON.stringify(fixture));
  vm.createContext(ctx);
  for (const mod of ["contrato", "modelo", "calculo"])
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..",
      "carteira", "js", mod + ".js"), "utf8"), ctx);
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1]);
  assert.ok(inline.length >= 2, "scripts inline do painel");
  inline.forEach((codigo) => vm.runInContext(codigo, ctx));
  return { elementos, navBtns };
}

test("renderiza as 8 abas em DOM falso, sem NaN/undefined", () => {
  for (const base of [null, "simulador"]) {
    const { elementos, navBtns } = renderizar(base);
    for (const tab of ["hoje", "alocacao", "cenarios", "performance",
        "upside", "fernando", "decisoes", "historico"]) {
      const conteudo = elementos["tab-" + tab].innerHTML;
      assert.ok(conteudo.length > 100, tab + " renderizou");
      assert.ok(!/NaN|undefined/.test(conteudo),
        tab + " sem NaN/undefined (base " + base + ")");
    }
    const aloc = elementos["tab-alocacao"].innerHTML;
    assert.ok(aloc.includes("Meta governante"));
    assert.ok(aloc.includes("Nível 1 · Grandes classes"));
    assert.ok(aloc.includes("Nível 2 · Subclasses"));
    assert.ok(aloc.includes("Nível 3 · Posições"));
    assert.ok(aloc.includes(base === "simulador"
      ? "Grandes classes — meta do simulador"
      : "Grandes classes — meta oficial"));
    assert.ok(elementos["tab-cenarios"].innerHTML
      .includes("meta do simulador"));
    assert.ok(elementos["tab-decisoes"].innerHTML.includes(
      base === "simulador" ? "meta do simulador" : "meta oficial"));
    assert.ok(elementos["tab-fernando"].innerHTML
      .includes("não foi encontrada"), "sem aba Fernando: aviso claro");
    // Navegação troca a aba visível.
    navBtns[1].click();
    assert.strictEqual(elementos["tab-alocacao"].hidden, false);
    assert.strictEqual(elementos["tab-hoje"].hidden, true);
  }
});

console.log("\n" + passed + " testes da alocação top-down passaram");
