/* Controle de versão do Painel da Carteira — fonte única de verdade.
 * Regra permanente (ver carteira/MIGRACAO.md): toda entrega sobe
 * PAINEL_VERSAO (minor = aba/bloco novo; patch = correção/ajuste visual),
 * adiciona uma entrada no topo de PAINEL_CHANGELOG e sobe o ?v= dos
 * módulos nos dois index. A versão fica discreta no rodapé da Hoje
 * (sem botão constante no cabeçalho) e o histórico abre ao tocar
 * nela; o aviso de atualização só aparece com versão maior publicada. */
(function (g) {
  "use strict";
  var PAINEL_VERSAO = "2.9.0";
  var PAINEL_CHANGELOG = [
    {
      versao: "2.9.0", data: "2027-01-02",
      itens: [
        "Atribuição de performance na aba Performance: no dia, impacto por classe ou moeda em p.p. do patrimônio no início do dia e em R$, com caixa, detalhe no toque e fechamento com resíduo.",
        "Em mês/ano, retorno decomposto contra o CDI (base + excesso em p.p.), com Ibovespa, IPCA e ganho real ao lado.",
        "Alocação, seleção e câmbio puro aparecem como lacuna declarada com a série necessária — sem número estimado onde a fonte não sustenta."
      ]
    },
    {
      versao: "2.8.0", data: "2027-01-02",
      itens: [
        "Fila de decisões, bandas de rebalanceamento e simulação com custo/IR estimado e resumo exportável, sem execução.",
        "Risco em linguagem simples com choques editáveis, concentração, liquidez e exposição por moeda.",
        "Liberdade sem gratificação e plano de aportes do ano com entradas salvas só no aparelho.",
        "Radar de mudanças, qualidade de dados, fechamento mensal, renda sustentada pela fonte, central de impostos e relatório mensal.",
        "Busca universal, diário de tese na ficha e backup local exportável/importável."
      ]
    },
    {
      versao: "2.7.0", data: "2027-01-01",
      itens: [
        "Frescor na Hoje: hora da leitura da planilha e último fechamento da série, com selo de leitura parcial, defasada ou erro preservando a última leitura boa.",
        "Meta governante única em todos os sinais, padrão meta oficial, com seletor Meta oficial x Meta do simulador, selo de divergência e resumo do alinhamento sem alterar a planilha.",
        "Decisão assistida de aporte com meta governante, caixa excedente, classes a não mexer, ordem mínima, ordens por classe/subclasse, desvio antes/depois e sobra/caixa; simulação sem execução.",
        "Performance, Decisões e Histórico com lista empilhada no iPhone, iPad em duas colunas e gate com identidade e somente leitura da planilha."
      ]
    },
    {
      versao: "2.6.0", data: "2027-01-01",
      itens: [
        "Hoje enxuta: patrimônio, foco de hoje, rentabilidade por período e origem do dia na frente; patrimônio x aportado, alocação, visita, alertas e resumo recolhidos em Mais da Hoje.",
        "Navegação com cinco destinos visíveis — Hoje, Alocação, Performance, Decisões e Mais — sem rolagem escondida; Cenários, Upside, Crescimento e Histórico dentro de Mais.",
        "Acabamento: alvos de toque de 44px, cabeçalho em uma linha, reordenação explícita dos detalhes e privacidade borrando também a cota em R$."
      ]
    },
    {
      versao: "2.5.3", data: "2026-12-31",
      itens: [
        "Correção: o card De onde veio o dia fica sempre visível na Hoje, depois da Rentabilidade, com o resultado líquido do dia no topo e estado vazio quando não há contribuições diferentes de zero."
      ]
    },
    {
      versao: "2.5.2", data: "2026-12-30",
      itens: [
        "Correção: no card De onde veio o dia, o percentual virou \"% do resultado\" e agora acompanha o sinal da contribuição também em dia negativo (ganho positivo, perda negativa)."
      ]
    },
    {
      versao: "2.5.1", data: "2026-12-30",
      itens: [
        "Correção: a versão oficial volta a aparecer na tela de login logo na abertura, sem precisar entrar."
      ]
    },
    {
      versao: "2.5.0", data: "2026-12-30",
      itens: [
        "Aba Crescimento ganhou a evolução da cota Crescimento (gráfico base 100 contra CDI/Ibov, retorno e patrimônio por período) e o bloco de aportes e retiradas (totais, líquido por mês e fluxos recentes), acima da comparação com o Fernando."
      ]
    },
    {
      versao: "2.4.1", data: "2026-12-30",
      itens: [
        "Correção: o aviso de atualização não aparece mais sem versão nova — ele nascia visível porque o CSS do aviso vencia o atributo hidden."
      ]
    },
    {
      versao: "2.4.0", data: "2026-12-30",
      itens: [
        "De onde veio o dia: gráfico de contribuição ao resultado do dia por ativo, classe ou objetivo, fechando com o total exibido."
      ]
    },
    {
      versao: "2.3.1", data: "2026-12-30",
      itens: [
        "Cabeçalho limpo: saiu o botão de versão constante; a versão fica discreta no rodapé da Hoje e o aviso de atualização só aparece quando há versão nova de verdade."
      ]
    },
    {
      versao: "2.3.0", data: "2026-12-30",
      itens: [
        "Rentabilidade na Hoje: dia, mês, trimestre e ano em gráficos, ganho % e total em R$ contra CDI, Ibovespa e IPCA.",
        "Checagem de atualização também ao voltar para o app (no máximo a cada 30 min), com dispensa do aviso e recarregar furando o cache."
      ]
    },
    {
      versao: "2.2.0", data: "2026-12-30",
      itens: [
        "Controle de versão: versão no cabeçalho, histórico ao tocar e aviso de nova versão.",
        "Auditoria completa de UI: cards da Hoje arrastáveis, troca de aba deslizando, cabeçalho de vidro (PR #25).",
        "Indicadores de risco do portfólio na Alocação, você × Ibovespa × CDI (PR #24).",
        "Textos explicativos atrás do (i), superfície limpa (PR #23).",
        "Pacote de transições: pop-in, badge, text-swap, toast (PR #22)."
      ]
    },
    {
      versao: "2.1.0", data: "2026-12-29",
      itens: [
        "Aba Crescimento comparando com a carteira do Fernando Marx, consulta diária (PRs #20–#21).",
        "Alocação top-down com base de meta única e selo de divergência (PR #19).",
        "Correções dos filtros da Upside e da barra de abas (PRs #17–#18).",
        "Alocação e Cenários em abas separadas (PR #16).",
        "Aba Upside com Stop Gain, consenso e cenários Brasil/mundo (PR #15).",
        "Revisão visual: pop-ups de vidro nos gráficos e gráficos novos (PR #14).",
        "Correção de cache dos módulos (PR #13).",
        "Aba Performance da carteira e do Crescimento (PR #12)."
      ]
    },
    {
      versao: "2.0.0", data: "2026-12-29",
      itens: [
        "Virada para a v2 como painel oficial; v1 congelada para rollback (PR #11).",
        "Migração em fases: contrato, modelo, cálculos puros, abas Hoje/Alocação/Decisões/Histórico e IR estimado (PRs #6–#10).",
        "Pacote Plus: privacidade, última visita, alertas e ficha do ativo (PR #5).",
        "Movimento de UI: números rolando, entrada suave e microinterações (PR #4)."
      ]
    },
    {
      versao: "1.0.0", data: "2026-12-29",
      itens: ["Painel original, congelado em carteira/v1/ para rollback."]
    }
  ];

  /* Compara "x.y.z": retorna 1 se a > b, -1 se a < b, 0 se igual.
   * Formato inválido conta como menor (nunca dispara aviso falso). */
  function compararVersao(a, b) {
    var pa = String(a || "").split("."), pb = String(b || "").split(".");
    if (pa.length !== 3 || pb.length !== 3) return -1;
    for (var i = 0; i < 3; i++) {
      var na = Number(pa[i]), nb = Number(pb[i]);
      if (!isFinite(na) || !isFinite(nb)) return -1;
      if (na !== nb) return na > nb ? 1 : -1;
    }
    return 0;
  }

  /* Checagem de atualização (como a mesada checa na abertura, aqui
   * também ao voltar para o app): throttle entre checagens e dispensa
   * por versão — o mesmo aviso não repete na sessão depois de
   * dispensado; versão ainda mais nova volta a avisar. */
  function criarChecadorAtualizacao(intervaloMs) {
    var ultima = 0, dispensada = null;
    return {
      deveChecar: function (agora) {
        return !ultima || agora - ultima >= intervaloMs;
      },
      registrar: function (agora) { ultima = agora; },
      dispensar: function (versao) { dispensada = versao; },
      deveAvisar: function (publicada, carregada) {
        return compararVersao(publicada, carregada) > 0 &&
          publicada !== dispensada;
      }
    };
  }

  g.PainelVersao = {
    versao: PAINEL_VERSAO,
    changelog: PAINEL_CHANGELOG,
    comparar: compararVersao,
    criarChecador: criarChecadorAtualizacao
  };
})(typeof window !== "undefined" ? window : globalThis);
