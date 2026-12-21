(function () {
  'use strict';
  var me = document.currentScript;
  var API = (me && me.getAttribute('data-api')) || '';
  var ASSETS = (me && me.getAttribute('data-assets')) || (me && me.src ? me.src.replace(/\/[^\/]*$/, '') : '');
  var ORIGEM = (me && me.getAttribute('data-origem')) || 'saas';
  var KEY = 'bmc_chat_v1';
  var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = ASSETS + '/chat.css'; document.head.appendChild(link);

  var hist = []; try { hist = JSON.parse(sessionStorage.getItem(KEY) || '[]').slice(-20); } catch (e) { hist = []; }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(hist.slice(-20))); } catch (e) { /* ok */ } }
  function el(t, c, txt) { var e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; }

  var fab = el('div', 'bmc-fab');
  var tip = el('div', 'bmc-tip', 'Posso ajudar com suas dúvidas?'); tip.setAttribute('aria-hidden', 'true');
  var openBtn = el('button', 'bmc-open'); openBtn.type = 'button'; openBtn.setAttribute('aria-label', 'Abrir atendimento do Instituto Bem Me Care');
  var av = el('img'); av.src = ASSETS + '/mascote-completo.webp'; av.alt = ''; av.width = 190; av.height = 188; openBtn.appendChild(av);
  fab.appendChild(openBtn);

  var panel = el('section', 'bmc-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Atendimento Bem Me Care');
  var hd = el('div', 'bmc-hd'); var hav = el('img'); hav.src = ASSETS + '/mascote-completo.webp'; hav.alt = ''; hav.width = 56; hav.height = 55; hd.appendChild(hav);
  var ht = el('div'); ht.appendChild(el('b', '', 'Atendimento Bem Me Care')); ht.appendChild(el('small', '', 'Assistente virtual do Instituto')); hd.appendChild(ht);
  var closeBtn = el('button', '', '×'); closeBtn.type = 'button'; closeBtn.setAttribute('aria-label', 'Fechar atendimento'); hd.appendChild(closeBtn);
  var msgs = el('div', 'bmc-msgs'); msgs.setAttribute('aria-live', 'polite');
  var ft = el('div', 'bmc-ft'); var row = el('div', 'bmc-row');
  var ta = el('textarea'); ta.rows = 1; ta.maxLength = 600; ta.placeholder = 'Escreva sua dúvida'; ta.setAttribute('aria-label', 'Sua mensagem');
  var send = el('button', 'bmc-send', 'Enviar'); send.type = 'button';
  row.appendChild(ta); row.appendChild(send); ft.appendChild(row);
  var team = el('button', 'bmc-link', 'Falar com a equipe'); team.type = 'button';
  var note = el('div', 'bmc-note', 'Não envie senhas nem dados de cartão. Respostas de assistente virtual podem conter erros.');
  var tw = el('div'); tw.style.textAlign = 'center'; tw.appendChild(team); ft.appendChild(tw); ft.appendChild(note);
  panel.appendChild(hd); panel.appendChild(msgs); panel.appendChild(ft);
  document.body.appendChild(fab); document.body.appendChild(panel);

  function scroll() { msgs.scrollTop = msgs.scrollHeight; }
  function add(role, text) { var m = el('div', 'bmc-m ' + role, text); msgs.appendChild(m); scroll(); return m; }
  function chips() {
    var box = el('div', 'bmc-chips'); box.id = 'bmc-chips';
    ['Como funciona ser Amigo?', 'Como faço uma doação?', 'Consultar minha doação', 'Como funciona o link do Amigo?', 'Posso deduzir minha doação do imposto?'].forEach(function (q) { var b = el('button', '', q); b.type = 'button'; b.onclick = function () { ask(q); }; box.appendChild(b); });
    msgs.appendChild(box); scroll();
  }
  function render() {
    msgs.textContent = '';
    var hero = el('img', 'bmc-hero'); hero.src = ASSETS + '/mascote-completo.webp'; hero.alt = 'Assistente virtual do Instituto Bem Me Care'; msgs.appendChild(hero);
    add('bot', 'Olá! Eu sou o assistente virtual do Instituto Bem Me Care. Como posso ajudar você hoje?');
    hist.forEach(function (h) { add(h.role === 'user' ? 'me' : 'bot', h.content); });
    if (!hist.length) { chips(); msgs.scrollTop = 0; }
  }
  var busy = false;
  function setBusy(b) { busy = b; send.disabled = b; }
  function ask(text) {
    text = String(text || '').trim(); if (!text || busy) return;
    var c = $('bmc-chips'); if (c) c.remove();
    hist.push({ role: 'user', content: text.slice(0, 600) }); save(); add('me', text); ta.value = ''; fit();
    setBusy(true);
    var wait = el('div', 'bmc-m bot'); var ty = el('span', 'bmc-typing'); ty.appendChild(el('i')); ty.appendChild(el('i')); ty.appendChild(el('i')); wait.appendChild(ty); msgs.appendChild(wait); scroll();
    fetch(API + '/api/public/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, credentials: 'same-origin', body: JSON.stringify({ messages: hist.slice(-8) }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        wait.remove(); setBusy(false);
        if (x.ok && x.j.resposta) { hist.push({ role: 'assistant', content: x.j.resposta }); save(); add('bot', x.j.resposta); if (x.j.encaminhar) form(); }
        else { add('bot', x.j.erro || 'Não consegui responder agora.'); form(); }
      })
      .catch(function () { wait.remove(); setBusy(false); add('bot', 'Sem conexão no momento. Verifique a internet ou deixe sua mensagem para a equipe.'); form(); });
  }
  function $(id) { return document.getElementById(id); }
  function form() {
    if ($('bmc-form')) { $('bmc-form').scrollIntoView({ block: 'nearest' }); return; }
    var last = ''; for (var i = hist.length - 1; i >= 0; i--) if (hist[i].role === 'user') { last = hist[i].content; break; }
    var f = el('form', 'bmc-form'); f.id = 'bmc-form'; f.noValidate = true;
    f.appendChild(el('b', '', 'Deixe sua mensagem para a equipe'));
    function field(label, id, type, val) { var l = el('label', '', label); l.htmlFor = id; var i = type === 'ta' ? el('textarea') : el('input'); if (type !== 'ta') i.type = 'text'; i.id = id; if (type === 'ta') i.rows = 3; i.value = val || ''; f.appendChild(l); f.appendChild(i); return i; }
    var n = field('Seu nome', 'bmc-n', 'text'); n.autocomplete = 'name';
    var c = field('WhatsApp (com DDD) ou e-mail', 'bmc-c', 'text'); c.autocomplete = 'email';
    var m = field('Mensagem', 'bmc-m', 'ta', last);
    var cl = el('label', 'chk'); var ck = el('input'); ck.type = 'checkbox'; ck.id = 'bmc-ck'; cl.appendChild(ck); cl.appendChild(el('span', '', 'Autorizo o Instituto a usar estes dados para responder minha mensagem, conforme a LGPD.')); f.appendChild(cl);
    var er = el('div', 'bmc-err'); er.setAttribute('role', 'alert'); f.appendChild(er);
    var go = el('button', 'bmc-send', 'Enviar para a equipe'); go.type = 'submit'; f.appendChild(go);
    f.onsubmit = function (ev) {
      ev.preventDefault(); er.textContent = ''; go.disabled = true;
      fetch(API + '/api/public/contato', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: JSON.stringify({ nome: n.value, contato: c.value, mensagem: m.value, consentimento: ck.checked, origem: ORIGEM }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) { if (x.ok) { f.remove(); add('bot', 'Recebemos sua mensagem. A equipe do Instituto vai retornar pelo contato que você informou. Obrigado!'); } else { er.textContent = x.j.erro || 'Não foi possível enviar.'; go.disabled = false; } })
        .catch(function () { er.textContent = 'Sem conexão. Tente de novo.'; go.disabled = false; });
    };
    msgs.appendChild(f); scroll(); n.focus();
  }
  function fit() { ta.style.height = 'auto'; ta.style.height = Math.min(96, ta.scrollHeight) + 'px'; }
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(ta.value); } });
  send.onclick = function () { ask(ta.value); };
  team.onclick = form;

  var prev = null;
  function nav() { document.body.classList.toggle('bmc-with-nav', !!document.querySelector('.nav')); }
  function open() { nav(); document.documentElement.classList.add('bmc-lock'); prev = document.activeElement; fab.style.display = 'none'; panel.classList.add('on'); if (!msgs.childNodes.length) render(); ta.focus(); }
  function close() { panel.classList.remove('on'); document.documentElement.classList.remove('bmc-lock'); fab.style.display = ''; if (prev && prev.focus) { try { prev.focus(); } catch (e) { /* ok */ } } else openBtn.focus(); }
  openBtn.onclick = open; closeBtn.onclick = close;
  /* permite que uma pagina abra o assistente ja com uma pergunta (ex.: botao "Perguntar ao assistente" em Incentivos fiscais) */
  window.bmcChat = { open: open, ask: function (q) { open(); if (q) ask(String(q).slice(0, 600)); } };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel.classList.contains('on')) close(); });
  window.addEventListener('hashchange', nav); nav();
  // teclado virtual: o visualViewport encolhe e o painel sobe junto (no iOS o layout nao muda)
  var vv = window.visualViewport;
  function kb() { if (!vv) return; var h = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); panel.style.setProperty('--bmc-kb', h + 'px'); }
  if (vv) { vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb); }
  window.setInterval(nav, 1500);
  setTimeout(function () { tip.style.display = 'none'; }, 9000);
})();
