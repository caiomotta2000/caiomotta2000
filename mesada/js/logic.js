/* Regras de negócio puras (sem DOM, sem persistência).
 * Todos os valores em CENTAVOS (inteiros) para evitar erros de arredondamento.
 * Cada função recebe o estado e o altera; quem chama (Store.update) persiste. */
(function (g) {
  'use strict';

  const POTS = {
    simple: ['tithe', 'save', 'spend'],
    complete: ['tithe', 'emergency', 'invest', 'goals', 'free']
  };
  const DEFAULT_PCTS = {
    simple: { tithe: 10, save: 45, spend: 45 },
    complete: { tithe: 10, emergency: 10, invest: 30, goals: 30, free: 20 }
  };
  const TITHE_PCT = 10;
  const EMERGENCY_MULTIPLIER = 3;
  const DEFAULT_ALLOWANCE = 2600; // R$ 26,00
  const DEFAULT_RATES = { liquid: 1, lock3: 2, lock6: 2.5 }; // % ao mês
  const TIERS = { liquid: 0, lock3: 3, lock6: 6 }; // meses travados
  const SCHEMA_VERSION = 2; // v2.0.0: pedidos de tarefa, lista de desejos, desafio dos irmãos, jogos, nível 2
  const WISH_WAIT_DAYS = 7;
  const REQUEST_LOG_CAP = 40;
  const DAY = 864e5;

  let clock = () => Date.now();
  function now() { return clock(); }
  function setClock(fn) { clock = fn || (() => Date.now()); }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- datas ----------
  function monthKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function monthKeyDiff(a, b) { // meses de a até b
    const [ay, am] = a.split('-').map(Number);
    const [by, bm] = b.split('-').map(Number);
    return (by - ay) * 12 + (bm - am);
  }
  function addMonthsKey(k, n) {
    const [y, m] = k.split('-').map(Number);
    const t = (y * 12 + (m - 1)) + n;
    return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
  }
  function fullMonthsBetween(aTs, bTs) {
    const a = new Date(aTs), b = new Date(bTs);
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) m -= 1;
    return Math.max(0, m);
  }
  function addMonthsTs(ts, n) {
    const d = new Date(ts);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return d.getTime();
  }

  // ---------- estado inicial ----------
  function emptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      createdAt: now(),
      updatedAt: now(),
      parent: { passwordHash: null, lang: 'pt' },
      bankRates: clone(DEFAULT_RATES),
      settings: { unlockAllMissions: false, challenges: [], feedbackIdeas: [] },
      children: []
    };
  }

  function defaultChores(lang) {
    const pt = lang !== 'en';
    return {
      standard: [
        { id: uid(), name: pt ? 'Arrumar o quarto' : 'Tidy up the bedroom', perCycle: 4, done: 0 },
        { id: uid(), name: pt ? 'Guardar os brinquedos' : 'Put toys away', perCycle: 4, done: 0 },
        { id: uid(), name: pt ? 'Fazer o dever de casa' : 'Do homework', perCycle: 4, done: 0 }
      ],
      extra: [
        { id: uid(), name: pt ? 'Lavar o carro com o papai' : 'Wash the car with Dad', value: 500 },
        { id: uid(), name: pt ? 'Ajudar na cozinha' : 'Help in the kitchen', value: 200 },
        { id: uid(), name: pt ? 'Regar as plantas' : 'Water the plants', value: 100 }
      ]
    };
  }

  function createChild(state, data) {
    const lang = data.lang || state.parent.lang || 'pt';
    const child = {
      id: uid(),
      name: (data.name || '').trim() || 'Criança',
      avatar: data.avatar || '🦁',
      color: data.color || '#7c4dff',
      pinHash: data.pinHash || null,
      lang,
      type: data.type === 'simple' ? 'simple' : 'complete',
      allowance: Number.isFinite(data.allowance) ? data.allowance : DEFAULT_ALLOWANCE,
      pcts: clone(DEFAULT_PCTS),
      pots: { tithe: 0, save: 0, spend: 0, emergency: 0, goals: 0, free: 0 },
      bank: { liquid: { balance: 0, lastAccrual: monthKey(now()) }, deposits: [] },
      goals: [],
      chores: defaultChores(lang),
      medals: {},          // missionId -> { stars: 2|3, ts }
      badges: {},          // v2: medalhas especiais (paciência, mercadinho) -> ts
      age: Number.isFinite(data.age) ? data.age : null,
      level2: data.level2 === true,
      requests: [],        // v2: pedidos "Fiz!" esperando o pai
      requestLog: {},      // v2: pedidos resolvidos { id: { st:'ok'|'no', ts, name, seen, split? } }
      wishlist: [],        // v2: lista de desejos (espera de 7 dias)
      contribs: [],        // v2: contribuições para o desafio dos irmãos (por criança)
      game: { best: {} },  // v2: Mercadinho (dinheiro de brincadeira; nunca mexe em potes/histórico)
      history: [],
      createdAt: now(),
      lastPaidAt: null
    };
    if (data.pcts) setPcts(child, child.type, data.pcts);
    state.children.push(child);
    return child;
  }

  function getChild(state, id) {
    const c = state.children.find(c => c.id === id);
    if (!c) throw new Error('child not found');
    return c;
  }

  function addHistory(child, entry) {
    const e = Object.assign({ id: uid(), ts: now() }, entry);
    child.history.unshift(e);
    if (child.history.length > 2000) child.history.length = 2000;
    return e;
  }

  // ---------- porcentagens ----------
  function validatePcts(type, pcts) {
    const keys = POTS[type];
    let sum = 0;
    for (const k of keys) {
      const v = Number(pcts[k]);
      if (!Number.isFinite(v) || v < 0 || v > 100) return 'invalid';
      sum += v;
    }
    if (Number(pcts.tithe) !== TITHE_PCT) return 'tithe';
    if (Math.abs(sum - 100) > 0.0001) return 'sum';
    return null;
  }
  function setPcts(child, type, pcts) {
    const p = { tithe: TITHE_PCT };
    POTS[type].forEach(k => { if (k !== 'tithe') p[k] = Number(pcts[k]); });
    const err = validatePcts(type, p);
    if (err) throw new Error('pcts:' + err);
    child.pcts[type] = p;
  }

  // ---------- reserva de emergência ----------
  function emergencyGoal(child) { return child.allowance * EMERGENCY_MULTIPLIER; }
  function emergencyReached(child) { return child.pots.emergency >= emergencyGoal(child); }

  // ---------- divisão ----------
  /* Divide um valor nos potes do tipo atual. Retorna { tithe:.., ... , overflow } em centavos.
   * Dízimo sempre exatamente 10% (arredondado); sobra de centavos vai para o último pote.
   * No Completo, a parte da Emergência que passar da meta (3 mesadas) vai para Investir. */
  function computeSplit(child, amount) {
    const type = child.type;
    const keys = POTS[type];
    const pcts = child.pcts[type];
    const out = {};
    let used = 0;
    keys.forEach(k => {
      const v = k === 'tithe' ? Math.round(amount * TITHE_PCT / 100) : Math.floor(amount * pcts[k] / 100);
      out[k] = v; used += v;
    });
    out[keys[keys.length - 1]] += amount - used;
    let overflow = 0;
    if (type === 'complete') {
      const room = Math.max(0, emergencyGoal(child) - child.pots.emergency);
      if (out.emergency > room) {
        overflow = out.emergency - room;
        out.emergency = room;
        out.invest += overflow;
      }
    }
    out.overflow = overflow;
    return out;
  }

  function addToPot(child, key, cents) {
    if (key === 'invest') child.bank.liquid.balance += cents;
    else child.pots[key] += cents;
  }
  function potBalance(child, key) {
    if (key === 'invest') return child.bank.liquid.balance;
    return child.pots[key] || 0;
  }
  /* Saldo que a criança pode mover numa transferência: dízimo e emergência
   * nunca saem (emergência só é usada em emergência de verdade, pelo saque
   * já existente); Investir só o líquido; Objetivos só o não alocado. */
  function transferableBalance(child, key) {
    if (key === 'tithe' || key === 'emergency') return 0;
    return potBalance(child, key);
  }
  /* Saldo exibido no card/donut: Investir inclui aplicações travadas pelo
   * valor atual; Objetivos inclui o já separado em objetivos abertos. */
  function potDisplayBalance(child, key) {
    if (key === 'invest') return bankTotal(child);
    if (key === 'goals') return (child.pots.goals || 0) +
      child.goals.filter(g => !g.purchasedAt).reduce((s, g) => s + g.saved, 0);
    return child.pots[key] || 0;
  }
  function transferPot(state, childId, from, to, amount, note) {
    const child = getChild(state, childId);
    const pots = POTS[child.type];
    if (!pots.includes(from) || !pots.includes(to)) throw new Error('pot');
    if (from === to) throw new Error('samePot');
    if (from === 'tithe') throw new Error('tithe');
    if (from === 'emergency') throw new Error('emergency');
    amount = Math.round(amount);
    if (!Number.isFinite(amount) || !(amount > 0)) throw new Error('amount');
    if (transferableBalance(child, from) < amount) throw new Error('balance');
    /* Transferência manual para Emergência: completa até a meta e o
     * excedente vai para Livre. (A divisão automática de renda é outra
     * regra e continua mandando o excesso para Investir/Banco.) */
    let emergencyAmount = null, overflowAmount = 0;
    if (child.type === 'complete' && to === 'emergency') {
      const room = Math.max(0, emergencyGoal(child) - child.pots.emergency);
      if (from === 'free' && room === 0) throw new Error('emergencyFull');
      emergencyAmount = Math.min(amount, room);
      overflowAmount = amount - emergencyAmount;
    }
    addToPot(child, from, -amount);
    if (emergencyAmount !== null) {
      child.pots.emergency += emergencyAmount;
      if (overflowAmount > 0) child.pots.free += overflowAmount;
      return addHistory(child, { kind: 'transfer', from, to, amount, note: note || '',
        emergencyAmount, overflowAmount, overflowTo: overflowAmount > 0 ? 'free' : null });
    }
    addToPot(child, to, amount);
    return addHistory(child, { kind: 'transfer', from, to, amount, note: note || '' });
  }

  function applyIncome(state, childId, amount, kind, note, extra) {
    const child = getChild(state, childId);
    amount = Math.round(amount);
    if (!(amount > 0)) throw new Error('amount');
    const split = computeSplit(child, amount);
    POTS[child.type].forEach(k => addToPot(child, k, split[k]));
    return addHistory(child, Object.assign({ kind, amount, note: note || '', split }, extra || {}));
  }

  // ---------- tarefas e mesada ----------
  function choreRatio(child) {
    const std = child.chores.standard;
    const total = std.reduce((s, c) => s + Math.max(0, c.perCycle), 0);
    if (!total) return 1;
    const done = std.reduce((s, c) => s + Math.min(c.done, Math.max(0, c.perCycle)), 0);
    return done / total;
  }
  function allowanceDue(child) { return Math.round(child.allowance * choreRatio(child)); }

  function markStandard(state, childId, choreId, delta) {
    const child = getChild(state, childId);
    const c = child.chores.standard.find(c => c.id === choreId);
    if (!c) throw new Error('chore');
    c.done = Math.max(0, Math.min(c.perCycle, c.done + delta));
    return c;
  }

  function payAllowance(state, childId, amount) {
    const child = getChild(state, childId);
    const due = allowanceDue(child);
    const pay = Number.isFinite(amount) ? Math.round(amount) : due;
    const summary = child.chores.standard.map(c => ({ name: c.name, done: c.done, perCycle: c.perCycle }));
    const e = applyIncome(state, childId, pay, 'allowance', '', { chores: summary, full: child.allowance, due });
    child.chores.standard.forEach(c => { c.done = 0; });
    child.lastPaidAt = now();
    return e;
  }

  function payExtra(state, childId, name, value) {
    return applyIncome(state, childId, value, 'extra', name);
  }

  // ---------- saques e dízimo ----------
  function withdraw(state, childId, pot, amount, note) {
    const child = getChild(state, childId);
    amount = Math.round(amount);
    if (pot === 'tithe') throw new Error('tithe');
    if (!(amount > 0)) throw new Error('amount');
    if (potBalance(child, pot) < amount) throw new Error('balance');
    addToPot(child, pot, -amount);
    return addHistory(child, { kind: 'withdraw', pot, amount, note: note || '' });
  }

  function deliverTithe(state, childId) {
    const child = getChild(state, childId);
    const amount = child.pots.tithe;
    if (!(amount > 0)) throw new Error('amount');
    child.pots.tithe = 0;
    return addHistory(child, { kind: 'tithe', pot: 'tithe', amount });
  }

  function adjustPot(state, childId, pot, newBalance, note) {
    const child = getChild(state, childId);
    newBalance = Math.max(0, Math.round(newBalance));
    const old = potBalance(child, pot);
    addToPot(child, pot, newBalance - old);
    return addHistory(child, { kind: 'adjust', pot, amount: newBalance - old, note: note || '' });
  }

  // ---------- Banco do Papai ----------
  function depositValue(dep, at) {
    const m = Math.min(fullMonthsBetween(dep.start, at === undefined ? now() : at), dep.months);
    return Math.round(dep.principal * Math.pow(1 + dep.rate / 100, m));
  }
  function depositMatured(dep, at) {
    return fullMonthsBetween(dep.start, at === undefined ? now() : at) >= dep.months;
  }
  function bankTotal(child) {
    return child.bank.liquid.balance + child.bank.deposits.reduce((s, d) => s + depositValue(d), 0);
  }

  /* Juros da conta com liquidez diária: creditados no dia 1º de cada mês (compostos). */
  function accrueChild(state, child) {
    const cur = monthKey(now());
    const liq = child.bank.liquid;
    const n = monthKeyDiff(liq.lastAccrual, cur);
    if (n <= 0) { if (n < 0) liq.lastAccrual = cur; return 0; }
    const rate = state.bankRates.liquid / 100;
    let total = 0;
    for (let i = 1; i <= n; i++) {
      const interest = Math.round(liq.balance * rate);
      if (interest > 0) {
        const mk = addMonthsKey(liq.lastAccrual, i);
        liq.balance += interest; total += interest;
        // id determinístico + registro por mês: se dois aparelhos creditarem o mesmo mês offline,
        // a sincronização reconhece que é o mesmo evento e conta os juros uma vez só.
        liq.interestLog = liq.interestLog || {};
        liq.interestLog[mk] = interest;
        const keys = Object.keys(liq.interestLog).sort();
        while (keys.length > 24) delete liq.interestLog[keys.shift()];
        addHistory(child, { id: 'int-' + child.id + '-' + mk, kind: 'interest', pot: 'invest', amount: interest, note: mk });
      }
    }
    liq.lastAccrual = cur;
    return total;
  }
  function accrueAll(state) {
    let t = 0;
    state.children.forEach(c => { if (c.type === 'complete') t += accrueChild(state, c); else c.bank.liquid.lastAccrual = monthKey(now()); });
    state.children.forEach(c => { t += accrueChallenges(state, c); });
    return t;
  }

  /* v2.1: dinheiro do desafio dos irmãos rende a taxa da liquidez diária (bankRates.liquid), juros compostos
   * creditados no dia 1º sobre a parte de cada irmão. Os juros viram contribuição (interest: true) com id
   * determinístico -> se dois aparelhos creditarem o mesmo mês, a sincronização conta uma vez só. */
  function accrueChallenges(state, child) {
    const cur = monthKey(now());
    if (!child.challengeAccrual || typeof child.challengeAccrual !== 'object') child.challengeAccrual = {};
    const acc = child.challengeAccrual;
    if (!Array.isArray(child.contribs)) child.contribs = [];
    const rate = (state.bankRates.liquid || 0) / 100;
    let total = 0;
    challengeList(state).forEach(ch => {
      const mine = () => child.contribs.filter(x => x.challengeId === ch.id).reduce((s, x) => s + x.amount, 0);
      if (ch.status !== 'active') { delete acc[ch.id]; return; }
      if (!acc[ch.id]) { acc[ch.id] = cur; return; }
      const n = monthKeyDiff(acc[ch.id], cur);
      if (n <= 0) { if (n < 0) acc[ch.id] = cur; return; }
      for (let i = 1; i <= n; i++) {
        const mk = addMonthsKey(acc[ch.id], i);
        const interest = Math.round(mine() * rate);
        const id = 'cint-' + ch.id + '-' + child.id + '-' + mk;
        if (interest > 0 && !child.contribs.some(x => x.id === id)) {
          child.contribs.push({ id, challengeId: ch.id, amount: interest, pot: challengePot(child), ts: now(), interest: true, month: mk });
          addHistory(child, { id: 'h' + id, kind: 'challengeInterest', amount: interest, note: ch.name });
          total += interest;
        }
      }
      acc[ch.id] = cur;
    });
    Object.keys(acc).forEach(k => { if (!challengeList(state).some(x => x.id === k)) delete acc[k]; });
    return total;
  }
  function challengeInterest(state, chId) {
    return state.children.reduce((s, c) => s + (c.contribs || []).filter(x => x.challengeId === chId && x.interest).reduce((a, x) => a + x.amount, 0), 0);
  }

  function lockDeposit(state, childId, tier, amount) {
    const child = getChild(state, childId);
    amount = Math.round(amount);
    if (!(tier === 'lock3' || tier === 'lock6')) throw new Error('tier');
    if (!(amount > 0)) throw new Error('amount');
    if (child.bank.liquid.balance < amount) throw new Error('balance');
    child.bank.liquid.balance -= amount;
    const dep = { id: uid(), tier, principal: amount, rate: state.bankRates[tier], months: TIERS[tier], start: now() };
    child.bank.deposits.push(dep);
    addHistory(child, { kind: 'bankLock', pot: 'invest', amount, tier, rate: dep.rate });
    return dep;
  }

  function redeemDeposit(state, childId, depId, opts) {
    const child = getChild(state, childId);
    const i = child.bank.deposits.findIndex(d => d.id === depId);
    if (i < 0) throw new Error('deposit');
    const dep = child.bank.deposits[i];
    const matured = depositMatured(dep);
    const noPenalty = opts && opts.noPenalty;
    const value = matured || noPenalty ? depositValue(dep) : dep.principal;
    child.bank.deposits.splice(i, 1);
    child.bank.liquid.balance += value;
    addHistory(child, { kind: 'bankRedeem', pot: 'invest', amount: value, principal: dep.principal, early: !matured && !noPenalty, tier: dep.tier });
    return { value, early: !matured && !noPenalty, lost: matured ? 0 : depositValue(dep) - dep.principal };
  }

  /* Projeção mês a mês: saldo inicial + aporte mensal, juros compostos. */
  function projection(startCents, monthlyCents, ratePct, months) {
    const pts = [startCents];
    let v = startCents;
    for (let i = 1; i <= months; i++) {
      v = v * (1 + ratePct / 100) + monthlyCents;
      pts.push(Math.round(v));
    }
    return pts;
  }

  // ---------- objetivos ----------
  function addGoal(state, childId, data) {
    const child = getChild(state, childId);
    const goal = {
      id: uid(), name: (data.name || '').trim() || '?', photo: data.photo || null,
      target: Math.round(data.target), saved: 0, deadline: data.deadline || null,
      createdAt: now(), reachedAt: null, purchasedAt: null, emoji: data.emoji || '🎁'
    };
    if (!(goal.target > 0)) throw new Error('target');
    child.goals.push(goal);
    addHistory(child, { kind: 'goalNew', amount: goal.target, note: goal.name });
    return goal;
  }
  function allocateGoal(state, childId, goalId, amount) {
    const child = getChild(state, childId);
    const goal = child.goals.find(g => g.id === goalId);
    if (!goal) throw new Error('goal');
    amount = Math.round(amount);
    if (amount > 0) {
      const room = goal.target - goal.saved;
      if (room <= 0) throw new Error('full');
      amount = Math.min(amount, room, child.pots.goals);
      if (amount <= 0) throw new Error('balance');
      child.pots.goals -= amount; goal.saved += amount;
      addHistory(child, { kind: 'goalAlloc', pot: 'goals', amount, note: goal.name });
    } else if (amount < 0) {
      const take = Math.min(-amount, goal.saved);
      if (take <= 0) throw new Error('amount');
      goal.saved -= take; child.pots.goals += take; amount = -take;
      addHistory(child, { kind: 'goalUnalloc', pot: 'goals', amount: take, note: goal.name });
    }
    const justReached = !goal.reachedAt && goal.saved >= goal.target;
    if (goal.saved >= goal.target) { if (!goal.reachedAt) goal.reachedAt = now(); } else goal.reachedAt = null;
    return { goal, justReached, moved: amount };
  }
  function purchaseGoal(state, childId, goalId) {
    const child = getChild(state, childId);
    const goal = child.goals.find(g => g.id === goalId);
    if (!goal) throw new Error('goal');
    goal.purchasedAt = now();
    addHistory(child, { kind: 'goalBuy', pot: 'goals', amount: goal.saved, note: goal.name });
    return goal;
  }
  function deleteGoal(state, childId, goalId) {
    const child = getChild(state, childId);
    const i = child.goals.findIndex(g => g.id === goalId);
    if (i < 0) return;
    const goal = child.goals[i];
    if (!goal.purchasedAt) child.pots.goals += goal.saved;
    child.goals.splice(i, 1);
  }

  // ---------- trocar tipo ----------
  /* Simples -> Completo: Guardar vai para Objetivos, Gastar vai para Livre.
   * Completo -> Simples: Emergência + Objetivos (inclusive o já separado) + Banco (resgatado sem multa) vão para Guardar; Livre vai para Gastar. */
  function changeType(state, childId, newType) {
    const child = getChild(state, childId);
    if (child.type === newType) return;
    const p = child.pots;
    if (newType === 'complete') {
      p.goals += p.save; p.save = 0;
      p.free += p.spend; p.spend = 0;
      child.bank.liquid.lastAccrual = monthKey(now());
    } else {
      child.bank.deposits.slice().forEach(d => redeemDeposit(state, childId, d.id, { noPenalty: true }));
      let saved = child.goals.filter(g => !g.purchasedAt).reduce((s, g) => s + g.saved, 0);
      child.goals.forEach(g => { if (!g.purchasedAt) { g.saved = 0; g.reachedAt = null; } });
      p.save += p.emergency + p.goals + saved + child.bank.liquid.balance;
      p.emergency = 0; p.goals = 0; child.bank.liquid.balance = 0;
      p.spend += p.free; p.free = 0;
    }
    child.type = newType;
    addHistory(child, { kind: 'typeChange', amount: 0, note: newType });
  }

  function totalBalance(child) {
    return POTS[child.type].reduce((s, k) => s + potDisplayBalance(child, k), 0);
  }
  /* Fatias do donut: mesma fonte dos cards e do total. Percentuais da
   * legenda por maior resto (mínimo de 1% por fatia positiva), para
   * fecharem 100% (Math.round fatia a fatia podia somar 99% ou 101%);
   * os stops do desenho usam a fração exata. */
  function donutSlices(child) {
    const vals = POTS[child.type].map(k => ({ k, v: potDisplayBalance(child, k) }));
    const total = vals.reduce((s, x) => s + x.v, 0);
    const positive = vals.filter(x => x.v > 0);
    const positiveTotal = positive.reduce((s, x) => s + x.v, 0);
    const slices = [];
    if (positiveTotal > 0) {
      let acc = 0;
      const raw = positive.map(x => ({ ...x, exact: x.v / positiveTotal * 100 }));
      /* Maior resto com mínimo de 1% por fatia positiva: fecha 100% e
       * nenhuma fatia visível aparece como 0% na legenda. */
      const remaining = 100 - raw.length;
      const quotas = raw.map(x => x.exact * remaining / 100);
      const floors = quotas.map(x => Math.floor(x));
      let rest = remaining - floors.reduce((s, x) => s + x, 0);
      const order = raw.map((x, i) => i).sort((a, b) =>
        (quotas[b] - floors[b]) - (quotas[a] - floors[a]) || raw[b].v - raw[a].v || a - b);
      const pcts = floors.map(x => x + 1);
      for (const i of order) { if (rest <= 0) break; pcts[i]++; rest--; }
      raw.forEach((x, i) => {
        const from = acc; acc += x.exact;
        slices.push({ k: x.k, v: x.v, exactPct: x.exact, pct: pcts[i], from, to: acc });
      });
    }
    return { vals, total, slices };
  }

  // ---------- missões ----------
  function weeksSince(ts) { return Math.floor((now() - ts) / (7 * 864e5)); }
  function missionUnlocked(state, child, index) {
    if (state.settings && state.settings.unlockAllMissions) return true;
    return index <= weeksSince(child.createdAt);
  }
  function awardMedal(state, childId, missionId, correct) {
    const child = getChild(state, childId);
    if (correct < 2) return null;
    const stars = correct >= 3 ? 3 : 2;
    const prev = child.medals[missionId];
    if (!prev || prev.stars < stars) {
      child.medals[missionId] = { stars, ts: now() };
      addHistory(child, { kind: 'medal', amount: 0, note: missionId, stars });
      return { stars, upgraded: true };
    }
    return { stars: prev.stars, upgraded: false };
  }


  function isPlainObj(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }

  // ================= v2.0.0 =================
  // ---------- 1. criança marca "Fiz!", pai aprova ----------
  function pendingFor(child, choreId) { return (child.requests || []).filter(r => r.choreId === choreId).length; }
  function canRequest(child, kind, choreId) {
    if (kind === 'standard') {
      const c = child.chores.standard.find(x => x.id === choreId);
      return !!c && c.done + pendingFor(child, choreId) < c.perCycle;
    }
    return !!child.chores.extra.find(x => x.id === choreId) && pendingFor(child, choreId) === 0;
  }
  function requestChore(state, childId, kind, choreId) {
    const child = getChild(state, childId);
    if (!canRequest(child, kind, choreId)) throw new Error('request');
    const ch = child.chores[kind === 'standard' ? 'standard' : 'extra'].find(x => x.id === choreId);
    const r = { id: uid(), choreId, kind: kind === 'standard' ? 'standard' : 'extra', createdAt: now(), name: ch.name };
    if (r.kind === 'extra') r.value = ch.value;
    child.requests.push(r);
    return r;
  }
  function logRequest(child, id, entry) {
    child.requestLog[id] = entry;
    const keys = Object.keys(child.requestLog).sort((a, b) => (child.requestLog[a].ts || 0) - (child.requestLog[b].ts || 0));
    while (keys.length > REQUEST_LOG_CAP) delete child.requestLog[keys.shift()];
  }
  /* Aprovar: tarefa padrão conta +1; extra paga (dividida nos potes). O pedido sai da lista,
   * então não dá para aprovar duas vezes no mesmo aparelho. Se dois aparelhos aprovarem o mesmo
   * pedido offline, a sincronização desconta o pagamento repetido (requestLog com split). */
  function approveRequest(state, childId, reqId) {
    const child = getChild(state, childId);
    const i = child.requests.findIndex(r => r.id === reqId);
    if (i < 0) throw new Error('request');
    const r = child.requests[i];
    child.requests.splice(i, 1);
    const entry = { st: 'ok', ts: now(), kind: r.kind, name: r.name, seen: false };
    if (r.kind === 'standard') {
      const c = child.chores.standard.find(x => x.id === r.choreId);
      if (c) c.done = Math.min(c.perCycle, c.done + 1);
      addHistory(child, { id: 'req-' + r.id, kind: 'choreOk', amount: 0, note: c ? c.name : r.name });
    } else {
      const x = child.chores.extra.find(e => e.id === r.choreId);
      const value = x ? x.value : r.value;
      const name = x ? x.name : r.name;
      const h = applyIncome(state, childId, value, 'extra', name, { id: 'req-' + r.id, req: r.id });
      const split = {};
      POTS[child.type].forEach(k => { if (h.split[k]) split[k] = h.split[k]; });
      entry.split = split; entry.value = value;
    }
    logRequest(child, r.id, entry);
    return entry;
  }
  function rejectRequest(state, childId, reqId) {
    const child = getChild(state, childId);
    const i = child.requests.findIndex(r => r.id === reqId);
    if (i < 0) throw new Error('request');
    const r = child.requests[i];
    child.requests.splice(i, 1);
    const entry = { st: 'no', ts: now(), kind: r.kind, name: r.name, seen: false };
    logRequest(child, r.id, entry);
    return entry;
  }
  function unseenRequestNotes(child) {
    return Object.keys(child.requestLog || {}).map(id => Object.assign({ id }, child.requestLog[id]))
      .filter(e => !e.seen).sort((a, b) => a.ts - b.ts);
  }
  function markRequestsSeen(state, childId) {
    const child = getChild(state, childId);
    Object.keys(child.requestLog).forEach(id => { child.requestLog[id].seen = true; });
  }
  function pendingCount(child) { return (child.requests || []).length; }

  // ---------- 3. lista de desejos (espera de 7 dias) ----------
  function wishPot(child) { return child.type === 'complete' ? 'free' : 'spend'; }
  function addWish(state, childId, data) {
    const child = getChild(state, childId);
    const price = Math.round(data.price);
    const name = String(data.name || '').trim().slice(0, 40);
    if (!name) throw new Error('name');
    if (!(price > 0)) throw new Error('amount');
    if (child.wishlist.length >= 20) throw new Error('full');
    const w = { id: uid(), name, price, emoji: data.emoji || '⭐', createdAt: now() };
    child.wishlist.push(w);
    return w;
  }
  function wishReadyAt(w) { return w.createdAt + WISH_WAIT_DAYS * DAY; }
  function wishReady(w) { return now() >= wishReadyAt(w); }
  function wishDaysLeft(w) { const ms = wishReadyAt(w) - now(); return ms <= 0 ? 0 : Math.ceil(ms / DAY); }
  function buyWish(state, childId, wishId) {
    const child = getChild(state, childId);
    const i = child.wishlist.findIndex(w => w.id === wishId);
    if (i < 0) throw new Error('wish');
    const w = child.wishlist[i];
    if (!wishReady(w)) throw new Error('wait');
    const pot = wishPot(child);
    if (potBalance(child, pot) < w.price) throw new Error('balance');
    addToPot(child, pot, -w.price);
    child.wishlist.splice(i, 1);
    return addHistory(child, { kind: 'wishBuy', pot, amount: w.price, note: w.name });
  }
  /* "Não quero mais": sai da lista; na primeira vez ganha a medalha Paciência. */
  function dropWish(state, childId, wishId) {
    const child = getChild(state, childId);
    const i = child.wishlist.findIndex(w => w.id === wishId);
    if (i < 0) throw new Error('wish');
    const w = child.wishlist[i];
    child.wishlist.splice(i, 1);
    const ready = wishReady(w);
    let first = false;
    if (ready) {
      first = !child.badges.patience;
      if (first) child.badges.patience = now();
      addHistory(child, { kind: 'wishSkip', amount: w.price, note: w.name });
    }
    return { first, price: w.price, ready };
  }
  function wishNudge(child, pot, amount) {
    return (pot === 'free' || pot === 'spend') && amount > child.allowance * 0.5;
  }

  // ---------- 4. árvore do dinheiro ----------
  const TREE_STEPS = [0, 0.5, 1, 2, 4]; // em "mesadas"
  function treeStage(amount, allowance) {
    if (!(amount > 0)) return 0;
    const r = amount / Math.max(1, allowance);
    let st = 1;
    for (let i = 1; i < TREE_STEPS.length; i++) if (r >= TREE_STEPS[i]) st = i + 1;
    return st; // 0..5
  }
  function treeNextAt(amount, allowance) {
    const st = treeStage(amount, allowance);
    if (st >= 5) return null;
    const need = st === 0 ? 1 : Math.ceil(TREE_STEPS[st] * Math.max(1, allowance));
    return Math.max(0, need - amount);
  }
  function interestStats(child) {
    let n = 0, total = 0;
    child.history.forEach(h => { if (h.kind === 'interest') { n++; total += h.amount; } });
    child.history.forEach(h => { if (h.kind === 'bankRedeem' && !h.early && h.principal) { total += Math.max(0, h.amount - h.principal); n++; } });
    return { credits: n, total };
  }

  // ---------- 6. desafio dos irmãos (meta da família) ----------
  /* Definição fica em settings.challenges (sincroniza no documento da família e versões antigas preservam);
   * cada contribuição é um registro com id DENTRO da criança (contribs) -> dois aparelhos nunca se atropelam. */
  function challengeList(state) { if (!Array.isArray(state.settings.challenges)) state.settings.challenges = []; return state.settings.challenges; }
  function getChallenge(state, id) { const c = challengeList(state).find(x => x.id === id); if (!c) throw new Error('challenge'); return c; }
  function challengePot(child) { return child.type === 'complete' ? 'goals' : 'save'; }
  function addChallenge(state, data) {
    const target = Math.round(data.target);
    const name = String(data.name || '').trim().slice(0, 40);
    if (!name) throw new Error('name');
    if (!(target > 0)) throw new Error('target');
    const ch = { id: uid(), name, target, emoji: data.emoji || '🎯', photo: data.photo || null, createdAt: now(), status: 'active', doneAt: null, cancelledAt: null };
    challengeList(state).push(ch);
    return ch;
  }
  function challengeTotals(state, chId) {
    const byChild = state.children.map(c => ({ childId: c.id, amount: (c.contribs || []).filter(x => x.challengeId === chId).reduce((s, x) => s + x.amount, 0) }));
    return { total: byChild.reduce((s, x) => s + x.amount, 0), byChild };
  }
  function contributeChallenge(state, childId, chId, amount) {
    const child = getChild(state, childId);
    const ch = getChallenge(state, chId);
    if (ch.status !== 'active') throw new Error('challenge');
    amount = Math.round(amount);
    if (!(amount > 0)) throw new Error('amount');
    const pot = challengePot(child);
    const before = challengeTotals(state, chId).total;
    const room = ch.target - before;
    if (room <= 0) throw new Error('full');
    amount = Math.min(amount, room);
    if (child.pots[pot] < amount) throw new Error('balance');
    child.pots[pot] -= amount;
    child.contribs.push({ id: uid(), challengeId: chId, amount, pot, ts: now() });
    if (!child.challengeAccrual || typeof child.challengeAccrual !== 'object') child.challengeAccrual = {};
    if (!child.challengeAccrual[chId]) child.challengeAccrual[chId] = monthKey(now());
    addHistory(child, { kind: 'challengeIn', pot, amount, note: ch.name });
    return { amount, justReached: before + amount >= ch.target };
  }
  function completeChallenge(state, chId) {
    const ch = getChallenge(state, chId);
    if (ch.status !== 'active') throw new Error('challenge');
    ch.status = 'done'; ch.doneAt = now();
    return ch;
  }
  /* Cancelar devolve a parte de cada irmão para o pote de onde saiu (se o tipo mudou, para o pote equivalente).
   * Pode ser chamado de novo num desafio cancelado para devolver contribuições que chegaram depois (offline). */
  function cancelChallenge(state, chId) {
    const ch = getChallenge(state, chId);
    if (ch.status === 'done') throw new Error('challenge');
    ch.status = 'cancelled'; ch.cancelledAt = ch.cancelledAt || now();
    let refunded = 0;
    state.children.forEach(c => {
      const mine = (c.contribs || []).filter(x => x.challengeId === chId);
      if (!mine.length) return;
      const amt = mine.reduce((s, x) => s + x.amount, 0);
      const pot = challengePot(c);
      c.pots[pot] += amt;
      c.contribs = c.contribs.filter(x => x.challengeId !== chId);
      addHistory(c, { kind: 'challengeBack', pot, amount: amt, note: ch.name });
      refunded += amt;
    });
    return refunded;
  }
  function removeChallenge(state, chId) {
    const ch = getChallenge(state, chId);
    if (ch.status === 'active') throw new Error('challenge');
    if (ch.status === 'cancelled' && challengeTotals(state, chId).total > 0) throw new Error('challenge');
    state.settings.challenges = challengeList(state).filter(x => x.id !== chId);
    state.children.forEach(c => { c.contribs = (c.contribs || []).filter(x => x.challengeId !== chId); });
  }

  // ---------- 7. missões nível 2 ----------
  function level2Unlocked(child, level1Ids) {
    if (child.level2) return true;
    return (level1Ids || []).length > 0 && level1Ids.every(id => child.medals[id]);
  }
  function gameLevel(child) {
    if (!Number.isFinite(child.age)) return null;
    return child.age < 7 ? 'easy' : 'normal';
  }

  // ---------- 5. Mercadinho: só guarda recordes e medalhas (nunca potes nem histórico) ----------
  function recordGame(state, childId, scenarioId, stars, extra) {
    const child = getChild(state, childId);
    const prev = child.game.best[scenarioId] || 0;
    if (stars > prev) child.game.best[scenarioId] = stars;
    child.game.plays = (child.game.plays || 0) + 1;
    const earned = [];
    const give = k => { if (!child.badges[k]) { child.badges[k] = now(); earned.push(k); } };
    if (stars > 0) give('market_first');
    if (extra && extra.saver) give('market_saver');
    if (extra && extra.allIds && extra.allIds.every(id => child.game.best[id] > 0)) give('market_all');
    return earned;
  }

  // ---------- 8. resumo do mês ----------
  function summaryMonths(child) {
    const set = new Set([monthKey(now())]);
    child.history.forEach(h => set.add(monthKey(h.ts)));
    return [...set].sort().reverse();
  }
  function monthSummary(child, mk) {
    const r = { month: mk, allowance: 0, extra: 0, income: 0, spent: 0, tithe: 0, interest: 0, saved: 0, challenge: 0, medals: 0, choresPct: null, wishSkipped: 0 };
    const savePots = child.type === 'complete' ? ['goals'] : ['save'];
    let cDone = 0, cTot = 0;
    child.history.forEach(h => {
      if (monthKey(h.ts) !== mk) return;
      const a = h.amount || 0;
      switch (h.kind) {
        case 'allowance':
          r.allowance += a;
          (h.chores || []).forEach(c => { cDone += Math.min(c.done, c.perCycle); cTot += c.perCycle; });
          break;
        case 'extra': r.extra += a; break;
        case 'withdraw': case 'wishBuy': case 'goalBuy': r.spent += a; break;
        case 'tithe': r.tithe += a; break;
        case 'interest': r.interest += a; break;
        case 'challengeInterest': r.interest += a; r.challenge += a; break;
        case 'challengeIn': r.challenge += a; break;
        case 'challengeBack': r.challenge -= a; break;
        case 'medal': r.medals += 1; break;
        case 'wishSkip': r.wishSkipped += a; break;
        default: break;
      }
      if ((h.kind === 'allowance' || h.kind === 'extra') && h.split) savePots.forEach(k => { r.saved += h.split[k] || 0; });
      if (h.kind === 'bankRedeem' && !h.early && h.principal) r.interest += Math.max(0, a - h.principal);
    });
    Object.keys(child.badges || {}).forEach(k => { if (monthKey(child.badges[k]) === mk) r.medals += 1; });
    r.income = r.allowance + r.extra;
    r.challenge = Math.max(0, r.challenge);
    if (cTot) r.choresPct = Math.round(cDone / cTot * 100);
    else if (mk === monthKey(now()) && child.chores.standard.length) r.choresPct = Math.round(choreRatio(child) * 100);
    return r;
  }
  /* Frases positivas e específicas da Lili (chaves de i18n + variáveis). */
  function summaryComments(r) {
    const out = [];
    if (r.tithe > 0) out.push(['sumTithe', { value: r.tithe }]);
    if (r.interest > 0) out.push(['sumInterest', { value: r.interest }]);
    if (r.challenge > 0) out.push(['sumChallenge', { value: r.challenge }]);
    if (r.wishSkipped > 0) out.push(['sumPatience', { value: r.wishSkipped }]);
    if (r.income > 0 && r.spent <= r.income / 2) out.push(['sumSpentLittle', { pct: Math.round(r.spent / r.income * 100) }]);
    if (r.saved > 0) out.push(['sumSaved', { value: r.saved }]);
    if (r.choresPct !== null && r.choresPct >= 75) out.push(['sumChores', { pct: r.choresPct }]);
    if (r.medals > 0) out.push([r.medals === 1 ? 'sumMedal1' : 'sumMedals', { n: r.medals }]);
    if (r.extra > 0) out.push(['sumExtra', { value: r.extra }]);
    if (!out.length) out.push(['sumFresh', {}]);
    return out.slice(0, 2);
  }

  // ---------- migração / validação de backup ----------
  function migrate(s) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.children)) throw new Error('backup');
    s.schemaVersion = s.schemaVersion || 1;
    s.parent = s.parent || { passwordHash: null, lang: 'pt' };
    s.bankRates = Object.assign(clone(DEFAULT_RATES), s.bankRates || {});
    s.settings = Object.assign({ unlockAllMissions: false }, s.settings || {});
    if (!Array.isArray(s.settings.challenges)) s.settings.challenges = [];
    // v2.4.0: histórico de ideias enviadas direto pela criança (lista com id,
    // sincroniza no meta). 'pending' do preview com revisão vira 'failed'.
    if (!Array.isArray(s.settings.feedbackIdeas)) s.settings.feedbackIdeas = [];
    s.settings.feedbackIdeas = s.settings.feedbackIdeas
      .filter(i => i && i.id !== undefined && typeof i.text === 'string')
      .map(i => Object.assign({}, i, {
        status: ['draft', 'sent', 'failed', 'archived'].includes(i.status) ? i.status : 'failed'
      }));
    s.schemaVersion = Math.max(s.schemaVersion, SCHEMA_VERSION);
    s.children.forEach(c => {
      c.pots = Object.assign({ tithe: 0, save: 0, spend: 0, emergency: 0, goals: 0, free: 0 }, c.pots || {});
      c.pcts = Object.assign(clone(DEFAULT_PCTS), c.pcts || {});
      c.bank = c.bank || { liquid: { balance: 0, lastAccrual: monthKey(now()) }, deposits: [] };
      c.goals = c.goals || []; c.history = c.history || []; c.medals = c.medals || {};
      c.chores = c.chores || { standard: [], extra: [] };
      if (!c.bank.liquid.interestLog) c.bank.liquid.interestLog = {};
      // v2.0.0: campos novos com valores padrão (dados da v1 continuam funcionando)
      if (!isPlainObj(c.badges)) c.badges = {};
      if (c.age === undefined) c.age = null;
      if (typeof c.level2 !== 'boolean') c.level2 = false;
      if (!Array.isArray(c.requests)) c.requests = [];
      if (!isPlainObj(c.requestLog)) c.requestLog = {};
      if (!Array.isArray(c.wishlist)) c.wishlist = [];
      if (!Array.isArray(c.contribs)) c.contribs = [];
      if (!isPlainObj(c.game)) c.game = { best: {} };
      if (!isPlainObj(c.game.best)) c.game.best = {};
    });
    return s;
  }

  g.Logic = {
    POTS, DEFAULT_PCTS, TITHE_PCT, EMERGENCY_MULTIPLIER, DEFAULT_ALLOWANCE, DEFAULT_RATES, TIERS, SCHEMA_VERSION,
    now, setClock, uid, clone, monthKey, monthKeyDiff, addMonthsKey, fullMonthsBetween, addMonthsTs,
    emptyState, createChild, getChild, addHistory, validatePcts, setPcts,
    emergencyGoal, emergencyReached, computeSplit, applyIncome, potBalance,
    choreRatio, allowanceDue, markStandard, payAllowance, payExtra,
    withdraw, deliverTithe, adjustPot, transferableBalance, potDisplayBalance, transferPot, donutSlices,
    depositValue, depositMatured, bankTotal, accrueChild, accrueAll, lockDeposit, redeemDeposit, projection,
    addGoal, allocateGoal, purchaseGoal, deleteGoal, changeType, totalBalance,
    weeksSince, missionUnlocked, awardMedal, migrate,
    WISH_WAIT_DAYS, REQUEST_LOG_CAP,
    pendingFor, canRequest, requestChore, approveRequest, rejectRequest, unseenRequestNotes, markRequestsSeen, pendingCount,
    wishPot, addWish, wishReady, wishReadyAt, wishDaysLeft, buyWish, dropWish, wishNudge,
    treeStage, treeNextAt, interestStats,
    challengeList, getChallenge, challengePot, accrueChallenges, challengeInterest, addChallenge, challengeTotals, contributeChallenge, completeChallenge, cancelChallenge, removeChallenge,
    level2Unlocked, gameLevel, recordGame, summaryMonths, monthSummary, summaryComments
  };
})(typeof window !== 'undefined' ? window : globalThis);
