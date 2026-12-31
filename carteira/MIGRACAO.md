# Migração do Painel da Carteira — v1 → v2

Estado em 29/12/2026: Fases 0–5 concluídas e mergeadas. A **v2 é o
painel oficial** em `carteira/`; a **v1 está congelada** em
`carteira/v1/` (sem evolução) e `carteira/v2/` redireciona para a
oficial, para não quebrar o link já compartilhado. Mesmo login, mesmas
abas e mesmos módulos (`js/contrato.js`, `js/modelo.js`,
`js/calculo.js`).

## O que cada fase entregou

- **Fase 0** — fixture fictícia + testes de caracterização que congelam os
  números do cálculo atual (`tests/carteira-caracterizacao.test.js`).
- **Fase 1** — contrato de colunas e modelo normalizado
  (`js/contrato.js`, `js/modelo.js`), painel consumindo por baixo.
- **Fase 2** — cálculos puros em `js/calculo.js` (período, Dia,
  Crescimento, simulador de aporte, swing, caixa parado); painel atual
  rodando sobre eles com paridade verde.
- **Fase 3** — v2 em paralelo com 4 abas (Hoje, Carteira, Decisões,
  Histórico e IR) e comparador de paridade na aba Histórico.
- **Fase 4** — Decisões completas (simulador de aporte com lista de
  ordens copiável, swing com idade/realizado FIFO, caixa parado) e IR do
  swing como **estimativa** (isenção de R$ 20 mil em vendas/mês, 15%,
  compensação de prejuízo). Proventos, DARF pago, day trade e FII/ETF não
  têm dado nas abas lidas — não são exibidos para não inventar número.

## Fase 5 — virada (executada em 29/12/2026)

O Caio dispensou explicitamente o critério de paridade em uso real
(2 semanas + fechamento de mês) e autorizou a virada imediata
("Implante", 29/12/2026). Executado num PR só:

1. `carteira/v2/index.html` virou `carteira/index.html` (oficial),
   caminhos dos módulos ajustados de `../js/` para `js/` e link para a
   versão anterior em `v1/`.
2. A v1 foi preservada congelada em `carteira/v1/index.html`
   (módulos via `../js/`, link de volta para a oficial).
3. `carteira/v2/index.html` virou redirecionamento para `../`
   (oficial), sem quebrar o link compartilhado durante o paralelo.
4. Suíte inteira de testes verde antes do merge, incluindo
   caracterização/paridade na fixture. Nenhum cálculo, leitura da
   planilha, login ou número foi alterado na virada.

Rollback, se precisar (um PR só): restaurar a v1 congelada de
`carteira/v1/index.html` como `carteira/index.html` (módulos de
`../js/` de volta para `js/`) e reverter o redirecionamento de
`carteira/v2/` se a v2 voltar a rodar em paralelo — ou simplesmente
reverter o PR da virada. Nenhum dado é migrado, a planilha continua
sendo a fonte da verdade e o painel não escreve nela. Manter a v1
congelada por pelo menos um ciclo de fechamento antes de arquivar.

## Pós-virada — aba Performance

A pedido do Caio em 29/12/2026 ("faltou uma aba focada em performance"),
a v2 ganhou a quinta aba **Performance** (Hoje, Carteira, Performance,
Decisões, Histórico e IR): curva da cota base 100 com seletor de
período contra CDI/Ibov/IPCA, tabela de retornos por período com ganho
real e excesso vs. CDI, risco (drawdown com datas, volatilidade
anualizada dos retornos mensais, retorno/vol, melhor/pior mês),
heatmap de retorno mensal, bloco próprio do Crescimento (cota vs. CDI,
patrimônio x capital investido, drawdown, fluxos) e comparativo
total x Crescimento x CDI. Curva e retornos migraram do Histórico,
que ficou com patrimônio x aportes, IR estimado e paridade.
Nenhuma leitura nova da planilha: tudo reaproveita `retorno_mensal`,
`curva_base100`, a cota diária da Rentabilidade e a série do
Crescimento já lidas. Contribuição por classe/objetivo ficou fora de
propósito — as abas não trazem histórico de posições/preços por
classe, então seria estimativa disfarçada. Funções puras
`performanceResumo`/`riscoSerie`/`crescimentoPerformance` em
`js/calculo.js`, testadas em `tests/carteira-performance.test.js`.

