/* Ideias da criança para melhorar o app (v2.4.0).
 * A criança confirma a ideia na própria tela e envia DIRETO ao desenvolvedor
 * pelo canal já usado no app de leitura do mesmo projeto (FormSubmit para o
 * e-mail público do desenvolvedor), sem revisão do pai e sem abrir app de
 * e-mail. settings.feedbackIdeas vira só histórico sincronizado de
 * enviadas/falhas/rascunhos (lista com id no documento meta, merge por id),
 * para não perder a ideia se a rede falhar e para o pai poder ver/apagar.
 * Só saem categoria, texto, app principal/amigo, versão, idioma e aparelho
 * resumido. Sem nome, contato, saldos, histórico ou IDs automáticos. */
(function (g) {
  'use strict';

  const DEVELOPER_EMAIL = 'caiomotta2000@gmail.com'; // já público no app de leitura
  const CATEGORIES = ['new', 'broken', 'love', 'other'];
  // 'pending' era o status da fila de revisão do pai (preview anterior):
  // vira 'failed' (não enviada) na normalização, sem quebrar dados salvos.
  const STATUSES = ['draft', 'sent', 'failed', 'archived'];
  const MAX_TEXT = 500;
  const MAX_IDEAS = 50;

  function clean(value, max) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim().slice(0, max);
  }

  function normalizeStatus(status) {
    if (status === 'pending') return 'failed';
    return STATUSES.includes(status) ? status : 'failed';
  }

  function platformSummary(ua) {
    const s = String(ua || '');
    const device = /iPhone/.test(s) ? 'iPhone'
      : /iPad/.test(s) ? 'iPad'
      : /Android/.test(s) ? 'Android'
      : /Macintosh|Mac OS/.test(s) ? 'Mac'
      : /Windows/.test(s) ? 'Windows'
      : /Linux/.test(s) ? 'Linux' : 'Outro';
    const browser = /Edg\//.test(s) ? 'Edge'
      : /CriOS|Chrome\//.test(s) ? 'Chrome'
      : /FxiOS|Firefox\//.test(s) ? 'Firefox'
      : /Safari\//.test(s) ? 'Safari' : 'Navegador';
    return device + ' · ' + browser;
  }

  function appVariant(pathname) {
    return /\/amigo(\/|$)/.test(String(pathname || '')) ? 'amigo' : 'principal';
  }

  /* Cria o rascunho que a criança confirma e envia direto.
   * id/ts vêm de fora (Logic.uid/now) para teste. */
  function createIdea(input, meta, id, ts) {
    const category = CATEGORIES.includes(input && input.category) ? input.category : 'other';
    const text = clean(input && input.text, MAX_TEXT);
    if (text.length < 3) return null;
    const m = meta || {};
    return {
      id: String(id),
      ts: ts,
      updatedAt: ts,
      category,
      text,
      status: 'draft',
      app: m.app === 'amigo' ? 'amigo' : 'principal',
      version: String(m.version || ''),
      language: m.language === 'en' ? 'en' : 'pt',
      platform: clean(m.platform, 60)
    };
  }

  /* Histórico com teto: ao passar de MAX_IDEAS, some primeiro com as mais
   * antigas já enviadas/arquivadas, depois rascunhos/falhas antigas — a ideia
   * recém-adicionada nunca é a removida. Nunca bloqueia o envio direto. */
  function addIdea(list, idea) {
    const ideas = (Array.isArray(list) ? list : [])
      .map(i => Object.assign({}, i, { status: normalizeStatus(i && i.status) }));
    if (!idea) return ideas;
    const existing = ideas.findIndex(i => String(i.id) === String(idea.id));
    if (existing >= 0) ideas[existing] = Object.assign({}, idea);
    else ideas.push(Object.assign({}, idea));
    while (ideas.length > MAX_IDEAS) {
      let idx = ideas.findIndex(i => String(i.id) !== String(idea.id)
        && (i.status === 'sent' || i.status === 'archived'));
      if (idx < 0) idx = ideas.findIndex(i => String(i.id) !== String(idea.id));
      if (idx < 0) break;
      ideas.splice(idx, 1);
    }
    return ideas;
  }

  function setStatus(list, id, status, ts) {
    if (!STATUSES.includes(status)) return list;
    return (Array.isArray(list) ? list : []).map(i =>
      String(i.id) === String(id) ? Object.assign({}, i, { status, updatedAt: ts }) : i);
  }

  function removeIdea(list, id) {
    return (Array.isArray(list) ? list : []).filter(i => String(i.id) !== String(id));
  }

  /* Histórico para a Área do pai: mais recentes primeiro, status normalizado. */
  function historyIdeas(list) {
    return (Array.isArray(list) ? list : [])
      .map(i => Object.assign({}, i, { status: normalizeStatus(i && i.status) }))
      .sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }

  function buildMessage(idea, labels) {
    const L = labels || {};
    const categoryLabel = (L.categories && L.categories[idea.category]) || idea.category;
    const appLabel = idea.app === 'amigo' ? 'Mesada (amigo)' : 'Mesada (principal)';
    const subject = '[' + appLabel + ' v' + (idea.version || '?') + '] ' + categoryLabel;
    const lines = [idea.text, '', '— — —'];
    lines.push((L.category || 'Categoria') + ': ' + categoryLabel);
    lines.push('App: ' + appLabel + ' v' + (idea.version || '?'));
    lines.push((L.language || 'Idioma') + ': ' + (idea.language || 'pt'));
    if (idea.platform) lines.push((L.platform || 'Aparelho') + ': ' + idea.platform);
    return { subject, body: lines.join('\n') };
  }

  /* Payload mínimo e explícito: nada além do combinado sai do aparelho. */
  function formSubmitPayload(idea, message, labels) {
    const L = labels || {};
    return {
      _subject: message.subject,
      _template: 'table',
      _captcha: 'false',
      Ideia: idea.text,
      Categoria: (L.categories && L.categories[idea.category]) || idea.category,
      App: idea.app === 'amigo' ? 'Mesada (amigo)' : 'Mesada (principal)',
      Versao: idea.version || '',
      Idioma: idea.language || 'pt',
      Aparelho: idea.platform || ''
    };
  }

  /* fetchImpl injetável para teste/preview não disparar e-mail de verdade.
   * Falha de rede/FormSubmit rejeita: quem chama marca 'failed' e oferece
   * tentar de novo, sem fingir sucesso. */
  async function send(idea, labels, fetchImpl) {
    const doFetch = fetchImpl || g.fetch;
    if (typeof doFetch !== 'function') throw new Error('sem fetch');
    const message = buildMessage(idea, labels);
    const res = await doFetch('https://formsubmit.co/ajax/' + DEVELOPER_EMAIL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(formSubmitPayload(idea, message, labels))
    });
    const json = res && typeof res.json === 'function' ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok || json.success === false || json.success === 'false') {
      throw new Error((json && json.message) || 'falhou');
    }
    return true;
  }

  g.Feedback = {
    DEVELOPER_EMAIL, CATEGORIES, STATUSES, MAX_TEXT, MAX_IDEAS,
    normalizeStatus, platformSummary, appVariant, createIdea, addIdea,
    setStatus, removeIdea, historyIdeas, buildMessage, formSubmitPayload, send
  };
})(typeof window !== 'undefined' ? window : globalThis);
