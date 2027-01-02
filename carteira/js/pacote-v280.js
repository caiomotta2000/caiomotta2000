/* Pacote v2.8 — regras puras das 16 frentes. Sem fonte inventada:
 * cada função recebe só dado sustentado ou entrada local declarada. */
(function (raiz) {
  "use strict";
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function r0(v) { return Math.round(n(v)); }
  function r1(v) { return Math.round(n(v) * 10) / 10; }
  function txt(v) { return String(v == null ? "" : v).trim(); }
  function norm(v) { return txt(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, n(v))); }

  function padraoLocal() {
    return { schemaVersion: 1,
      liberdade: { salarioBase: 0, custoEstrutural: 0, gratificacaoPct: 40,
        aporteMensal: 0, retornoReal: 5, horizonteAnos: 10, retiradaPct: 4 },
      aportes: { metaAnual: 0, pisoMensal: 0, aporteSimulado: 0 },
      bandas: {}, teses: {}, fechamentos: {}, snapshots: [],
      risco: { bolsa: -20, rendaFixa: 0, multimercado: -5, previdencia: -5,
        caixa: 0, cambio: 10 } };
  }
  function migrarLocal(bruto) {
    var d = padraoLocal();
    if (!bruto || typeof bruto !== "object") return d;
    if (bruto.schemaVersion === 1) {
      ["liberdade", "aportes", "risco"].forEach(function (k) {
        if (bruto[k] && typeof bruto[k] === "object")
          Object.assign(d[k], bruto[k]);
      });
      ["bandas", "teses", "fechamentos"].forEach(function (k) {
        if (bruto[k] && typeof bruto[k] === "object" && !Array.isArray(bruto[k]))
          d[k] = bruto[k];
      });
      if (Array.isArray(bruto.snapshots)) d.snapshots = bruto.snapshots.slice(-24);
      return d;
    }
    /* v0 solto: só campos conhecidos migram; desconhecido não vira dado. */
    if (bruto.salarioBase != null) d.liberdade.salarioBase = n(bruto.salarioBase);
    if (bruto.custoEstrutural != null) d.liberdade.custoEstrutural = n(bruto.custoEstrutural);
    if (bruto.metaAnual != null) d.aportes.metaAnual = n(bruto.metaAnual);
    if (bruto.teses && typeof bruto.teses === "object") d.teses = bruto.teses;
    return d;
  }
  function exportarLocal(local) {
    return JSON.stringify({ app: "carteira", tipo: "configuracoes-locais",
      exportadoEm: new Date().toISOString(), dados: migrarLocal(local) }, null, 2);
  }
  function importarLocal(texto) {
    var obj = JSON.parse(texto);
    if (!obj || obj.app !== "carteira" || !obj.dados)
      throw new Error("Arquivo não é backup local do Painel da Carteira.");
    return migrarLocal(obj.dados);
  }

  function bandas(classes, tolerancias) {
    tolerancias = tolerancias || {};
    return (classes || []).map(function (c) {
      var tol = tolerancias[c.nome] == null ? 3 : clamp(tolerancias[c.nome], 0, 20);
      var fora = c.desvio == null ? null : Math.abs(c.desvio) > tol;
      var excessoPp = c.desvio == null ? null : Math.max(0, Math.abs(c.desvio) - tol);
      var patrimonio = c.atual > 0 ? c.valor / (c.atual / 100) : 0;
      return { nome: c.nome, atual: c.atual, meta: c.meta, desvio: c.desvio,
        tolerancia: tol, fora: fora, excessoPp: excessoPp,
        ajusteMinimo: excessoPp == null || !patrimonio ? null
          : r0(excessoPp / 100 * patrimonio * (c.desvio > 0 ? -1 : 1)) };
    });
  }

  function filaDecisoes(ctx) {
    ctx = ctx || {}; var itens = [];
    bandas(ctx.classes, ctx.bandas).forEach(function (b) {
      if (b.fora) itens.push({ tipo: "desvio", titulo: b.nome + " fora da banda",
        detalhe: r1(b.desvio) + " p.p. contra a meta; tolerância ±" + b.tolerancia + " p.p.",
        impacto: Math.abs(b.ajusteMinimo || 0), urgencia: Math.abs(b.desvio) >= 6 ? "alta" : "média",
        destino: "alocacao", ancora: null });
    });
    var caixa = (ctx.classes || []).filter(function (c) { return /caixa/i.test(c.nome); })[0];
    if (caixa && caixa.ajuste < -1000) itens.push({ tipo: "caixa",
      titulo: "Caixa acima da meta", detalhe: "Excesso estimado sobre a meta governante.",
      impacto: Math.abs(caixa.ajuste), urgencia: "média", destino: "decisoes", ancora: "aporte-v280" });
    (ctx.posicoes || []).forEach(function (p) {
      var peso = ctx.patrimonio > 0 ? p.valor / ctx.patrimonio * 100 : 0;
      if (peso > 20 && !/caixa/i.test(p.classe || "")) itens.push({ tipo: "concentracao",
        titulo: p.ativo + " concentra " + r1(peso) + "%", detalhe: "Posição acima de 20% do patrimônio.",
        impacto: p.valor, urgencia: peso > 30 ? "alta" : "média", destino: null, ativo: p.ativo });
      (p.lotes || []).forEach(function (l) {
        if (l.precoAtual > 0 && l.stopLoss > 0) {
          var distStop = (l.precoAtual / l.stopLoss - 1) * 100;
          if (distStop <= 5) itens.push({ tipo: "stop", titulo: p.ativo + " perto do stop",
            detalhe: r1(distStop) + "% acima do Stop Loss registrado.",
            impacto: p.valor, urgencia: distStop <= 0 ? "alta" : "média", destino: null, ativo: p.ativo });
        }
        if (l.precoAtual > 0 && l.stopGain > 0 && l.precoAtual >= l.stopGain)
          itens.push({ tipo: "alvo", titulo: p.ativo + " atingiu o Stop Gain",
            detalhe: "Preço atual igual ou acima do alvo registrado na Swing.",
            impacto: p.valor, urgencia: "alta", destino: null, ativo: p.ativo });
      });
    });
    if (ctx.concentracao && ctx.concentracao.top5 >= 40) itens.push({ tipo: "concentracao",
      titulo: "Top 5 concentra " + r1(ctx.concentracao.top5) + "%",
      detalhe: "Concentração alta nas cinco maiores posições.", impacto: null,
      urgencia: "média", destino: "alocacao", ancora: null });
    (ctx.qualidade || []).filter(function (q) { return q.severidade === "alta"; })
      .forEach(function (q) { itens.push({ tipo: "dado", titulo: q.titulo,
        detalhe: q.detalhe, impacto: null, urgencia: "alta",
        destino: "historico", ancora: "qualidade-v280" }); });
    var ordem = { alta: 0, "média": 1, baixa: 2 };
    return itens.sort(function (a, b) {
      return ordem[a.urgencia] - ordem[b.urgencia] ||
        (b.impacto || 0) - (a.impacto || 0);
    });
  }

  function rebalanceamentoCusto(classes, posicoes, opcoes) {
    opcoes = opcoes || {};
    var aliquota = clamp(opcoes.aliquota == null ? 15 : opcoes.aliquota, 0, 40) / 100;
    var minimo = Math.max(0, n(opcoes.minimoOrdem));
    var loteMinimo = Math.max(0, n(opcoes.loteMinimo));
    var prejuizo = Math.max(0, n(opcoes.prejuizoCompensar));
    var porClasse = {};
    (posicoes || []).forEach(function (p) {
      var c = porClasse[p.classe] || (porClasse[p.classe] = { valor: 0, lucro: 0 });
      c.valor += n(p.valor); c.lucro += n(p.lucro);
    });
    var vendas = [], compras = [], bloqueadas = [];
    (classes || []).forEach(function (c) {
      if (c.ajuste == null || Math.abs(c.ajuste) < Math.max(minimo, loteMinimo)) return;
      var agg = porClasse[c.nome] || { valor: c.valor, lucro: 0 };
      if (c.ajuste < 0) {
        if (opcoes.naoVenderPrejuizo && agg.lucro < 0) {
          bloqueadas.push({ nome: c.nome, valor: Math.abs(c.ajuste),
            motivo: "classe com lucro consolidado negativo" }); return;
        }
        var vender = Math.min(Math.abs(c.ajuste), agg.valor || Math.abs(c.ajuste));
        var lucroRealizado = agg.valor > 0 ? vender * agg.lucro / agg.valor : 0;
        vendas.push({ nome: c.nome, acao: "vender", valor: r0(vender),
          lucroEstimado: r0(lucroRealizado) });
      } else compras.push({ nome: c.nome, acao: "comprar", valor: r0(c.ajuste) });
    });
    var lucroPositivo = vendas.reduce(function (s, v) { return s + Math.max(0, v.lucroEstimado); }, 0);
    var prejuizoVendas = vendas.reduce(function (s, v) { return s + Math.max(0, -v.lucroEstimado); }, 0);
    var compensado = Math.min(prejuizo + prejuizoVendas, lucroPositivo);
    var base = Math.max(0, lucroPositivo - compensado);
    var imposto = r0(base * aliquota);
    var totalVendas = vendas.reduce(function (s, v) { return s + v.valor; }, 0);
    var totalCompras = compras.reduce(function (s, v) { return s + v.valor; }, 0);
    return { vendas: vendas, compras: compras, bloqueadas: bloqueadas,
      totalVendas: totalVendas, totalCompras: totalCompras,
      lucroPositivo: r0(lucroPositivo), prejuizoVendas: r0(prejuizoVendas),
      prejuizoCompensado: r0(compensado), baseTributavel: r0(base),
      aliquota: aliquota * 100, impostoEstimado: imposto,
      custoTotal: imposto, caixaLiquido: r0(totalVendas - totalCompras - imposto),
      estimativa: true, execucao: false };
  }

  function riscoChoque(classes, posicoes, choques) {
    choques = choques || {};
    function choqueClasse(nome) {
      if (/variável|variavel|crescimento/i.test(nome)) return n(choques.bolsa);
      if (/fixa/i.test(nome)) return n(choques.rendaFixa);
      if (/multi/i.test(nome)) return n(choques.multimercado);
      if (/previd/i.test(nome)) return n(choques.previdencia);
      if (/caixa/i.test(nome)) return n(choques.caixa);
      return 0;
    }
    var patrimonio = (classes || []).reduce(function (s, c) { return s + n(c.valor); }, 0);
    var linhas = (classes || []).map(function (c) {
      var ch = choqueClasse(c.nome);
      return { nome: c.nome, valor: r0(c.valor), choque: ch,
        impacto: r0(c.valor * ch / 100) };
    });
    var moedas = {}, liquidez = { d1: 0, d7: 0, d30: 0, vencimento: 0, desconhecido: 0 };
    (posicoes || []).forEach(function (p) {
      var moeda = txt(p.moeda) || "Não informado";
      moedas[moeda] = (moedas[moeda] || 0) + n(p.valor);
      var t = norm((p.classe || "") + " " + (p.tipo || "") + " " + (p.objetivo || ""));
      if (/caixa/.test(t)) liquidez.d1 += n(p.valor);
      else if (/tesouro|etf|acao|fii|fundo/.test(t)) liquidez.d7 += n(p.valor);
      else if (/previd/.test(t)) liquidez.d30 += n(p.valor);
      else if (/cdb|lci|lca|debenture|cri|cra/.test(t)) liquidez.vencimento += n(p.valor);
      else liquidez.desconhecido += n(p.valor);
    });
    var expCambial = Object.keys(moedas).filter(function (m) {
      return !/real|brl/i.test(m) && !/não informado|nao informado/i.test(m);
    }).reduce(function (s, m) { return s + moedas[m]; }, 0);
    var impactoClasses = linhas.reduce(function (s, l) { return s + l.impacto; }, 0);
    var impactoCambio = r0(expCambial * n(choques.cambio) / 100);
    var ordenadas = (posicoes || []).slice().sort(function (a, b) { return b.valor - a.valor; });
    var top5 = ordenadas.slice(0, 5).reduce(function (s, p) { return s + n(p.valor); }, 0);
    return { patrimonio: r0(patrimonio), linhas: linhas,
      impactoClasses: impactoClasses, exposicaoCambial: r0(expCambial),
      impactoCambio: impactoCambio, impactoTotal: impactoClasses + impactoCambio,
      impactoPct: patrimonio ? r1((impactoClasses + impactoCambio) / patrimonio * 100) : null,
      top5: patrimonio ? r1(top5 / patrimonio * 100) : null,
      moedas: Object.keys(moedas).map(function (m) {
        return { moeda: m, valor: r0(moedas[m]),
          pct: patrimonio ? r1(moedas[m] / patrimonio * 100) : null }; }),
      liquidez: { d1: r0(liquidez.d1), d7: r0(liquidez.d7), d30: r0(liquidez.d30),
        vencimento: r0(liquidez.vencimento), desconhecido: r0(liquidez.desconhecido) } };
  }

  function qualidadeDados(ctx) {
    ctx = ctx || {}; var out = [];
    (ctx.parciais || []).forEach(function (p) { out.push({ severidade: "alta",
      titulo: "Aba ou leitura parcial", detalhe: String(p),
      onde: "Conferir nome/conteúdo da aba citada na planilha." }); });
    if (ctx.frescor && ctx.frescor.estado === "defasado") out.push({ severidade: "alta",
      titulo: "Fechamento defasado", detalhe: "Último fechamento da série está antigo.",
      onde: "Aba Rentabilidade, coluna Data." });
    if (ctx.frescor && ctx.frescor.temPrecoComTimestamp === false) out.push({
      severidade: "média", titulo: "Preço sem timestamp por posição",
      detalhe: "As abas lidas não dizem quando cada preço foi atualizado.",
      onde: "Aba Swing; não há coluna de data/hora do preço lida pelo painel." });
    var semAlvo = (ctx.posicoes || []).filter(function (p) {
      return !/caixa/i.test(p.classe || "") && !(p.lotes || []).some(function (l) {
        return l.stopGain > 0; }); });
    if (semAlvo.length) out.push({ severidade: "média", titulo: semAlvo.length + " posição(ões) sem Stop Gain",
      detalhe: semAlvo.map(function (p) { return p.ativo; }).join(", "),
      onde: "Aba Swing, coluna Stop Gain." });
    var semPreco = (ctx.posicoes || []).filter(function (p) {
      return (p.lotes || []).some(function (l) { return !(l.precoAtual > 0); }); });
    if (semPreco.length) out.push({ severidade: "média", titulo: semPreco.length + " posição(ões) sem Preço Atual",
      detalhe: semPreco.map(function (p) { return p.ativo; }).join(", "),
      onde: "Aba Swing, coluna Preço Atual." });
    (ctx.classes || []).filter(function (c) { return c.conflito; }).forEach(function (c) {
      out.push({ severidade: "média", titulo: "Metas divergem em " + c.nome,
        detalhe: "Meta oficial e meta do simulador apontam sinais diferentes.",
        onde: "Referência Portfólio x aba Cenários." }); });
    (ctx.subclasses || []).forEach(function (s) {
      if (s.consistente === false) out.push({ severidade: "alta",
        titulo: "Subclasse não fecha: " + s.nome,
        detalhe: "Valores/metas das folhas não fecham com a classe-mãe.",
        onde: "Referência Portfólio e aba Cenários." }); });
    if (!ctx.temRenda) out.push({ severidade: "média", titulo: "Renda futura sem fonte",
      detalhe: "Proventos, cupons e vencimentos futuros não estão nas abas lidas.",
      onde: "Criar fonte própria antes de exibir calendário; painel não inventa evento." });
    if (!ctx.temDarfPago) out.push({ severidade: "média", titulo: "DARF pago sem fonte",
      detalhe: "O painel estima IR do swing, mas não sabe o que já foi pago.",
      onde: "Movimentações não trazem DARF pago nas abas lidas." });
    return out;
  }

  function fechamentoMensal(ctx, marcados) {
    ctx = ctx || {}; marcados = marcados || {};
    var itens = [
      { id: "caixa", titulo: "Caixa conferido", ok: !!ctx.temCaixa,
        detalhe: ctx.temCaixa ? "Classe Caixa presente na leitura." : "Classe Caixa ausente." },
      { id: "proventos", titulo: "Proventos conferidos", ok: !!ctx.temRenda,
        detalhe: ctx.temRenda ? "Fonte de renda disponível." : "Sem fonte de proventos nas abas lidas." },
      { id: "ir", titulo: "IR/DARF revisado", ok: !!ctx.temIr,
        detalhe: ctx.temIr ? "Estimativa do swing disponível; DARF pago continua sem fonte." : "Sem vendas de swing para estimar." },
      { id: "aportes", titulo: "Aportes do mês conferidos", ok: ctx.aportesMes != null,
        detalhe: ctx.aportesMes == null ? "Fluxo mensal não sustentado." : "Fluxo do mês disponível." },
      { id: "metas", titulo: "Metas revisadas", ok: !ctx.metasDivergem,
        detalhe: ctx.metasDivergem ? "Meta oficial e simulador divergem." : "Sem divergência de sinal." },
      { id: "snapshot", titulo: "Snapshot do fechamento", ok: !!ctx.temSnapshot,
        detalhe: ctx.temSnapshot ? "Snapshot local salvo." : "Salvar snapshot local ao fechar." }
    ];
    itens.forEach(function (i) { i.marcado = !!marcados[i.id]; i.pronto = i.ok || i.marcado; });
    return { itens: itens, prontos: itens.filter(function (i) { return i.pronto; }).length,
      total: itens.length };
  }

  function buscaUniversal(indice, consulta, limite) {
    var q = norm(consulta); if (!q) return [];
    return (indice || []).map(function (i) {
      var titulo = norm(i.titulo), texto = norm(i.titulo + " " + (i.subtitulo || "") + " " + (i.tipo || ""));
      var score = titulo === q ? 0 : titulo.indexOf(q) === 0 ? 1 : texto.indexOf(q) >= 0 ? 2 : 99;
      return { item: i, score: score };
    }).filter(function (x) { return x.score < 99; })
      .sort(function (a, b) { return a.score - b.score; })
      .slice(0, limite || 12).map(function (x) { return x.item; });
  }

  function dinheiro(v, privacidade) {
    if (privacidade) return "R$ •••";
    return "R$ " + r0(v).toLocaleString("pt-BR");
  }
  function resumoDecisao(sim, opcoes) {
    opcoes = opcoes || {}; var priv = !!opcoes.privacidade;
    var linhas = ["Resumo de decisão — simulação, sem execução",
      "Meta governante: " + (opcoes.meta || "meta oficial")];
    (sim.vendas || []).forEach(function (v) { linhas.push("Vender " + v.nome + ": " + dinheiro(v.valor, priv)); });
    (sim.compras || sim.ordensClasse || []).forEach(function (v) {
      linhas.push("Comprar " + v.nome + ": " + dinheiro(v.valor == null ? v.comprar : v.valor, priv)); });
    if (sim.impostoEstimado != null) linhas.push("IR estimado: " + dinheiro(sim.impostoEstimado, priv));
    if (sim.sobra != null) linhas.push("Sobra/caixa: " + dinheiro(sim.sobra, priv));
    if (sim.caixaLiquido != null) linhas.push("Caixa líquido estimado: " + dinheiro(sim.caixaLiquido, priv));
    linhas.push("Premissas e lacunas devem ser conferidas no painel antes de qualquer ordem.");
    return linhas.join("\n");
  }

  function liberdade(entradas, patrimonio, anoAtual) {
    entradas = entradas || {};
    var salario = Math.max(0, n(entradas.salarioBase));
    var custo = Math.max(0, n(entradas.custoEstrutural));
    var gratPct = clamp(entradas.gratificacaoPct, 0, 200);
    var aporte = Math.max(0, n(entradas.aporteMensal));
    var retirada = clamp(entradas.retiradaPct || 4, 0.1, 20) / 100;
    var horizonte = clamp(entradas.horizonteAnos || 10, 1, 50);
    var faltaMensal = Math.max(0, custo - salario);
    var alvo = faltaMensal * 12 / retirada;
    function cruza(retornoPct) {
      var saldo = Math.max(0, n(patrimonio)), taxa = Math.pow(1 + retornoPct / 100, 1 / 12) - 1;
      if (saldo >= alvo) return { ano: anoAtual, meses: 0, saldo: r0(saldo) };
      for (var m = 1; m <= horizonte * 12; m++) {
        saldo = saldo * (1 + taxa) + aporte;
        if (saldo >= alvo) return { ano: anoAtual + Math.ceil(m / 12), meses: m, saldo: r0(saldo) };
      }
      return { ano: null, meses: null, saldo: r0(saldo) };
    }
    var base = n(entradas.retornoReal);
    return { salarioBase: r0(salario), custoEstrutural: r0(custo),
      gratificacao: r0(salario * gratPct / 100),
      salarioComGratificacao: r0(salario * (1 + gratPct / 100)),
      coberturaSalarioBase: custo > 0 ? r1(salario / custo * 100) : null,
      faltaMensal: r0(faltaMensal), rendaAnualNecessaria: r0(faltaMensal * 12),
      patrimonioAlvo: r0(alvo), patrimonioAtual: r0(patrimonio),
      progresso: alvo > 0 ? r1(Math.min(100, n(patrimonio) / alvo * 100)) : 100,
      cenarios: { conservador: cruza(base - 2), base: cruza(base), otimista: cruza(base + 2) },
      configurado: salario > 0 || custo > 0 };
  }

  function planoAportes(entradas, aportadoAno, mesAtual) {
    entradas = entradas || {};
    var meta = Math.max(0, n(entradas.metaAnual));
    var piso = Math.max(0, n(entradas.pisoMensal));
    var simulado = Math.max(0, n(entradas.aporteSimulado));
    var aportado = Math.max(0, n(aportadoAno));
    var mesesRestantes = clamp(13 - (mesAtual || 1), 1, 12);
    var falta = Math.max(0, meta - aportado);
    return { metaAnual: r0(meta), pisoMensal: r0(piso), aportadoAno: r0(aportado),
      falta: r0(falta), mesesRestantes: mesesRestantes,
      ritmoNecessario: r0(falta / mesesRestantes),
      progresso: meta > 0 ? r1(Math.min(100, aportado / meta * 100)) : null,
      projecaoPiso: r0(aportado + piso * mesesRestantes),
      projecaoSimulado: r0(aportado + simulado * mesesRestantes),
      configurado: meta > 0 || piso > 0 };
  }

  function rendaCarteira(eventos, patrimonio, hoje) {
    var lista = (eventos || []).filter(function (e) { return e && e.data && e.valor != null; })
      .sort(function (a, b) { return String(a.data).localeCompare(String(b.data)); });
    var limite = hoje ? new Date(hoje + "T12:00:00") : null;
    if (limite) limite.setFullYear(limite.getFullYear() + 1);
    var proximos = lista.filter(function (e) {
      return !hoje || (e.data >= hoje && (!limite || e.data <= limite.toISOString().slice(0, 10)));
    });
    var total = proximos.reduce(function (s, e) { return s + n(e.valor); }, 0);
    var porClasse = {};
    proximos.forEach(function (e) { porClasse[e.classe || "Sem classe"] =
      (porClasse[e.classe || "Sem classe"] || 0) + n(e.valor); });
    return { eventos: proximos, total12m: r0(total),
      yield12m: patrimonio > 0 && proximos.length ? r1(total / patrimonio * 100) : null,
      porClasse: Object.keys(porClasse).map(function (c) {
        return { classe: c, valor: r0(porClasse[c]) }; }),
      sustentado: lista.length > 0 };
  }

  function centralImpostos(ir, opcoes) {
    ir = ir || {}; opcoes = opcoes || {};
    var meses = ir.meses || [];
    var ultimo = meses[meses.length - 1] || null;
    var vencimento = null;
    if (ultimo && ultimo.mes && !ultimo.isento && ultimo.darfEstimado > 0) {
      var p = ultimo.mes.split("-"), ano = +p[0], mes = +p[1] + 1;
      if (mes > 12) { mes = 1; ano++; }
      vencimento = ano + "-" + String(mes).padStart(2, "0") + "-30";
    }
    return { meses: meses, darfTotalEstimado: r0(ir.darfTotalEstimado),
      prejuizoCompensar: r0(ir.prejuizoAcumulado), ultimoMes: ultimo,
      darfMesEstimado: ultimo ? r0(ultimo.darfEstimado) : null,
      vencimentoEstimado: vencimento, estimativa: true,
      lacunas: ["DARF já pago não consta nas abas lidas.",
        "Day trade, FII/ETF e prejuízo de anos anteriores fora da estimativa atual."] };
  }

  function snapshotAtual(ctx) {
    ctx = ctx || {};
    return { schemaVersion: 1, em: ctx.em || new Date().toISOString(),
      patrimonio: r0(ctx.patrimonio), caixa: r0(ctx.caixa),
      classes: (ctx.classes || []).map(function (c) {
        return { nome: c.nome, atual: r1(c.atual), desvio: c.desvio == null ? null : r1(c.desvio) }; }),
      posicoes: (ctx.posicoes || []).map(function (p) {
        var lote = (p.lotes || [])[0] || {};
        return { ativo: p.ativo, valor: r0(p.valor), preco: lote.precoAtual || null,
          stopGain: lote.stopGain || null, stopLoss: lote.stopLoss || null }; }),
      fernando: (ctx.fernando || []).map(function (f) {
        return { ativo: f.ativo, peso: r1(f.peso) }; }) };
  }
  function radarMudancas(atual, anterior) {
    if (!anterior) return { primeiraVisita: true, mudancas: [] };
    var out = [];
    if (atual.patrimonio !== anterior.patrimonio) out.push({ tipo: "patrimonio",
      titulo: "Patrimônio mudou", detalhe: "Diferença de R$ " +
        (atual.patrimonio - anterior.patrimonio).toLocaleString("pt-BR") + " desde o snapshot anterior." });
    if (Math.abs(atual.caixa - anterior.caixa) >= 1000) out.push({ tipo: "caixa",
      titulo: "Caixa mudou", detalhe: "Diferença de R$ " +
        (atual.caixa - anterior.caixa).toLocaleString("pt-BR") + "." });
    var antP = {}; (anterior.posicoes || []).forEach(function (p) { antP[p.ativo] = p; });
    (atual.posicoes || []).forEach(function (p) {
      var a = antP[p.ativo]; if (!a) return;
      if (a.preco && p.stopGain && a.preco < p.stopGain && p.preco >= p.stopGain)
        out.push({ tipo: "alvo", titulo: p.ativo + " cruzou o Stop Gain", detalhe: "Desde o snapshot anterior." });
      if (a.preco && p.stopLoss && a.preco > p.stopLoss && p.preco <= p.stopLoss)
        out.push({ tipo: "stop", titulo: p.ativo + " cruzou o Stop Loss", detalhe: "Desde o snapshot anterior." });
    });
    var antF = {}; (anterior.fernando || []).forEach(function (f) { antF[f.ativo] = f.peso; });
    (atual.fernando || []).forEach(function (f) {
      if (antF[f.ativo] != null && Math.abs(f.peso - antF[f.ativo]) >= 0.5)
        out.push({ tipo: "fernando", titulo: "Fernando mudou " + f.ativo,
          detalhe: "Peso de " + antF[f.ativo] + "% para " + f.peso + "%." });
    });
    var antC = {}; (anterior.classes || []).forEach(function (c) { antC[c.nome] = c; });
    (atual.classes || []).forEach(function (c) {
      var a = antC[c.nome];
      if (a && a.desvio != null && c.desvio != null &&
          Math.abs(a.desvio) <= 3 && Math.abs(c.desvio) > 3)
        out.push({ tipo: "banda", titulo: c.nome + " saiu da banda padrão",
          detalhe: "Desvio agora em " + c.desvio + " p.p." });
    });
    return { primeiraVisita: false, mudancas: out };
  }

  function relatorioMensal(ctx, opcoes) {
    ctx = ctx || {}; opcoes = opcoes || {}; var priv = !!opcoes.privacidade;
    var linhas = ["Relatório mensal da carteira — " + (ctx.mes || "mês atual"),
      "Patrimônio: " + dinheiro(ctx.patrimonio, priv),
      "Rentabilidade do mês: " + (ctx.rentabilidadeMes == null ? "—" : r1(ctx.rentabilidadeMes) + "%"),
      "Aportes no mês: " + (ctx.aportesMes == null ? "— (sem fonte mensal completa)" : dinheiro(ctx.aportesMes, priv)),
      "Contribuição do dia: " + (ctx.resultadoDia == null ? "—" : dinheiro(ctx.resultadoDia, priv))];
    (ctx.desvios || []).slice(0, 5).forEach(function (d) {
      linhas.push("Desvio " + d.nome + ": " + (d.desvio == null ? "—" : r1(d.desvio) + " p.p.")); });
    (ctx.pendencias || []).slice(0, 8).forEach(function (p) { linhas.push("Pendente: " + p); });
    (ctx.lacunas || []).slice(0, 5).forEach(function (p) { linhas.push("Lacuna: " + p); });
    linhas.push("Gerado pelo Painel da Carteira; estimativas e lacunas declaradas, sem execução de ordem.");
    return linhas.join("\n");
  }

  var api = { padraoLocal: padraoLocal, migrarLocal: migrarLocal,
    exportarLocal: exportarLocal, importarLocal: importarLocal,
    bandas: bandas, filaDecisoes: filaDecisoes,
    rebalanceamentoCusto: rebalanceamentoCusto, riscoChoque: riscoChoque,
    qualidadeDados: qualidadeDados, fechamentoMensal: fechamentoMensal,
    buscaUniversal: buscaUniversal, resumoDecisao: resumoDecisao,
    liberdade: liberdade, planoAportes: planoAportes,
    rendaCarteira: rendaCarteira, centralImpostos: centralImpostos,
    snapshotAtual: snapshotAtual, radarMudancas: radarMudancas,
    relatorioMensal: relatorioMensal };
  raiz.CarteiraPacoteV280 = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
