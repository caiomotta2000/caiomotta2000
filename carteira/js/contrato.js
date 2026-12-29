/* Contrato de dados do Painel da Carteira (Fase 1 da migração v2).
 *
 * Schema das abas lidas da planilha: colunas obrigatórias/opcionais por nome,
 * tipos esperados e as regras posicionais que o painel assume. A validação
 * produz os mesmos erros em português do pacote Plus (cpValidarAbas), que
 * passa a delegar para cá quando este módulo está carregado.
 *
 * Vanilla, sem build: no navegador expõe window.CarteiraContrato; em Node,
 * module.exports (testes). */
(function (raiz) {
  "use strict";

  var SCHEMA = {
    "Swing": {
      obrigatorias: ["Ativo", "Status", "Mercado", "Tipo de Ativo",
        "Objetivo Alocação", "Corretora", "Região", "Moeda de Compra",
        "Valor Atual", "Valor de Entrada", "Lucro Consolidado",
        "Resultado do Dia"],
      // Colunas opcionais da aba Upside, pelos nomes reais da Swing:
      // "Stop Gain" é o preço-alvo, "Stop Loss" o downside, com
      // "Preço Atual", "Posição Final" (quantidade), "Ganho Esperado",
      // "Perda Esperada" e "High52"/"Low52" de referência. Variantes
      // seguras são reconhecidas no modelo; sem elas, nada muda.
      opcionais: ["Quantidade", "Preço Médio", "Data de Entrada",
        "Resultado % do Dia", "Stop Loss", "Stop Gain", "Preço Atual",
        "Posição Final", "Perda Esperada", "Ganho Esperado",
        "High52", "Low52"],
      tipos: { "Valor Atual": "numero", "Valor de Entrada": "numero",
        "Lucro Consolidado": "numero", "Resultado do Dia": "numero",
        "Quantidade": "numero", "Preço Médio": "numero",
        "Stop Loss": "numero", "Stop Gain": "numero",
        "Preço Atual": "numero", "Posição Final": "numero",
        "Perda Esperada": "numero", "Ganho Esperado": "numero",
        "High52": "numero", "Low52": "numero",
        "Data de Entrada": "data-serial" }
    },
    "Rentabilidade": {
      obrigatorias: ["Data", "Valor da Cota", "Total", "Preço iBOV",
        "Aporte Total"],
      opcionais: [],
      tipos: { "Data": "data-serial", "Valor da Cota": "numero",
        "Total": "numero", "Preço iBOV": "numero", "Aporte Total": "numero" },
      primeiraColuna: "Data" // a limpeza de linhas futuras assume a data em A
    },
    "Movimentações": {
      obrigatorias: ["Data", "Ativo", "Operação", "Quantidade", "Preço",
        "Valor Líquido R$", "Corretora"],
      opcionais: [],
      tipos: { "Data": "data-serial", "Quantidade": "numero",
        "Preço": "numero", "Valor Líquido R$": "numero" }
    },
    "Cota Crescimento": {
      obrigatorias: ["Data", "Patrimônio Crescimento (R$)",
        "Aporte/resgate na classe (R$)", "Valor da cota (R$)"],
      opcionais: [],
      tipos: { "Data": "data-serial",
        "Patrimônio Crescimento (R$)": "numero",
        "Aporte/resgate na classe (R$)": "numero",
        "Valor da cota (R$)": "numero" },
      primeiraColuna: "Data",
      // falha isolada no bloco Crescimento, como hoje: não derruba o painel
      opcional: true
    },
    "Fluxos Crescimento": {
      obrigatorias: ["Data", "Fluxo Crescimento (R$)", "Tipo"],
      opcionais: ["Observações"],
      tipos: { "Data": "data-serial", "Fluxo Crescimento (R$)": "numero" },
      opcional: true
    },
    // Abas opcionais lidas à parte (falha isolada, não derruba o
    // painel): "Preço Alvo" (consenso por ticker) e "Cenários"
    // (simulador; blocos reconhecidos por rótulo no modelo).
    "Preço Alvo": {
      obrigatorias: ["Ativo", "Preço Hoje", "Alvo Atual", "Upside Atual"],
      opcionais: ["Alvo Anterior", "Upside Anterior", "Variação",
        "TC", "BTG", "Caio", "Reuters", "Warren", "Média"],
      tipos: { "Preço Hoje": "numero", "Alvo Atual": "numero" },
      opcional: true
    },
    "Cenários": {
      obrigatorias: [],
      opcionais: [],
      tipos: {},
      opcional: true
    }
    // "Referência Portfólio" é posicional (A classe, B alvo, C objetivo,
    // D fração) e é validada pela forma, não por nomes — ver validarAbas.
  };

  function num(x) {
    if (typeof x === "number" && isFinite(x)) return x;
    if (typeof x === "string" && x.trim()) {
      var v = parseFloat(x.replace(/\./g, "").replace(",", "."));
      return isFinite(v) ? v : 0;
    }
    return 0;
  }

  function cabecalho(abas, nome) {
    var v = abas && abas[nome];
    if (!v || !v.length || !v[0] || !v[0].length) return null;
    return v[0].map(function (h) { return String(h == null ? "" : h).trim(); });
  }

  /* Mesmos erros e mesma ordem do cpValidarAbas original para as 4 abas
   * principais. Cota/Fluxos Crescimento só são conferidas se presentes e
   * com cabeçalho — a ausência continua sendo falha isolada do bloco. */
  function validarAbas(abas) {
    var erros = [];
    ["Swing", "Rentabilidade", "Movimentações"].forEach(function (nome) {
      var cab = cabecalho(abas, nome);
      if (!cab) {
        erros.push("A aba \"" + nome + "\" veio vazia da planilha.");
        return;
      }
      var faltam = SCHEMA[nome].obrigatorias.filter(function (c) {
        return cab.indexOf(c) < 0;
      });
      if (faltam.length) {
        erros.push("A aba \"" + nome + "\" mudou de formato: " +
          (faltam.length === 1 ? "a coluna " : "as colunas ") +
          faltam.map(function (c) { return "\"" + c + "\""; }).join(", ") +
          (faltam.length === 1 ? " não foi encontrada" : " não foram encontradas") +
          " no cabeçalho.");
      }
      if (nome === "Rentabilidade" && cab[0] !== "Data") {
        erros.push("Na aba \"Rentabilidade\", a coluna \"Data\" precisa ser a primeira (coluna A); " +
          "hoje a primeira coluna é \"" + (cab[0] || "vazia") + "\".");
      }
    });
    var ref = abas && abas["Referência Portfólio"];
    if (!ref || ref.length < 2) {
      erros.push("A aba \"Referência Portfólio\" veio vazia da planilha.");
    } else {
      var largura = ref.reduce(function (m, r) {
        return Math.max(m, (r || []).length);
      }, 0);
      var temAlvo = ref.slice(1).some(function (r) {
        return r && String(r[0] == null ? "" : r[0]).trim() && num(r[1]) > 0;
      });
      if (largura < 4 || !temAlvo) {
        erros.push("A aba \"Referência Portfólio\" mudou de formato: o painel espera " +
          "classe na coluna A e alvo (%) na coluna B, com objetivo na C e fração na D.");
      }
    }
    if (erros.length) {
      erros.push("O painel não foi atualizado para não mostrar número errado. " +
        "Confira o cabeçalho da planilha e recarregue.");
    }
    return erros;
  }

  /* Avisos não bloqueantes: colunas opcionais ausentes e tipos divergentes
   * em células preenchidas. Para diagnóstico e para a v2; a v1 ignora. */
  function avisos(abas) {
    var out = [];
    Object.keys(SCHEMA).forEach(function (nome) {
      var cab = cabecalho(abas, nome);
      if (!cab) return;
      SCHEMA[nome].opcionais.forEach(function (c) {
        if (cab.indexOf(c) < 0) {
          out.push("Aba \"" + nome + "\" sem a coluna opcional \"" + c + "\".");
        }
      });
      var tipos = SCHEMA[nome].tipos || {};
      Object.keys(tipos).forEach(function (c) {
        var i = cab.indexOf(c);
        if (i < 0) return;
        var ruins = 0;
        (abas[nome] || []).slice(1).forEach(function (r) {
          var v = r && r[i];
          if (v === "" || v == null) return;
          if (tipos[c] === "numero" && typeof v !== "number" &&
              !isFinite(parseFloat(String(v).replace(/\./g, "").replace(",", ".")))) ruins++;
          if (tipos[c] === "data-serial" && typeof v !== "number") ruins++;
        });
        if (ruins) {
          out.push("Aba \"" + nome + "\", coluna \"" + c + "\": " + ruins +
            " célula(s) fora do tipo esperado (" + tipos[c] + ").");
        }
      });
    });
    return out;
  }

  var api = { SCHEMA: SCHEMA, validarAbas: validarAbas, avisos: avisos };
  raiz.CarteiraContrato = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
