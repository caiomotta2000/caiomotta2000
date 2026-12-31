/* v2.0.0 — Mercadinho da Lili: jogo com "moedinhas da Lili" (dinheiro de brincadeira).
 * NUNCA mexe nos potes nem no histórico de verdade: só guarda recordes (estrelas) e medalhas especiais.
 * Preços em centavos. 'easy' (Lucas): 2 itens x 2 opções, preços redondos. 'normal' (Pedro): 3 itens x 3 opções. */
(function (g) {
  'use strict';
  const opt = (emoji, pt, en, easy, normal) => ({ emoji, name: { pt, en }, price: { easy, normal } });

  const SNACK_ITEMS = [
    { name: { pt: 'Bebida', en: 'Drink' }, options: [opt('🧃', 'Suco de caixinha', 'Juice box', 300, 350), opt('💧', 'Garrafinha de água', 'Water bottle', 200, 200), opt('🥤', 'Refrigerante', 'Soda', 400, 450)] },
    { name: { pt: 'Comida', en: 'Food' }, options: [opt('🧀', 'Pão de queijo', 'Cheese bread', 400, 400), opt('🥪', 'Sanduíche', 'Sandwich', 600, 650), opt('🍪', 'Biscoito', 'Cookies', 300, 250)] },
    { name: { pt: 'Sobremesa', en: 'Treat' }, options: [opt('🍎', 'Maçã', 'Apple', 100, 150), opt('🍫', 'Chocolate', 'Chocolate', 400, 380), opt('🍭', 'Pirulito', 'Lollipop', 100, 100)] }
  ];

  const SCENARIOS = [
    {
      id: 'snack', emoji: '🥪', kind: 'shop', color: '#ff7043',
      title: { pt: 'Lanche da escola', en: 'School snack' },
      intro: { pt: 'Monte o lanche da escola com {budget}. Escolha uma opção de cada item!', en: 'Build your school snack with {budget}. Pick one option for each item!' },
      budget: { easy: 800, normal: 1200 },
      items: SNACK_ITEMS
    },
    {
      id: 'party', emoji: '🎂', kind: 'shop', color: '#ec407a',
      title: { pt: 'Festa de aniversário', en: 'Birthday party' },
      intro: { pt: 'Você vai organizar uma festinha com {budget}. Cabe tudo?', en: 'You are throwing a little party with {budget}. Can you fit everything?' },
      budget: { easy: 1200, normal: 2000 },
      items: [
        { name: { pt: 'Balões', en: 'Balloons' }, options: [opt('🎈', 'Pacote de balões', 'Balloon pack', 500, 500), opt('🎈', 'Balões simples', 'Plain balloons', 300, 300), opt('✨', 'Balões metalizados', 'Shiny foil balloons', 800, 800)] },
        { name: { pt: 'Bolo', en: 'Cake' }, options: [opt('🎂', 'Bolo de chocolate', 'Chocolate cake', 1000, 900), opt('🍰', 'Bolo simples', 'Simple cake', 600, 600), opt('🎂', 'Bolo decorado', 'Fancy decorated cake', 1400, 1400)] },
        { name: { pt: 'Docinhos', en: 'Sweets' }, options: [opt('🍫', 'Brigadeiros', 'Brigadeiros', 600, 600), opt('🍿', 'Pipoca', 'Popcorn', 400, 400), opt('🧁', 'Docinhos finos', 'Fancy cupcakes', 1000, 1000)] }
      ]
    },
    {
      id: 'school', emoji: '✏️', kind: 'shop', color: '#42a5f5',
      title: { pt: 'Material escolar', en: 'School supplies' },
      intro: { pt: 'Hora de comprar o material da escola com {budget}!', en: 'Time to buy school supplies with {budget}!' },
      budget: { easy: 1500, normal: 2500 },
      items: [
        { name: { pt: 'Caderno', en: 'Notebook' }, options: [opt('📒', 'Caderno', 'Notebook', 800, 800), opt('📓', 'Caderno simples', 'Plain notebook', 500, 500), opt('🦸', 'Caderno de personagem', 'Superhero notebook', 1500, 1500)] },
        { name: { pt: 'Lápis de cor', en: 'Colored pencils' }, options: [opt('🖍️', 'Caixa com 12 cores', 'Box of 12 colors', 1000, 900), opt('✏️', 'Caixa com 6 cores', 'Box of 6 colors', 600, 600), opt('🌈', 'Caixa com 36 cores', 'Box of 36 colors', 1600, 1600)] },
        { name: { pt: 'Estojo', en: 'Pencil case' }, options: [opt('👝', 'Estojo', 'Pencil case', 600, 600), opt('🧵', 'Estojo de pano', 'Cloth pencil case', 400, 400), opt('🎒', 'Estojo com luzinha', 'Light-up pencil case', 1200, 1200)] }
      ]
    },
    {
      id: 'gift', emoji: '🎁', kind: 'shop', color: '#ab47bc',
      title: { pt: 'Presente para o irmão', en: 'A gift for your brother' },
      intro: { pt: 'Escolha um presente para o seu irmão com {budget}. Carinho também vale muito!', en: 'Choose a gift for your brother with {budget}. Love counts a lot too!' },
      budget: { easy: 1200, normal: 1500 },
      items: [
        { name: { pt: 'Presente', en: 'Gift' }, options: [opt('🚗', 'Carrinho', 'Toy car', 1000, 1000), opt('⚽', 'Bola', 'Ball', 700, 700), opt('🤖', 'Boneco robô', 'Robot figure', 1300, 1300)] },
        { name: { pt: 'Embrulho', en: 'Wrapping' }, options: [opt('🎀', 'Papel de presente', 'Gift wrap', 300, 300), opt('🛍️', 'Sacolinha', 'Gift bag', 200, 150), opt('📦', 'Caixa bonita', 'Pretty box', 500, 500)] },
        { name: { pt: 'Cartão', en: 'Card' }, options: [opt('💌', 'Cartão da loja', 'Store card', 400, 400), opt('🖍️', 'Desenho feito por você', 'A drawing made by you', 0, 0), opt('🎵', 'Cartão musical', 'Musical card', 600, 600)] }
      ]
    },
    {
      id: 'inflation', emoji: '🎈', kind: 'inflation', color: '#f4511e', base: 'snack', pct: 15,
      title: { pt: 'Um mês depois...', en: 'One month later...' },
      intro: { pt: 'O mesmo lanche, o mesmo dinheiro ({budget})... mas os preços subiram! Será que dá?', en: 'Same snack, same money ({budget})... but prices went up! Can you still make it?' },
      budget: { easy: 800, normal: 1200 },
      lesson: { pt: 'Isso é INFLAÇÃO: os preços sobem com o tempo e o mesmo dinheiro compra menos coisas. Por isso deixar o dinheiro rendendo juros ajuda!', en: 'That is INFLATION: prices go up over time and the same money buys fewer things. That is why letting money earn interest helps!' }
    },
    {
      id: 'choice', emoji: '⚖️', kind: 'choice', color: '#1e88e5',
      title: { pt: 'Isso ou aquilo?', en: 'This or that?' },
      intro: { pt: 'Você tem {budget}. Dá para escolher UMA coisa só. Qual você escolhe?', en: 'You have {budget}. You can only choose ONE thing. Which one do you pick?' },
      budget: { easy: 1000, normal: 2000 },
      choices: [
        opt('🎬', 'Cinema com pipoca', 'Movies with popcorn', 1000, 2000),
        opt('📚', 'Livro + sorvete', 'A book + ice cream', 1000, 2000)
      ],
      lesson: { pt: 'Você escolheu {chosen}. O que você deixou de ter ({other}) é o CUSTO DE OPORTUNIDADE. Toda escolha tem um, e tudo bem! O segredo é escolher pensando.', en: 'You chose {chosen}. What you gave up ({other}) is the OPPORTUNITY COST. Every choice has one, and that is OK! The secret is to choose thoughtfully.' }
    }
  ];

  function roundNear(cents, step) { return Math.round(cents / step) * step; }

  /* Monta a rodada para o nível: itens, opções e preços (com inflação aplicada). */
  function resolve(id, level) {
    const sc = SCENARIOS.find(s => s.id === id);
    if (!sc) throw new Error('scenario');
    const lv = level === 'easy' ? 'easy' : 'normal';
    const out = { id: sc.id, kind: sc.kind, emoji: sc.emoji, color: sc.color, title: sc.title, intro: sc.intro, lesson: sc.lesson, level: lv, budget: sc.budget[lv] };
    if (sc.kind === 'choice') {
      out.choices = sc.choices.map(o => ({ emoji: o.emoji, name: o.name, price: o.price[lv] }));
      return out;
    }
    const src = sc.kind === 'inflation' ? SCENARIOS.find(s => s.id === sc.base).items : sc.items;
    const items = lv === 'easy' ? src.slice(0, 2) : src;
    out.items = items.map(it => ({
      name: it.name,
      options: (lv === 'easy' ? it.options.slice(0, 2) : it.options).map(o => {
        const base = o.price[lv];
        if (sc.kind !== 'inflation') return { emoji: o.emoji, name: o.name, price: base };
        const up = base * (1 + sc.pct / 100);
        return { emoji: o.emoji, name: o.name, oldPrice: base, price: lv === 'easy' ? roundNear(up, 50) : roundNear(up, 10) };
      })
    }));
    return out;
  }

  /* Sobra mínima para 3 estrelas (choice: escolher já vale 3). */
  function threeStarLeftover(round) {
    return round.kind === 'choice' ? 0 : Math.round(round.budget * 0.1);
  }

  /* picks: índice da opção escolhida por item. */
  function evaluate(round, picks) {
    if (round.kind === 'choice') {
      const ok = Number.isInteger(picks[0]) && round.choices[picks[0]] !== undefined;
      return { total: ok ? round.choices[picks[0]].price : 0, leftover: 0, complete: ok, within: ok, stars: ok ? 3 : 0, saver: false, threeStarLeftover: 0 };
    }
    let total = 0, complete = true;
    round.items.forEach((it, i) => {
      const p = picks[i];
      if (!Number.isInteger(p) || !it.options[p]) { complete = false; return; }
      total += it.options[p].price;
    });
    const leftover = round.budget - total;
    const within = leftover >= 0;
    let stars = 0;
    if (complete && within) stars = leftover >= threeStarLeftover(round) ? 3 : 2;
    return { total, leftover, complete, within, stars, saver: complete && within && leftover >= Math.round(round.budget * 0.25), threeStarLeftover: threeStarLeftover(round) };
  }
  /* Menor e maior total possíveis (usado nos testes para garantir que toda rodada tem solução e desafio). */
  function bounds(round) {
    if (round.kind === 'choice') return { min: Math.min(...round.choices.map(c => c.price)), max: round.choices.reduce((s, c) => s + c.price, 0) };
    return {
      min: round.items.reduce((s, it) => s + Math.min(...it.options.map(o => o.price)), 0),
      max: round.items.reduce((s, it) => s + Math.max(...it.options.map(o => o.price)), 0)
    };
  }

  const BADGES = {
    patience: { emoji: '🐢', name: { pt: 'Paciência', en: 'Patience' } },
    market_first: { emoji: '🛒', name: { pt: 'Primeira compra no Mercadinho', en: 'First Market trip' } },
    market_saver: { emoji: '🐷', name: { pt: 'Sobrou moedinha!', en: 'Coins left over!' } },
    market_all: { emoji: '🏪', name: { pt: 'Rei do Mercadinho', en: 'Market champion' } }
  };

  g.Market = { SCENARIOS, resolve, evaluate, bounds, threeStarLeftover, BADGES, ids: () => SCENARIOS.map(s => s.id) };
})(typeof window !== 'undefined' ? window : globalThis);