## Cache-busting dos módulos (regra permanente)

Em 29/12/2026, após o merge da aba Performance, o navegador do Caio
carregou o `index.html` novo com o `js/calculo.js` antigo em cache e o
painel quebrou (`performanceResumo is not a function`). Correção: os
dois index referenciam os módulos com query de versão
(`js/contrato.js?v=...`, `js/modelo.js?v=...`, `js/calculo.js?v=...`
na oficial e `../js/*.js?v=...` na v1 congelada), para nunca misturar
página nova com módulo velho.

**Regra: toda entrega que alterar `carteira/js/*.js` deve subir a
versão na query `?v=` dos dois index** (`carteira/index.html` e
`carteira/v1/index.html`), com a mesma versão nos 6 scripts. O teste
`tests/carteira-v2.test.js` trava a presença e a consistência da query.

## Fase 6 — conciliação de notas (só desenho, sem escrita)

Não implementada. Desenho aprovado no plano: fila de notas do BTG com
extração, conferência contra a planilha e aprovação do Caio item a item
**antes** de qualquer escrita. Exigiria escopo de escrita na Sheets API e
autorização própria — nada disso foi pedido ou concedido nesta rodada.

## Revisão visual (29/12/2026)

A pedido do Caio, revisão visual completa da oficial: sistema de
tokens/paleta fixa por série, pop-up de números em vidro (liquid glass)
em todos os gráficos (toque/hover/teclado, crosshair, fecha fora/Esc,
R$ borrado no modo privacidade também no pop-up), gráficos novos onde
o dado já lido sustenta (sparkline patrimônio x aportado e donut de
alocação na Hoje; desvio divergente e concentração na Carteira;
drawdown mensal, barras anuais e dos últimos 12 meses na Performance;
antes/depois do simulador, scatter idade x lucro do swing e barras do
realizado em Decisões; barras de DARF estimado no Histórico), indicador
animado da aba ativa, skeleton no login, ficha como bottom sheet de
vidro e números rolando (hero, KPI do Crescimento ao trocar período,
patrimônio do simulador). Conceitos das referências de UI salvas
(NumberFlow, Motion/Bézier, Liquid Glass, Magic UI/Animate UI)
reimplementados em vanilla; React Bits/affectUI em massa e fundo
animado descartados por ruído num painel financeiro; dnd kit não se
aplica (v2 não reordena seções). Nenhum número, leitura ou login
mudou; módulos `js/*.js` intocados (sem bump de `?v=`). De quebra,
corrigido `caixa.alvoPct` → `caixa.alvo` (card Caixa parado mostrava
"alvo NaN%"). Testes em `tests/carteira-visual.test.js`.

## Aba Upside (29/12/2026)

Sexta aba, focada no upside potencial até o **Stop Gain** da Swing (o
preço-alvo real da planilha): total em R$ e % do patrimônio, ranking
ordenável (potencial %, potencial R$, risco/retorno, capturado, peso,
breakeven) com filtro por objetivo, downside até o **Stop Loss**,
risco/retorno por posição, seção "sem alvo definido" para quem não tem
Stop Gain (sem alvo inventado) e, como complemento, upside capturado,
colchão/breakeven, placar ganhadoras x perdedoras, concentração do
ganho aberto e referência "até a máxima de 52s" (High52). Colunas
reconhecidas pelos nomes reais — Stop Loss, Stop Gain, Preço Atual,
Posição Final, Perda Esperada, Ganho Esperado, High52, Low52 — como
opcionais no contrato/modelo; "Ganho/Perda Esperada" da planilha são
exibidos como conferência, com divergência declarada acima de 2%. O R$
do potencial usa a conversão implícita do lote (valor ÷ (preço atual ×
quantidade)) para não misturar moeda em posição em dólar. Barra com 6
itens e rótulos curtos (Perf., Histórico). Módulos alterados: `?v=`
subiu para `20261229-4` nos dois index. Nenhum número existente
mudou. Testes em `tests/carteira-upside.test.js`.

