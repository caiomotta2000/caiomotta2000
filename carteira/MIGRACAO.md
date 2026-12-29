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
