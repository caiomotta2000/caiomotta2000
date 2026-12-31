/* Ideias da criança para melhorar o app (v2.4.0).
 * A criança só escreve e guarda: a ideia fica pendente em
 * settings.feedbackIdeas (sincroniza no documento meta da família, lista com
 * id mesclada por id) e NUNCA sai sozinha. Na Área do pai, o adulto revisa e
 * decide enviar ao desenvolvedor pelo canal já usado no app de leitura do
 * mesmo projeto (FormSubmit para o e-mail público do desenvolvedor), ou por
 * mailto/copiar. Sem nome, contato, saldos, histórico ou IDs automáticos. */
(function (g) {
  'use strict';

  const DEVELOPER_EMAIL = 'caiomotta2000@gmail.com'; // já público no app de leitura
  const CATEGORIES = ['new', 'broken', 'love', 'other'];
  const STATUSES = ['pending', 'sent', 'archived'];
  const MAX_TEXT = 500;
  const MAX_IDEAS = 50;

  function clean(value, max) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim().slice(0, max);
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

  /* Cria a ideia pendente. id/ts vêm de fora (Logic.uid/now) para teste. */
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
      status: 'pending',
      app: m.app === 'amigo' ? 'amigo' : 'principal',
      version: String(m.version || ''),
      language: m.language === 'en' ? 'en' : 'pt',
      platform: clean(m.platform, 60)
    };
  }

  /* Acrescenta mantendo o teto: some primeiro com enviadas/arquivadas antigas;
   * pendentes nunca são apagadas para abrir espaço (retorna null se lotado). */
  function addIdea(list, idea) {
    const ideas = Array.isArray(list) ? list.slice() : [];
    if (!idea) return null;
    ideas.push(idea);
    while (ideas.length > MAX_IDEAS) {
      const idx = ideas.findIndex(i => i.status !== 'pending');
      if (idx < 0) return null;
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

  function pendingIdeas(list) {
    return (Array.isArray(list) ? list : []).filter(i => i.status === 'pending')
      .sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }

  /* Texto exato que o adulto pode enviar/copiar. labels já traduzidos. */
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

  function mailtoUrl(message) {
    return 'mailto:' + DEVELOPER_EMAIL
      + '?subject=' + encodeURIComponent(message.subject)
      + '&body=' + encodeURIComponent(message.body);
  }

  function formSubmitPayload(idea, message, labels) {
    const L = labels || {};
    return {
      _subject: message.subject,
      _template: 'table',
      _captcha: 'false',
      Ideia: idea.text,
      Categoria: (L.categories && L.categories[idea.category]) || idea.category,
      Detalhes: message.body
    };
  }

  /* fetchImpl injetável para teste/preview não disparar e-mail de verdade. */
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

  async function copy(message, clipboard, doc) {
    const text = message.subject + '\n\n' + message.body;
    if (clipboard && typeof clipboard.writeText === 'function') {
      await clipboard.writeText(text);
      return true;
    }
    const d = doc || g.document;
    if (!d) throw new Error('sem documento');
    const ta = d.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    d.body.appendChild(ta);
    ta.select();
    try {
      if (!d.execCommand('copy')) throw new Error('copy falhou');
    } finally {
      ta.remove();
    }
    return true;
  }

  g.Feedback = {
    DEVELOPER_EMAIL, CATEGORIES, STATUSES, MAX_TEXT, MAX_IDEAS,
    platformSummary, appVariant, createIdea, addIdea, setStatus, removeIdea,
    pendingIdeas, buildMessage, mailtoUrl, formSubmitPayload, send, copy
  };
})(typeof window !== 'undefined' ? window : globalThis);