A mesma entrega cruza as posições com a aba **"Preço Alvo"** (consenso
TC/BTG/Caio/Reuters/Warren pelo ticker) com filtro de sanidade: upside
fora de [-80%, +300%] ou Preço Hoje divergindo mais de 2x do Preço
Atual da Swing vira "alvo suspeito — conferir planilha", fora do
ranking de consenso e do total. E a aba Carteira virou **Portfólio**,
com a seção "Cenários e retorno esperado" lendo a aba **"Cenários"**
(blocos por rótulo, não por linha fixa): alocação atual x meta
editável x meta oficial com ajuste em R$, retorno real ao ano e
patrimônio final por cenário x horizonte (12/24/48/60 meses),
atual x meta x tudo no CDI, premissas-chave do cenário escolhido e
leitura de risco (melhor/pior, dispersão, quantos batem o CDI, quanto
a meta adiciona). Rotulado na tela como simulação com premissas
editáveis da planilha, sem impostos/aportes, não previsão. As duas
abas são lidas à parte, somente-leitura e tolerantes a falha: se
faltarem ou mudarem de layout, a seção some com aviso sem derrubar o
painel. Ficou de fora: o detalhe por classe/ativo do cenário
selecionado na planilha (depende da seleção feita lá dentro).

Separação Alocação x Cenários (29/12/2026, pedido do Caio): a aba
Portfólio foi dividida em duas — **Alocação** (posição atual:
atual x meta editável x meta oficial com ajuste em R$, alocação por
classe, desvio vs. alvo, concentração, subclasses, posições e ficha)
e **Cenários** (projeção futura: leitura de risco, retorno real e
patrimônio final por cenário x horizonte, premissas do cenário
escolhido, rótulo de simulação/não-previsão). Sem conteúdo duplicado;
Hoje linka para as duas. Barra com 7 itens (Hoje, Alocação, Cenários,
Perf., Upside, Decisões, Histórico) com rolagem horizontal suave,
botões de no mínimo 60px e indicador deslizante que segue o botão
real e rola a barra até a aba ativa. Nenhum número, leitura ou módulo
mudou (`?v=` mantido). Testes em
`tests/carteira-separacao.test.js`.

## Alocação top-down e base de meta única (29/12/2026)

A planilha tem duas metas que podem mandar o oposto: a **oficial**
(Referência Portfólio) e a **do simulador** (meta editável da aba
"Cenários"). Antes, o bloco do topo da Alocação destacava o ajuste
pela meta do simulador enquanto alertas, próxima decisão, simulador
de aporte e caixa parado usavam a oficial — sinais invertidos sem
rótulo em Crescimento, RF Inflação e Previdência.

