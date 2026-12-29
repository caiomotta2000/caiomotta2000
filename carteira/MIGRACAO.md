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

## Fase 6 — conciliação de notas (só desenho, sem escrita)

Não implementada. Desenho aprovado no plano: fila de notas do BTG com
extração, conferência contra a planilha e aprovação do Caio item a item
**antes** de qualquer escrita. Exigiria escopo de escrita na Sheets API e
autorização própria — nada disso foi pedido ou concedido nesta rodada.
