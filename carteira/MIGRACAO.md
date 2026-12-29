# Migração do Painel da Carteira — v1 → v2

Estado em 29/12/2026: Fases 0–4 concluídas e mergeadas. A **v1 continua
oficial** em `carteira/`; a **v2 roda em paralelo** em `carteira/v2/`,
atrás do mesmo login, lendo as mesmas abas e os mesmos módulos
(`js/contrato.js`, `js/modelo.js`, `js/calculo.js`).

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

## Fase 5 — virada (preparada, NÃO executada)

Critério do plano: **paridade em uso real por pelo menos 2 semanas,
incluindo um fechamento de mês**, com a tabela de paridade da aba
Histórico sem divergências — ou dispensa explícita do Caio.

Passo de virada, quando o critério for atingido (um PR só):

1. Mover `carteira/v2/index.html` para `carteira/index.html`, ajustando os
   caminhos dos módulos de `../js/` para `js/` e o link "painel oficial"
   para apontar à v1 congelada.
2. Preservar a v1 atual em `carteira/v1/index.html` (congelada, sem
   evolução) por pelo menos um ciclo de fechamento.
3. Rodar todos os testes (`node tests/*.test.js`) e conferir a paridade
   na fixture antes do merge.
4. Merge só com autorização do Caio para produção.

Rollback: reverter o PR da virada (a v1 congelada volta a ser a raiz) —
nenhum dado é migrado, a planilha continua sendo a fonte da verdade e o
painel não escreve nela.

## Fase 6 — conciliação de notas (só desenho, sem escrita)

Não implementada. Desenho aprovado no plano: fila de notas do BTG com
extração, conferência contra a planilha e aprovação do Caio item a item
**antes** de qualquer escrita. Exigiria escopo de escrita na Sheets API e
autorização própria — nada disso foi pedido ou concedido nesta rodada.
