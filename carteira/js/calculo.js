/* Cálculos do Painel da Carteira (Fase 2 da migração v2).
 *
 * O bloco principal (getPainelDados e helpers) foi movido VERBATIM de
 * carteira/index.html — mesma lógica, mesmos números, provados pela
 * caracterização da Fase 0. As dependências de ambiente (SpreadsheetApp,
 * Utilities, CacheService, UrlFetchApp, Logger) entram por injeção:
 * no navegador são os shims do painel; em Node, os testes injetam falsos.
 *
 * Abaixo do bloco movido ficam as funções puras novas (período/ganho real,
 * bloco Dia, Crescimento, simulador de aporte, swing, caixa parado),
 * sem DOM e testadas em tests/carteira-calculo.test.js.
 *
 * Vanilla, sem build: window.CarteiraCalculo / module.exports. */
(function (raiz) {
  "use strict";

  function criar(deps) {
    deps = deps || {};
    var SpreadsheetApp = { openById: function (id) {
      var app = deps.getSpreadsheetApp ? deps.getSpreadsheetApp() : deps.SpreadsheetApp;
      return app.openById(id);
    } };
    var Utilities = deps.Utilities;
    var CacheService = deps.CacheService;
    var UrlFetchApp = deps.UrlFetchApp;
    var Logger = deps.Logger || { log: function () {} };

var SPREADSHEET_ID = '1jCrTjDdi49BPHWvbKYqTmZq88mmC-wHaiDP9pvXzV0M';
var TZ = 'America/Bahia';

// Único texto fixo permitido (decisão editorial pendente).
var NOTA_SUBCLASSES = 'Alvos de 13/10/2026: dentro da RV, Crescimento 80% e Índice 20%.';

// Convenções de rótulo (nomes de exibição, não valores).
var CLASSE_DE_MERCADO = { 'Previdênciário': 'Previdência', 'Previdenciário': 'Previdência',
  'Caixa BRL': 'Caixa', 'Caixa USD': 'Caixa' };
var NOME_CORRETORA = { 'Itau': 'Itaú' };
var NOME_MOEDA = { 'Dolar': 'Dólar' };
var NOME_TIPO = { 'CDB, LCI, LCA': 'CDB/LCI/LCA', 'Fundo Renda Fixa': 'Fundo RF',
  'CRA CRI e CDCA': 'CRA/CRI/CDCA', 'Div e JCP': 'Caixa' };
var ATIVOS_RV_FORCADOS = ['LFTS11'];
var FLUXO_MESES = 72;
var N_ULTIMAS_ORDENS = 400;
var PESO_MIN_POSICAO = 0.05; // % — posições que arredondam para 0,0% ficam fora da lista

// ------------------------------------------------------------------ web app

// ------------------------------------------------------------------ utilidades
function isNum_(x) { return typeof x === 'number' && isFinite(x); }

function num_(x) {
  if (isNum_(x)) return x;
  if (typeof x === 'string') {
    var s = x.trim().replace(/R\$|\$|%|\s/g, '');
    if (!s || s.charAt(0) === '#') return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var v = parseFloat(s);
    return isFinite(v) ? v : 0;
  }
  return 0;
}

// Python round() usa "banker's rounding" só em empates exatos; para os valores do painel
// a diferença é desprezível. Aqui: arredondamento comum.
function rnd_(x, d) { var f = Math.pow(10, d || 0); return Math.round((x + 0) * f) / f; }
function r0_(x) { return Math.round(x); }
function r1_(x) { return rnd_(x, 1); }
function r2_(x) { return rnd_(x, 2); }
function pctAlvo_(x) { return rnd_(x * 100, 2); }

/** Converte célula de data (Date ou serial do Sheets) em Date; null se não for data. */
function toDate_(x) {
  if (x instanceof Date && !isNaN(x.getTime())) return x;
  if (isNum_(x) && x > 20000 && x < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(x) * 86400000 + 12 * 3600000);
  return null;
}
function ymd_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function ym_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM'); }
function dmy_(d) { return Utilities.formatDate(d, TZ, 'dd/MM/yyyy'); }

function nomeAtivo_(a) { a = String(a).trim(); return a.indexOf(':') >= 0 ? a.split(':').pop() : a; }

function tabela_(sheet, ncolsMax) {
  var lr = sheet.getLastRow(), lc = Math.min(sheet.getLastColumn(), ncolsMax || 200);
  var v = sheet.getRange(1, 1, lr, lc).getValues();
  var header = v[0].map(function (h) { return String(h).trim(); });
  var ix = {};
  header.forEach(function (h, i) { if (!(h in ix)) ix[h] = i; });
  return {
    rows: v.slice(1),
    col: function (row, name) {
      if (!(name in ix)) throw new Error("coluna '" + name + "' não encontrada");
      return row[ix[name]];
    }
  };
}

// ------------------------------------------------------------------ CDI (BCB)
function httpJson_(url) {
  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
  if (resp.getResponseCode() !== 200) throw new Error('HTTP ' + resp.getResponseCode() + ' ' + url);
  return JSON.parse(resp.getContentText());
}

/** {'AAAA-MM': % no mês}. Série 4391; fallback série 12 diária composta. Cache de 6 h. */
function cdiMensal_(desde) {
  var cache = CacheService.getScriptCache();
  var key = 'cdi_mensal_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd'); // 1 chave por dia, TTL 6 h
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var ini = Utilities.formatDate(desde, TZ, 'dd/MM/yyyy');
  var out = null, i;
  for (i = 0; i < 3 && !out; i++) {
    try {
      var js = httpJson_('https://api.bcb.gov.br/dados/serie/bcdata.sgs.4391/dados?formato=json&dataInicial=' + ini);
      var m = {};
      js.forEach(function (x) { m[x.data.substr(6, 4) + '-' + x.data.substr(3, 2)] = parseFloat(x.valor); });
      if (Object.keys(m).length) out = { cdi: m, fonte: 'BCB SGS 4391' };
    } catch (err) { Utilities.sleep(1500 * (i + 1)); }
  }
  if (!out) {
    // Fallback: série 12 (diária). Consultas diárias são limitadas a 10 anos: pedimos ano a ano.
    var fator = {}, anoIni = desde.getFullYear(), anoFim = new Date().getFullYear();
    for (var ano = anoIni; ano <= anoFim; ano++) {
      var a = ano === anoIni ? ini : '01/01/' + ano;
      var url = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=' + a + '&dataFinal=31/12/' + ano;
      for (i = 0; i < 3; i++) {
        try {
          httpJson_(url).forEach(function (x) {
            var k = x.data.substr(6, 4) + '-' + x.data.substr(3, 2);
            fator[k] = (fator[k] || 1) * (1 + parseFloat(x.valor) / 100);
          });
          break;
        } catch (err) { Utilities.sleep(1500 * (i + 1)); }
      }
    }
    var mm = {};
    Object.keys(fator).forEach(function (k) { mm[k] = rnd_((fator[k] - 1) * 100, 2); });
    if (!Object.keys(mm).length) throw new Error('CDI indisponível no BCB (séries 4391 e 12)');
    out = { cdi: mm, fonte: 'BCB SGS 12 (composta)' };
  }
  try { cache.put(key, JSON.stringify(out), 6 * 3600); } catch (err) { /* cache é opcional */ }
  return out;
}

/** IPCA mensal {'AAAA-MM': %}. Série 433 do BCB. Cache de 6 h. Falha → {} (painel segue sem IPCA). */
function ipcaMensal_(desde) {
  var cache = CacheService.getScriptCache();
  var key = 'ipca_mensal_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var ini = Utilities.formatDate(desde, TZ, 'dd/MM/yyyy'), m = {};
  for (var i = 0; i < 3; i++) {
    try {
      httpJson_('https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=' + ini)
        .forEach(function (x) { m[x.data.substr(6, 4) + '-' + x.data.substr(3, 2)] = parseFloat(x.valor); });
      break;
    } catch (err) { Utilities.sleep(1500 * (i + 1)); }
  }
  if (Object.keys(m).length) { try { cache.put(key, JSON.stringify(m), 6 * 3600); } catch (err) {} }
  return m;
}

// ------------------------------------------------------------------ regras
/**
 * "Aporte Total" é acumulado: só pode subir. Na aba Rentabilidade há dias em que a fórmula devolve o
 * aporte ATUAL (2.196.800) em vez do aporte da data (ex.: set/2023, fim de jun/2024, virada 2024/25,
 * 21–24/05/2026) e logo depois volta ao patamar anterior; por isso set/2023 e jun/2024 apareciam com
 * 2.196.800 no painel feito à mão.
 * Regra: um ponto é OUTLIER quando é maior que algum valor posterior (acumulado não pode cair).
 * Ele é trocado pelo último valor válido ANTERIOR; se não há anterior (início da série, set/2023),
 * usa-se o menor valor posterior (o primeiro patamar válido). O último ponto é aceito como está.
 */
function limparAportes_(vals) {
  var n = vals.length, suf = new Array(n), m = null, i;
  for (i = n - 1; i >= 0; i--) {
    suf[i] = m;
    if (vals[i] !== null) m = (m === null) ? vals[i] : Math.min(m, vals[i]);
  }
  var out = [], anterior = null, cont = 0;
  for (i = 0; i < n; i++) {
    var v = vals[i];
    if (v === null) { out.push(null); continue; }
    if (suf[i] !== null && v > suf[i] + 0.01) { cont++; v = (anterior !== null) ? anterior : suf[i]; }
    else anterior = v;
    out.push(v);
  }
  return { vals: out, outliers: cont };
}

function sum_(arr, f) { return arr.reduce(function (s, x) { return s + f(x); }, 0); }

// ------------------------------------------------------------------ principal
function getPainelDados() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sw = tabela_(ss.getSheetByName('Swing'), 78);
  var rt = tabela_(ss.getSheetByName('Rentabilidade'), 67);
  var refSheet = ss.getSheetByName('Referência Portfólio');
  var refV = refSheet.getRange(1, 1, Math.min(refSheet.getLastRow(), 60), 6).getValues();
  var mv = tabela_(ss.getSheetByName('Movimentações'), 16);

  // ---------- Swing: posições abertas por Ativo
  var pos = {}, ordemPos = [];
  sw.rows.forEach(function (r) {
    if (String(sw.col(r, 'Status')).trim() !== 'Aberto') return;
    var ativo = String(sw.col(r, 'Ativo')).trim();
    if (!ativo) return;
    var p = pos[ativo];
    if (!p) {
      var mercado = String(sw.col(r, 'Mercado')).trim();
      if (ATIVOS_RV_FORCADOS.indexOf(nomeAtivo_(ativo).toUpperCase()) >= 0) mercado = 'Renda Variável';
      p = pos[ativo] = { ativo: ativo, v: 0, c: 0, l: 0, dia: 0, m: mercado,
        t: String(sw.col(r, 'Tipo de Ativo')).trim(), o: String(sw.col(r, 'Objetivo Alocação')).trim(),
        cor: String(sw.col(r, 'Corretora')).trim(), reg: String(sw.col(r, 'Região')).trim(),
        moeda: String(sw.col(r, 'Moeda de Compra')).trim() };
      ordemPos.push(ativo);
    }
    p.v += num_(sw.col(r, 'Valor Atual'));
    p.c += num_(sw.col(r, 'Valor de Entrada'));
    p.l += num_(sw.col(r, 'Lucro Consolidado'));
    p.dia += num_(sw.col(r, 'Resultado do Dia'));
  });
  var posL = ordemPos.map(function (k) { return pos[k]; }).sort(function (a, b) { return b.v - a.v; });
  var patrimonio = sum_(posL, function (p) { return p.v; });
  if (!(patrimonio > 0)) throw new Error('Swing sem posições abertas com valor');
  function classe(p) { return CLASSE_DE_MERCADO[p.m] || p.m; }

  // ---------- Referência Portfólio
  var alvoClasse = {}, ordemClasse = [], alvoSub = {}, ordemSub = [];
  refV.slice(1).forEach(function (r) {
    var merc = String(r[0]).trim();
    if (!merc) return;
    var cl = CLASSE_DE_MERCADO[merc] || merc;
    var p1 = num_(r[1]);
    if (!(cl in alvoClasse)) { alvoClasse[cl] = p1; ordemClasse.push(cl); }
    var obj = String(r[2] || '').trim(), p2 = num_(r[3]);
    if ((cl === 'Renda Fixa' || cl === 'Renda Variável') && obj) {
      var k = cl + '|' + obj;
      if (!(k in alvoSub)) ordemSub.push(k);
      alvoSub[k] = p1 * p2;
    }
  });

  // ---------- Rentabilidade (diária)
  var dias = [];
  rt.rows.forEach(function (r) {
    var d = toDate_(rt.col(r, 'Data')), cota = rt.col(r, 'Valor da Cota'), tot = rt.col(r, 'Total');
    if (!d || !isNum_(cota) || !isNum_(tot) || cota <= 0 || tot <= 0) return;
    var ib = rt.col(r, 'Preço iBOV'), ap = rt.col(r, 'Aporte Total');
    dias.push({ d: d, cota: cota, total: tot, ibov: (isNum_(ib) && ib > 0) ? ib : null,
      aporte: (isNum_(ap) && ap > 0) ? ap : null });
  });
  dias.sort(function (a, b) { return a.d - b.d; });
  var limpo = limparAportes_(dias.map(function (x) { return x.aporte; }));
  dias.forEach(function (x, i) { x.aporteOk = limpo.vals[i]; });
  var ibAnt = null;
  dias.forEach(function (x) { if (x.ibov === null) x.ibov = ibAnt; ibAnt = x.ibov; });
  var ultimo = dias[dias.length - 1], asof = ultimo.d;

  var mes = {}, meses = [];
  dias.forEach(function (x) { var k = ym_(x.d); if (!(k in mes)) meses.push(k); mes[k] = x; });
  var m0 = meses[0], c0 = mes[m0].cota, i0 = mes[m0].ibov;

  var cdiObj = cdiMensal_(new Date(dias[0].d.getFullYear(), dias[0].d.getMonth(), 1));
  var cdi = cdiObj.cdi;

  var ipca = {};
  try { ipca = ipcaMensal_(new Date(dias[0].d.getFullYear(), dias[0].d.getMonth(), 1)); } catch (e) { ipca = {}; }
  var curva = [], retM = [], fcdi = 1, fipca = 1;
  meses.forEach(function (k, ki) {
    var x = mes[k];
    if (ki > 0) {
      var cm = (k in cdi) ? cdi[k] : 0;
      fcdi *= 1 + cm / 100;
      var im = (k in ipca) ? ipca[k] : null;
      if (im !== null) fipca *= 1 + im / 100;
      retM.push({ mes: k, carteira: r2_((x.cota / mes[meses[ki - 1]].cota - 1) * 100), cdi: r2_(cm),
        ipca: im === null ? null : r2_(im) });
    }
    var temIpca = ki === 0 || (k in ipca);
    curva.push({ mes: k, carteira: r1_(x.cota / c0 * 100), cdi: ki === 0 ? 100 : r1_(fcdi * 100),
      ipca: temIpca ? (ki === 0 ? 100 : r1_(fipca * 100)) : null,
      ibov: (x.ibov && i0) ? r1_(x.ibov / i0 * 100) : null });
  });

  // retorno anual: fim do ano anterior (ou mês-base) → fim do ano (ou última data)
  var anos = [];
  meses.forEach(function (k) { var a = k.substr(0, 4); if (anos.indexOf(a) < 0) anos.push(a); });
  var asofYmd = ymd_(asof);
  var retA = anos.map(function (ano) {
    var ks = meses.filter(function (k) { return k.substr(0, 4) === ano; });
    var prev = meses.filter(function (k) { return k.substr(0, 4) < ano; });
    var b = mes[prev.length ? prev[prev.length - 1] : m0], fim = mes[ks[ks.length - 1]];
    var f = 1;
    ks.forEach(function (k) { if (k !== m0) f *= 1 + ((k in cdi) ? cdi[k] : 0) / 100; });
    var label;
    if (!prev.length) label = m0.substr(5, 2) !== '01' ? ano + '*' : ano;
    else if (ano === anos[anos.length - 1] && asofYmd !== ano + '-12-31')
      label = ano + ' até ' + Utilities.formatDate(asof, TZ, 'dd/MM');
    else label = ano;
    return { ano: label, carteira: r1_((fim.cota / b.cota - 1) * 100),
      ibov: r1_((fim.ibov / b.ibov - 1) * 100), cdi: r1_((f - 1) * 100) };
  });
  var anoAtual = retA[retA.length - 1];

  var pico = 0, mdd = 0;
  dias.forEach(function (x) { pico = Math.max(pico, x.cota); mdd = Math.min(mdd, x.cota / pico - 1); });

  var pva = meses.filter(function (k) { return mes[k].aporteOk !== null; })
    .map(function (k) { return { mes: k, patrimonio: r0_(mes[k].total), aportes: r0_(mes[k].aporteOk) }; });

  var aportes = ultimo.aporteOk || 0;
  var kpis = {
    patrimonio: r0_(patrimonio), aportes: r0_(aportes), ganho_vs_aportes: r0_(patrimonio - aportes),
    lucro_consolidado: r0_(sum_(posL, function (p) { return p.l; })), cota: r2_(ultimo.cota),
    rent_2026: anoAtual.carteira, cdi_2026: anoAtual.cdi, ibov_2026: anoAtual.ibov,
    resultado_dia: r0_(sum_(posL, function (p) { return p.dia; })), max_drawdown: r1_(mdd * 100)
  };

  // ---------- alocação por classe
  var valClasse = {};
  posL.forEach(function (p) { var cl = classe(p); valClasse[cl] = (valClasse[cl] || 0) + p.v; });
  var classes = ordemClasse.slice();
  Object.keys(valClasse).forEach(function (cl) { if (classes.indexOf(cl) < 0) classes.push(cl); });
  var aloc = classes.map(function (cl) {
    var v = valClasse[cl] || 0, a = alvoClasse[cl] || 0;
    return { classe: cl, atual: r1_(v / patrimonio * 100), alvo: pctAlvo_(a), valor: r0_(v),
      ajuste_rs: r0_(a * patrimonio - v) };
  }).sort(function (x, y) { return (y.atual - x.atual) || (y.alvo - x.alvo); });

  // ---------- subclasses (RF e RV; RV exclui Previdência)
  var valSub = {}, membros = {}, objsPrev = {};
  posL.forEach(function (p) {
    var cl = classe(p);
    if (cl === 'Renda Fixa' || cl === 'Renda Variável') {
      var k = cl + '|' + p.o;
      valSub[k] = (valSub[k] || 0) + p.v;
      (membros[k] = membros[k] || {})[nomeAtivo_(p.ativo).toUpperCase()] = true;
      if (ordemSub.indexOf(k) < 0) ordemSub.push(k);
    } else if (cl === 'Previdência') objsPrev[p.o] = true;
  });
  var subs = { 'Renda Fixa': [], 'Renda Variável': [] };
  ordemSub.forEach(function (k) {
    var cl = k.split('|')[0], obj = k.split('|').slice(1).join('|');
    var v = valSub[k] || 0, a = alvoSub[k] || 0;
    if (v <= 0 && a <= 0) return;
    var nome;
    if (cl === 'Renda Fixa') nome = obj.toUpperCase().indexOf('RF') === 0 ? obj : 'RF ' + obj;
    else {
      nome = 'RV ' + obj;
      var extras = [];
      var forc = ATIVOS_RV_FORCADOS.filter(function (t) { return membros[k] && membros[k][t]; }).sort();
      if (forc.length) extras.push('inclui ' + forc.join(', '));
      if (objsPrev[obj]) extras.push('sem previdência');
      if (extras.length) nome += ' (' + extras.join('; ') + ')';
    }
    subs[cl].push({ sub: nome, atual: v ? r1_(v / patrimonio * 100) : 0, alvo: pctAlvo_(a) });
  });
  var ordSub = function (x, y) { return (y.atual - x.atual) || (y.alvo - x.alvo); };
  var subclasses = subs['Renda Fixa'].sort(ordSub).concat(subs['Renda Variável'].sort(ordSub));

  // ---------- posições
  var posicoes = [];
  posL.forEach(function (p) {
    var peso = p.v / patrimonio * 100;
    if (peso < PESO_MIN_POSICAO) return;
    posicoes.push({ ativo: nomeAtivo_(p.ativo), valor: r0_(p.v), peso: r1_(peso), lucro: r0_(p.l),
      lucro_pct: p.c ? r1_(p.l / p.c * 100) : 0, classe: p.m, tipo: p.t, corretora: p.cor,
      regiao: p.reg, moeda: p.moeda, objetivo: p.o });
  });

  // ---------- concentração (sem caixa)
  var inv = posL.filter(function (p) { return classe(p) !== 'Caixa' && p.v / patrimonio * 100 >= PESO_MIN_POSICAO; });
  var concentracao = {
    top5: r1_(sum_(inv.slice(0, 5), function (p) { return p.v; }) / patrimonio * 100),
    top10: r1_(sum_(inv.slice(0, 10), function (p) { return p.v; }) / patrimonio * 100),
    n_ativos: inv.length
  };

  function dist(campo, mapa) {
    var acc = {};
    posL.forEach(function (p) { var k = mapa[p[campo]] || p[campo] || '—'; acc[k] = (acc[k] || 0) + p.v; });
    return Object.keys(acc).sort(function (a, b) { return acc[b] - acc[a]; })
      .map(function (k) { return [k, r1_(acc[k] / patrimonio * 100)]; });
  }

  // ---------- Movimentações
  var ordens = [];
  mv.rows.forEach(function (r, idx) {
    var d = toDate_(mv.col(r, 'Data'));
    if (!d) return;
    ordens.push({ idx: idx, d: d, ativo: String(mv.col(r, 'Ativo')).trim(), op: String(mv.col(r, 'Operação')).trim(),
      qtd: num_(mv.col(r, 'Quantidade')), preco: num_(mv.col(r, 'Preço')),
      liq: num_(mv.col(r, 'Valor Líquido R$')), cor: String(mv.col(r, 'Corretora')).trim() });
  });
  var y = Number(Utilities.formatDate(asof, TZ, 'yyyy')), m = Number(Utilities.formatDate(asof, TZ, 'MM'));
  var mesesFluxo = [];
  for (var j = 0; j < FLUXO_MESES; j++) {
    mesesFluxo.unshift(y + '-' + (m < 10 ? '0' : '') + m);
    m--; if (m === 0) { y--; m = 12; }
  }
  var fl = {};
  mesesFluxo.forEach(function (k) { fl[k] = { mes: k, compras: 0, vendas: 0, ordens: 0 }; });
  ordens.forEach(function (o) {
    var k = ym_(o.d);
    if (!(k in fl)) return;
    if (o.op === 'Compra') fl[k].compras += Math.abs(o.liq);
    else if (o.op === 'Venda') fl[k].vendas += Math.abs(o.liq);
    fl[k].ordens++;
  });
  var fluxo = mesesFluxo.map(function (k) {
    return { mes: k, compras: r0_(fl[k].compras), vendas: r0_(fl[k].vendas), ordens: fl[k].ordens };
  });
  var ultimas = ordens.slice().sort(function (a, b) { return (b.d - a.d) || (b.idx - a.idx); })
    .slice(0, N_ULTIMAS_ORDENS).map(function (o) {
      return { data: dmy_(o.d), ativo: nomeAtivo_(o.ativo), operacao: o.op,
        qtd: (o.qtd === Math.round(o.qtd)) ? o.qtd : rnd_(o.qtd, 6), preco: rnd_(o.preco, 4),
        liquido_rs: r2_(o.liq), corretora: o.cor };
    });

  return {
    asof: dmy_(asof),
    kpis: kpis,
    curva_base100: curva,
    retorno_mensal: retM,
    retorno_anual: retA,
    patrimonio_vs_aportes: pva,
    alocacao_classe: aloc,
    subclasses: subclasses,
    nota_subclasses: NOTA_SUBCLASSES,
    posicoes: posicoes,
    concentracao: concentracao,
    corretora: dist('cor', NOME_CORRETORA),
    moeda: dist('moeda', NOME_MOEDA),
    regiao: dist('reg', {}),
    tipo: dist('t', NOME_TIPO),
    fluxo_mensal: fluxo,
    ultimas_ordens: ultimas
  };
}

/** Para testar no editor: Executar > testePainel e ver o log. */
function testePainel() {
  var t0 = Date.now();
  var d = getPainelDados();
  Logger.log('asof %s | patrimônio %s | cota %s | %s ms', d.asof, d.kpis.patrimonio, d.kpis.cota, Date.now() - t0);
  Logger.log(JSON.stringify(d.kpis));
}

    return { getPainelDados: getPainelDados, limparAportes_: limparAportes_ };
  }

  /* ================= funções puras (sem DOM) ================= */

  function num(x) {
    if (typeof x === "number" && isFinite(x)) return x;
    if (typeof x === "string" && x.trim()) {
      var v = parseFloat(x.replace(/\./g, "").replace(",", "."));
      return isFinite(v) ? v : 0;
    }
    return 0;
  }
  function txt(x) { return String(x == null ? "" : x).trim(); }
  function nomeAtivo(a) {
    a = txt(a).replace(/^@@/, "");
    return a.indexOf(":") >= 0 ? a.split(":").pop() : a;
  }
  function indice(cab, nome) {
    for (var i = 0; i < cab.length; i++) if (txt(cab[i]) === nome) return i;
    return -1;
  }
  function serialData(s) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(s) * 86400000 + 12 * 3600000);
  }
  function isoDeSerial(s) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(s) * 86400000)
      .toISOString().slice(0, 10);
  }
  function addMes(m, n) {
    var p = String(m).split("-"), t = +p[0] * 12 + (+p[1] - 1) + n;
    var mo = (t % 12) + 1;
    return Math.floor(t / 12) + "-" + (mo < 10 ? "0" : "") + mo;
  }

  /* Retorno composto de uma série mensal [{mes, carteira, cdi, ipca}]. */
  function comporRetornos(rows, chave) {
    if (!rows || !rows.length) return null;
    return (rows.reduce(function (p, d) {
      return p * (1 + d[chave] / 100);
    }, 1) - 1) * 100;
  }

  /* Resumo de período igual ao da tela: carteira/CDI compostos de
   * retorno_mensal, Ibov pela razão da curva (fim do mês anterior ao
   * início), IPCA e ganho real só nos meses com IPCA publicado. */
  function periodoResumo(D, de, ate) {
    var rm = (D.retorno_mensal || []).filter(function (d) {
      return d.mes >= de && d.mes <= ate;
    });
    var cb = D.curva_base100 || [];
    var pts = cb.filter(function (d) {
      return d.mes >= addMes(de, -1) && d.mes <= ate;
    });
    var ibov = pts.length >= 2 && pts[0].ibov
      ? (pts[pts.length - 1].ibov / pts[0].ibov - 1) * 100 : null;
    var comIpca = rm.filter(function (d) { return d.ipca != null; });
    var ipca = comporRetornos(comIpca, "ipca");
    var real = function (v) {
      return (v == null || ipca == null)
        ? null : ((1 + v / 100) / (1 + ipca / 100) - 1) * 100;
    };
    return {
      de: de, ate: ate, meses: rm.length,
      carteira: comporRetornos(rm, "carteira"),
      cdi: comporRetornos(rm, "cdi"),
      ibov: ibov, ipca: ipca,
      ipcaAte: comIpca.length ? comIpca[comIpca.length - 1].mes : null,
      ganhoReal: real(comporRetornos(comIpca, "carteira")),
      ganhoRealCdi: real(comporRetornos(comIpca, "cdi"))
    };
  }

  /* Bloco Dia: hoje por ativo/objetivo (Swing aberto) + histórico diário
   * da Rentabilidade (R$ = Total do dia anterior x variação da cota). */
  function diarioResumo(abas) {
    var sv = abas["Swing"] || [[]], sh = sv[0] || [];
    var sA = indice(sh, "Ativo"), sS = indice(sh, "Status"),
        sK = indice(sh, "Objetivo Alocação"), sV = indice(sh, "Valor Atual"),
        sR = indice(sh, "Resultado do Dia");
    if (sR < 0) throw new Error('coluna "Resultado do Dia" não encontrada na Swing');
    var pos = {}, ordem = [];
    sv.slice(1).forEach(function (r) {
      if (txt(r[sS]) !== "Aberto") return;
      var a = nomeAtivo(r[sA]); if (!a) return;
      if (!pos[a]) {
        pos[a] = { ativo: a, valor: 0, resultado: 0,
          objetivo: txt(r[sK]) || "—" };
        ordem.push(a);
      }
      pos[a].valor += num(r[sV]); pos[a].resultado += num(r[sR]);
    });
    var P = ordem.map(function (k) { return pos[k]; })
      .filter(function (p) { return Math.abs(p.valor) > 0.5 || Math.abs(p.resultado) > 0.5; });
    var totV = P.reduce(function (s, p) { return s + p.valor; }, 0);
    var totR = P.reduce(function (s, p) { return s + p.resultado; }, 0);
    var porObj = {};
    P.forEach(function (p) { porObj[p.objetivo] = (porObj[p.objetivo] || 0) + p.resultado; });
    var objetivos = Object.keys(porObj)
      .sort(function (a, b) { return porObj[b] - porObj[a]; })
      .map(function (o) { return { objetivo: o, resultado: porObj[o] }; });
    var tabela = P.slice().sort(function (a, b) { return b.resultado - a.resultado; })
      .map(function (p) {
        var base = p.valor - p.resultado;
        return { ativo: p.ativo, valor: p.valor, resultado: p.resultado,
          objetivo: p.objetivo, pct: base ? p.resultado / base * 100 : 0 };
      });

    var rv = abas["Rentabilidade"] || [[]], rh = rv[0] || [];
    var rD = indice(rh, "Data"), rC = indice(rh, "Valor da Cota"),
        rT = indice(rh, "Total"), rI = indice(rh, "Preço iBOV");
    var dias = rv.slice(1)
      .filter(function (r) {
        return typeof r[rD] === "number" && num(r[rC]) > 0 && num(r[rT]) > 0;
      })
      .map(function (r) {
        return { serial: Math.round(r[rD]), cota: num(r[rC]), total: num(r[rT]),
          ibov: rI >= 0 ? num(r[rI]) : 0 };
      })
      .sort(function (a, b) { return a.serial - b.serial; });
    var hist = [];
    for (var i = 1; i < dias.length; i++) {
      if (dias[i].serial === dias[i - 1].serial) continue;
      var p = dias[i].cota / dias[i - 1].cota - 1;
      hist.push({ data: isoDeSerial(dias[i].serial), serial: dias[i].serial,
        pct: p * 100, rs: dias[i - 1].total * p });
    }
    var ultimo = hist[hist.length - 1] || null;
    var mes = { rs: 0, pct: 0, ate: null };
    if (ultimo) {
      var chaveMes = ultimo.data.slice(0, 7);
      var doMes = hist.filter(function (x) { return x.data.slice(0, 7) === chaveMes; });
      mes.rs = doMes.reduce(function (s, x) { return s + x.rs; }, 0);
      mes.pct = (doMes.reduce(function (f, x) {
        return f * (1 + x.pct / 100);
      }, 1) - 1) * 100;
      mes.ate = ultimo.data;
    }
    /* Ibovespa do último fechamento: razão dos dois últimos preços
     * válidos da Rentabilidade; sem dois preços, null (nunca estimado). */
    var comIbov = dias.filter(function (x) { return x.ibov > 0; });
    var ibovHoje = null, ibovData = null;
    for (var j = comIbov.length - 1; j > 0; j--) {
      if (comIbov[j].serial !== comIbov[j - 1].serial) {
        ibovHoje = (comIbov[j].ibov / comIbov[j - 1].ibov - 1) * 100;
        ibovData = isoDeSerial(comIbov[j].serial);
        break;
      }
    }
    function extremo(fn) {
      return hist.length ? hist.reduce(fn, hist[0]) : null;
    }
    return {
      hoje: { resultado: totR, valor: totV,
        pct: totV - totR ? totR / (totV - totR) * 100 : 0 },
      objetivos: objetivos, tabela: tabela, mes: mes, historico: hist,
      melhor: extremo(function (m, x) { return x.rs > m.rs ? x : m; }),
      pior: extremo(function (m, x) { return x.rs < m.rs ? x : m; }),
      ibovHoje: ibovHoje, ibovData: ibovData,
      positivos: hist.filter(function (x) { return x.rs > 0; }).length,
      ultimoFechamento: ultimo ? ultimo.data : null
    };
  }

  /* Crescimento: cota própria, capital investido, posições do objetivo,
   * fluxos. cdiDiario: {'AAAAMMDD': fração do dia} (BCB série 12). */
  /* Rentabilidade da Hoje: Dia/Mês/Trimestre/Ano, ganho % e total em
   * R$ contra CDI/Ibovespa/IPCA no mesmo período.
   * - Dia: resultado já calculado (Swing) sobre o patrimônio de ontem;
   *   Ibovespa do último fechamento da Rentabilidade; CDI/IPCA do dia
   *   não são lidos pelo painel -> null (— na tela, nunca estimado).
   * - Mês/Trimestre/Ano: retorno mensal composto da cota
   *   (periodoResumo); o mês de referência é o último da série, ou
   *   seja, até o último fechamento — parcial declarado, não fechado.
   * - Ganho total em R$ dos períodos mensais: aproximação sem fluxos,
   *   patrimônio atual x retorno/(1+retorno); aportes/resgates do
   *   período não entram (declarado no (i) da tela). O R$ do dia é o
   *   resultado do dia calculado, sem aproximação.
   * - Período que a série não cobre inteiro: meses < mesesEsperados e
   *   completo=false; benchmark sem dado fica null. */
  function rentabilidadeResumo(D, diario) {
    D = D || {};
    var rm = (D.retorno_mensal || []).filter(function (r) {
      return r && r.mes;
    });
    var patrimonio = (D.kpis || {}).patrimonio || 0;
    function ganhoRs(pctRet) {
      if (pctRet == null || !patrimonio) return null;
      var f = pctRet / 100;
      return patrimonio * f / (1 + f);
    }
    function periodo(id, rotulo, de, ate, esperados) {
      var r = periodoResumo(D, de, ate);
      return { id: id, rotulo: rotulo, de: de, ate: ate,
        meses: r.meses, mesesEsperados: esperados,
        completo: r.meses >= esperados,
        carteira: r.carteira, cdi: r.cdi, ibov: r.ibov, ipca: r.ipca,
        ipcaAte: r.ipcaAte, ganhoRs: ganhoRs(r.carteira) };
    }
    var hoje = diario && diario.hoje ? diario.hoje : null;
    var periodos = [{
      id: "dia", rotulo: "Dia", de: null,
      ate: diario ? diario.ultimoFechamento : null,
      meses: null, mesesEsperados: null, completo: true,
      carteira: hoje ? hoje.pct : null,
      ganhoRs: hoje ? hoje.resultado : null,
      cdi: null,
      ibov: diario && diario.ibovHoje != null ? diario.ibovHoje : null,
      ipca: null, ipcaAte: null
    }];
    var ref = rm.length ? rm[rm.length - 1].mes : null;
    if (ref) {
      var ano = ref.slice(0, 4), mesNum = +ref.slice(5, 7);
      var triMes = Math.floor((mesNum - 1) / 3) * 3 + 1;
      var triDe = ano + "-" + (triMes < 10 ? "0" : "") + triMes;
      periodos.push(periodo("mes", "Mês", ref, ref, 1));
      periodos.push(periodo("trimestre", "Trimestre", triDe, ref,
        mesNum - triMes + 1));
      periodos.push(periodo("ano", "Ano (" + ano + ")", ano + "-01", ref,
        mesNum));
    }
    return { referencia: ref,
      ultimoFechamento: diario ? diario.ultimoFechamento : null,
      patrimonio: patrimonio, periodos: periodos };
  }

  function crescimentoResumo(abas, cdiDiario) {
    var cv = abas["Cota Crescimento"] || [[]], ch = cv[0] || [];
    var iD = indice(ch, "Data"), iP = indice(ch, "Patrimônio Crescimento (R$)"),
        iA = indice(ch, "Aporte/resgate na classe (R$)"),
        iC = indice(ch, "Valor da cota (R$)");
    var dias = cv.slice(1)
      .filter(function (r) { return typeof r[iD] === "number" && num(r[iC]) > 0; })
      .map(function (r) {
        return { serial: r[iD], data: isoDeSerial(r[iD]),
          patrimonio: num(r[iP]), fluxo: num(r[iA]), cota: num(r[iC]) };
      });
    if (!dias.length) return null;
    var cap = 0;
    dias.forEach(function (x, i) {
      cap = i === 0 ? x.patrimonio : cap + x.fluxo;
      x.capital = cap;
    });
    var rv = abas["Rentabilidade"] || [[]], rh = rv[0] || [];
    var rD = indice(rh, "Data"), rI = indice(rh, "Preço iBOV"), ib = {};
    rv.slice(1).forEach(function (r) {
      if (typeof r[rD] === "number" && num(r[rI]) > 0) ib[Math.round(r[rD])] = num(r[rI]);
    });
    var ibUlt = null;
    dias.forEach(function (x) {
      var v = ib[Math.round(x.serial)];
      if (v) ibUlt = v;
      x.ibov = ibUlt;
    });
    var cdiF = cdiDiario || {};
    var ks = Object.keys(cdiF).sort(), temCdi = ks.length > 0;
    function chave(dataISO) { return dataISO.replace(/-/g, ""); }
    dias.forEach(function (x) {
      var f = 1, k0 = chave(dias[0].data), k1 = chave(x.data);
      ks.forEach(function (k) { if (k > k0 && k <= k1) f *= 1 + cdiF[k]; });
      x.cdiFator = f;
    });
    var b = dias[0], u = dias[dias.length - 1];

    var sv = abas["Swing"] || [[]], sh = sv[0] || [];
    var sA = indice(sh, "Ativo"), sS = indice(sh, "Status"),
        sK = indice(sh, "Objetivo Alocação"), sV = indice(sh, "Valor Atual"),
        sL = indice(sh, "Lucro Consolidado"), sR = indice(sh, "Resultado do Dia");
    var pos = {}, ordem = [];
    sv.slice(1).forEach(function (r) {
      if (txt(r[sS]) !== "Aberto" || txt(r[sK]) !== "Crescimento") return;
      var a = nomeAtivo(r[sA]);
      if (!pos[a]) { pos[a] = { ativo: a, valor: 0, lucro: 0, resultado: 0 }; ordem.push(a); }
      pos[a].valor += num(r[sV]); pos[a].lucro += num(r[sL]);
      pos[a].resultado += num(r[sR]);
    });
    var posicoes = ordem.map(function (k) { return pos[k]; })
      .filter(function (p) { return Math.abs(p.valor) > 0.5; })
      .sort(function (x, y) { return y.valor - x.valor; });
    var total = posicoes.reduce(function (s, p) { return s + p.valor; }, 0);
    var dia = posicoes.reduce(function (s, p) { return s + p.resultado; }, 0);

    var fv = abas["Fluxos Crescimento"] || [[]], fh = fv[0] || [];
    var fD = indice(fh, "Data"), fV = indice(fh, "Fluxo Crescimento (R$)"),
        fT = indice(fh, "Tipo"), fO = indice(fh, "Observações");
    var fluxos = fv.slice(1)
      .filter(function (r) { return typeof r[fD] === "number" && num(r[fV]) !== 0; })
      .map(function (r) {
        return { data: isoDeSerial(r[fD]), serial: r[fD], valor: num(r[fV]),
          tipo: txt(r[fT]), observacoes: fO >= 0 ? txt(r[fO]) : "" };
      })
      .sort(function (x, y) { return y.serial - x.serial; });

    return {
      dias: dias, base: b, ultimo: u, posicoes: posicoes, total: total,
      resultadoDia: dia,
      retorno: (u.cota / b.cota - 1) * 100,
      cdi: temCdi ? (u.cdiFator - 1) * 100 : null,
      ibov: (b.ibov && u.ibov) ? (u.ibov / b.ibov - 1) * 100 : null,
      fluxos: fluxos,
      fluxoLiquido: fluxos.reduce(function (s, f) { return s + f.valor; }, 0)
    };
  }

  /* Simulador de aporte: distribui um aporte novo só comprando, para
   * aproximar cada classe do alvo já considerando o patrimônio maior.
   * Quem está acima do alvo não recebe; se sobrar (tudo no alvo), o resto
   * segue a proporção dos alvos. Ordens por classe e por subclasse. */
  function simularAporte(D, aporte) {
    var patr = (D.kpis || {}).patrimonio || 0;
    aporte = Math.max(0, num(aporte));
    function distribuir(itens) {
      var novo = patr + aporte;
      var necessidades = itens.map(function (it) {
        return Math.max(0, it.alvo / 100 * novo - it.valor);
      });
      var somaNec = necessidades.reduce(function (s, x) { return s + x; }, 0);
      var ordens = itens.map(function (it, i) {
        var compra = 0;
        if (aporte > 0) {
          if (somaNec >= aporte && somaNec > 0) compra = aporte * necessidades[i] / somaNec;
          else if (somaNec > 0) {
            var resto = aporte - somaNec;
            var somaAlvo = itens.reduce(function (s, x) { return s + x.alvo; }, 0) || 1;
            compra = necessidades[i] + resto * it.alvo / somaAlvo;
          } else {
            var somaAlvo2 = itens.reduce(function (s, x) { return s + x.alvo; }, 0) || 1;
            compra = aporte * it.alvo / somaAlvo2;
          }
        }
        return { nome: it.nome, atual: it.atual, alvo: it.alvo, valor: it.valor,
          comprar: Math.round(compra),
          pctDepois: novo ? (it.valor + compra) / novo * 100 : 0 };
      });
      // acerta o arredondamento na maior ordem para fechar o aporte
      var soma = ordens.reduce(function (s, o) { return s + o.comprar; }, 0);
      if (ordens.length && soma !== Math.round(aporte)) {
        var maior = ordens.reduce(function (m, o) {
          return o.comprar > m.comprar ? o : m;
        }, ordens[0]);
        maior.comprar += Math.round(aporte) - soma;
        maior.pctDepois = novo ? (maior.valor + maior.comprar) / novo * 100 : 0;
      }
      return ordens.filter(function (o) { return o.comprar > 0; })
        .sort(function (a, b) { return b.comprar - a.comprar; });
    }
    var classes = (D.alocacao_classe || []).map(function (d) {
      return { nome: d.classe, atual: d.atual, alvo: d.alvo, valor: d.valor };
    });
    var subs = (D.subclasses || []).map(function (d) {
      return { nome: d.sub, atual: d.atual, alvo: d.alvo,
        valor: patr * d.atual / 100 };
    });
    return { aporte: Math.round(aporte), patrimonio: patr,
      patrimonioDepois: patr + Math.round(aporte),
      ordensClasse: distribuir(classes), ordensSubclasse: distribuir(subs) };
  }

  /* Swing: lotes abertos com idade e resultado realizado (FIFO) a partir
   * das Movimentações dos ativos cujo objetivo é Swing (abertos e fechados).
   * Realizado mensal alimenta a estimativa de DARF da Fase 4. */
  function swingResumo(modelo, hojeISO) {
    var hoje = hojeISO ? new Date(hojeISO + "T12:00:00Z") : new Date();
    var tickers = {};
    (modelo.lotes || []).forEach(function (l) {
      if (l.objetivo === "Swing") tickers[l.ativo] = true;
    });
    var abertos = (modelo.lotes || [])
      .filter(function (l) { return l.aberto && l.objetivo === "Swing"; })
      .map(function (l) {
        var idade = l.dataEntrada
          ? Math.round((hoje - new Date(l.dataEntrada + "T12:00:00Z")) / 86400000)
          : null;
        return { ativo: l.ativo, valor: l.valor, entrada: l.entrada,
          lucro: l.lucro, lucroPct: l.entrada ? l.lucro / l.entrada * 100 : 0,
          quantidade: l.quantidade, precoMedio: l.precoMedio,
          dataEntrada: l.dataEntrada, idadeDias: idade };
      })
      .sort(function (a, b) { return b.valor - a.valor; });

    var filas = {}, realizado = [], porMes = {};
    (modelo.movimentacoes || []).forEach(function (m) {
      if (!tickers[m.ativo]) return;
      var fila = filas[m.ativo] || (filas[m.ativo] = []);
      if (m.operacao === "Compra" && m.quantidade > 0) {
        fila.push({ qtd: m.quantidade, custoUnit: Math.abs(m.liquido) / m.quantidade });
      } else if (m.operacao === "Venda" && m.quantidade > 0) {
        var resta = m.quantidade, custo = 0;
        while (resta > 0 && fila.length) {
          var lote = fila[0], usa = Math.min(resta, lote.qtd);
          custo += usa * lote.custoUnit;
          lote.qtd -= usa; resta -= usa;
          if (lote.qtd <= 1e-9) fila.shift();
        }
        var lucro = m.liquido - custo;
        realizado.push({ data: m.data, ativo: m.ativo, quantidade: m.quantidade,
          liquido: m.liquido, custo: custo, lucro: lucro,
          semCusto: resta > 0 });
        var mes = m.data.slice(0, 7);
        porMes[mes] = (porMes[mes] || 0) + lucro;
      }
    });
    return { abertos: abertos, realizado: realizado,
      realizadoPorMes: Object.keys(porMes).sort().map(function (mes) {
        return { mes: mes, lucro: porMes[mes] };
      }),
      realizadoTotal: realizado.reduce(function (s, r) { return s + r.lucro; }, 0) };
  }

  /* Caixa parado: valor em Caixa e custo de oportunidade de um mês ao CDI
   * informado (supõe caixa rendendo zero; Div/JCP a receber conta como
   * caixa no painel, então é teto, não número exato). */
  function caixaParado(D, cdiMesPct) {
    var caixa = (D.alocacao_classe || []).filter(function (d) {
      return d.classe === "Caixa";
    })[0] || { valor: 0, atual: 0, alvo: 0 };
    var patr = (D.kpis || {}).patrimonio || 0;
    var excesso = Math.max(0, caixa.valor - caixa.alvo / 100 * patr);
    return { valor: caixa.valor, pct: caixa.atual, alvo: caixa.alvo,
      excesso: Math.round(excesso),
      custoOportunidadeMes: cdiMesPct == null ? null
        : Math.round(excesso * cdiMesPct / 100) };
  }



  /* IR de swing — ESTIMATIVA a partir das Movimentações, e só isso.
   * Regras aplicadas: isenção quando as vendas do mês somam até R$ 20 mil
   * (ações, operações comuns), alíquota de 15% sobre o lucro do mês e
   * compensação de prejuízo acumulado de meses anteriores.
   * O que NÃO está nas abas lidas e portanto não entra: day trade (20%),
   * FII/ETF (regras próprias), DARF já pago, proventos recebidos e
   * prejuízo fiscal de anos anteriores. Não é apuração oficial. */
  function irSwingResumo(modelo) {
    var sw = swingResumo(modelo);
    var porMes = {};
    sw.realizado.forEach(function (r) {
      var mes = r.data.slice(0, 7);
      var m = porMes[mes] || (porMes[mes] = { mes: mes, vendas: 0, lucro: 0 });
      m.vendas += r.liquido; m.lucro += r.lucro;
    });
    var prejuizoAcumulado = 0;
    var meses = Object.keys(porMes).sort().map(function (mes) {
      var m = porMes[mes];
      m.isento = m.vendas <= 20000;
      var base = m.lucro;
      if (!m.isento && base > 0 && prejuizoAcumulado > 0) {
        var compensa = Math.min(base, prejuizoAcumulado);
        base -= compensa; prejuizoAcumulado -= compensa;
      }
      if (m.lucro < 0) prejuizoAcumulado += -m.lucro;
      m.darfEstimado = (!m.isento && base > 0) ? base * 0.15 : 0;
      m.prejuizoAcumulado = prejuizoAcumulado;
      return m;
    });
    return { meses: meses,
      darfTotalEstimado: meses.reduce(function (s, m) {
        return s + m.darfEstimado;
      }, 0),
      prejuizoAcumulado: prejuizoAcumulado };
  }

  /* Comparador de paridade v2 x v1: confere os números do objeto D
   * (getPainelDados) contra agregações independentes do modelo normalizado
   * e dos resumos puros. Devolve [{nome, v1, modelo, ok}] — divergência
   * aqui é sinal para não virar a chave (Fase 5). */
  function paridade(D, modelo, diario, cresc) {
    var checks = [];
    function confere(nome, v1, independente, tol) {
      checks.push({ nome: nome, v1: v1, modelo: independente,
        ok: Math.abs(v1 - independente) <= (tol == null ? 1 : tol) });
    }
    var patrModelo = (modelo.posicoes || []).reduce(function (s, p) {
      return s + p.valor;
    }, 0);
    confere("Patrimônio", D.kpis.patrimonio, Math.round(patrModelo));
    confere("Lucro consolidado", D.kpis.lucro_consolidado,
      Math.round((modelo.posicoes || []).reduce(function (s, p) {
        return s + p.lucro;
      }, 0)));
    confere("Resultado do dia", D.kpis.resultado_dia,
      Math.round(diario ? diario.hoje.resultado : NaN));
    (D.alocacao_classe || []).forEach(function (d) {
      var v = (modelo.posicoes || []).filter(function (p) {
        return p.classe === d.classe;
      }).reduce(function (s, p) { return s + p.valor; }, 0);
      confere("Alocação " + d.classe + " (R$)", d.valor, Math.round(v));
    });
    var inv = (modelo.posicoes || []).filter(function (p) {
      return p.classe !== "Caixa" && patrModelo &&
        p.valor / patrModelo * 100 >= 0.05;
    });
    confere("Concentração top5 (%)", D.concentracao.top5,
      Math.round(inv.slice(0, 5).reduce(function (s, p) {
        return s + p.valor;
      }, 0) / patrModelo * 1000) / 10, 0.11);
    confere("Nº de ativos", D.concentracao.n_ativos, inv.length, 0);
    if (cresc) {
      var totCresc = (modelo.posicoes || []).filter(function (p) {
        return p.crescimento;
      }).reduce(function (s, p) { return s + p.valor; }, 0);
      confere("Crescimento ao vivo (R$)", Math.round(cresc.total),
        Math.round(totCresc));
    }
    return checks;
  }

  /* ================= Performance (aba dedicada) =================
   * Só reaproveita séries já lidas/calculadas: retorno_mensal e
   * curva_base100 (D), cota diária da Rentabilidade (modelo) e a série
   * diária do Crescimento (crescimentoResumo). Nenhuma leitura nova. */

  /* Períodos que a série mensal sustenta, a partir do último mês com
   * retorno. "ano" = janeiro do ano do último mês até ele; "tudo" =
   * primeiro mês com retorno até o último. */
  function periodosPerformance(retornoMensal) {
    var rm = (retornoMensal || []).filter(function (r) { return r && r.mes; });
    if (!rm.length) return [];
    var ate = rm[rm.length - 1].mes, primeiro = rm[0].mes;
    var out = [];
    [1, 3, 6, 12].forEach(function (n) {
      if (rm.length >= n) {
        out.push({ id: n + "m", label: n + "M",
          de: rm[rm.length - n].mes, ate: ate, meses: n });
      }
    });
    var deAno = ate.slice(0, 4) + "-01";
    if (deAno >= primeiro) {
      out.push({ id: "ano", label: "Ano", de: deAno, ate: ate,
        meses: rm.filter(function (r) { return r.mes >= deAno; }).length });
    }
    out.push({ id: "tudo", label: "Tudo", de: primeiro, ate: ate,
      meses: rm.length });
    return out;
  }

  /* Risco de uma série de cota: drawdown máximo/atual com datas do pico e
   * do vale, volatilidade anualizada dos retornos mensais (desvio-padrão
   * amostral x raiz de 12, só com 3+ meses) e retorno anualizado /
   * volatilidade. pontos: [{data, valor}], retornos: [{mes, valor}] em %. */
  function riscoSerie(pontos, retornos) {
    var pts = (pontos || []).filter(function (p) {
      return p && p.valor > 0;
    });
    var pico = null, maxDD = null, atualDD = null;
    pts.forEach(function (p) {
      if (!pico || p.valor >= pico.valor) pico = p;
      var dd = (p.valor / pico.valor - 1) * 100;
      atualDD = { pct: dd, picoData: pico.data, data: p.data };
      if (!maxDD || dd < maxDD.pct) {
        maxDD = { pct: dd, picoData: pico.data, valeData: p.data };
      }
    });
    var rs = (retornos || []).map(function (r) { return r.valor; })
      .filter(function (v) { return typeof v === "number" && isFinite(v); });
    var vol = null, retAnualizado = null, retVol = null;
    if (rs.length >= 3) {
      var media = rs.reduce(function (s, v) { return s + v; }, 0) / rs.length;
      var variancia = rs.reduce(function (s, v) {
        return s + (v - media) * (v - media);
      }, 0) / (rs.length - 1);
      vol = Math.sqrt(variancia) * Math.sqrt(12);
      var composto = rs.reduce(function (f, v) {
        return f * (1 + v / 100);
      }, 1);
      retAnualizado = (Math.pow(composto, 12 / rs.length) - 1) * 100;
      retVol = vol > 0 ? retAnualizado / vol : null;
    }
    var melhor = null, pior = null;
    (retornos || []).forEach(function (r) {
      if (!melhor || r.valor > melhor.valor) melhor = r;
      if (!pior || r.valor < pior.valor) pior = r;
    });
    return { drawdownMaximo: maxDD, drawdownAtual: atualDD,
      volatilidadeAnualizada: vol, retornoAnualizado: retAnualizado,
      retornoVolatilidade: retVol, mesesVol: rs.length,
      melhorMes: melhor, piorMes: pior };
  }

  function renormalizar(pontos, chaves) {
    var bases = {};
    chaves.forEach(function (k) {
      var p = pontos.filter(function (x) { return x[k] != null; })[0];
      bases[k] = p ? p[k] : null;
    });
    return pontos.map(function (p) {
      var o = { mes: p.mes, data: p.data };
      chaves.forEach(function (k) {
        o[k] = (p[k] != null && bases[k]) ? p[k] / bases[k] * 100 : null;
      });
      return o;
    });
  }

  /* Crescimento num período [de, ate] em meses: retorno da cota própria
   * contra CDI/Ibov da própria série diária, curva mensal base 100,
   * patrimônio x capital investido, drawdown e fluxos do período.
   * Devolve null se a série não alcança o período. */
  function crescimentoPerformance(cresc, de, ate) {
    if (!cresc || !cresc.dias || !cresc.dias.length) return null;
    var dias = cresc.dias.filter(function (x) { return x.cota > 0; });
    var dentro = dias.filter(function (x) {
      var m = x.data.slice(0, 7);
      return m >= de && m <= ate;
    });
    if (!dentro.length) return null;
    var antes = dias.filter(function (x) { return x.data.slice(0, 7) < de; });
    var base = antes.length ? antes[antes.length - 1] : dentro[0];
    var fim = dentro[dentro.length - 1];
    var temCdi = cresc.cdi != null;
    var retorno = (fim.cota / base.cota - 1) * 100;
    var cdi = temCdi && base.cdiFator
      ? (fim.cdiFator / base.cdiFator - 1) * 100 : null;
    var ibov = (base.ibov && fim.ibov)
      ? (fim.ibov / base.ibov - 1) * 100 : null;

    // Curva em fechamentos mensais (base + fim de cada mês do período).
    var porMes = {};
    dentro.forEach(function (x) { porMes[x.data.slice(0, 7)] = x; });
    var pontos = [base].concat(Object.keys(porMes).sort().map(function (m) {
      return porMes[m];
    })).filter(function (x, i, a) { return a.indexOf(x) === i; });
    var curva = renormalizar(pontos.map(function (x) {
      return { mes: x.data.slice(0, 7), data: x.data, cota: x.cota,
        cdi: temCdi ? x.cdiFator : null, ibov: x.ibov || null };
    }), ["cota", "cdi", "ibov"]);
    var patrimonioCapital = pontos.map(function (x) {
      return { mes: x.data.slice(0, 7), data: x.data,
        patrimonio: x.patrimonio, capital: x.capital };
    });

    // Retornos mensais da cota (fechamento contra fechamento anterior,
    // incluindo o mês-base) para a volatilidade.
    var fechamentos = {};
    dias.forEach(function (x) { fechamentos[x.data.slice(0, 7)] = x; });
    var mesesFech = Object.keys(fechamentos).sort();
    var retMensais = [];
    mesesFech.forEach(function (m, i) {
      if (i === 0 || m < de || m > ate) return;
      var ant = fechamentos[mesesFech[i - 1]];
      if (ant && ant.cota > 0) {
        retMensais.push({ mes: m,
          valor: (fechamentos[m].cota / ant.cota - 1) * 100 });
      }
    });
    var risco = riscoSerie([base].concat(dentro).map(function (x) {
      return { data: x.data, valor: x.cota };
    }), retMensais);

    var fluxos = (cresc.fluxos || []).filter(function (f) {
      var m = f.data.slice(0, 7);
      return m >= de && m <= ate;
    });
    return {
      de: de, ate: ate, desde: base.data.slice(0, 7),
      baseData: base.data, fimData: fim.data,
      retorno: retorno, cdi: cdi, ibov: ibov,
      excessoCdi: cdi == null ? null : retorno - cdi,
      curva: curva, patrimonioCapital: patrimonioCapital,
      patrimonio: fim.patrimonio, capital: fim.capital,
      lucroVsCapital: fim.patrimonio - fim.capital,
      risco: risco, retornosMensais: retMensais,
      fluxos: {
        aportes: fluxos.filter(function (f) { return f.valor > 0; })
          .reduce(function (s, f) { return s + f.valor; }, 0),
        resgates: Math.abs(fluxos.filter(function (f) { return f.valor < 0; })
          .reduce(function (s, f) { return s + f.valor; }, 0)),
        liquido: fluxos.reduce(function (s, f) { return s + f.valor; }, 0),
        lista: fluxos.slice().reverse()
      }
    };
  }

  /* Aba Crescimento: evolução da cota própria + aportes/retiradas,
   * a partir da MESMA fonte da Perf. (crescimentoResumo sobre as abas
   * "Cota Crescimento" e "Fluxos Crescimento"), sem leitura nova.
   * Períodos saem dos meses que a série da cota sustenta (1M/3M/6M/
   * 12M/Ano/Tudo); "Tudo" recua até o primeiro fluxo se ele for
   * anterior à série, para nenhum aporte/retirada ficar de fora.
   * Aporte = fluxo externo positivo na classe, retirada = negativo
   * (aba "Fluxos Crescimento"); compra/venda interna não é fluxo e
   * não entra. Sem série da cota mas com fluxos, devolve os fluxos
   * com retorno/curva null (— na tela, nunca estimado). */
  function crescimentoCotaResumo(cresc, periodoId) {
    if (!cresc) return null;
    var dias = (cresc.dias || []).filter(function (x) {
      return x && x.data && x.cota > 0;
    }).slice().sort(function (a, b) {
      return a.data < b.data ? -1 : a.data > b.data ? 1 : 0;
    });
    var fluxosTodos = (cresc.fluxos || []).filter(function (f) {
      return f && f.data && f.valor;
    });
    if (!dias.length && !fluxosTodos.length) return null;
    var meses = [];
    dias.forEach(function (x) {
      var m = x.data.slice(0, 7);
      if (meses[meses.length - 1] !== m) meses.push(m);
    });
    if (!meses.length) {
      fluxosTodos.forEach(function (f) {
        var m = f.data.slice(0, 7);
        if (meses.indexOf(m) < 0) meses.push(m);
      });
      meses.sort();
    }
    var ate = meses[meses.length - 1], primeiro = meses[0];
    var periodos = [];
    [1, 3, 6, 12].forEach(function (n) {
      if (meses.length >= n) {
        periodos.push({ id: n + "m", label: n + "M",
          de: meses[meses.length - n], ate: ate, meses: n });
      }
    });
    var deAno = ate.slice(0, 4) + "-01";
    if (deAno >= primeiro && meses.length > 1) {
      periodos.push({ id: "ano", label: "Ano", de: deAno, ate: ate,
        meses: meses.filter(function (m) { return m >= deAno; }).length });
    }
    var deTudo = primeiro;
    fluxosTodos.forEach(function (f) {
      var m = f.data.slice(0, 7);
      if (m < deTudo) deTudo = m;
    });
    periodos.push({ id: "tudo", label: "Tudo", de: deTudo, ate: ate,
      meses: meses.length });
    var sel = periodos.filter(function (p) {
      return p.id === periodoId;
    })[0] || periodos[periodos.length - 1];

    var perf = dias.length
      ? crescimentoPerformance(
          { dias: dias, fluxos: fluxosTodos, cdi: cresc.cdi },
          sel.de, sel.ate)
      : null;
    var fluxos = fluxosTodos.filter(function (f) {
      var m = f.data.slice(0, 7);
      return m >= sel.de && m <= sel.ate;
    }).slice().sort(function (a, b) {
      return a.data > b.data ? -1 : a.data < b.data ? 1 : 0;
    });
    var aportes = fluxos.filter(function (f) { return f.valor > 0; })
      .reduce(function (s, f) { return s + f.valor; }, 0);
    var retiradas = Math.abs(fluxos.filter(function (f) {
      return f.valor < 0;
    }).reduce(function (s, f) { return s + f.valor; }, 0));

    /* Linha do tempo dos fluxos: barras por mês (com meses zerados
     * no meio) enquanto couber no iPhone; período longo agrupa por
     * ano para a barra continuar legível e tocável. */
    var nMeses = 0, cursor = sel.de;
    while (cursor <= sel.ate && nMeses < 600) {
      nMeses++; cursor = addMes(cursor, 1);
    }
    var porAno = nMeses > 18;
    var baldes = {}, ordemBaldes = [];
    function balde(chave) {
      if (!baldes[chave]) {
        baldes[chave] = { chave: chave, aportes: 0, retiradas: 0,
          liquido: 0, n: 0 };
        ordemBaldes.push(chave);
      }
      return baldes[chave];
    }
    if (porAno) {
      for (var ano = +sel.de.slice(0, 4); ano <= +sel.ate.slice(0, 4); ano++)
        balde(String(ano));
    } else {
      cursor = sel.de;
      while (cursor <= sel.ate) { balde(cursor); cursor = addMes(cursor, 1); }
    }
    fluxos.forEach(function (f) {
      var b = balde(porAno ? f.data.slice(0, 4) : f.data.slice(0, 7));
      if (f.valor > 0) b.aportes += f.valor; else b.retiradas += -f.valor;
      b.liquido += f.valor; b.n++;
    });

    return {
      periodos: periodos, selecionado: sel,
      retorno: perf ? perf.retorno : null,
      cdi: perf ? perf.cdi : null, ibov: perf ? perf.ibov : null,
      excessoCdi: perf ? perf.excessoCdi : null,
      curva: perf ? perf.curva : [],
      baseData: perf ? perf.baseData : null,
      fimData: perf ? perf.fimData : null,
      patrimonio: perf ? perf.patrimonio : null,
      capital: perf ? perf.capital : null,
      lucroVsCapital: perf ? perf.lucroVsCapital : null,
      fluxos: {
        aportes: aportes, retiradas: retiradas,
        liquido: aportes - retiradas, n: fluxos.length,
        lista: fluxos,
        linhaTempo: ordemBaldes.map(function (k) { return baldes[k]; }),
        agrupamento: porAno ? "ano" : "mes"
      }
    };
  }

  /* Aba Performance inteira, a partir do que já foi lido/calculado.
   * Contribuição por classe/objetivo NÃO entra: as abas trazem posição
   * atual e movimentações, mas não o histórico de posições/preços por
   * classe — sem isso, contribuição no período seria estimativa. */
  function performanceResumo(D, modelo, cresc, periodoId) {
    var rm = D.retorno_mensal || [];
    var periodos = periodosPerformance(rm);
    if (!periodos.length) return null;
    var sel = periodos.filter(function (p) { return p.id === periodoId; })[0] ||
      periodos[periodos.length - 1];
    var ultimoMes = rm[rm.length - 1].mes;

    function linha(rotulo, de, ate, selecionado) {
      var r = periodoResumo(D, de, ate);
      return { rotulo: rotulo, de: de, ate: ate, meses: r.meses,
        carteira: r.carteira, cdi: r.cdi, ibov: r.ibov, ipca: r.ipca,
        ipcaAte: r.ipcaAte, ganhoReal: r.ganhoReal,
        excessoCdi: (r.carteira == null || r.cdi == null)
          ? null : r.carteira - r.cdi,
        selecionado: !!selecionado };
    }
    var candidatos = [
      { rotulo: "Selecionado (" + sel.label + ")", de: sel.de, ate: sel.ate, sel: true },
      { rotulo: "Mês atual", de: ultimoMes, ate: ultimoMes },
      { rotulo: "Ano", de: ultimoMes.slice(0, 4) + "-01", ate: ultimoMes },
      { rotulo: "12 meses", de: addMes(ultimoMes, -11), ate: ultimoMes },
      { rotulo: "Desde o início", de: rm[0].mes, ate: ultimoMes }
    ].filter(function (c) { return c.de >= rm[0].mes; });
    var vistos = {}, tabela = [];
    candidatos.forEach(function (c) {
      var k = c.de + "|" + c.ate;
      if (vistos[k]) {
        if (c.sel) vistos[k].selecionado = true;
        return;
      }
      var l = linha(c.rotulo, c.de, c.ate, c.sel);
      vistos[k] = l; tabela.push(l);
    });

    var curva = renormalizar((D.curva_base100 || []).filter(function (d) {
      return d.mes >= addMes(sel.de, -1) && d.mes <= sel.ate;
    }), ["carteira", "cdi", "ibov", "ipca"]);

    var serieDiaria = ((modelo && modelo.rentabilidade) || [])
      .filter(function (x) { return x.cota > 0 && x.data; });
    var antes = serieDiaria.filter(function (x) {
      return x.data.slice(0, 7) < sel.de;
    });
    var dentro = serieDiaria.filter(function (x) {
      var m = x.data.slice(0, 7);
      return m >= sel.de && m <= sel.ate;
    });
    var pontosRisco = (antes.length ? [antes[antes.length - 1]] : [])
      .concat(dentro).map(function (x) {
        return { data: x.data, valor: x.cota };
      });
    var risco = riscoSerie(pontosRisco, rm.filter(function (r) {
      return r.mes >= sel.de && r.mes <= sel.ate;
    }).map(function (r) { return { mes: r.mes, valor: r.carteira }; }));

    var crescSel = crescimentoPerformance(cresc, sel.de, sel.ate);
    var comparacao = periodos.map(function (p) {
      var tot = periodoResumo(D, p.de, p.ate);
      var cr = crescimentoPerformance(cresc, p.de, p.ate);
      // Só períodos comuns: Crescimento precisa de base anterior ao
      // período (ou ser o "tudo", cuja base é o início da série dele).
      var comum = cr && (cr.desde < p.de || p.id === "tudo");
      return { id: p.id, label: p.label, de: p.de, ate: p.ate,
        total: tot.carteira, cdi: tot.cdi,
        crescimento: comum ? cr.retorno : null,
        crescimentoDesde: cr ? cr.desde : null };
    });

    return {
      periodos: periodos, selecionado: sel,
      total: { curva: curva, tabela: tabela, risco: risco,
        mensal: rm, anual: D.retorno_anual || [] },
      crescimento: crescSel,
      comparacao: comparacao,
      contribuicao: null
    };
  }


  /* ================= Risco do portfólio (aba Alocação) =================
   * Indicadores históricos da carteira total contra Ibovespa/CDI/IPCA
   * na MESMA janela e metodologia, a partir das séries mensais que o
   * painel já lê: retorno_mensal (carteira/CDI/IPCA) e curva_base100
   * (Ibov mensal = razão entre fechamentos da curva). Frequência
   * mensal; volatilidade = desvio-padrão amostral dos retornos
   * mensais x raiz de 12 (3+ meses); drawdown sobre o índice mensal
   * acumulado da janela (pico/vale em meses, não dias); Sharpe =
   * média do excesso mensal sobre o CDI / desvio do excesso x raiz
   * de 12; beta/correlação sobre meses pareados; VaR histórico =
   * percentil 5 dos retornos mensais (interpolação linear), só com
   * 12+ meses e sempre rotulado histórico. Série curta demais vira
   * null declarado — nunca estimativa disfarçada.
   * Risco da posição de hoje vem de modelo.posicoes (Swing aberto
   * consolidado): exposição a RV/caixa/exterior, concentração
   * (top5, HHI, nº efetivo) e maior posição. A comparação da RV com
   * a meta usa o item de nível 1 da base já escolhida na aba
   * (alocacaoTopDown), para o sinal ser um só por base. */
  function riscoPortfolio(D, modelo, alocacao, janelaId) {
    var rm = (D && D.retorno_mensal || []).filter(function (r) {
      return r && r.mes && typeof r.carteira === "number";
    });
    var curva = (D && D.curva_base100) || [];
    var ibovPorMes = {};
    for (var i = 1; i < curva.length; i++) {
      var ant = curva[i - 1], atu = curva[i];
      if (ant.ibov > 0 && atu.ibov > 0)
        ibovPorMes[atu.mes] = (atu.ibov / ant.ibov - 1) * 100;
    }
    var meses = rm.map(function (r) {
      return { mes: r.mes, carteira: r.carteira,
        cdi: typeof r.cdi === "number" ? r.cdi : null,
        ipca: typeof r.ipca === "number" ? r.ipca : null,
        ibov: ibovPorMes[r.mes] != null ? ibovPorMes[r.mes] : null };
    });
    var janelas = [];
    [12, 24, 36].forEach(function (n) {
      if (meses.length >= n)
        janelas.push({ id: n + "m", label: n + "M", meses: n });
    });
    if (meses.length)
      janelas.push({ id: "tudo", label: "Tudo", meses: meses.length });
    var sel = janelas.filter(function (j) { return j.id === janelaId; })[0] ||
      janelas.filter(function (j) { return j.id === "12m"; })[0] ||
      janelas[janelas.length - 1] || null;
    var janela = sel ? meses.slice(meses.length - sel.meses) : [];

    function stats(pares) { // [{mes, valor}] em %
      var rs = pares.map(function (x) { return x.valor; });
      var n = rs.length;
      if (!n) return null;
      var composto = rs.reduce(function (f, v) {
        return f * (1 + v / 100); }, 1);
      var media = rs.reduce(function (s, v) { return s + v; }, 0) / n;
      var vol = null;
      if (n >= 3) {
        var variancia = rs.reduce(function (s, v) {
          return s + (v - media) * (v - media); }, 0) / (n - 1);
        vol = Math.sqrt(variancia) * Math.sqrt(12);
      }
      var indice = 100, pico = 100, picoMes = null;
      var ddMax = { pct: 0, picoMes: null, valeMes: null }, ddAtual = null;
      pares.forEach(function (x) {
        indice *= 1 + x.valor / 100;
        if (indice >= pico) { pico = indice; picoMes = x.mes; }
        var dd = (indice / pico - 1) * 100;
        ddAtual = { pct: dd, picoMes: picoMes, mes: x.mes };
        if (dd < ddMax.pct)
          ddMax = { pct: dd, picoMes: picoMes, valeMes: x.mes };
      });
      var pior = pares.slice().sort(function (a, b) {
        return a.valor - b.valor; })[0];
      var ordenados = rs.slice().sort(function (a, b) { return a - b; });
      var var5 = null;
      if (n >= 12) {
        var pos = 0.05 * (n - 1), lo = Math.floor(pos), frac = pos - lo;
        var5 = ordenados[lo] +
          frac * ((ordenados[lo + 1] != null
            ? ordenados[lo + 1] : ordenados[lo]) - ordenados[lo]);
      }
      return { n: n, retorno: (composto - 1) * 100,
        retornoAnualizado: (Math.pow(composto, 12 / n) - 1) * 100,
        volatilidade: vol, drawdownMaximo: ddMax,
        drawdownAtual: ddAtual, piorMes: pior,
        mesesNegativosPct: rs.filter(function (v) {
          return v < 0; }).length / n * 100,
        varHistorico5: var5 };
    }
    function serie(chave) {
      return janela.filter(function (m) { return m[chave] != null; })
        .map(function (m) { return { mes: m.mes, valor: m[chave] }; });
    }
    function pareados(chave) {
      return janela.filter(function (m) {
        return m.carteira != null && m[chave] != null; });
    }
    function betaCorrelacao(chave) {
      var pares = pareados(chave), n = pares.length;
      if (n < 3) return { n: n, beta: null, correlacao: null };
      var mx = pares.reduce(function (s, m) {
        return s + m.carteira; }, 0) / n;
      var my = pares.reduce(function (s, m) {
        return s + m[chave]; }, 0) / n;
      var cov = 0, vx = 0, vy = 0;
      pares.forEach(function (m) {
        cov += (m.carteira - mx) * (m[chave] - my);
        vx += (m.carteira - mx) * (m.carteira - mx);
        vy += (m[chave] - my) * (m[chave] - my);
      });
      return { n: n,
        beta: vy > 0 ? cov / vy : null,
        correlacao: vx > 0 && vy > 0
          ? cov / Math.sqrt(vx * vy) : null };
    }
    var carteira = stats(serie("carteira"));
    var ibov = stats(serie("ibov"));
    var cdi = stats(serie("cdi"));
    var ipca = stats(serie("ipca"));

    var sharpe = null, excessoAnualizado = null;
    var paresCdi = pareados("cdi");
    if (paresCdi.length >= 3) {
      var exc = paresCdi.map(function (m) {
        return m.carteira - m.cdi; });
      var mediaExc = exc.reduce(function (s, v) {
        return s + v; }, 0) / exc.length;
      var varExc = exc.reduce(function (s, v) {
        return s + (v - mediaExc) * (v - mediaExc);
      }, 0) / (exc.length - 1);
      sharpe = varExc > 0
        ? mediaExc / Math.sqrt(varExc) * Math.sqrt(12) : null;
      var compCart = paresCdi.reduce(function (f, m) {
        return f * (1 + m.carteira / 100); }, 1);
      var compCdi = paresCdi.reduce(function (f, m) {
        return f * (1 + m.cdi / 100); }, 1);
      excessoAnualizado =
        (Math.pow(compCart / compCdi, 12 / paresCdi.length) - 1) * 100;
    }
    var retornoRealAnualizado = null, realPorRisco = null;
    var paresIpca = pareados("ipca");
    if (paresIpca.length >= 3) {
      var compReal = paresIpca.reduce(function (f, m) {
        return f * (1 + m.carteira / 100) / (1 + m.ipca / 100); }, 1);
      retornoRealAnualizado =
        (Math.pow(compReal, 12 / paresIpca.length) - 1) * 100;
      var volRealBase = stats(paresIpca.map(function (m) {
        return { mes: m.mes, valor: m.carteira }; }));
      realPorRisco = volRealBase && volRealBase.volatilidade > 0
        ? retornoRealAnualizado / volRealBase.volatilidade : null;
    }

    /* Posição de hoje. */
    var posicoes = ((modelo && modelo.posicoes) || [])
      .filter(function (p) { return p.valor > 0; });
    var patr = posicoes.reduce(function (s, p) {
      return s + p.valor; }, 0);
    function pesoDe(filtro) {
      return patr > 0 ? posicoes.filter(filtro).reduce(function (s, p) {
        return s + p.valor; }, 0) / patr * 100 : null;
    }
    var ordenadas = posicoes.slice().sort(function (a, b) {
      return b.valor - a.valor; });
    var semCaixa = ordenadas.filter(function (p) {
      return p.classe !== "Caixa"; });
    var hhi = patr > 0 ? posicoes.reduce(function (s, p) {
      var w = p.valor / patr; return s + w * w; }, 0) : null;
    var temMoeda = posicoes.some(function (p) { return txt(p.moeda); });
    var temRegiao = posicoes.some(function (p) { return txt(p.regiao); });
    var rvItem = alocacao && (alocacao.nivel1 || []).filter(function (d) {
      return d.classe === "Renda Variável"; })[0] || null;
    var posicao = {
      patrimonio: patr, nPosicoes: posicoes.length,
      rendaVariavelPct: pesoDe(function (p) {
        return p.classe === "Renda Variável"; }),
      caixaPct: pesoDe(function (p) { return p.classe === "Caixa"; }),
      exteriorPct: temRegiao ? pesoDe(function (p) {
        return txt(p.regiao) && !/brasil/i.test(txt(p.regiao)); }) : null,
      moedaEstrangeiraPct: temMoeda ? pesoDe(function (p) {
        return txt(p.moeda) &&
          !/^(real|brl)$/i.test(txt(p.moeda)); }) : null,
      top5Pct: patr > 0 ? semCaixa.slice(0, 5).reduce(function (s, p) {
        return s + p.valor; }, 0) / patr * 100 : null,
      maior: ordenadas.length && patr > 0
        ? { ativo: ordenadas[0].ativo, classe: ordenadas[0].classe,
            pesoPct: ordenadas[0].valor / patr * 100 } : null,
      hhi: hhi != null ? hhi * 10000 : null,
      numeroEfetivo: hhi > 0 ? 1 / hhi : null,
      rvMeta: rvItem ? { meta: rvItem.meta, desvio: rvItem.desvio,
        sinal: rvItem.sinal, ajuste: rvItem.ajuste,
        base: alocacao.base } : null
    };

    return {
      janelas: janelas, janela: sel,
      de: janela.length ? janela[0].mes : null,
      ate: janela.length ? janela[janela.length - 1].mes : null,
      meses: janela.length,
      carteira: carteira, ibov: ibov, cdi: cdi, ipca: ipca,
      betaIbov: betaCorrelacao("ibov"),
      correlacaoCdi: betaCorrelacao("cdi"),
      sharpe: sharpe, excessoCdiAnualizado: excessoAnualizado,
      retornoRealAnualizado: retornoRealAnualizado,
      realPorRisco: realPorRisco,
      volRelativaIbov: carteira && ibov &&
        carteira.volatilidade != null && ibov.volatilidade > 0
        ? carteira.volatilidade / ibov.volatilidade : null,
      posicao: posicao
    };
  }

  /* ================= Upside (aba dedicada) =================
   * Centro da aba: o preço-alvo real da Swing é o "Stop Gain".
   *  - potencial por lote = Stop Gain vs. Preço Atual, em % e em R$
   *    (Posição Final como quantidade; o R$ usa a conversão implícita
   *    do lote — valor / (preço atual x quantidade) — para posição em
   *    dólar não misturar moeda: potencial = valor x (alvo/atual - 1));
   *  - downside idem até o "Stop Loss"; risco/retorno = upside R$
   *    dividido pelo downside R$, nos lotes que têm os dois stops;
   *  - "Ganho Esperado"/"Perda Esperada" da planilha entram como
   *    conferência exibida ao lado do cálculo, com divergência
   *    declarada quando passa de 2% — nada é escondido;
   *  - complemento: upside capturado (lucro aberto % sobre o custo),
   *    colchão (queda % que zera o ganho) e breakeven (alta % para
   *    voltar ao custo), contribuição sobre o ganho bruto aberto e
   *    referência "até a máxima de 52s" onde houver High52.
   * Caixa fica fora dos rankings/placar (não tem upside), mas entra no
   * patrimônio que define peso e o % do potencial total. Lote sem Stop
   * Gain não ganha alvo inventado: a posição cai em "sem alvo". */
  function upsideResumo(modelo) {
    var todas = (modelo && modelo.posicoes) || [];
    var patrimonio = todas.reduce(function (s, p) { return s + p.valor; }, 0);
    var lotesAbertos = 0, lotesComAlvo = 0;
    /* Consenso da aba "Preço Alvo", cruzado pelo ticker. Filtro de
     * sanidade (a aba tem linhas com preço em escala errada): upside
     * fora de [-80%, +300%] ou Preço Hoje divergindo mais de 2x do
     * Preço Atual da Swing = "alvo suspeito", fora do ranking de
     * consenso e do total, listado à parte. Nunca é oportunidade. */
    var SANIDADE = { minPct: -80, maxPct: 300, divergenciaPreco: 2 };
    function chaveTicker(a) {
      return String(a || "").toUpperCase().replace(/\.SA$/, "")
        .replace(/[^A-Z0-9]/g, "");
    }
    var consensoPorTicker = {};
    ((modelo && modelo.precoAlvo) || []).forEach(function (r) {
      consensoPorTicker[chaveTicker(r.ativo)] = r;
    });
    var posicoes = todas
      .filter(function (p) { return p.classe !== "Caixa"; })
      .map(function (p) {
        var pot = null, potBase = 0, down = null, downBase = 0;
        var rrUp = 0, rrDown = 0, temRR = false;
        var max52 = null, max52Base = 0;
        var ganhoPlan = null, perdaPlan = null, alvoPond = 0, alvoQtd = 0;
        (p.lotes || []).forEach(function (l) {
          lotesAbertos++;
          if (l.ganhoEsperado != null)
            ganhoPlan = (ganhoPlan || 0) + l.ganhoEsperado;
          if (l.perdaEsperada != null)
            perdaPlan = (perdaPlan || 0) + l.perdaEsperada;
          if (!(l.precoAtual > 0)) return;
          var qtd = l.posicaoFinal > 0 ? l.posicaoFinal
            : (l.quantidade > 0 ? l.quantidade : null);
          var base = l.valor > 0 ? l.valor
            : (qtd > 0 ? l.precoAtual * qtd : 0);
          if (!(base > 0)) return;
          if (l.stopGain > 0) {
            lotesComAlvo++;
            pot = (pot || 0) + base * (l.stopGain / l.precoAtual - 1);
            potBase += base;
            if (qtd > 0) { alvoPond += l.stopGain * qtd; alvoQtd += qtd; }
          }
          if (l.stopLoss > 0) {
            down = (down || 0) + base * (l.stopLoss / l.precoAtual - 1);
            downBase += base;
          }
          if (l.stopGain > 0 && l.stopLoss > 0) {
            temRR = true;
            rrUp += base * (l.stopGain / l.precoAtual - 1);
            rrDown += base * (l.stopLoss / l.precoAtual - 1);
          }
          if (l.high52 > 0) {
            max52 = (max52 || 0) + base * (l.high52 / l.precoAtual - 1);
            max52Base += base;
          }
        });
        var precoSwing = null, pesoPreco = 0;
        (p.lotes || []).forEach(function (l) {
          if (l.precoAtual > 0 && l.valor > 0) {
            precoSwing = (precoSwing || 0) + l.precoAtual * l.valor;
            pesoPreco += l.valor;
          }
        });
        precoSwing = pesoPreco > 0 ? precoSwing / pesoPreco : null;
        var cons = consensoPorTicker[chaveTicker(p.ativo)] || null;
        var consenso = null, suspeito = null;
        if (cons && cons.alvoAtual > 0 && cons.precoHoje > 0) {
          var upCons = (cons.alvoAtual / cons.precoHoje - 1) * 100;
          var motivos = [];
          if (upCons < SANIDADE.minPct || upCons > SANIDADE.maxPct)
            motivos.push("upside de " + Math.round(upCons) +
              "% fora da faixa plausível (-80% a +300%)");
          if (precoSwing > 0) {
            var razao = cons.precoHoje / precoSwing;
            if (razao > SANIDADE.divergenciaPreco ||
                razao < 1 / SANIDADE.divergenciaPreco)
              motivos.push("Preço Hoje da aba Preço Alvo diverge " +
                razao.toFixed(1) + "x do Preço Atual da Swing");
          }
          if (motivos.length) {
            suspeito = { ativo: p.ativo, precoHoje: cons.precoHoje,
              alvoAtual: cons.alvoAtual, upsidePct: upCons,
              precoSwing: precoSwing, motivos: motivos };
          } else {
            var fontes = Object.keys(cons.fontes || {})
              .filter(function (n) { return cons.fontes[n] > 0; })
              .map(function (n) {
                return { nome: n, alvo: cons.fontes[n],
                  upsidePct: (cons.fontes[n] / cons.precoHoje - 1) * 100 };
              });
            consenso = { precoHoje: cons.precoHoje,
              alvoAtual: cons.alvoAtual,
              alvoAnterior: cons.alvoAnterior, upsidePct: upCons,
              potencialRs: p.valor * upCons / 100,
              media: cons.media, fontes: fontes };
          }
        }
        return {
          ativo: p.ativo, classe: p.classe, objetivo: p.objetivo,
          corretora: p.corretora, tipo: p.tipo, crescimento: !!p.crescimento,
          valor: p.valor, entrada: p.entrada, lucro: p.lucro,
          resultadoDia: p.resultadoDia,
          peso: patrimonio > 0 ? p.valor / patrimonio * 100 : 0,
          upsidePct: p.entrada > 0 ? p.lucro / p.entrada * 100 : null,
          colchaoPct: p.lucro > 0 && p.valor > 0
            ? p.lucro / p.valor * 100 : null,
          breakevenPct: p.lucro < 0 && p.valor > 0
            ? -p.lucro / p.valor * 100 : null,
          potencialRs: pot,
          potencialPct: pot != null && potBase > 0
            ? pot / potBase * 100 : null,
          stopGainMedio: alvoQtd > 0 ? alvoPond / alvoQtd : null,
          downsideRs: down,
          downsidePct: down != null && downBase > 0
            ? down / downBase * 100 : null,
          riscoRetorno: temRR && rrDown < 0 ? rrUp / -rrDown : null,
          ateMaximaRs: max52,
          ateMaximaPct: max52 != null && max52Base > 0
            ? max52 / max52Base * 100 : null,
          ganhoEsperadoPlanilha: ganhoPlan,
          perdaEsperadaPlanilha: perdaPlan,
          precoAtualSwing: precoSwing,
          consenso: consenso,
          consensoPct: consenso ? consenso.upsidePct : null,
          consensoRs: consenso ? consenso.potencialRs : null,
          alvoSuspeito: suspeito
        };
      });
    var ganhoBruto = posicoes.reduce(function (s, p) {
      return s + Math.max(p.lucro, 0);
    }, 0);
    var perdaBruta = posicoes.reduce(function (s, p) {
      return s + Math.min(p.lucro, 0);
    }, 0);
    posicoes.forEach(function (p) {
      p.contribuicaoPct = ganhoBruto > 0 ? p.lucro / ganhoBruto * 100 : null;
    });
    function grupo(lista) {
      return { n: lista.length,
        valor: lista.reduce(function (s, p) { return s + p.valor; }, 0),
        entrada: lista.reduce(function (s, p) { return s + p.entrada; }, 0),
        lucro: lista.reduce(function (s, p) { return s + p.lucro; }, 0) };
    }
    var ganhadoras = posicoes.filter(function (p) { return p.lucro > 0; });
    var perdedoras = posicoes.filter(function (p) { return p.lucro < 0; });
    var zeradas = posicoes.filter(function (p) { return p.lucro === 0; });
    var topGanho = ganhadoras.slice()
      .sort(function (a, b) { return b.lucro - a.lucro; }).slice(0, 5);
    function agrupar(campo) {
      var mapa = {}, ordem = [];
      posicoes.forEach(function (p) {
        var k = p[campo] || "—";
        if (!mapa[k]) {
          mapa[k] = { nome: k, n: 0, valor: 0, entrada: 0, lucro: 0,
            potencialRs: null };
          ordem.push(k);
        }
        mapa[k].n++; mapa[k].valor += p.valor;
        mapa[k].entrada += p.entrada; mapa[k].lucro += p.lucro;
        if (p.potencialRs != null)
          mapa[k].potencialRs = (mapa[k].potencialRs || 0) + p.potencialRs;
      });
      return ordem.map(function (k) {
        var g = mapa[k];
        g.upsidePct = g.entrada > 0 ? g.lucro / g.entrada * 100 : null;
        g.peso = patrimonio > 0 ? g.valor / patrimonio * 100 : 0;
        return g;
      }).sort(function (a, b) { return b.lucro - a.lucro; });
    }
    var comAlvo = posicoes.filter(function (p) {
      return p.potencialRs != null;
    });
    var semAlvo = posicoes.filter(function (p) {
      return p.potencialRs == null && !p.consenso;
    });
    var comConsenso = posicoes.filter(function (p) { return p.consenso; });
    var suspeitos = posicoes.filter(function (p) {
      return p.alvoSuspeito;
    }).map(function (p) { return p.alvoSuspeito; });
    var potencialTotal = comAlvo.length
      ? comAlvo.reduce(function (s, p) { return s + p.potencialRs; }, 0)
      : null;
    var ganhoPlanTotal = posicoes.some(function (p) {
      return p.ganhoEsperadoPlanilha != null;
    }) ? posicoes.reduce(function (s, p) {
      return s + (p.ganhoEsperadoPlanilha || 0);
    }, 0) : null;
    var downsideTotal = posicoes.some(function (p) {
      return p.downsideRs != null;
    }) ? posicoes.reduce(function (s, p) {
      return s + (p.downsideRs || 0);
    }, 0) : null;
    var perdaPlanTotal = posicoes.some(function (p) {
      return p.perdaEsperadaPlanilha != null;
    }) ? posicoes.reduce(function (s, p) {
      return s + (p.perdaEsperadaPlanilha || 0);
    }, 0) : null;
    function divergencia(calculado, planilha) {
      if (calculado == null || planilha == null || planilha === 0)
        return null;
      return (calculado / planilha - 1) * 100;
    }
    return {
      patrimonio: patrimonio,
      posicoes: posicoes,
      ganhoBruto: ganhoBruto, perdaBruta: perdaBruta,
      ganhoLiquido: ganhoBruto + perdaBruta,
      concentracaoTop5: ganhoBruto > 0
        ? topGanho.reduce(function (s, p) { return s + p.lucro; }, 0) /
          ganhoBruto * 100 : null,
      topGanho: topGanho,
      placar: { ganhadoras: grupo(ganhadoras),
        perdedoras: grupo(perdedoras), zeradas: grupo(zeradas) },
      porClasse: agrupar("classe"), porObjetivo: agrupar("objetivo"),
      temAlvo: !!(modelo && modelo.swingTemAlvo),
      comAlvo: comAlvo, semAlvo: semAlvo,
      comConsenso: comConsenso, suspeitos: suspeitos,
      consensoTotalRs: comConsenso.length
        ? comConsenso.reduce(function (s, p) {
            return s + p.consenso.potencialRs;
          }, 0) : null,
      sanidade: SANIDADE,
      lotesAbertos: lotesAbertos, lotesComAlvo: lotesComAlvo,
      potencialTotalRs: potencialTotal,
      potencialPctPatrimonio: potencialTotal != null && patrimonio > 0
        ? potencialTotal / patrimonio * 100 : null,
      downsideTotalRs: downsideTotal,
      ganhoEsperadoPlanilha: ganhoPlanTotal,
      perdaEsperadaPlanilha: perdaPlanTotal,
      divergenciaGanhoPct: divergencia(potencialTotal, ganhoPlanTotal),
      divergenciaPerdaPct: divergencia(downsideTotal, perdaPlanTotal)
    };
  }



  /* Alocação top-down com UMA base de meta por vez.
   *
   * A planilha tem duas metas que podem mandar o oposto:
   *  - oficial: aba "Referência Portfólio" (D.alocacao_classe /
   *    D.subclasses; é a base de alertas, próxima decisão, simulador
   *    de aporte e caixa parado);
   *  - simulador: meta editável da aba "Cenários"
   *    (modelo.cenarios.classes[].meta, com metaOficial ao lado).
   * Esta função monta os níveis 1 (grandes classes) e 2
   * (subclasses/objetivos sob a classe-mãe) e resolve meta, desvio,
   * ajuste e sinal comprar/vender SEMPRE pela base escolhida
   * ("oficial" é o padrão). A outra meta só aparece como referência
   * rotulada e no selo de conflito, quando os sinais divergem —
   * nunca como um segundo sinal solto na mesma tela.
   *
   * Nenhum número existente muda: nível 1 oficial reaproveita
   * atual/valor/alvo/ajuste_rs de D; folha do simulador reaproveita
   * valor/pctAtual/meta/metaOficial/ajuste da aba Cenários. Ajuste
   * da outra base é derivado (meta% x patrimônio − valor).
   * Classe sem folha no simulador (ex.: Caixa, fora da meta
   * editável) entra como complemento com metaSimulador null —
   * rotulada "sem meta no simulador", sem sinal inventado.
   * Se a aba Cenários faltar ou mudar de formato (somas fora de
   * 90–110%), temSimulador=false e a base efetiva cai para a
   * oficial: nenhum seletor quebrado. */
  function alocacaoTopDown(D, modelo, base) {
    var patr = (D && D.kpis && D.kpis.patrimonio) || 0;
    var ORDEM = ["Renda Variável", "Renda Fixa", "Multimercado",
      "Previdência", "Caixa"];
    var CLASSE_DE = { "Previdênciário": "Previdência",
      "Previdenciário": "Previdência", "Caixa BRL": "Caixa",
      "Caixa USD": "Caixa" };
    function classeMae(m) { m = txt(m); return CLASSE_DE[m] || m; }
    function sinalDe(ajuste) {
      if (ajuste == null) return null;
      return ajuste > 0 ? "comprar" : ajuste < 0 ? "vender" : "no alvo";
    }
    function ajusteDe(meta, valor) {
      return meta == null ? null : Math.round(meta / 100 * patr - valor);
    }
    function enriquecer(it, baseEfetiva) {
      it.ajusteOficial = it.ajusteOficial != null ? it.ajusteOficial
        : ajusteDe(it.metaOficial, it.valor);
      it.ajusteSimulador = it.ajusteSimulador != null ? it.ajusteSimulador
        : ajusteDe(it.metaSimulador, it.valor);
      it.sinalOficial = sinalDe(it.ajusteOficial);
      it.sinalSimulador = sinalDe(it.ajusteSimulador);
      it.conflito = (it.sinalOficial === "comprar" &&
          it.sinalSimulador === "vender") ||
        (it.sinalOficial === "vender" &&
          it.sinalSimulador === "comprar");
      it.meta = baseEfetiva === "simulador"
        ? it.metaSimulador : it.metaOficial;
      it.ajuste = baseEfetiva === "simulador"
        ? it.ajusteSimulador : it.ajusteOficial;
      it.desvio = it.meta == null ? null : it.atual - it.meta;
      it.sinal = sinalDe(it.ajuste);
      return it;
    }
    function ordemClasse(a, b) {
      var ia = ORDEM.indexOf(a), ib = ORDEM.indexOf(b);
      if (ia < 0) ia = ORDEM.length;
      if (ib < 0) ib = ORDEM.length;
      return ia - ib;
    }

    var folhasCen = (modelo && modelo.cenarios &&
      modelo.cenarios.classes) || [];
    var somaMetaSim = folhasCen.reduce(function (s, c) {
      return s + num(c.meta); }, 0);
    var somaMetaOfi = folhasCen.reduce(function (s, c) {
      return s + num(c.metaOficial); }, 0);
    var temSimulador = folhasCen.length >= 2 &&
      somaMetaSim >= 90 && somaMetaSim <= 110 &&
      somaMetaOfi >= 90 && somaMetaOfi <= 110 &&
      folhasCen.every(function (c) {
        return txt(c.classe) && txt(c.mercado) &&
          isFinite(num(c.meta)) && isFinite(num(c.metaOficial)) &&
          isFinite(num(c.pctAtual)) && isFinite(num(c.valor));
      });
    var baseEfetiva = (base === "simulador" && temSimulador)
      ? "simulador" : "oficial";

    /* Nível 2 — folhas (subclasses/objetivos). */
    var nivel2 = [];
    if (temSimulador) {
      nivel2 = folhasCen.map(function (c) {
        return { nome: txt(c.classe), classe: classeMae(c.mercado),
          atual: num(c.pctAtual), valor: num(c.valor),
          metaOficial: num(c.metaOficial),
          metaSimulador: num(c.meta),
          ajusteSimulador: Math.round(num(c.ajuste)) };
      });
    } else {
      nivel2 = (D.subclasses || []).map(function (s) {
        var nome = txt(s.sub);
        var mae = nome.indexOf("RF ") === 0 ? "Renda Fixa"
          : nome.indexOf("RV ") === 0 ? "Renda Variável" : "";
        return { nome: nome, classe: mae, atual: num(s.atual),
          valor: Math.round(patr * num(s.atual) / 100),
          metaOficial: num(s.alvo), metaSimulador: null };
      }).filter(function (f) { return f.classe; });
    }
    /* Complemento: grande classe sem folha vira a própria folha do
     * nível 2 (Multimercado/Previdência/Caixa quando não detalhadas),
     * para os dois níveis fecharem em 100% do atual. */
    var maesComFolha = {};
    nivel2.forEach(function (f) { maesComFolha[f.classe] = true; });
    (D.alocacao_classe || []).forEach(function (d) {
      var cl = classeMae(d.classe);
      if (maesComFolha[cl]) return;
      nivel2.push({ nome: cl, classe: cl, atual: num(d.atual),
        valor: num(d.valor), metaOficial: num(d.alvo),
        metaSimulador: null, ajusteOficial: num(d.ajuste_rs),
        complemento: true });
    });
    nivel2.forEach(function (f) { enriquecer(f, baseEfetiva); });
    nivel2.sort(function (a, b) {
      return ordemClasse(a.classe, b.classe) ||
        (b.atual - a.atual) || (a.nome < b.nome ? -1 : 1);
    });

    /* Nível 1 — grandes classes: atual/valor/meta oficial de D;
     * meta do simulador = soma das folhas da classe-mãe. Classe só
     * presente nas folhas entra agregada delas. */
    var porClasse = {};
    nivel2.forEach(function (f) {
      var g = porClasse[f.classe] || (porClasse[f.classe] =
        { folhas: 0, metaSimulador: 0 });
      if (!f.complemento) {
        g.folhas++; g.metaSimulador += f.metaSimulador || 0;
      }
    });
    var nivel1 = (D.alocacao_classe || []).map(function (d) {
      var cl = classeMae(d.classe), g = porClasse[cl];
      return { nome: cl, classe: cl, atual: num(d.atual),
        valor: num(d.valor), metaOficial: num(d.alvo),
        metaSimulador: (temSimulador && g && g.folhas)
          ? Math.round(g.metaSimulador * 100) / 100 : null,
        ajusteOficial: num(d.ajuste_rs) };
    });
    var vistas = {};
    nivel1.forEach(function (d) { vistas[d.classe] = true; });
    Object.keys(porClasse).forEach(function (cl) {
      if (vistas[cl]) return;
      var folhas = nivel2.filter(function (f) {
        return f.classe === cl; });
      nivel1.push({ nome: cl, classe: cl,
        atual: folhas.reduce(function (s, f) { return s + f.atual; }, 0),
        valor: folhas.reduce(function (s, f) { return s + f.valor; }, 0),
        metaOficial: folhas.reduce(function (s, f) {
          return s + (f.metaOficial || 0); }, 0),
        metaSimulador: temSimulador ? folhas.reduce(function (s, f) {
          return s + (f.metaSimulador || 0); }, 0) : null });
    });
    nivel1.forEach(function (d) { enriquecer(d, baseEfetiva); });
    nivel1.sort(function (a, b) {
      return ordemClasse(a.classe, b.classe) || (b.atual - a.atual);
    });

    var comDesvio = nivel1.filter(function (d) {
      return d.desvio != null; });
    var maiorDesvio = comDesvio.slice().sort(function (a, b) {
      return Math.abs(b.desvio) - Math.abs(a.desvio); })[0] || null;
    function soma(itens, campo) {
      return itens.reduce(function (s, i) {
        return s + (i[campo] == null ? 0 : i[campo]); }, 0);
    }
    return {
      base: baseEfetiva, basePedida: base === "simulador"
        ? "simulador" : "oficial",
      temSimulador: temSimulador, patrimonio: patr,
      nivel1: nivel1, nivel2: nivel2,
      resumo: {
        maiorDesvio: maiorDesvio,
        /* Total a realocar = soma dos ajustes positivos (compras)
         * das grandes classes na base escolhida; quando as metas
         * somam 100%, é metade da soma dos módulos dos ajustes. */
        totalRealocar: nivel1.reduce(function (s, d) {
          return s + Math.max(d.ajuste || 0, 0); }, 0),
        totalVender: nivel1.reduce(function (s, d) {
          return s + Math.abs(Math.min(d.ajuste || 0, 0)); }, 0),
        conflitosNivel1: nivel1.filter(function (d) {
          return d.conflito; }),
        conflitosNivel2: nivel2.filter(function (f) {
          return f.conflito; }),
        somaAtualNivel1: soma(nivel1, "atual"),
        somaMetaNivel1: soma(nivel1, "meta"),
        somaAtualNivel2: soma(nivel2, "atual"),
        somaMetaNivel2: soma(nivel2, "meta")
      }
    };
  }

  /* Cenários (aba "Cenários" da planilha, já normalizada pelo modelo):
   * leitura de risco/retorno para o horizonte escolhido — melhor e
   * pior cenário pelo retorno real da carteira atual, dispersão, em
   * quantos cenários a carteira atual bate "tudo no CDI" (patrimônio
   * final) e quanto a meta adiciona ou tira em cada um. São premissas
   * editáveis da planilha (simulação sem impostos/aportes), não
   * previsão — a tela rotula isso. */
  function cenariosResumo(cenarios, horizonteMeses) {
    if (!cenarios || !cenarios.cenarios || !cenarios.cenarios.length)
      return null;
    var horizontes = cenarios.patrimonioFinal.horizontes;
    var hi = horizontes.indexOf(horizonteMeses);
    if (hi < 0) hi = 0;
    /* Casa pelo nome; se o cenário foi renomeado só no cabeçalho
     * "Premissas" e os blocos de horizonte mantiveram o nome antigo,
     * casa pela ordem das linhas (mesma posição), sem inventar. */
    function doBloco(bloco, nome, i) {
      var porNome = bloco.porCenario[nome];
      if (porNome) return porNome;
      var ordem = bloco.ordemCenarios ||
        Object.keys(bloco.porCenario);
      return bloco.porCenario[ordem[i]] || null;
    }
    var linhas = cenarios.cenarios.map(function (c, i) {
      var pf = (doBloco(cenarios.patrimonioFinal, c.nome, i) || [])[hi] ||
        [null, null, null];
      var rr = (doBloco(cenarios.retornoReal, c.nome, i) || [])[hi] ||
        [null, null];
      var prem = {};
      cenarios.premissas.forEach(function (p) {
        prem[p.nome] = p.valores[i] != null ? p.valores[i] * 100 : null;
      });
      return { nome: c.nome, descricao: c.descricao,
        patrimonioAtual: pf[0], patrimonioMeta: pf[1],
        patrimonioCdi: pf[2],
        retornoRealAtual: rr[0] != null ? rr[0] * 100 : null,
        retornoRealMeta: rr[1] != null ? rr[1] * 100 : null,
        metaAdicionaRs: pf[0] != null && pf[1] != null ? pf[1] - pf[0] : null,
        bateCdi: pf[0] != null && pf[2] != null ? pf[0] > pf[2] : null,
        premissas: prem };
    });
    var comRetorno = linhas.filter(function (l) {
      return l.retornoRealAtual != null;
    });
    var ordenadas = comRetorno.slice().sort(function (a, b) {
      return b.retornoRealAtual - a.retornoRealAtual;
    });
    return {
      horizontes: horizontes, horizonte: horizontes[hi],
      linhas: linhas, classes: cenarios.classes,
      premissasNomes: cenarios.premissas.map(function (p) { return p.nome; }),
      premissasUnidades: cenarios.premissas.reduce(function (m, p) {
        m[p.nome] = p.unidade || ""; return m; }, {}),
      patrimonioHoje: cenarios.patrimonioHoje, nota: cenarios.nota,
      melhor: ordenadas[0] || null,
      pior: ordenadas[ordenadas.length - 1] || null,
      dispersaoPp: ordenadas.length > 1
        ? ordenadas[0].retornoRealAtual -
          ordenadas[ordenadas.length - 1].retornoRealAtual : null,
      bateCdi: linhas.filter(function (l) { return l.bateCdi; }).length,
      totalCenarios: linhas.length,
      metaPositiva: linhas.filter(function (l) {
        return l.metaAdicionaRs > 0;
      }).length
    };
  }

  /* Crescimento x carteira de ações do Fernando Marx (aba "Fernando"
   * da planilha, consultada diariamente na fonte). Pesos do Caio são
   * dentro do Crescimento (posições abertas, objetivo Crescimento,
   * consolidadas por ativo); pesos dele são os da fonte, sem
   * renormalizar (a soma pode não fechar 100%). Ativo sem
   * correspondência entra com peso 0 do outro lado, declarado.
   * KLBN11 dele é notional de put vendida: aparece rotulado e fora
   * do ajuste em R$ e da sobreposição (não é posição comprada
   * equivalente). Caixa dele é linha de referência, sem ajuste.
   * Sem aba "Fernando" no modelo, devolve null. */
  function fernandoResumo(modelo) {
    var F = modelo && modelo.fernando;
    if (!F || !F.acoes || !F.acoes.length) return null;
    function chave(a) {
      return String(a || "").toUpperCase().replace(/\.SA$/, "")
        .replace(/[^A-Z0-9]/g, "");
    }
    var minhas = (modelo.posicoes || []).filter(function (p) {
      return p.crescimento;
    });
    var patrimonio = minhas.reduce(function (s, p) { return s + p.valor; }, 0);
    var porChave = {}, linhas = [];
    minhas.forEach(function (p) {
      var pm = null, pmPeso = 0;
      (p.lotes || []).forEach(function (l) {
        if (l.precoMedio > 0 && l.quantidade > 0) {
          pm = (pm || 0) + l.precoMedio * l.quantidade;
          pmPeso += l.quantidade;
        }
      });
      var linha = { ativo: p.ativo, valor: p.valor, entrada: p.entrada,
        lucro: p.lucro,
        lucroPct: p.entrada > 0 ? p.lucro / p.entrada * 100 : null,
        precoMedio: pmPeso > 0 ? pm / pmPeso : null,
        pesoCaio: patrimonio > 0 ? p.valor / patrimonio * 100 : 0,
        pesoFernando: 0, precoMedioFernando: "", observacao: "",
        notional: false, caixaRef: false, temCaio: true, temFernando: false };
      porChave[chave(p.ativo)] = linha;
      linhas.push(linha);
    });
    F.acoes.forEach(function (a) {
      var k = chave(a.ativo), linha = porChave[k];
      var notional = /notional|put/i.test(a.observacao || "");
      var caixaRef = /^caixa$/i.test(a.ativo.trim());
      if (!linha) {
        linha = { ativo: a.ativo, valor: 0, entrada: 0, lucro: null,
          lucroPct: null, precoMedio: null, pesoCaio: 0,
          pesoFernando: 0, precoMedioFernando: "", observacao: "",
          notional: false, caixaRef: false,
          temCaio: false, temFernando: false };
        porChave[k] = linha;
        linhas.push(linha);
      }
      linha.pesoFernando = a.peso;
      linha.precoMedioFernando = a.detalhe || "";
      linha.observacao = a.observacao || "";
      linha.notional = notional;
      linha.caixaRef = caixaRef;
      linha.temFernando = true;
    });
    linhas.forEach(function (l) {
      l.desvio = l.pesoCaio - l.pesoFernando;
      l.ajusteRs = (l.notional || l.caixaRef) ? null
        : patrimonio * l.pesoFernando / 100 - l.valor;
    });
    var sobreposicao = linhas.filter(function (l) {
      return l.temCaio && l.temFernando && !l.notional && !l.caixaRef;
    }).reduce(function (s, l) { return s + l.pesoCaio; }, 0);
    function concentracao(pesos) {
      var ord = pesos.slice().sort(function (a, b) { return b - a; });
      function soma(n) {
        return ord.slice(0, n).reduce(function (s, v) { return s + v; }, 0);
      }
      return { top3: soma(3), top5: soma(5) };
    }
    return {
      patrimonioCrescimento: patrimonio,
      nCaio: minhas.length,
      nFernando: F.acoes.filter(function (a) {
        return !/^caixa$/i.test(a.ativo.trim());
      }).length,
      sobreposicaoPct: sobreposicao,
      ultimaConsulta: F.ultimaConsulta, fonte: F.fonte,
      somaAcoes: F.somaAcoes, somaRendaFixa: F.somaRendaFixa,
      linhas: linhas,
      soCaio: linhas.filter(function (l) {
        return l.temCaio && !l.temFernando; }),
      soFernando: linhas.filter(function (l) {
        return l.temFernando && !l.temCaio; }),
      concentracaoCaio: concentracao(linhas.filter(function (l) {
        return l.temCaio; }).map(function (l) { return l.pesoCaio; })),
      concentracaoFernando: concentracao(F.acoes.filter(function (a) {
        return !/^caixa$/i.test(a.ativo.trim());
      }).map(function (a) { return a.peso; })),
      rendaFixa: F.rendaFixa || []
    };
  }

  /* Atribuição do resultado do dia ("de onde veio o dia"): soma a
   * coluna Resultado do Dia das posições abertas do modelo, agrupada
   * por ativo (padrão), classe ou objetivo. Nenhum número novo: a
   * soma fecha com o resultado do dia exibido (diferença declarada
   * se houver, ex.: arredondamento do KPI). Com muitos grupos, os
   * maiores e menores aparecem e o meio vira "Outros (n)" — a soma
   * das barras continua fechando. Posição com resultado zero (caixa,
   * sem preço/variação no dia) fica fora das barras e é contada.
   * O % do dia é contribuição / |resultado líquido| x 100: o sinal
   * acompanha a contribuição (em dia negativo, ganho é % positivo e
   * perda é % negativo; a soma fecha em -100%, e em dia positivo em
   * +100%). Líquido menor que R$ 1 em módulo não sustenta o %: null
   * (a tela mostra —). */
  function atribuicaoDia(modelo, resultadoExibido, agrupamento, limite) {
    var posicoes = (modelo && modelo.posicoes) || [];
    var campo = agrupamento === "classe" ? "classe"
      : agrupamento === "objetivo" ? "objetivo" : "ativo";
    var grupos = {}, ordem = [], semMovimento = 0, total = 0;
    posicoes.forEach(function (pos) {
      var contrib = num(pos.resultadoDia);
      total += contrib;
      if (!contrib) { semMovimento++; return; }
      var nome = txt(pos[campo]) || "—";
      if (!grupos[nome]) {
        grupos[nome] = { nome: nome, contribuicao: 0, valor: 0, n: 0 };
        ordem.push(nome);
      }
      grupos[nome].contribuicao += contrib;
      grupos[nome].valor += num(pos.valor);
      grupos[nome].n++;
    });
    var linhas = ordem.map(function (k) { return grupos[k]; })
      .sort(function (a, b) { return b.contribuicao - a.contribuicao; });
    var max = limite > 0 ? limite : 12;
    if (linhas.length > max) {
      var metade = Math.floor(max / 2);
      var topo = linhas.slice(0, metade);
      var fundo = linhas.slice(linhas.length - (max - metade));
      var meio = linhas.slice(metade, linhas.length - (max - metade));
      var outros = { nome: "Outros", outros: true,
        contribuicao: meio.reduce(function (s2, l) {
          return s2 + l.contribuicao; }, 0),
        valor: meio.reduce(function (s2, l) { return s2 + l.valor; }, 0),
        n: meio.reduce(function (s2, l) { return s2 + l.n; }, 0) };
      linhas = topo.concat([outros], fundo);
    }
    linhas.forEach(function (l) {
      var base = l.valor - l.contribuicao;
      l.pctResultado = Math.abs(total) >= 1
        ? l.contribuicao / Math.abs(total) * 100 : null;
      l.variacaoPct = base > 0 ? l.contribuicao / base * 100 : null;
    });
    return { agrupamento: campo, total: total, linhas: linhas,
      semMovimento: semMovimento, nPosicoes: posicoes.length,
      diferenca: resultadoExibido == null ? null
        : total - num(resultadoExibido) };
  }


  /* Frescor honesto: separa hora da leitura da planilha da data do
   * último fechamento sustentada pela série. Não inventa timestamp
   * de preço por posição, porque as abas lidas não o trazem. */
  function frescorDados(entrada) {
    entrada = entrada || {};
    function dataISO(v) {
      var t = txt(v), m;
      if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
      m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      return m ? m[3] + "-" + m[2] + "-" + m[1] : null;
    }
    function diasEntre(a, b) {
      if (!a || !b) return null;
      return Math.round((Date.parse(b + "T12:00:00Z") -
        Date.parse(a + "T12:00:00Z")) / 86400000);
    }
    var lidaEm = entrada.lidaEm == null ? null : Number(entrada.lidaEm);
    if (!isFinite(lidaEm)) lidaEm = null;
    var fechamento = dataISO(entrada.ultimoFechamento || entrada.asof);
    var hoje = dataISO(entrada.hoje) ||
      (lidaEm ? new Date(lidaEm).toISOString().slice(0, 10) : null);
    var idade = diasEntre(fechamento, hoje);
    var parciais = (entrada.parciais || []).filter(Boolean);
    var estado = "ok";
    if (entrada.erro) estado = "erro";
    else if (parciais.length) estado = "parcial";
    else if (idade != null && (idade > 4 || idade < 0)) estado = "defasado";
    else if (!lidaEm || !fechamento) estado = "parcial";
    return {
      estado: estado,
      lidaEm: lidaEm,
      ultimoFechamento: fechamento,
      idadeDias: idade,
      parciais: parciais,
      erro: entrada.erro || null,
      temPrecoComTimestamp: false
    };
  }

  /* Decisão assistida de aporte: simulação de compras por classe e
   * subclasse usando a meta governante escolhida. Não há meta por
   * ativo nas fontes lidas, portanto não inventa ordem por ativo.
   * Sobra permanece em caixa; classe marcada como não mexer não
   * recebe compra e apenas dilui com o patrimônio maior. */
  function simularAporteDecisao(D, modelo, aporte, base, opcoes) {
    opcoes = opcoes || {};
    var A = alocacaoTopDown(D, modelo, base);
    var patr = A.patrimonio || 0;
    aporte = Math.max(0, Math.round(num(aporte)));
    var caixaItem = A.nivel1.filter(function (i) {
      return i.classe === "Caixa";
    })[0] || { valor: 0, atual: 0, meta: null };
    var caixaMetaRs = caixaItem.meta == null ? null
      : caixaItem.meta / 100 * (patr + aporte);
    var caixaExcedente = caixaMetaRs == null ? 0
      : Math.max(0, Math.round(caixaItem.valor - caixaMetaRs));
    var caixaUsado = opcoes.usarCaixaExcedente
      ? Math.min(caixaExcedente,
          Math.max(0, Math.round(num(opcoes.caixaUsado == null
            ? caixaExcedente : opcoes.caixaUsado))))
      : 0;
    var totalCompras = aporte + caixaUsado;
    var patrimonioDepois = patr + aporte;
    var naoMexer = {};
    (opcoes.naoMexerClasses || []).forEach(function (n) {
      naoMexer[txt(n)] = true;
    });
    var minimo = Math.max(0, Math.round(num(opcoes.minimoOrdem)));
    function valorInicial(it) {
      return it.valor - (it.classe === "Caixa" ? caixaUsado : 0);
    }
    function distribuir(itens, teto) {
      var candidatos = itens.map(function (it) {
        var inicial = valorInicial(it);
        var necessidade = it.meta == null || naoMexer[it.classe]
          ? 0 : Math.max(0, it.meta / 100 * patrimonioDepois - inicial);
        return { item: it, inicial: inicial, necessidade: necessidade,
          comprar: 0 };
      });
      var somaNec = candidatos.reduce(function (s, c) {
        return s + c.necessidade;
      }, 0);
      var disponivel = Math.min(teto, somaNec);
      candidatos.forEach(function (c) {
        c.comprar = somaNec > 0
          ? Math.floor(disponivel * c.necessidade / somaNec) : 0;
        if (minimo && c.comprar > 0 && c.comprar < minimo) c.comprar = 0;
      });
      var soma = candidatos.reduce(function (s, c) {
        return s + c.comprar;
      }, 0);
      var resto = Math.round(disponivel) - soma;
      candidatos.slice().sort(function (a, b) {
        return b.necessidade - a.necessidade;
      }).forEach(function (c) {
        if (resto <= 0 || !c.necessidade) return;
        if (minimo && c.comprar === 0 && resto < minimo) return;
        var extra = Math.min(resto,
          Math.ceil(c.necessidade) - c.comprar);
        if (extra > 0) { c.comprar += extra; resto -= extra; }
      });
      return candidatos;
    }
    var classes = distribuir(A.nivel1, totalCompras);
    var comprado = classes.reduce(function (s, c) {
      return s + c.comprar;
    }, 0);
    function ordem(c, nivel) {
      var it = c.item, depois = c.inicial + c.comprar;
      return {
        nome: it.nome, classe: it.classe, nivel: nivel,
        valorAntes: Math.round(c.inicial),
        atual: patr ? c.inicial / patr * 100 : 0,
        alvo: it.meta, comprar: c.comprar,
        valorDepois: Math.round(depois),
        pctDepois: patrimonioDepois
          ? depois / patrimonioDepois * 100 : 0,
        desvioAntes: it.meta == null ? null
          : (patr ? c.inicial / patr * 100 : 0) - it.meta,
        desvioDepois: it.meta == null ? null
          : (patrimonioDepois ? depois / patrimonioDepois * 100 : 0) -
            it.meta,
        naoMexer: !!naoMexer[it.classe],
        semMeta: it.meta == null
      };
    }
    var ordensClasse = classes.filter(function (c) {
      return c.comprar > 0;
    }).map(function (c) { return ordem(c, "classe"); })
      .sort(function (a, b) { return b.comprar - a.comprar; });
    var ordensSubclasse = [], classesSemSubclasseConsistente = [];
    classes.forEach(function (c) {
      if (!c.comprar) return;
      var folhas = A.nivel2.filter(function (f) {
        return f.classe === c.item.classe && !f.complemento &&
          f.meta != null;
      });
      if (!folhas.length) {
        classesSemSubclasseConsistente.push(c.item.nome);
        return;
      }
      var somaValorFolhas = folhas.reduce(function (t, f) {
        return t + f.valor;
      }, 0);
      var somaMetaFolhas = folhas.reduce(function (t, f) {
        return t + f.meta;
      }, 0);
      if (Math.abs(somaValorFolhas - c.item.valor) >
            Math.max(1000, patr * 0.01) ||
          (c.item.meta != null &&
            Math.abs(somaMetaFolhas - c.item.meta) > 1)) {
        classesSemSubclasseConsistente.push(c.item.nome);
        return;
      }
      distribuir(folhas, c.comprar).forEach(function (f) {
        if (f.comprar > 0) ordensSubclasse.push(ordem(f, "subclasse"));
      });
    });
    ordensSubclasse.sort(function (a, b) {
      return b.comprar - a.comprar;
    });
    var caixaDepois = Math.max(0, caixaItem.valor - caixaUsado) +
      Math.max(0, totalCompras - comprado);
    return {
      base: A.base, temSimulador: A.temSimulador,
      aporte: aporte, caixaDisponivel: Math.round(caixaItem.valor),
      caixaExcedente: caixaExcedente, caixaUsado: caixaUsado,
      totalCompras: totalCompras, comprado: comprado,
      sobra: Math.max(0, totalCompras - comprado),
      caixaDepois: Math.round(caixaDepois),
      patrimonio: patr, patrimonioDepois: patrimonioDepois,
      minimoOrdem: minimo,
      naoMexerClasses: Object.keys(naoMexer),
      ordensClasse: ordensClasse,
      ordensSubclasse: ordensSubclasse,
      classesSemSubclasseConsistente: classesSemSubclasseConsistente,
      classes: classes.map(function (c) { return ordem(c, "classe"); }),
      ativoIndividualSustentado: false
    };
  }

  /* ================= Atribuição de performance (v2.9) =================
   * Explica de onde veio o retorno SOMENTE onde a fonte sustenta:
   *
   * - Dia: a Swing traz Resultado do Dia e Valor Atual por posição
   *   aberta (classe/objetivo/moeda). Impacto de cada grupo em p.p. =
   *   contribuição R$ / patrimônio no início do dia (valor atual menos
   *   resultado do dia) x 100. A soma dos impactos + resíduo (diferença
   *   para o resultado exibido, ex.: arredondamento do KPI) fecha com
   *   o retorno do dia exibido. Caixa é uma classe como outra qualquer
   *   (inclusive com impacto zero). Agrupar por moeda mostra a
   *   contribuição das posições naquela moeda — preço e câmbio JUNTOS,
   *   porque não há série de câmbio nem retorno em moeda local.
   * - Mês/Ano: só há cota total (retorno_mensal) e benchmarks
   *   (CDI/Ibov/IPCA). A decomposição provada é aritmética:
   *   retorno = CDI do período + excesso vs. CDI (p.p.). O excesso NÃO
   *   é decomposto por classe: as abas não trazem histórico de
   *   posições/preços/fluxos por classe, e Movimentações (sem preços
   *   históricos, proventos nem câmbio) não reconstrói isso sem
   *   estimativa. R$ do mês/ano é a mesma aproximação sem fluxos já
   *   usada na Rentabilidade: base implícita = patrimônio atual /
   *   (1 + retorno); cada componente em R$ = base x p.p./100.
   * - Alocação (Brinson), seleção e câmbio puro não são separáveis em
   *   nenhum período com as séries lidas: faltam pesos e retornos de
   *   benchmark por classe no início do período, retorno local x
   *   câmbio e fluxos por classe. Eles voltam como lacuna declarada
   *   com a série necessária — nunca como número fabricado.
   * - Benchmark do dia: só Ibovespa do último fechamento (referência
   *   para Renda Variável e para o excesso total); CDI/IPCA do dia não
   *   são lidos pelo painel -> null.
   *
   * Fechamento: somaPp + residuoPp = retornoPp, tolerância de
   * 0,01 p.p. (declarada em fechamento.toleranciaPp). Perto de zero o
   * impacto em p.p. continua válido: o denominador é o patrimônio no
   * início do período, não o resultado líquido. */
  var ATR_TOL_PP = 0.01;
  function atribuicaoPerformance(D, modelo, diario, periodoId, agrupamento, opcoes) {
    D = D || {}; opcoes = opcoes || {};
    var periodo = ["dia", "mes", "ano"].indexOf(periodoId) >= 0
      ? periodoId : "dia";
    var grupo = agrupamento === "moeda" ? "moeda" : "classe";
    var posicoes = ((modelo && modelo.posicoes) || []).filter(function (p) {
      return p && isFinite(num(p.valor));
    });
    var rm = (D.retorno_mensal || []).filter(function (r) {
      return r && r.mes;
    });
    var periodos = [];
    if (posicoes.length) periodos.push({ id: "dia", label: "Dia" });
    if (rm.length) {
      periodos.push({ id: "mes", label: "Mês" });
      periodos.push({ id: "ano", label: "Ano" });
    }
    function lacunasEfeitos(mesAno) {
      return [
        { nome: "Alocação (Brinson)", estado: "lacuna",
          motivo: "sem pesos de benchmark por classe no início do período",
          serieNecessaria: "peso-alvo/benchmark e retorno do benchmark por classe em cada período" },
        { nome: "Seleção de ativo", estado: "lacuna",
          motivo: "sem retorno do benchmark de cada classe para separar do efeito peso",
          serieNecessaria: "retorno do benchmark por classe (CDI p/ RF e caixa, Ibov p/ RV) no período" },
        { nome: "Câmbio puro", estado: "lacuna",
          motivo: "resultado em R$ mistura preço em moeda local e câmbio",
          serieNecessaria: "série de câmbio (ex.: PTAX) e valor/retorno em moeda local por posição" },
        { nome: mesAno ? "Caixa (arrasto no período)" : "Caixa vs. CDI do dia",
          estado: "lacuna",
          motivo: mesAno
            ? "sem peso histórico do caixa nem rendimento do caixa no período"
            : "CDI do dia não é lido pelo painel",
          serieNecessaria: mesAno
            ? "valor do caixa no início/fim (ou diário) e CDI do período"
            : "CDI diário da carteira total" }
      ];
    }
    function contextoAtual() {
      var total = posicoes.reduce(function (s, p) { return s + num(p.valor); }, 0);
      function peso(filtro) {
        return total > 0 ? posicoes.filter(filtro).reduce(function (s, p) {
          return s + num(p.valor);
        }, 0) / total * 100 : null;
      }
      return { patrimonioAtual: total,
        caixaPesoAtualPct: peso(function (p) { return p.classe === "Caixa"; }),
        moedaEstrangeiraPesoAtualPct: peso(function (p) {
          var m = txt(p.moeda).toLowerCase();
          return m && m.indexOf("real") !== 0 && m !== "brl";
        }) };
    }
    if (!periodos.length || !periodos.some(function (p) {
      return p.id === periodo;
    })) {
      return { estado: "vazio", periodo: periodo, periodos: periodos,
        agrupamento: grupo, linhas: [], retornoPp: null,
        fechamento: null, efeitosNaoSeparaveis: lacunasEfeitos(periodo !== "dia"),
        contextoAtual: contextoAtual(),
        motivo: "sem posições abertas nem série mensal para atribuir" };
    }

    if (periodo === "dia") {
      var totalRs = posicoes.reduce(function (s, p) {
        return s + num(p.resultadoDia);
      }, 0);
      var base = posicoes.reduce(function (s, p) {
        return s + num(p.valor) - num(p.resultadoDia);
      }, 0);
      if (!(base > 0)) {
        return { estado: "lacuna", periodo: periodo, periodos: periodos,
          agrupamento: grupo, linhas: [], retornoPp: null,
          fechamento: null, efeitosNaoSeparaveis: lacunasEfeitos(false),
          contextoAtual: contextoAtual(),
          motivo: "patrimônio no início do dia não positivo nas posições lidas" };
      }
      var exibido = opcoes.resultadoExibido == null
        ? totalRs : num(opcoes.resultadoExibido);
      var retornoPp = exibido / base * 100;
      var alvos = opcoes.alvosClasse || {};
      if (!Object.keys(alvos).length && modelo && modelo.alvos) {
        (modelo.alvos.classes || []).forEach(function (a) {
          var v = num(a.alvo);
          alvos[a.classe] = v > 0 && v <= 1.5 ? v * 100 : v;
        });
      }
      var ibovDia = diario && diario.ibovHoje != null
        ? num(diario.ibovHoje) : null;
      var mapa = {}, ordem = [];
      posicoes.forEach(function (p) {
        var nome = grupo === "moeda"
          ? (txt(p.moeda) || "Moeda não informada")
          : (txt(p.classe) || "—");
        if (!mapa[nome]) {
          mapa[nome] = { nome: nome, contribuicaoRs: 0, valor: 0,
            valorInicio: 0, n: 0, ativos: [] };
          ordem.push(nome);
        }
        var l = mapa[nome];
        l.contribuicaoRs += num(p.resultadoDia);
        l.valor += num(p.valor);
        l.valorInicio += num(p.valor) - num(p.resultadoDia);
        l.n++;
        l.ativos.push({ ativo: p.ativo, classe: p.classe || "—",
          moeda: txt(p.moeda) || "Moeda não informada",
          objetivo: p.objetivo || "—", valor: num(p.valor),
          contribuicaoRs: num(p.resultadoDia),
          impactoPp: num(p.resultadoDia) / base * 100 });
      });
      var linhas = ordem.map(function (k) {
        var l = mapa[k];
        l.impactoPp = l.contribuicaoRs / base * 100;
        l.pesoInicioPct = l.valorInicio / base * 100;
        l.retornoGrupoPct = l.valorInicio > 0
          ? l.contribuicaoRs / l.valorInicio * 100 : null;
        l.alvoPct = grupo === "classe" && alvos[l.nome] != null
          ? num(alvos[l.nome]) : null;
        l.desvioPesoPp = l.alvoPct == null
          ? null : l.pesoInicioPct - l.alvoPct;
        if (grupo === "classe" && l.nome === "Renda Variável" &&
            ibovDia != null) {
          l.benchmark = { nome: "Ibovespa (último fechamento)",
            retornoPct: ibovDia,
            excessoGrupoPp: l.retornoGrupoPct == null
              ? null : l.retornoGrupoPct - ibovDia };
        } else if (grupo === "classe" &&
            ["Renda Fixa", "Caixa", "Previdência"].indexOf(l.nome) >= 0) {
          l.benchmark = { nome: "CDI do dia", retornoPct: null,
            excessoGrupoPp: null,
            motivo: "CDI do dia não é lido pelo painel" };
        } else {
          l.benchmark = null;
        }
        l.ativos.sort(function (a, b) {
          return b.contribuicaoRs - a.contribuicaoRs;
        });
        return l;
      }).sort(function (a, b) { return b.impactoPp - a.impactoPp; });
      var somaPp = linhas.reduce(function (s, l) {
        return s + l.impactoPp;
      }, 0);
      var residuoPp = retornoPp - somaPp;
      return { estado: "ok", periodo: periodo, periodos: periodos,
        agrupamento: grupo,
        rotuloPeriodo: "Dia" + (diario && diario.ultimoFechamento
          ? " · último fechamento " + diario.ultimoFechamento : ""),
        denominador: "p.p. do patrimônio no início do dia",
        baseRs: base, totalRs: totalRs, resultadoExibidoRs: exibido,
        retornoPp: retornoPp, linhas: linhas,
        benchmarks: { ibov: ibovDia, cdi: null, ipca: null,
          excessoIbovPp: ibovDia == null ? null : retornoPp - ibovDia,
          excessoCdiPp: null },
        fechamento: { somaPp: somaPp, residuoPp: residuoPp,
          alvoPp: retornoPp, toleranciaPp: ATR_TOL_PP,
          fecha: Math.abs(somaPp + residuoPp - retornoPp) <= ATR_TOL_PP },
        semMovimento: posicoes.filter(function (p) {
          return !num(p.resultadoDia);
        }).length,
        nPosicoes: posicoes.length,
        efeitosNaoSeparaveis: lacunasEfeitos(false),
        contextoAtual: contextoAtual() };
    }

    /* Mês / Ano: decomposição aritmética contra o CDI, excesso sem
     * decomposição por classe (lacuna declarada). */
    var ultimoMes = rm[rm.length - 1].mes;
    var de = periodo === "mes" ? ultimoMes : ultimoMes.slice(0, 4) + "-01";
    var esperados = periodo === "mes"
      ? 1 : +ultimoMes.slice(5, 7);
    var r = periodoResumo(D, de, ultimoMes);
    if (r.carteira == null) {
      return { estado: "lacuna", periodo: periodo, periodos: periodos,
        agrupamento: grupo, linhas: [], retornoPp: null,
        fechamento: null, efeitosNaoSeparaveis: lacunasEfeitos(true),
        contextoAtual: contextoAtual(),
        motivo: "série mensal sem retorno no período" };
    }
    var patrimonio = num((D.kpis || {}).patrimonio);
    var baseImp = patrimonio > 0 && r.carteira > -100
      ? patrimonio / (1 + r.carteira / 100) : null;
    function rsAprox(pp) {
      return baseImp == null || pp == null ? null : baseImp * pp / 100;
    }
    var linhasMA = [];
    if (r.cdi != null) {
      linhasMA.push({ nome: "CDI no período (base)",
        impactoPp: r.cdi, contribuicaoRs: rsAprox(r.cdi),
        rsAproximado: true, lacuna: false, ativos: [] });
      linhasMA.push({ nome: "Excesso vs. CDI — não decomposto",
        impactoPp: r.carteira - r.cdi,
        contribuicaoRs: rsAprox(r.carteira - r.cdi),
        rsAproximado: true, lacuna: true, ativos: [],
        motivo: "sem histórico de posições/preços/fluxos por classe no período" });
    } else {
      linhasMA.push({ nome: "Retorno da cota — não decomposto",
        impactoPp: r.carteira, contribuicaoRs: rsAprox(r.carteira),
        rsAproximado: true, lacuna: true, ativos: [],
        motivo: "CDI do período indisponível na série lida" });
    }
    var somaMA = linhasMA.reduce(function (s, l) {
      return s + l.impactoPp;
    }, 0);
    var residuoMA = r.carteira - somaMA;
    return { estado: "ok", periodo: periodo, periodos: periodos,
      agrupamento: grupo, de: de, ate: ultimoMes,
      meses: r.meses, mesesEsperados: esperados,
      completo: r.meses >= esperados && de >= rm[0].mes,
      rotuloPeriodo: (periodo === "mes" ? "Mês " : "Ano até ") + ultimoMes,
      denominador: "p.p. do retorno da cota no período",
      baseRs: baseImp, baseAproximada: true,
      totalRs: rsAprox(r.carteira), retornoPp: r.carteira,
      linhas: linhasMA,
      benchmarks: { cdi: r.cdi, ibov: r.ibov, ipca: r.ipca,
        ipcaAte: r.ipcaAte, ganhoReal: r.ganhoReal,
        excessoCdiPp: r.cdi == null ? null : r.carteira - r.cdi,
        excessoIbovPp: r.ibov == null ? null : r.carteira - r.ibov },
      fechamento: { somaPp: somaMA, residuoPp: residuoMA,
        alvoPp: r.carteira, toleranciaPp: ATR_TOL_PP,
        fecha: Math.abs(somaMA + residuoMA - r.carteira) <= ATR_TOL_PP },
      efeitosNaoSeparaveis: lacunasEfeitos(true),
      serieNecessariaClasse: "valor por classe no início/fim de cada mês (ou diário), fluxos por classe, retorno do benchmark por classe e câmbio do período",
      contextoAtual: contextoAtual() };
  }

  var api = { criar: criar, comporRetornos: comporRetornos,
    periodoResumo: periodoResumo, diarioResumo: diarioResumo,
    crescimentoResumo: crescimentoResumo, simularAporte: simularAporte,
    swingResumo: swingResumo, caixaParado: caixaParado, irSwingResumo: irSwingResumo, paridade: paridade,
    periodosPerformance: periodosPerformance, riscoSerie: riscoSerie,
    crescimentoPerformance: crescimentoPerformance,
    crescimentoCotaResumo: crescimentoCotaResumo,
    performanceResumo: performanceResumo, upsideResumo: upsideResumo,
    cenariosResumo: cenariosResumo,
    alocacaoTopDown: alocacaoTopDown, fernandoResumo: fernandoResumo,
    riscoPortfolio: riscoPortfolio,
    rentabilidadeResumo: rentabilidadeResumo,
    atribuicaoDia: atribuicaoDia, atribuicaoPerformance: atribuicaoPerformance,
    frescorDados: frescorDados,
    simularAporteDecisao: simularAporteDecisao };
  raiz.CarteiraCalculo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