A aba Alocação foi reconstruída top-down com seletor de base no
topo ("Meta oficial", padrão, x "Meta do simulador", escolha
persistida no aparelho) governando todos os sinais comprar/vender
da página: nível 1 grandes classes, nível 2 subclasses/objetivos
sob a classe-mãe (com selo "metas divergem: oficial vende ·
simulador compra" onde os sinais invertem) e nível 3 posições.
Cálculo puro em `alocacaoTopDown` (`js/calculo.js`), reaproveitando
os números existentes das duas fontes; classe sem meta no simulador
(ex.: Caixa) fica rotulada sem sinal inventado. Se a aba "Cenários"
faltar ou mudar de formato, a Alocação segue só com a meta oficial,
sem seletor. Auditoria de rótulos: Hoje (alertas/próxima decisão),
Decisões (desvio, simulador de aporte, caixa parado) dizem "meta
oficial"; a aba Cenários diz "meta do simulador" em gráficos,
tabela e KPIs. Nenhum número, leitura ou login mudou; `?v=` subiu
para `20261229-5` nos dois index. Testes em
`tests/carteira-alocacao.test.js`.

Parser de Cenários dinâmico quanto a nome e número de cenários
(colunas reais a partir da C no cabeçalho "Premissas", lacuna não
desloca valores, renomear só o cabeçalho casa pela ordem das
linhas, blocos podem se mover/encostar, premissa nova aparece com
a unidade dela, leitura em `A1:AZ400`). Continuam estruturais os
rótulos de bloco ("Premissas", "Classe", "Patrimônio final",
"Retorno real") e o layout interno de cada bloco; renomear rótulo
faz a seção de Cenários sumir com aviso e a Alocação cair para a
meta oficial, sem derrubar o painel.

## Aba Crescimento × Fernando (29/12/2026)

Oitava aba, a pedido do Caio: acompanhar a alocação de Crescimento
comparando com a carteira recomendada do Fernando Marx
(Economatica/TradersClub), que varia. A fonte é uma planilha
SharePoint externa; como o painel é estático e só lê a planilha do
Caio, uma consulta diária agendada (manhã, America/Sao_Paulo) lê a
aba "Fernando Marx" na fonte e grava a composição na aba
**"Fernando"** da planilha dele — metadados (fonte, última
consulta, somas), tabelas atuais de ações e renda fixa e histórico
de consultas com o resumo das mudanças. Escrita restrita a essa
aba; falha de acesso mantém a última composição e avisa o Caio,
que só é avisado quando a composição muda ou a consulta falha.

O painel lê a aba "Fernando" somente-leitura e tolerante a falha
(cada aba opcional agora é buscada separadamente: uma ausente não
derruba as outras seções). Comparação: posições de Crescimento
(abertas, objetivo Crescimento, consolidadas) com peso dentro do
Crescimento × peso na carteira de ações dele, desvio em p.p.,
ajuste em R$ para igualar o peso dele, sobreposição, concentração
top 3/5 dos dois lados, blocos "você tem, ele não tem" / "ele tem,
você não tem" e a renda fixa dele como referência somente-leitura.
Pesos dele sem renormalizar (a soma da fonte é declarada). O
KLBN11 dele é notional de put vendida: rotulado e fora do ajuste
em R$ e da sobreposição; caixa dele é linha de referência. Parser
por rótulos em `normalizarFernando` (`js/modelo.js`), cálculo puro
`fernandoResumo` (`js/calculo.js`), testes em
`tests/carteira-fernando.test.js`. Barra com 8 itens; `?v=` subiu
para `20261229-6` nos dois index. Nenhum número existente mudou.

## Pacote de transições — referências @neropursue (30/12/2026)

A pedido do Caio ("Aplica o pacote no painel"), padrões do post
@neropursue reimplementados em vanilla, só apresentação: do
**transitions.dev**, number pop-in escalonado nos KPIs (fora os que
rolam via NumberFlow, para não empilhar), entrada animada de alertas
e do selo de conflito, text-states swap nos botões com estado
(Ocultar/Mostrar valores, Copiar lista → ✓ Copiado), expansão suave
do resultado da simulação de aporte e fade do backdrop da ficha;
de **BoardUI/Bencho** como referência, hierarquia de KPI (rótulo
pequeno em caixa alta sobre o valor), toast de confirmação em vidro
acima da barra (lista copiada, troca de base de meta, privacidade)
e destaque da fatia do donut ao toque/hover. Descartados: affectUI,
HorizonX e galerias de landing page; nada de React/Tailwind.
`prefers-reduced-motion` desliga todas as animações novas; toast sem
valor em R$ (privacidade intacta). Módulos `js/*.js` intocados, `?v=`
mantido em `20261229-6`; nenhum número, leitura ou login mudou.
Testes em `tests/carteira-transicoes.test.js`.

## Limpeza (i) — textos explicativos em popover (30/12/2026)

A pedido do Caio ("Algumas tabelas tem texto demais explicando.
Coloque esses textos como um popup de um (i) de informação em
algum lugar e deixe mais clean"), os parágrafos de metodologia,
definição, ressalva e "como ler" das 8 abas saíram da superfície
e foram para um botão (i) no cabeçalho do card/seção, abrindo
popover de vidro com o texto integral — nada se perde. Conceitos
das referências salvas, reimplementados em vanilla: **Liquid
Glass** no popover (mesmo vidro dos pop-ups de gráfico), spring
de entrada **Motion/Bézier** a partir do botão, microinteração
elástica no (i) (**Magic UI/Animate UI**), hierarquia
tipográfica limpa (**BoardUI**) e transições suaves de layout.
Ficam visíveis: rótulos de base de meta, selo "metas divergem",
rótulo de estimativa do IR, notional de put vendida, data da
última consulta do Fernando, avisos de erro/ausência e todos os
números. Toque fora/Esc/scroll fecham, clamp nas bordas, foco
volta ao botão no Esc, `prefers-reduced-motion` desliga as
animações novas e a privacidade borra R$ também no popover.
Módulos `js/*.js` intocados, `?v=` mantido em `20261229-6`;
nenhum número, leitura ou login mudou. Testes em
`tests/carteira-info.test.js`.

## Risco do portfólio na Alocação (30/12/2026)

A pedido do Caio ("Coloque indicadores de risco de portfólio na
aba de alocação. Como estou e compare com benchmarkings"), a
Alocação ganhou o bloco **Risco do portfólio** depois do Nível 1:
leitura de abertura derivada dos números, KPIs (volatilidade,
Sharpe vs. CDI, beta/correlação vs. Ibovespa, drawdown máximo/
atual mensal, VaR histórico 5%, pior mês e % de meses negativos,
retorno real anualizado por unidade de risco), tabela
**Você × Ibovespa × CDI** e barras comparativas de volatilidade e
drawdown com pop-up — tudo na mesma janela (seletor 12M/24M/36M/
Tudo conforme a série sustenta) e metodologia, a partir das
séries mensais já lidas (`retorno_mensal` e Ibov pela
`curva_base100`). Frequência mensal; VaR é percentil 5 histórico,
só com 12+ meses e rotulado como histórico; benchmark sem série
suficiente aparece como —, nunca estimado. **Risco da posição de
hoje**: exposição a renda variável (com meta/desvio da base
escolhida no topo da aba), top 5 sem caixa, maior posição, HHI e
nº efetivo, caixa e exterior/moeda estrangeira. Metodologia
integral atrás do (i). Cálculo puro novo
`CarteiraCalculo.riscoPortfolio` em `js/calculo.js`, `?v=` subiu
para `20261230-1` nos dois index; nenhum número existente, leitura
ou login mudou. Testes em `tests/carteira-risco.test.js`.

## Auditoria completa de UI — todos os conceitos (30/12/2026)

A pedido do Caio ("Aplique os conceitos de UI todos disponíveis no
app de banco"), auditoria conceito a conceito das referências
salvas (`~/memory/topics/referencias-ui.md`) e conclusão do que
faltava, tudo em vanilla e só apresentação — nenhum número,
leitura ou login mudou; módulos `js/*.js` intocados, `?v=` mantido.

- **Motion/Bézier**: troca de aba desliza na direção da ordem da
  barra; FLIP ao ordenar/filtrar (Upside, Crescimento) e ao trocar
  base de meta/janela de risco (Alocação) — a linha desliza da
  posição antiga à nova, só `transform`.
- **Liquid Glass**: cabeçalho fixo em vidro (82% opaco + blur,
  fallback sólido sem `backdrop-filter`), somando-se a barra,
  pop-ups, popover (i), toast, seletores e ficha.
- **BoardUI/Bencho**: sparkline embutida no KPI de lucro da Hoje
  (borra no modo privacidade) e cabeçalho de tabela fixo ao rolar.
- **NumberFlow**: melhor/pior cenário (Cenários) e patrimônio do
  Crescimento rolam ao trocar horizonte/ordenar, sem empilhar
  pop-in.
- **dnd kit**: cards da Hoje arrastáveis pela alça ⠿ (toque/mouse),
  ordem persistida no aparelho, setas do teclado como alternativa.
- **React Bits/affectUI pontual**: estado vazio discreto com
  reticências suaves e gradiente sutil no número principal.
  **Fora de propósito**: fundo animado, glow chamativo e texto
  letra a letra — ruído competindo com número financeiro.
- **60fps.design**: microinterações recalibradas para ~300ms.
- `prefers-reduced-motion` desliga tudo que é novo. Testes em
  `tests/carteira-ui-completa.test.js`.

## Controle de versão (30/12/2026)

A pedido do Caio ("inclua um controle de versão no painel da carteira"),
o painel tem versão semântica própria com fonte única em
`carteira/js/versao.js` (`PainelVersao.versao` + `changelog`), exibida
discretamente no rodapé da Hoje (e na tela de login) — sem botão
constante no cabeçalho, a pedido do Caio em 30/12/2026 ("faz igual do
banco: só aparece quando tiver efetivamente atualização"); tocar na
versão do rodapé abre o histórico de mudanças, e o aviso de atualização
só aparece quando a versão publicada é maior que a carregada. Começou em **2.2.0**: 2.0.0 = virada da v2, 2.1.0 = abas
Performance/Upside/Alocação top-down/Crescimento, 2.2.0 = risco, UI
completa e o próprio controle de versão. O painel também confere, uma
vez por abertura e sem bloquear nada, se o `js/versao.js` publicado é
mais novo que o carregado; se for, mostra aviso com botão de recarregar
(falha de rede ou formato inesperado = silêncio, sem aviso falso).

**Regra: toda entrega sobe a versão** — minor para aba/bloco novo,
patch para correção/ajuste visual — **e adiciona uma entrada no topo do
changelog** em `js/versao.js`, junto do cache-busting `?v=` dos dois
index. `tests/carteira-versao.test.js` trava formato da versão, ordem do
changelog, presença na tela e a comparação de versões.

## Rentabilidade na Hoje + checagem de atualização (30/12/2026, v2.3.0)

A pedido do Caio, a Hoje ganhou o bloco **Rentabilidade** logo
depois do hero: Dia, Mês, Trimestre (calendário corrente) e Ano
(calendário até o último fechamento), cada um com ganho % e total
em R$, em small multiples de barras divergentes contra CDI,
Ibovespa e IPCA no mesmo período (paleta fixa, pop-up de vidro,
metodologia atrás do (i)). Cálculo puro novo
`CarteiraCalculo.rentabilidadeResumo` reaproveitando
`periodoResumo` (retorno mensal composto; Ibov pela curva) e o
resultado do dia já calculado; `diarioResumo` passou a expor o
Ibovespa do último fechamento (razão dos dois últimos preços da
Rentabilidade). CDI/IPCA do dia não são lidos: aparecem como —,
nunca estimados. Mês corrente é parcial até o último fechamento,
declarado na tela; período que a série não cobre inteiro vem com
`série parcial`. Ganho total em R$ dos períodos mensais é
aproximação sem fluxos (patrimônio atual × retorno/(1+retorno)),
declarada no (i); o R$ do dia é o resultado calculado.

A checagem de atualização, que já rodava na abertura, ficou no
nível da mesada: também ao voltar para o app
(`visibilitychange`/`focus`), no máximo 1x a cada 30 min
(throttle e dispensa por versão em
`PainelVersao.criarChecador`, testados), aviso dispensado não
repete na sessão, offline/erro/formato inválido continua em
silêncio e o Recarregar fura o cache do HTML com query nova (o
login fica no localStorage). Versão 2.3.0, `?v=` em
`20261230-5` nos dois index; nenhum número existente mudou.
Testes em `tests/carteira-rentabilidade.test.js` e
`tests/carteira-versao.test.js`.

## De onde veio o dia (30/12/2026, v2.4.0)

A pedido do Caio ("coloque uma forma de ver de onde vem o resultado
do dia em gráfico"), a Hoje ganhou o card **De onde veio o dia** logo
depois da Rentabilidade: barras divergentes de contribuição em R$ e
% do resultado, agrupáveis por ativo (padrão), classe ou objetivo
(escolha persistida no aparelho), a partir da coluna Resultado do
Dia das posições abertas do modelo — nenhum número novo. Cálculo puro
`CarteiraCalculo.atribuicaoDia`: soma fecha com o resultado exibido
(diferença declarada se houver), meio da lista vira "Outros (n)" com
mais de 12 grupos, posição com resultado zero fica fora e é contada
no (i). Toque na barra abre pop-up de vidro; no nome do ativo, a
ficha existente. Testes em `tests/carteira-dia-origem.test.js`.

## Correção do aviso de atualização (30/12/2026, v2.4.1)

Caio reportou o botão Recarregar aparecendo na v2.3.1 sem versão
nova publicada. Causa raiz: `#nova-versao{display:flex}` vencia o
`[hidden]` do navegador (especificidade), então o aviso nascia
visível com os botões desde o primeiro paint, embora a checagem
nunca o tivesse exibido — parser, comparação e dispensa estavam
corretos. Correção: regra global `[hidden]{display:none!important}`
no `carteira/index.html` (vale também para nav/gate/pop/toast),
com regressão travada em `tests/carteira-versao.test.js`. Versão
2.4.1, `?v=20261230-6` nos dois index; nenhum número mudou.

## Cota e fluxos na aba Crescimento (30/12/2026, v2.5.0)

A pedido do Caio ("coloque na aba crescimento a evolução da cota
crescimento e os aportes e retiradas"), a aba Crescimento ganhou,
acima da comparação com o Fernando (intacta), dois blocos da mesma
fonte já lida para a Perf. — abas "Cota Crescimento" e "Fluxos
Crescimento" via `crescimentoResumo`, sem leitura nova e sem número
novo: evolução da cota (fechamentos mensais base 100 contra
CDI/Ibov, retorno/patrimônio/capital por período 1M/3M/6M/12M/Ano/
Tudo conforme a série sustenta) e aportes e retiradas (totais,
líquido, barras do líquido por mês — por ano em período longo — e
fluxos recentes). Aporte/retirada é o fluxo externo da classe na
aba "Fluxos Crescimento" (positivo entra, negativo sai); compra/
venda interna não é fluxo. Cálculo puro
`CarteiraCalculo.crescimentoCotaResumo` reaproveitando
`crescimentoPerformance`; sem a aba Fernando, os blocos novos
continuam aparecendo e só a comparação fica indisponível. Versão
2.5.0, `?v=20261230-7` nos dois index (v1 só o cache-busting, como
manda a regra). Testes em `tests/carteira-cota-crescimento.test.js`.

## Correção da versão no login (30/12/2026, v2.5.1)

Na verificação pós-produção da v2.5.0, a tela de login oficial
mostrou "Versão oficial ." em branco. Causa raiz: o bloco inteiro
de controle de versão estava aninhado dentro de `UrlFetchApp.fetch`,
então preencher `#gate-versao`, registrar o histórico e iniciar a
checagem de atualização só aconteciam depois de um fetch posterior
e podiam se repetir a cada fetch. Correção: bloco movido para a
inicialização do script, executando uma vez; `UrlFetchApp.fetch`
voltou a começar pelo ramo `if (DEMO)`. Regressão comportamental
em `tests/carteira-versao.test.js` prova a abertura sem login e sem
fetch com a versão já preenchida e listeners únicos. Versão 2.5.1,
`?v=20261230-8` nos dois index (v1 só o cache-busting); nenhum
número, cálculo, leitura da planilha ou login mudou.

## Correção do % do dia (30/12/2026, v2.5.2)

Caio apontou no print do card "De onde veio o dia" que, em dia
líquido negativo (−R$ 312), ganho aparecia com % negativo e perda
com % positivo: `pctResultado` dividia a contribuição pelo total
com sinal. Correção em `CarteiraCalculo.atribuicaoDia`: % =
contribuição / |resultado líquido| × 100, sinal acompanhando a
contribuição em ativo/classe/objetivo e no pop-up; soma fecha em
+100% em dia positivo e −100% em dia negativo. Líquido menor que
R$ 1 em módulo não sustenta o %: `null` e a tela mostra —.
Rótulo visível trocado de "% do dia" para "% do resultado" (pop-up já usava esse nome) e explicação atrás do (i) atualizada, deixando claro que não é a variação percentual do ativo nem da carteira. Regressões em
`tests/carteira-dia-origem.test.js` com o exemplo do print, dia
positivo e líquido zero/quase zero. Versão 2.5.2,
`?v=20261230-9` nos dois index (v1 só o cache-busting); valores em
R$, barras, ordenação, fonte e leitura da planilha intactos.


## Card do dia sempre visível (31/12/2026, v2.5.3)

Caio não encontrou o card "De onde veio o dia" na v2.5.2: sem
contribuições diferentes de zero, `diaOrigemHtml()` retornava vazio
e o card sumia da Hoje. Correção: o card aparece sempre após
Rentabilidade quando há dados carregados, repetindo no topo o mesmo
`D.kpis.resultado_dia` já exibido (via `sMoney`, borrado no modo
privacidade) e mostrando estado vazio com a contagem de posições
sem movimento, sem afirmar mercado fechado e sem o seletor de
agrupamento nesse estado (preferência salva preservada). Com
contribuições, barras, % do resultado, pop-ups e ficha intactos.
Regressões comportamentais em `tests/carteira-dia-origem.test.js`
(com/sem contribuições, privacidade e ordem na Hoje). Versão
2.5.3, `?v=20261231-1` nos dois index (v1 só o cache-busting);
cálculos, fonte Resultado do Dia, leitura da planilha e login
intactos.
