/* Versão do app + Novidades (CHANGELOG bilíngue).
 * Ao lançar uma nova versão: atualize APP_VERSION, adicione uma entrada no topo de CHANGELOG,
 * atualize CHANGELOG.md, mude CACHE_NAME em sw.js e crie a tag git (ex.: v1.1.0). */
(function (g) {
  g.APP_VERSION = '2.4.0';
  g.CHANGELOG = [
    {
      version: '2.4.0',
      date: '2026-12-31',
      pt: [
        'Nova área “Ideias para melhorar o app” na tela da criança: ela escreve a sugestão, confere e envia direto para quem fez o app. 💡💌',
        'Antes de enviar, o app lembra: nada de nome, endereço, telefone ou segredo — só a ideia! 🔒'
      ],
      en: [
        'New “Ideas to make the app better” area on the child screen: kids write a suggestion, check it and send it straight to the person who made the app. 💡💌',
        'Before sending, the app reminds them: no name, address, phone number or secrets — just the idea! 🔒'
      ]
    },
    {
      version: '2.3.3',
      date: '2026-12-31',
      pt: [
        'Correção no Mercadinho: agora dá para tirar 3 estrelas no modo fácil de “Um mês depois...” escolhendo as opções mais econômicas. ⭐⭐⭐',
        'A atualização automática da versão anterior continua valendo para o app pegar as novidades sozinho. 🔄'
      ],
      en: [
        'Market game fix: you can now earn 3 stars in easy mode in “One month later...” by picking the most economical options. ⭐⭐⭐',
        'The automatic update from the previous version still applies, so the app picks up new versions by itself. 🔄'
      ]
    },
    {
      version: '2.3.2',
      date: '2026-12-31',
      pt: [
        'Atualização automática reforçada: o app agora procura a versão nova ao abrir e ao voltar para a tela, e aplica sozinho para você pegar os sons e a música. 🔄🎵'
      ],
      en: [
        'Stronger automatic updates: the app now checks for the new version when it opens and when you come back, and applies it by itself so you get the sounds and music. 🔄🎵'
      ]
    },
    {
      version: '2.3.1',
      date: '2026-12-31',
      pt: [
        'Agora o app tem sonzinhos curtos e suaves: nova versão, transferência, dinheiro recebido, objetivo alcançado, medalha, tarefas, Banco do Papai, mercadinho e erro gentil. 🔔',
        'Também tem música de fundo suave nas telas da criança, depois do primeiro toque. 🎵',
        'Se não quiser, dá para desligar em Área do pai → Configurações → Sons/Música.'
      ],
      en: [
        'The app now has short, soft sounds: new version, transfers, money received, goals reached, medals, chores, Daddy\'s Bank, the market game and gentle errors. 🔔',
        'It also has soft background music on the child screens after the first tap. 🎵',
        'If you prefer silence, turn them off in Parent area → Settings → Sounds/Music.'
      ]
    },
    {
      version: '2.3.0',
      date: '2026-12-31',
      pt: [
        'Agora você pode transferir dinheiro entre os potes! 🔁 Toque em “Transferir entre potes”, escolha de onde sai, para onde vai e o valor.',
        'O dízimo e a Emergência continuam protegidos: eles não saem por transferência, mas podem receber se você quiser colocar mais. ⛪🛟',
        'Do Banco do Papai só sai o saldo líquido, e de Objetivos só o que ainda não foi separado para um objetivo. Se a Emergência encher numa transferência, o que passar vai para o Livre.',
        'A rosquinha dos potes ganhou os valores na legenda e os percentuais agora fecham 100%. 🍩'
      ],
      en: [
        'Now you can transfer money between pots! 🔁 Tap “Transfer between pots”, choose where it comes from, where it goes and the amount.',
        'The tithe and Emergency stay protected: they cannot leave by transfer, but they can receive if you want to add more. ⛪🛟',
        'Only the daily-liquidity balance leaves Daddy\'s Bank, and only money not yet set aside for a goal leaves Goals. If Emergency fills up during a transfer, the extra goes to Free.',
        'The pot donut now shows values in the legend and its percentages add up to 100%. 🍩'
      ]
    },
    {
      version: '2.2.0',
      date: '2026-12-30',
      pt: [
        'O app ficou mais divertido de mexer! ✨ Os números dos potes agora rolam dígito por dígito, as telas deslizam e a barrinha de baixo é de vidro.',
        'Novo desenho de rosquinha 🍩 na tela inicial mostrando onde seu dinheiro está guardado.',
        'Medalha nova comemora com mais festa! 🏅'
      ],
      en: [
        'The app is more fun to use! ✨ Pot numbers now roll digit by digit, screens slide and the bottom bar is made of glass.',
        'New donut picture 🍩 on the home screen showing where your money is kept.',
        'New medals celebrate with a bigger party! 🏅'
      ]
    },
    {
      version: '2.1.0',
      date: '2026-12-26',
      pt: [
        'O dinheiro do Desafio dos irmãos agora rende juros! 📈 Todo dia 1º ele ganha a mesma taxa da liquidez diária do Banco do Papai, e os juros entram na parte de cada irmão.',
        'Quer juros maiores? Só travando o dinheiro no Banco do Papai por 3 ou 6 meses.'
      ],
      en: [
        'Brothers\' challenge money now earns interest! 📈 On the 1st of every month it gets the same rate as daily liquidity in Daddy\'s Bank, added to each brother\'s share.',
        'Want higher interest? Only by locking money in Daddy\'s Bank for 3 or 6 months.'
      ]
    },
    {
      version: '2.0.0',
      date: '2026-12-25',
      pt: [
        'Versão 2.0 a pedido do Pedro! 🎉 Um monte de novidades para vocês.',
        'Botão "Fiz!" 🙋: em "Minhas tarefas", toque quando terminar uma tarefa. Aparece uma estrelinha de ampulheta ⏳ até o papai aprovar.',
        'Lista de desejos ⭐: quer muito uma coisa? Anote, espere 7 dias e a Lili pergunta "Ainda quer?". Desistir com paciência dá a medalha Paciência 🐢.',
        'Árvore do dinheiro 🌳: no Banco do Papai, sua árvore cresce com o dinheiro guardado e ganha uma moedinha-fruto a cada mês de juros. No perfil Simples, a plantinha do Guardar cresce na tela inicial.',
        'Mercadinho da Lili 🛒: jogo de compras com moedinhas de brincadeira (não mexe nos seus potes!). Tem lanche, festa, material escolar, presente, inflação e "isso ou aquilo".',
        'Desafio dos irmãos 🤝: uma meta da família em que os dois colocam um pouquinho e comemoram juntos.',
        'Missões nível 2 🚀: banco, ações, poupança x CDB, golpes na internet e impostos.',
        'Resumo do mês 📊: veja quanto entrou, gastou, doou e ganhou de juros, com um gráfico e um recado da Lili.'
      ],
      en: [
        'Version 2.0, requested by Pedro! 🎉 Lots of new things for you.',
        '"I did it!" button 🙋: in "My chores", tap it when you finish a chore. An hourglass star ⏳ shows until Dad approves.',
        'Wishlist ⭐: really want something? Write it down, wait 7 days and Lili asks "Still want it?". Letting it go patiently earns the Patience medal 🐢.',
        'Money tree 🌳: in Daddy\'s Bank, your tree grows with your savings and gets a coin-fruit for every month of interest. In the Simple profile, the Saving plant grows on the home screen.',
        'Lili\'s Market 🛒: a shopping game with pretend coins (it never touches your pots!). Snack, party, school supplies, a gift, inflation and "this or that".',
        'Brothers\' challenge 🤝: a family goal where both chip in and celebrate together.',
        'Level 2 missions 🚀: banks, stocks, savings vs CDs, online scams and taxes.',
        'Month summary 📊: see what came in, what you spent, gave and earned in interest, with a chart and a note from Lili.'
      ]
    },
    {
      version: '1.2.0',
      date: '2026-11-04',
      pt: [
        'Agora você vê suas tarefas! ✅ Na tela inicial aparece "Minhas tarefas", com estrelinhas para cada vez que o papai marcou uma tarefa feita.',
        'Mostra quanto da mesada você já garantiu e as tarefas extras para ganhar mais.'
      ],
      en: [
        'Now you can see your chores! ✅ The home screen shows "My chores", with a star for each time Dad marked a chore as done.',
        'It shows how much of your allowance you have earned so far, and the extra chores to earn more.'
      ]
    },
    {
      version: '1.1.0',
      date: '2026-11-02',
      pt: [
        'Sincronização na nuvem! ☁️ Na Área do pai, em "Sincronizar / Sync", crie a conta da família (e-mail e senha) e entre com ela no iPad das crianças e no celular do pai.',
        'Tudo que muda num aparelho aparece no outro em segundos.',
        'Continua funcionando sem internet: as mudanças ficam guardadas e sobem quando a conexão voltar. Se os dois aparelhos mexerem ao mesmo tempo, nada se perde (saques, pagamentos e lançamentos dos dois lados valem).',
        'Fotos dos objetivos também sincronizam.',
        'Ícone de nuvem no topo mostra se está sincronizado, sem internet ou com erro.',
        'Esqueceu a senha do pai? Agora dá para criar uma nova usando a senha da conta da família. E a senha da conta pode ser trocada por um link no e-mail.'
      ],
      en: [
        'Cloud sync! ☁️ In the Parent area, under "Sincronizar / Sync", create the family account (email and password) and sign in with it on the kids\' iPad and on Dad\'s phone.',
        'Anything that changes on one device shows up on the other within seconds.',
        'It still works offline: changes are saved and upload when the connection is back. If both devices change things at the same time, nothing is lost (withdrawals, payments and entries from both sides count).',
        'Goal photos sync too.',
        'A cloud icon at the top shows whether it is synced, offline or has an error.',
        'Forgot the parent password? You can now set a new one using the family account password. And the account password can be changed through an email link.'
      ]
    },
    {
      version: '1.0.0',
      date: '2026-11-02',
      pt: [
        'Primeira versão do app de mesada! 🎉',
        'Perfis para cada filho com avatar, PIN opcional e idioma próprio (Português/English).',
        'Dois tipos de app: Simples (Dízimo, Guardar, Gastar) e Completo (Dízimo, Emergência, Banco do Papai, Objetivos, Livre).',
        'Área do pai com senha: mesada, porcentagens, tarefas padrão e extras, pagamento com divisão automática nos potes e histórico completo.',
        'Banco do Papai com liquidez diária e aplicações travadas de 3 e 6 meses, juros compostos mensais e gráfico de projeção.',
        'Objetivos com foto, valor, prazo, barra de progresso e comemoração.',
        'Reserva de emergência com meta de 3 mesadas.',
        'Missões semanais da coruja Lili com quiz e medalhas.',
        'Backup em arquivo (exportar/importar) e funciona offline como app na tela inicial.'
      ],
      en: [
        'First version of the allowance app! 🎉',
        'A profile for each child with avatar, optional PIN and their own language (Português/English).',
        'Two app types: Simple (Tithe, Save, Spend) and Complete (Tithe, Emergency, Daddy\'s Bank, Goals, Free).',
        'Password-protected parent area: allowance, percentages, standard and extra chores, payments split automatically into pots, and full history.',
        'Daddy\'s Bank with daily liquidity and 3- and 6-month locked deposits, monthly compound interest and a projection chart.',
        'Goals with photo, amount, deadline, progress bar and celebration.',
        'Emergency fund with a goal of 3 allowances.',
        'Weekly missions with Lili the owl, quizzes and medals.',
        'File backup (export/import) and works offline as a home-screen app.'
      ]
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
