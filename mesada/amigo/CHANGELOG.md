# Changelog / Novidades

Formato: [SemVer](https://semver.org/lang/pt-BR/). A tela "Novidades" do app lê `js/version.js`.

## v2.4.0 — 2026-12-31
- Ideias da criança para melhorar o app: card “💡 Ideias para melhorar o app” na home e tela própria com categorias (coisa nova / não funcionou / adorei / outra ideia) e texto até 500 caracteres, sem pedir nome/contato. A criança confere a ideia numa confirmação simples (com aviso para não escrever nome, endereço, telefone ou segredo) e envia DIRETO ao desenvolvedor via FormSubmit (e-mail já público no app de leitura), sem revisão do pai e sem abrir app de e-mail. Estados honestos: enviando, sucesso com som/confete, falha de rede guarda a ideia e oferece tentar de novo; toque repetido não duplica.
- `settings.feedbackIdeas` é só histórico sincronizado de enviadas/falhas/rascunhos (lista com id no documento meta, merge por id; migração cria a lista vazia e converte o `pending` do preview com revisão para `failed`). Área do pai → Configurações mostra o histórico/status, permite tentar de novo uma que falhou e apagar — sem aprovar nada. Metadados mínimos no envio: categoria, texto, app principal/amigo, versão, idioma e aparelho resumido — sem saldos, nomes, histórico ou IDs.
- Replicado em `amigo/`.

## v2.3.3 — 2026-12-31
- Correção do Mercadinho (bug relatado por Caio): no modo fácil de “Um mês depois...” (inflação), 3 estrelas eram impossíveis — preços inflados arredondados sempre para cima (passo de 50) davam total mínimo de 750 e sobra máxima de 50, abaixo do limiar de 3 estrelas (sobra ≥ 80 = 10% do orçamento de 800). Correção mínima: arredondar para o múltiplo de 50 mais próximo (como o normal já faz com passo de 10); total mínimo cai para 700, sobra máxima sobe para 100 e só a combinação mais econômica tira 3 estrelas. Auditoria de todos os cenários × dificuldades: era o único impossível; os demais já alcançavam 3 estrelas com jogo ótimo. XP/medalhas/estrelas salvas preservados, sem mudança de dados. Sai como v2.3.3 (e não na v2.3.2 já publicada) para o cache/versão mudarem e os aparelhos detectarem a atualização automática. Replicado em `amigo/`.

## v2.3.2 — 2026-12-31
- Atualização automática/forçada de versão: novo service worker chama `skipWaiting` após popular o cache (assets buscados com `cache: 'reload'` e cache-busting `?v=2.3.2` no `index.html`), activate limpa só caches antigos do próprio app e faz `clients.claim`; app registra com `updateViaCache: 'none'`, chama `reg.update()` na abertura, ao voltar visível/foco/pageshow e a cada 15 min (com throttle), aplica worker waiting/installed automaticamente sem depender de clique no banner (banner vira feedback, com som uma vez), e recarrega no `controllerchange` só se já havia controller, uma vez e com anti-loop de sessão. Login, localStorage/IndexedDB/Firebase e dados preservados; nenhuma limpeza de storage do usuário. Replicado em `amigo/`.

## v2.3.1 — 2026-12-31
- Pacote de sons WebAudio procedural (`js/sounds.js`, sem arquivos/dependência), família soft/glass com limiter, cooldown por cue, deduplicação por prioridade e humanização leve: atualização, sucesso, transferência/moedinhas, dinheiro recebido, objetivo, medalha, tarefa enviada/aprovada, Banco aplicar/resgatar/juros, desejo pronto, acerto/erro do quiz/mercadinho e erro gentil. Interruptores separados “Sons” e “Música”, ligados por padrão na Área do pai → Configurações, persistidos só no aparelho (`mesada-lili:sounds:v1`/`mesada-lili:music:v1`), sem mudar schema/sync. Música de fundo generativa em loop Cmaj7–Am7–Fmaj7–G (~67 bpm, 14,4s), pad/pluck/baixo suaves em volume baixo com fade e ducking nos sons importantes; começa só após o primeiro gesto nas telas da criança, pausa/fade na área do pai e com app oculto, retoma ao voltar. Referências musicais de princípio: ZzFXM/ZzFX Studio, LoopSmith e VibeLab, sem importar código. No iOS, unlock no primeiro gesto; banner de atualização antes do gesto fica pendente e toca uma vez no primeiro gesto com banner visível. Sem sons retroativos ao abrir/sincronizar histórico. Referências de padrão (sem copiar código/presets): eakbulut/foley, apreezofficial/apsoundly, smolgroot/earcons, rexa-developer/tiks, KilledByAPixel/ZzFX e chr15m/jsfxr; Kenney CC0 fica como alternativa futura gravada, fora desta entrega por peso/cache e OGG no iOS. Replicado em `amigo/`.

## v2.3.0 — 2026-12-31
- Transferência entre potes pela tela da criança (`Logic.transferPot`, histórico `kind: 'transfer'` com `from`/`to`/`amount`, sem sinal de entrada/saída no resumo): dízimo e emergência nunca são origem e podem ser destino (saque de emergência existente intacto; destino Emergência completa até a meta e o excedente manual vai para Livre, sem mudar o overflow da divisão automática para Investir); Investir só transfere o saldo líquido; Objetivos só o não alocado; total invariante, sem schema novo. Modal De → Para com saldo transferível, atalhos metade/tudo, prévia antes/depois e erros PT/EN.
- Double-check do donut: fatias/centro/cards/total usam a mesma fonte (`potDisplayBalance`/`donutSlices`/`totalBalance`); legenda ganhou valores e percentuais por maior resto fechando 100%, com stops exatos. Contribuições ao desafio dos irmãos continuam fora do total/donut e aparecem no card próprio do desafio.

## v2.2.0 — 2026-12-30
- Conceitos de UI (referências salvas), só apresentação, nenhuma regra muda: NumberFlow (dígitos rolando em total/potes/banco/desejos, aria-label com valor final), transição de tela na direção das abas + indicador deslizante na tabbar, liquid glass em tabbar/segmentos/topbar com fallback sólido, press elástico, text-swap, celebração de medalha/meta mais marcada, donut dos potes na tela inicial. Arrastar desejos ficou fora: a ordem da lista é o tempo de espera dos 7 dias e reordenar exigiria campo novo nos dados/sync. `APP_VERSION`/`CACHE_NAME` 2.2.0 nos dois apps (mesada e amigo).

## v2.1.0 — 2026-12-26
- Desafio dos irmãos rende juros da liquidez diária (bankRates.liquid), compostos, creditados no dia 1º sobre a parte de cada irmão; id determinístico evita crédito duplo na sincronização; cancelar devolve com juros; desafio realizado/cancelado para de render.

## v2.0.0 — 2026-12-25 — "Versão 2.0 a pedido do Pedro!"

**PT-BR**
- **Fiz! / I did it!**: no card "Minhas tarefas" a criança marca tarefa padrão (limitado a feitas + pendentes ≤ vezes/mês) ou extra (um pedido por vez). O pedido fica "esperando o papai" (estrela de ampulheta ⏳). Área do pai: contador de pedidos na linha do filho e na aba Tarefas, lista com Aprovar/Recusar. Aprovar padrão = +1; aprovar extra = paga dividido nos potes. Recusa/aprovação aparecem para a criança uma vez. Sincroniza por id; aprovação em dois aparelhos offline paga uma vez só (requestLog na mesclagem).
- **Lista de desejos** (pote Livre no Completo / Gastar no Simples): item com nome, preço e figurinha; contagem "faltam X dias"; depois de 7 dias a Lili pergunta "Ainda quer?" → Comprar (sai do pote, precisa de saldo, entra no histórico) ou "Não quero mais" (medalha Paciência na primeira vez). Antes de 7 dias a compra pela lista fica travada; saques normais continuam livres. Saque do Livre/Gastar acima de 50% da mesada → Lili sugere a lista (dá para seguir).
- **Árvore do dinheiro** (SVG animado) no Banco do Papai: 6 estágios conforme o total do banco em mesadas (0 / ½ / 1 / 2 / 4), uma moeda-fruto por crédito de juros (limitada pelo tamanho da copa), legenda sobre juros compostos. No perfil Simples, plantinha do Guardar na tela inicial (sem frutos).
- **Mercadinho da Lili** (aba Missões → "Mercadinho"): 6 rodadas bilíngues (lanche, festa, material escolar, presente, inflação "um mês depois", custo de oportunidade "isso ou aquilo"), estrelas e medalhas especiais. Dinheiro de brincadeira: nunca toca potes nem histórico. Nível fácil (2 itens × 2 opções, preços redondos) e normal, escolhido pela idade (campo novo opcional no perfil; até 6 anos = fácil) ou manualmente.
- **Desafio dos irmãos**: o pai cria (nome, valor, figurinha, foto pequena); cada filho contribui do Objetivos (Completo) ou Guardar (Simples). Contribuições ficam como registros por criança (nada se perde com dois aparelhos). Progresso conjunto com a parte de cada irmão, sem ranking. Meta batida → comemoração; pai marca "Realizado" ou cancela e devolve a parte de cada um.
- **Missões nível 2**: banco e juros, ações, poupança x CDB, golpes na internet, impostos. Liberam com todas as medalhas do nível 1 ou pelo interruptor "Nível 2" no perfil (ligado automaticamente ao criar perfil com 8+ anos).
- **Resumo do mês** (aba Extrato da criança e Área do pai → Histórico): seletor de mês, entrou (mesada + extras), gastou, dízimo, juros, guardado, desafio, medalhas, % de tarefas (rosca SVG), gráfico de barras SVG e 1–2 frases positivas da Lili geradas dos números.
- Dados: migração automática (schemaVersion 2) com valores padrão; desafios em `settings.challenges` (versões antigas preservam o campo).

**EN**
- Kids tap "I did it!" on chores; Dad approves/declines (badges + list). Wishlist with a 7-day wait and Patience medal. Animated money tree in Daddy's Bank (and a Saving plant for Simple profiles). Lili's Market shopping game with pretend coins (easy/normal levels, inflation and opportunity-cost rounds). Brothers' cooperative challenge with per-child contributions and refunds. Level 2 missions (banks, stocks, savings vs CDs, scams, taxes). Month summary with SVG chart and Lili's comments.

## v1.2.0 — 2026-11-04
- Visão da criança: card "Minhas tarefas" na tela inicial (só leitura) com progresso de cada tarefa padrão (estrelas), % geral, mesada garantida até agora e lista de tarefas extras com valores.

## v1.1.0 — 2026-11-02

**PT-BR**
- Sincronização na nuvem (Firebase, plano gratuito): conta da família com e-mail e senha, criada na Área do pai → "Sincronizar / Sync"; o mesmo login no iPad das crianças e no iPhone do pai.
- Atualização em tempo real entre os aparelhos (onSnapshot).
- Local-first: o localStorage continua sendo o cache; o app funciona offline e sem conta. O SDK do Firebase só é baixado (CDN gstatic, v12.6.0) quando a sincronização está ligada.
- Conflitos sem perda: merge de 3 vias por entidade — saldos somam as diferenças dos dois aparelhos, listas mesclam por id, histórico só acrescenta (por id), demais campos "último a gravar vence" com `updatedAt`. Juros do mesmo mês creditados em dois aparelhos contam uma vez.
- Firestore: `families/{uid}` (ajustes), `children/{id}` (cada filho, sem histórico), `history/{filho}_{AAAA-MM}` (histórico por mês), `photos/{id}` (fotos dos objetivos) — nenhum documento passa de 1 MB.
- Primeiro login com dados nos dois lados: pergunta se usa a nuvem (padrão) ou substitui pela do aparelho; cópia de segurança local guardada.
- Status da sincronização na Área do pai e ícone de nuvem no topo.
- Link de redefinição de senha da conta da família; "Esqueci a senha do pai" usando a senha da conta da família.
- Regras do Firestore em `firestore.rules`.
- Testes: `tests/sync.test.js` (merge + dois aparelhos com nuvem falsa) e e2e de sincronização com nuvem simulada.

**EN**
- Cloud sync (Firebase, free plan): one family account (email + password), created in Parent area → "Sincronizar / Sync"; same login on the kids' iPad and Dad's iPhone.
- Real-time updates between devices (onSnapshot).
- Local-first: localStorage stays the cache; the app works offline and without an account. The Firebase SDK is only downloaded (gstatic CDN, v12.6.0) when sync is on.
- Lossless conflicts: per-entity 3-way merge — balances add both devices' deltas, lists merge by id, history is append-only (by id), other fields last-write-wins with `updatedAt`. Interest for the same month credited on two devices counts once.
- Firestore: `families/{uid}` (settings), `children/{id}` (each child, no history), `history/{child}_{YYYY-MM}` (monthly history), `photos/{id}` (goal photos) — no document exceeds 1 MB.
- First sign-in with data on both sides asks whether to use the cloud (default) or replace it with this device's data; a local safety copy is kept.
- Sync status in the Parent area and a cloud icon in the header.
- Family account password-reset link; "Forgot the parent password" using the family account password.
- Firestore security rules in `firestore.rules`.
- Tests: `tests/sync.test.js` (merge + two devices against a fake cloud) and a sync e2e against a mocked cloud.

## v1.0.0 — 2026-11-02

**PT-BR**
- Primeira versão do app de mesada.
- Perfis por filho (nome, avatar, cor, PIN opcional, idioma próprio PT/EN).
- Tipos de app: Simples (Dízimo 10%, Guardar, Gastar) e Completo (Dízimo 10%, Emergência, Banco do Papai, Objetivos, Livre — padrão 10/10/30/30/20).
- Área do pai com senha: mesada e porcentagens por filho, tarefas padrão (reduzem a mesada proporcionalmente se não feitas) e extras (renda extra com a mesma divisão), pagamento com divisão automática, ajuste de saldos, histórico completo, taxas do banco.
- Banco do Papai: liquidez diária 1% a.m., travado 3 meses 2% a.m., travado 6 meses 2,5% a.m., juros compostos mensais, resgate antecipado perde os juros, gráfico de projeção.
- Reserva de emergência com meta de 3 mesadas; ao completar, a parte dela vai para o Banco do Papai.
- Objetivos com foto, valor, prazo, barra de progresso e comemoração.
- 8 missões semanais da coruja Lili com quiz de 3 perguntas e medalhas.
- Backup JSON (exportar/importar); PWA offline.

**EN**
- First release of the allowance app.
- Per-child profiles (name, avatar, color, optional PIN, own PT/EN language).
- App types: Simple (Tithe 10%, Save, Spend) and Complete (Tithe 10%, Emergency, Daddy's Bank, Goals, Free — default 10/10/30/30/20).
- Password-protected parent area: per-child allowance and split, standard chores (missed ones reduce the allowance proportionally) and extra chores (extra income, same split), automatic split on payment, balance adjustment, full history, bank rates.
- Daddy's Bank: daily liquidity 1%/month, locked 3 months 2%/month, locked 6 months 2.5%/month, monthly compounding, early withdrawal forfeits interest, projection chart.
- Emergency fund goal of 3 allowances; once full, its share goes to Daddy's Bank.
- Goals with photo, amount, deadline, progress bar and celebration.
- 8 weekly missions with Lili the owl, 3-question quizzes and medals.
- JSON backup (export/import); offline PWA.
