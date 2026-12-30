/* Modelo de dados do Painel da Carteira (Fase 1 da migração v2).
 *
 * Converte as abas cruas da planilha num modelo normalizado (posições com
 * lotes, série de rentabilidade, alvos, movimentações, Crescimento) e prepara
 * as abas que o cálculo atual consome: descarte da linha viva futura e
 * zeragem do Resultado do Dia com a bolsa fechada — exatamente as regras que
 * antes viviam inline no loader, sem mudar nenhum número.
 *
 * Regras do Caio, nomeadas:
 *  - swingAberto: só Status "Aberto" conta como posição;
 *  - crescimentoSeparado: objetivo "Crescimento" é classe própria de decisão,
 *    separado da renda variável de longo prazo;
 *  - lotesConsolidados: visões por ativo somam os lotes abertos.
 *
 * Vanilla, sem build: window.CarteiraModelo no navegador, module.exports em Node. */
(function (raiz) {
  "use strict";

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
  function serialParaISO(s) {
    if (typeof s !== "number" || !isFinite(s)) return null;
    var d = new Date(Date.UTC(1899, 11, 30) + Math.round(s) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function indice(cab, nome) {
    for (var i = 0; i < cab.length; i++) if (txt(cab[i]) === nome) return i;
    return -1;
  }
  function cabecalho(v) {
    return (v && v[0] || []).map(function (h) { return txt(h); });
  }
  /* Colunas opcionais da Swing para a aba Upside, pelos nomes reais da
   * planilha ("Stop Gain" é o preço-alvo). Reconhece só nomes
   * inequívocos, normalizando acento/caixa/pontuação; "Objetivo
   * Alocação" e qualquer coluna com "%" nunca casam. Ausente = -1 e o
   * painel segue exatamente como antes. */
  var VARIANTES_UPSIDE = {
    stopGain: ["stopgain", "precoalvo", "alvo", "precojusto", "target"],
    stopLoss: ["stoploss", "stop"],
    precoAtual: ["precoatual"],
    posicaoFinal: ["posicaofinal"],
    ganhoEsperado: ["ganhoesperado"],
    perdaEsperada: ["perdaesperada"],
    high52: ["high52", "maxima52", "max52semanas"],
    low52: ["low52", "minima52", "min52semanas"]
  };
  function normalizarNome(s) {
    return txt(s).toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }
  function indiceVariantes(cab, nomes) {
    for (var i = 0; i < cab.length; i++) {
      if (txt(cab[i]).indexOf("%") >= 0) continue;
      if (nomes.indexOf(normalizarNome(cab[i])) >= 0) return i;
    }
    return -1;
  }
  function indiceAlvo(cab) {
    return indiceVariantes(cab, VARIANTES_UPSIDE.stopGain);
  }

  var REGRAS = {
    swingAberto: function (status) { return txt(status) === "Aberto"; },
    crescimentoSeparado: function (objetivo) { return txt(objetivo) === "Crescimento"; },
    // LFTS11 conta como Renda Variável (mesma regra do cálculo atual).
    ativosRvForcados: ["LFTS11"],
    classeDeMercado: { "Previdênciário": "Previdência",
      "Previdenciário": "Previdência", "Caixa BRL": "Caixa", "Caixa USD": "Caixa" }
  };

  /* Prepara as abas para o cálculo atual, com as mesmas regras do loader:
   * 1) bolsa fechada zera Resultado do Dia (B3 p/ Real, NY p/ Dolar);
   * 2) linha viva com data futura sai da Rentabilidade e da Cota Crescimento.
   * opcoes: { hojeSerial: number, mercado: {b3: bool, ny: bool} }.
   * Não muta a entrada; devolve cópia rasa das linhas alteradas. */
  function prepararAbas(abas, opcoes) {
    opcoes = opcoes || {};
    var saida = {};
    Object.keys(abas || {}).forEach(function (nome) {
      saida[nome] = (abas[nome] || []).map(function (r) {
        return Array.isArray(r) ? r.slice() : r;
      });
    });
    var M = opcoes.mercado || { b3: true, ny: true };
    var sv = saida["Swing"] || [[]], sh = sv[0] || [];
    var cR = indice(sh, "Resultado do Dia"),
        cP = indice(sh, "Resultado % do Dia"),
        cM = indice(sh, "Moeda de Compra");
    if (cR >= 0) {
      for (var i = 1; i < sv.length; i++) {
        var r = sv[i]; if (!r) continue;
        var usd = cM >= 0 && txt(r[cM]).toLowerCase().indexOf("dolar") === 0;
        if (usd ? !M.ny : !M.b3) {
          if (r.length > cR) r[cR] = 0;
          if (cP >= 0 && r.length > cP) r[cP] = 0;
        }
      }
    }
    if (typeof opcoes.hojeSerial === "number") {
      ["Rentabilidade", "Cota Crescimento"].forEach(function (nome) {
        var v = saida[nome];
        if (!v || !v.length) return;
        saida[nome] = [v[0]].concat(v.slice(1).filter(function (row) {
          return !(typeof row[0] === "number" && row[0] > opcoes.hojeSerial);
        }));
      });
    }
    return saida;
  }

  /* Modelo normalizado a partir das abas já preparadas. Só estrutura:
   * nenhum KPI novo é calculado aqui (isso é a Fase 2). */
  function normalizar(abas) {
    var modelo = { posicoes: [], lotes: [], rentabilidade: [],
      alvos: { classes: [], subclasses: [] }, movimentacoes: [],
      crescimento: { dias: [], fluxos: [] }, swingTemAlvo: false,
      precoAlvo: [], cenarios: null, fernando: null };

    var sv = abas["Swing"] || [[]], sh = cabecalho(sv);
    var iA = indice(sh, "Ativo"), iS = indice(sh, "Status"),
        iM = indice(sh, "Mercado"), iT = indice(sh, "Tipo de Ativo"),
        iO = indice(sh, "Objetivo Alocação"), iC = indice(sh, "Corretora"),
        iR = indice(sh, "Região"), iMo = indice(sh, "Moeda de Compra"),
        iV = indice(sh, "Valor Atual"), iE = indice(sh, "Valor de Entrada"),
        iL = indice(sh, "Lucro Consolidado"), iD = indice(sh, "Resultado do Dia"),
        iQ = indice(sh, "Quantidade"), iP = indice(sh, "Preço Médio"),
        iDE = indice(sh, "Data de Entrada"),
        iSG = indiceVariantes(sh, VARIANTES_UPSIDE.stopGain),
        iSL = indiceVariantes(sh, VARIANTES_UPSIDE.stopLoss),
        iPA = indiceVariantes(sh, VARIANTES_UPSIDE.precoAtual),
        iPF = indiceVariantes(sh, VARIANTES_UPSIDE.posicaoFinal),
        iGE = indiceVariantes(sh, VARIANTES_UPSIDE.ganhoEsperado),
        iPE = indiceVariantes(sh, VARIANTES_UPSIDE.perdaEsperada),
        iH52 = indiceVariantes(sh, VARIANTES_UPSIDE.high52),
        iL52 = indiceVariantes(sh, VARIANTES_UPSIDE.low52);
    modelo.swingTemAlvo = iSG >= 0;
    var porAtivo = {}, ordem = [];
    sv.slice(1).forEach(function (r) {
      var ativoBruto = txt(r[iA]);
      if (!ativoBruto) return;
      var lote = {
        ativo: nomeAtivo(ativoBruto), ativoBruto: ativoBruto,
        status: txt(r[iS]), aberto: REGRAS.swingAberto(r[iS]),
        mercado: txt(r[iM]), tipo: txt(r[iT]), objetivo: txt(r[iO]),
        corretora: txt(r[iC]), regiao: txt(r[iR]), moeda: txt(r[iMo]),
        valor: num(r[iV]), entrada: num(r[iE]), lucro: num(r[iL]),
        resultadoDia: num(r[iD]),
        quantidade: iQ >= 0 ? num(r[iQ]) : null,
        precoMedio: iP >= 0 ? num(r[iP]) : null,
        dataEntrada: iDE >= 0 ? serialParaISO(r[iDE]) : null,
        stopGain: iSG >= 0 && num(r[iSG]) > 0 ? num(r[iSG]) : null,
        stopLoss: iSL >= 0 && num(r[iSL]) > 0 ? num(r[iSL]) : null,
        precoAtual: iPA >= 0 && num(r[iPA]) > 0 ? num(r[iPA]) : null,
        posicaoFinal: iPF >= 0 && num(r[iPF]) > 0 ? num(r[iPF]) : null,
        ganhoEsperado: iGE >= 0 && r[iGE] !== "" && r[iGE] != null
          ? num(r[iGE]) : null,
        perdaEsperada: iPE >= 0 && r[iPE] !== "" && r[iPE] != null
          ? num(r[iPE]) : null,
        high52: iH52 >= 0 && num(r[iH52]) > 0 ? num(r[iH52]) : null,
        low52: iL52 >= 0 && num(r[iL52]) > 0 ? num(r[iL52]) : null
      };
      if (REGRAS.ativosRvForcados.indexOf(lote.ativo.toUpperCase()) >= 0) {
        lote.mercado = "Renda Variável";
      }
      lote.classe = REGRAS.classeDeMercado[lote.mercado] || lote.mercado;
      lote.crescimento = REGRAS.crescimentoSeparado(lote.objetivo);
      modelo.lotes.push(lote);
      if (!lote.aberto) return;
      var p = porAtivo[ativoBruto];
      if (!p) {
        p = porAtivo[ativoBruto] = {
          ativo: lote.ativo, ativoBruto: ativoBruto, classe: lote.classe,
          mercado: lote.mercado, tipo: lote.tipo, objetivo: lote.objetivo,
          corretora: lote.corretora, regiao: lote.regiao, moeda: lote.moeda,
          crescimento: lote.crescimento, valor: 0, entrada: 0, lucro: 0,
          resultadoDia: 0, lotes: []
        };
        ordem.push(ativoBruto);
      }
      p.valor += lote.valor; p.entrada += lote.entrada;
      p.lucro += lote.lucro; p.resultadoDia += lote.resultadoDia;
      p.lotes.push(lote);
    });
    modelo.posicoes = ordem.map(function (k) { return porAtivo[k]; })
      .sort(function (a, b) { return b.valor - a.valor; });

    var rv = abas["Rentabilidade"] || [[]], rh = cabecalho(rv);
    var rD = indice(rh, "Data"), rC = indice(rh, "Valor da Cota"),
        rT = indice(rh, "Total"), rI = indice(rh, "Preço iBOV"),
        rA = indice(rh, "Aporte Total");
    modelo.rentabilidade = rv.slice(1)
      .filter(function (r) { return typeof r[rD] === "number"; })
      .map(function (r) {
        return { data: serialParaISO(r[rD]), serial: r[rD], cota: num(r[rC]),
          total: num(r[rT]), ibov: num(r[rI]) || null,
          aporteTotal: num(r[rA]) || null };
      })
      .sort(function (a, b) { return a.serial - b.serial; });

    var ref = abas["Referência Portfólio"] || [];
    var classesVistas = {};
    ref.slice(1).forEach(function (r) {
      var merc = txt(r[0]);
      if (!merc) return;
      var classe = REGRAS.classeDeMercado[merc] || merc;
      var alvo = num(r[1]), objetivo = txt(r[2]), fracao = num(r[3]);
      if (!classesVistas[classe]) {
        classesVistas[classe] = true;
        modelo.alvos.classes.push({ classe: classe, alvo: alvo });
      }
      if ((classe === "Renda Fixa" || classe === "Renda Variável") && objetivo) {
        modelo.alvos.subclasses.push({ classe: classe, objetivo: objetivo,
          fracao: fracao, alvo: Math.round(alvo * fracao * 1e6) / 1e6 });
      }
    });

    var mv = abas["Movimentações"] || [[]], mh = cabecalho(mv);
    var mD = indice(mh, "Data"), mA = indice(mh, "Ativo"),
        mO = indice(mh, "Operação"), mQ = indice(mh, "Quantidade"),
        mP = indice(mh, "Preço"), mV = indice(mh, "Valor Líquido R$"),
        mC = indice(mh, "Corretora");
    modelo.movimentacoes = mv.slice(1)
      .filter(function (r) { return typeof r[mD] === "number"; })
      .map(function (r) {
        return { data: serialParaISO(r[mD]), serial: r[mD],
          ativo: nomeAtivo(r[mA]), ativoBruto: txt(r[mA]),
          operacao: txt(r[mO]), quantidade: num(r[mQ]), preco: num(r[mP]),
          liquido: num(r[mV]), corretora: txt(r[mC]) };
      })
      .sort(function (a, b) { return a.serial - b.serial; });

    var cv = abas["Cota Crescimento"] || [[]], ch = cabecalho(cv);
    var cD = indice(ch, "Data"), cP = indice(ch, "Patrimônio Crescimento (R$)"),
        cA = indice(ch, "Aporte/resgate na classe (R$)"),
        cC = indice(ch, "Valor da cota (R$)");
    modelo.crescimento.dias = cv.slice(1)
      .filter(function (r) { return typeof r[cD] === "number"; })
      .map(function (r) {
        return { data: serialParaISO(r[cD]), serial: r[cD],
          patrimonio: num(r[cP]), fluxo: num(r[cA]), cota: num(r[cC]) };
      })
      .sort(function (a, b) { return a.serial - b.serial; });

    var fv = abas["Fluxos Crescimento"] || [[]], fh = cabecalho(fv);
    var fD = indice(fh, "Data"), fV = indice(fh, "Fluxo Crescimento (R$)"),
        fT = indice(fh, "Tipo"), fO = indice(fh, "Observações");
    modelo.crescimento.fluxos = fv.slice(1)
      .filter(function (r) { return typeof r[fD] === "number"; })
      .map(function (r) {
        return { data: serialParaISO(r[fD]), serial: r[fD], valor: num(r[fV]),
          tipo: txt(r[fT]), observacoes: fO >= 0 ? txt(r[fO]) : "" };
      })
      .sort(function (a, b) { return a.serial - b.serial; });

    modelo.precoAlvo = normalizarPrecoAlvo(abas["Preço Alvo"]);
    modelo.cenarios = normalizarCenarios(abas["Cenários"]);
    modelo.fernando = normalizarFernando(abas["Fernando"]);

    return modelo;
  }


  /* Aba "Preço Alvo": consenso de analistas por ticker. Colunas por
   * nome de cabeçalho; fontes (TC/BTG/Caio/Reuters/Warren) são preços-
   * alvo quando numéricos. Percentuais da planilha vêm como fração. */
  function normalizarPrecoAlvo(rows) {
    if (!rows || rows.length < 2) return [];
    var cab = cabecalho(rows);
    var iA = indice(cab, "Ativo"), iPH = indice(cab, "Preço Hoje"),
        iAA = indice(cab, "Alvo Atual"), iAP = indice(cab, "Alvo Anterior"),
        iUA = indice(cab, "Upside Atual"), iM = indice(cab, "Média");
    if (iA < 0 || iAA < 0) return [];
    var fontes = ["TC", "BTG", "Caio", "Reuters", "Warren"].map(function (n) {
      return { nome: n, i: indice(cab, n) };
    }).filter(function (f) { return f.i >= 0; });
    return rows.slice(1).filter(function (r) { return txt(r[iA]); })
      .map(function (r) {
        var fs = {};
        fontes.forEach(function (f) {
          fs[f.nome] = num(r[f.i]) > 0 ? num(r[f.i]) : null;
        });
        return { ativo: nomeAtivo(r[iA]), ativoBruto: txt(r[iA]),
          precoHoje: iPH >= 0 && num(r[iPH]) > 0 ? num(r[iPH]) : null,
          alvoAtual: num(r[iAA]) > 0 ? num(r[iAA]) : null,
          alvoAnterior: iAP >= 0 && num(r[iAP]) > 0 ? num(r[iAP]) : null,
          upsidePlanilha: iUA >= 0 && r[iUA] !== "" && r[iUA] != null
            ? num(r[iUA]) * 100 : null,
          media: iM >= 0 && num(r[iM]) > 0 ? num(r[iM]) : null,
          fontes: fs };
      });
  }

  /* Aba "Cenários": simulador da planilha, lido por RÓTULOS de bloco
   * (não por linha fixa). Percentuais vêm como fração. Devolve null se
   * os blocos essenciais não forem reconhecidos — a seção some da tela
   * com aviso, sem quebrar o painel. */
  function normalizarCenarios(rows) {
    if (!rows || rows.length < 10) return null;
    function cel(r, c) { return rows[r] && rows[r][c] != null ? rows[r][c] : ""; }
    function achaRotulo(rotulo, comeca) {
      for (var i = 0; i < rows.length; i++) {
        var v = txt(cel(i, 0));
        if (comeca ? v.indexOf(rotulo) === 0 : v === rotulo) return i;
      }
      return -1;
    }
    /* Blocos podem se mover e até encostar (sem linha em branco):
     * cada leitura para no rótulo do bloco seguinte. */
    function ehRotuloBloco(nome) {
      return nome === "Premissas" || nome === "Classe" ||
        nome.indexOf("Patrimônio final") === 0 ||
        nome.indexOf("Retorno real") === 0 ||
        nome.indexOf("Patrimônio hoje") === 0;
    }
    var iPrem = achaRotulo("Premissas");
    if (iPrem < 0) return null;
    /* Nome e número de cenários são dinâmicos: cada coluna a partir
     * da C com nome no cabeçalho "Premissas" é um cenário, na sua
     * coluna real — coluna vazia no meio (cenário removido) não
     * desloca os valores dos seguintes. */
    var nomes = [], colunas = [];
    for (var c = 2; c < (rows[iPrem] || []).length; c++) {
      if (txt(cel(iPrem, c))) {
        nomes.push(txt(cel(iPrem, c))); colunas.push(c);
      }
    }
    if (!nomes.length) return null;
    var premissas = [], descricoes = nomes.map(function () { return ""; });
    for (var r = iPrem + 1; r < rows.length; r++) {
      var nome = txt(cel(r, 0));
      if (!nome || ehRotuloBloco(nome)) break;
      if (nome === "O que é") {
        descricoes = colunas.map(function (col) {
          return txt(cel(r, col)); });
        continue;
      }
      premissas.push({ nome: nome, unidade: txt(cel(r, 1)),
        valores: colunas.map(function (col) {
          var v = cel(r, col);
          return typeof v === "number" ? v : null;
        }) });
    }
    var classes = [], iCl = achaRotulo("Classe");
    if (iCl >= 0) {
      for (r = iCl + 1; r < rows.length; r++) {
        nome = txt(cel(r, 0));
        if (!nome || nome === "Total" || ehRotuloBloco(nome)) break;
        classes.push({ classe: nome, mercado: txt(cel(r, 1)),
          valor: num(cel(r, 2)), pctAtual: num(cel(r, 3)) * 100,
          meta: num(cel(r, 4)) * 100, metaOficial: num(cel(r, 5)) * 100,
          ajuste: num(cel(r, 6)) });
      }
    }
    function blocoHorizontes(rotulo, colunasPorHorizonte) {
      var i = achaRotulo(rotulo, true);
      if (i < 0) return null;
      var horizontes = [];
      for (var c = 1; c < (rows[i] || []).length; c++) {
        var m = txt(cel(i, c)).match(/(\d+)\s*meses/);
        if (m) horizontes.push({ meses: +m[1], col: c });
      }
      if (!horizontes.length) return null;
      var porCenario = {}, ordemCenarios = [];
      for (var r = i + 2; r < rows.length; r++) {
        var nomeC = txt(cel(r, 0));
        if (!nomeC || ehRotuloBloco(nomeC)) break;
        ordemCenarios.push(nomeC);
        porCenario[nomeC] = horizontes.map(function (h) {
          var vals = [];
          for (var k = 0; k < colunasPorHorizonte; k++) {
            var v = cel(r, h.col + k);
            vals.push(typeof v === "number" ? v : null);
          }
          return vals;
        });
      }
      return { horizontes: horizontes.map(function (h) { return h.meses; }),
        porCenario: porCenario, ordemCenarios: ordemCenarios };
    }
    var patrimonioFinal = blocoHorizontes("Patrimônio final", 3);
    var retornoReal = blocoHorizontes("Retorno real", 2);
    if (!classes.length || !patrimonioFinal || !retornoReal) return null;
    var iPat = achaRotulo("Patrimônio hoje", true);
    return {
      cenarios: nomes.map(function (n, i) {
        return { nome: n, descricao: descricoes[i] || "" };
      }),
      premissas: premissas, classes: classes,
      patrimonioFinal: patrimonioFinal, retornoReal: retornoReal,
      patrimonioHoje: iPat >= 0 ? num(cel(iPat, 1)) || null : null,
      nota: txt(cel(1, 0))
    };
  }


  /* Aba "Fernando": cópia consultada diariamente da carteira do
   * Fernando Marx (SharePoint), gravada na planilha do Caio por
   * automação. Lida por RÓTULOS de bloco; % Alocado em pontos
   * percentuais (26 = 26%; valor <= 1 é fração). Devolve null se os
   * blocos não forem reconhecidos — a aba do painel mostra aviso. */
  function normalizarFernando(rows) {
    if (!rows || rows.length < 5) return null;
    function cel(r, c) { return rows[r] && rows[r][c] != null ? rows[r][c] : ""; }
    function pctAlocado(v) {
      if (typeof v === "string" && v.indexOf("%") >= 0) return num(v);
      var n = num(v);
      return n > 0 && n <= 1 ? n * 100 : n;
    }
    var meta = {};
    rows.forEach(function (r) {
      var k = txt(r && r[0]);
      if (k === "Fonte" || k === "Aba de origem" ||
          k === "Última consulta") meta[k] = txt(r[1]);
    });
    function bloco(rotulo, colObs) {
      var i = -1;
      for (var r = 0; r < rows.length; r++)
        if (txt(cel(r, 0)) === rotulo) { i = r; break; }
      if (i < 0) return null;
      var itens = [];
      for (r = i + 2; r < rows.length; r++) {
        var nome = txt(cel(r, 0));
        if (!nome) break;
        if (nome.indexOf("Histórico") === 0 ||
            nome.indexOf("Renda Fixa —") === 0 ||
            nome.indexOf("Ações —") === 0) break;
        itens.push({ ativo: nome, detalhe: txt(cel(r, 1)),
          peso: pctAlocado(cel(r, 2)),
          observacao: colObs ? txt(cel(r, 3)) : "" });
      }
      return itens;
    }
    var acoes = bloco("Ações — composição atual", true);
    var rendaFixa = bloco("Renda Fixa — composição atual", false);
    if (!acoes || !acoes.length) return null;
    return { fonte: meta["Fonte"] || "", origem: meta["Aba de origem"] || "",
      ultimaConsulta: meta["Última consulta"] || "",
      acoes: acoes, rendaFixa: rendaFixa || [],
      somaAcoes: acoes.reduce(function (s, a) { return s + a.peso; }, 0),
      somaRendaFixa: (rendaFixa || []).reduce(function (s, a) {
        return s + a.peso; }, 0) };
  }

  /* Ponto único do loader: prepara as abas e já entrega o modelo. */
  function preparar(abas, opcoes) {
    var prontas = prepararAbas(abas, opcoes);
    return { abas: prontas, modelo: normalizar(prontas) };
  }

  var api = { REGRAS: REGRAS, prepararAbas: prepararAbas,
    normalizar: normalizar, preparar: preparar, nomeAtivo: nomeAtivo,
    serialParaISO: serialParaISO, indiceAlvo: indiceAlvo,
    normalizarPrecoAlvo: normalizarPrecoAlvo,
    normalizarCenarios: normalizarCenarios,
    normalizarFernando: normalizarFernando };
  raiz.CarteiraModelo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
