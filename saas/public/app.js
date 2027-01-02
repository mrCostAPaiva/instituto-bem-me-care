(function () {
'use strict';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = c => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dt = i => (i ? new Date(i).toLocaleDateString('pt-BR') : '');
const dtt = i => (i ? new Date(i).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const dig = v => String(v || '').replace(/\D/g, '');
const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const phone = v => { const d = dig(v); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
const waLink = (v, msg) => { let d = dig(v); if (d.length <= 11) d = '55' + d; return 'https://wa.me/' + d + '?text=' + encodeURIComponent(msg || ''); };
const ESTAGIOS = { novo: 'Novo', contatado: 'Contatado', interessado: 'Interessado', link_enviado: 'Link enviado', doou: 'Doou', perdido: 'Perdido' };
const STATUS_DOA = { aguardando: ['Aguardando', 'gold'], confirmada: ['Confirmada', 'green'], estornada: ['Estornada', 'red'] };
const TIERS_PROP = ['alta', 'alta-media', 'media-alta', 'media', 'media-baixa', 'baixa-media', 'baixa'];
const TIER_ROTULO_PROP = { alta: 'Alta', 'alta-media': 'Alta-média', 'media-alta': 'Média-alta', media: 'Média', 'media-baixa': 'Média-baixa', 'baixa-media': 'Baixa-média', baixa: 'Baixa' };
const RAMP_PROP = ['#1F5D0C', '#3E7A1C', '#5C9A3B', '#86B86A', '#AFC98F', '#C9D9B3', '#E2E8D5'];
let me = null, cfg = null;
const app = $('#app');

/* ---------- infra ---------- */
async function api(method, path, body) {
  const o = { method, headers: { 'X-Requested-With': 'fetch' }, credentials: 'same-origin' };
  if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
  let r; try { r = await fetch(path, o); } catch (e) { throw { erro: 'Sem conexão. Verifique a internet e tente de novo.' }; }
  let j = null; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) {
    const err = Object.assign({ status: r.status, erro: 'Erro inesperado.' }, j || {});
    if (r.status === 401 && me) { me = null; location.hash = '#/entrar'; }
    throw err;
  }
  return j;
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 5000); }
function sheet(title, body, foot) {
  const d = $('#sheet');
  d.innerHTML = `<div class="sh"><div class="sh-h"><h3>${esc(title)}</h3><button class="x" type="button" data-close aria-label="Fechar">×</button></div><div class="sh-b">${body}</div>${foot ? `<div class="sh-f">${foot}</div>` : ''}</div>`;
  $('[data-close]', d).onclick = () => d.close();
  d.onclick = e => { if (e.target === d) d.close(); };
  if (!d.open) d.showModal();
  return d;
}
const closeSheet = () => { const d = $('#sheet'); if (d.open) d.close(); };
async function run(btn, fn, errEl) {
  if (btn) btn.disabled = true; if (errEl) errEl.textContent = '';
  try { return await fn(); } catch (e) { if (errEl) errEl.textContent = e.erro || 'Erro.'; else toast(e.erro || 'Erro.'); }
  finally { if (btn) btn.disabled = false; }
}
async function copy(txt, msg) { try { await navigator.clipboard.writeText(txt); toast(msg || 'Copiado'); } catch (e) { toast('Selecione e copie manualmente'); } }
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const origin = () => location.origin;

/* ---------- moldura ---------- */
const IC = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a6 6 0 0 0-3-5.2"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  heart: '<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9a3 3 0 0 0-5 1.5c0 3 5 1.5 5 4.5a3 3 0 0 1-5 1.5M12 6.5v2M12 15.5v2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  arrow: '<path d="M9 6l6 6-6 6"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const brand = (href) => `<a class="brand" href="${href || '#/'}" aria-label="Amigos Bem Me Care"><img src="/logo.jpg" alt="Logo do Instituto Bem Me Care" width="44" height="44"><span><b>Instituto Bem Me Care</b><small>Amigos Bem Me Care</small></span></a>`;
function publicShell(inner, back) {
  document.body.classList.remove('adm-on');
  app.innerHTML = `<div class="wrap"><div class="top">${brand('#/')}${me ? `<a class="btn btn-ghost btn-sm" href="${me.role === 'admin' ? '#/admin/resumo' : '#/painel/inicio'}">Meu painel</a>` : `<a class="btn btn-ghost btn-sm" href="#/entrar">Entrar</a>`}</div>${back ? `<p class="small" style="margin:4px 0 10px"><a href="#/">← Voltar</a></p>` : ''}${inner}<p class="small muted center" style="padding:26px 0 130px">Instituto Bem Me Care · CNPJ 01.741.695/0001-25<br>O bem começa com você.</p></div>`;
  window.scrollTo(0, 0);
}
/* ---------- App do Amigo: mesma linguagem visual do painel da equipe (.adm), pensado para o celular ---------- */
const AM_TABS = [['inicio', 'Início', 'home'], ['contatos', 'Contatos', 'users'], ['agenda', 'Agenda', 'cal'], ['doacoes', 'Doações', 'heart'], ['mais', 'Perfil', 'user']];
const amIni = n => String(n || '').split(' ').filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase() || '?';
const amNav = tab => AM_TABS.map(t => `<a href="#/painel/${t[0]}" class="${tab === t[0] ? 'on' : ''}" ${tab === t[0] ? 'aria-current="page"' : ''}>${ic(t[2])}${t[1]}</a>`).join('');
function amigoShell(tab, inner) {
  document.body.classList.remove('adm-on');
  const m0 = document.querySelector('.adm-amigo main.page');
  if (m0 && inner.startsWith('<div class="sk"')) { m0.innerHTML = inner; $('.adm-amigo .adm-nav').innerHTML = amNav(tab); $('.adm-amigo .adm-bottom').innerHTML = amNav(tab); return; }
  const nome = (me && me.nome) || '';
  app.innerHTML = `<div class="adm adm-amigo"><aside class="adm-side">${brand('#/painel/inicio')}<nav class="adm-nav" aria-label="Painel do Amigo">${amNav(tab)}</nav><div class="adm-user"><i>${esc(amIni(nome))}</i><div><b>${esc(first(nome))}</b><span>Amigo Mobilizador</span></div><button class="adm-out" type="button" data-sair title="Sair" aria-label="Sair">${ic('logout')}</button></div></aside>
  <div class="adm-main"><header class="adm-top">${brand('#/painel/inicio')}<span class="adm-who">${esc(first(nome))}</span></header><main class="page wrap">${inner}</main></div>
  <nav class="adm-bottom" aria-label="Painel do Amigo">${amNav(tab)}</nav></div>`;
  $$('[data-sair]').forEach(x => x.onclick = logout);
  window.scrollTo(0, 0);
}
/* ---------- Painel da equipe: 5 areas, um menu so. Menu lateral no computador, barra inferior no celular, abas da area no topo ---------- */
const ADM_AREAS = [
  { id: 'hoje', nome: 'Hoje', ic: 'sun', grupo: 'Operação', itens: [['resumo', 'Visão geral'], ['aprovar', 'Aprovar mensagens'], ['fila', 'Fila do dia']] },
  { id: 'empresas', nome: 'Empresas', ic: 'building', grupo: 'Operação', itens: [['agente', 'Empresas'], ['rascunhos', 'Acompanhamento'], ['qualidade', 'Qualidade dos dados'], ['propensao', 'Propensão a doação'], ['funil', 'Funil'], ['varreduras', 'Campanhas'], ['interagir', 'Interagir nas redes'], ['envio', 'Enviar WhatsApp'], ['evidencias', 'Evidências de envio'], ['radar', 'Radar de cadastro']] },
  { id: 'caixa', nome: 'Caixa', ic: 'inbox', grupo: 'Operação', itens: [['redes', 'Redes sociais'], ['mensagens', 'Mensagens']] },
  { id: 'comunidade', nome: 'Comunidade', ic: 'users', grupo: 'Gestão', itens: [['amigos', 'Amigos'], ['doacoes', 'Doações'], ['bens', 'Bens'], ['gratidao', 'Gratidão'], ['comissoes', 'Comissões'], ['trafego', 'Tráfego pago']] },
  { id: 'sistema', nome: 'Sistema', ic: 'gear', grupo: 'Gestão', itens: [['ajustes', 'Ajustes'], ['dpo', 'Privacidade (DPO)'], ['auditoria', 'Auditoria']] }
];
let _snCache = null, _snAt = 0;
const admSeg = () => (((location.hash || '').split('?')[0].split('/')[2]) || 'resumo');
const admArea = seg => ADM_AREAS.find(a => a.itens.some(x => x[0] === seg)) || ADM_AREAS[0];
const admB = n => n ? `<span class="adm-badge">${n}</span>` : '';
const admN = { empresas: c => (c.i || 0) + (c.e || 0), caixa: c => c.r || 0 }, admNi = { interagir: c => c.i || 0, envio: c => c.e || 0, redes: c => c.r || 0 };
function admSideInner(seg) {
  const A = admArea(seg), c = _snCache || {}, nome = (me && me.nome) || '', ini = nome.split(' ').filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase() || '?';
  const grupo = g => `<div class="adm-nav-l">${g}</div>` + ADM_AREAS.filter(a => a.grupo === g).map(a => `<a href="#/admin/${a.itens[0][0]}" class="${a.id === A.id ? 'on' : ''}" ${a.id === A.id ? 'aria-current="page"' : ''}>${ic(a.ic)}${a.nome}${admB(admN[a.id] && admN[a.id](c))}</a>`).join('');
  return `${brand('#/admin/resumo')}<nav class="adm-nav" aria-label="Áreas do painel">${grupo('Operação')}${grupo('Gestão')}</nav><div class="adm-user"><i>${esc(ini)}</i><div><b>${esc(first(nome) || 'Equipe')}</b><span>Administração</span></div><button class="adm-out" type="button" data-sair title="Sair" aria-label="Sair">${ic('logout')}</button></div>`;
}
function admSubInner(seg) {
  const A = admArea(seg), c = _snCache || {};
  return A.itens.map(x => `<a href="#/admin/${x[0]}" class="${x[0] === seg ? 'on' : ''}" ${x[0] === seg ? 'aria-current="page"' : ''}>${x[1]}${admB(admNi[x[0]] && admNi[x[0]](c))}</a>`).join('');
}
function admBottomInner(seg) {
  const A = admArea(seg), c = _snCache || {};
  return ADM_AREAS.map(a => `<a href="#/admin/${a.itens[0][0]}" class="${a.id === A.id ? 'on' : ''}" ${a.id === A.id ? 'aria-current="page"' : ''}>${ic(a.ic)}${a.nome}${admB(admN[a.id] && admN[a.id](c))}</a>`).join('');
}
async function admContagens() {
  _snAt = Date.now();
  try {
    const r = await api('GET', '/api/admin/rotina'), p = r.pendencias || {};
    const novo = { i: p.interacoes_pendentes || 0, e: p.envios_whatsapp || 0, r: (p.redes_para_aprovar || 0) + (p.redes_precisam_de_pessoa || 0) };
    const mudou = JSON.stringify(novo) !== JSON.stringify(_snCache); _snCache = novo;
    if (!mudou) return;
    const seg = admSeg(), a = $('#adm-side'), b = $('#adm-sub'), d = $('#adm-bottom');
    if (a) a.innerHTML = admSideInner(seg); if (b) b.innerHTML = admSubInner(seg); if (d) d.innerHTML = admBottomInner(seg);
    $$('[data-sair]').forEach(x => x.onclick = logout);
  } catch (e) { /* sem numeros: a navegacao continua funcionando */ }
}
function adminShell(tab, inner) {
  const skel = inner.startsWith('<div class="sk"'), mesma = adminShell._h === location.hash, m0 = document.querySelector('main.page');
  /* atualizar a mesma tela nao joga o painel para o topo: mantem a moldura e a rolagem */
  if (skel && mesma && m0 && document.querySelector('.adm')) { m0.style.minHeight = m0.offsetHeight + 'px'; m0.innerHTML = inner; return; }
  const y = mesma ? window.scrollY : 0; adminShell._h = location.hash;
  const seg = admSeg(); document.body.classList.add('adm-on');
  app.innerHTML = `<div class="adm"><aside class="adm-side" id="adm-side">${admSideInner(seg)}</aside><div class="adm-main"><header class="adm-top">${brand('#/admin/resumo')}<button class="adm-out" type="button" data-sair>${ic('logout')}Sair</button></header><nav class="adm-sub" id="adm-sub" aria-label="Seções da área">${admSubInner(seg)}</nav><main class="page wrap">${inner}</main></div><nav class="adm-bottom" id="adm-bottom" aria-label="Áreas do painel">${admBottomInner(seg)}</nav></div>`;
  $$('[data-sair]').forEach(x => x.onclick = logout);
  const on = app.querySelector('.adm-sub a.on'); if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* navegador antigo */ } }
  window.scrollTo(0, y);
  if (!skel && Date.now() - _snAt > 20000) admContagens();
}
async function logout() { try { await api('POST', '/api/auth/logout', {}); } catch (e) { /* ok */ } me = null; location.hash = '#/'; route(); }
const loading = () => { const m = $('main.page'); if (m) m.innerHTML = '<div class="sk"></div><div class="sk" style="margin-top:12px"></div>'; };

/* ---------- publico ---------- */
function campanhaInfo() {
  const c = cfg && cfg.campanha; if (!c) return '';
  if (c.autorizacao) return `<div class="card" style="margin-top:14px"><span class="pill green">Gratidão Bem Me Care</span><p class="small" style="margin-top:8px">Campanha com autorização registrada: <b>${esc(c.autorizacao.numero)}</b>${c.autorizacao.orgao ? ' (' + esc(c.autorizacao.orgao) + ')' : ''}. Sorteio em <b>${dt(c.data_sorteio + 'T12:00:00')}</b>, conforme ${esc(c.extracao || 'extração da Loteria Federal')}. A cada ${brl(c.valor_por_numero_cent)} doados, o doador recebe 1 número, após a confirmação do pagamento.</p></div>`;
  return `<div class="card" style="margin-top:14px"><span class="pill gold">Em preparação</span><p class="small" style="margin-top:8px"><b>Gratidão Bem Me Care.</b> Nenhum número da sorte é emitido enquanto a autorização não estiver registrada.</p></div>`;
}
function vHome() {
  publicShell(`<section class="hero"><p class="kicker" style="color:#fff">Instituto Bem Me Care</p><h1>Venha ser um <em>Amigo Bem Me Care!</em></h1><p>Quem doa transforma vidas. Quem mobiliza também. Entre para a Rede Nacional de Solidariedade Bem Me Care como Amigo Mobilizador.</p><div class="btns"><a class="btn btn-green" href="#/cadastro">Quero ser Amigo Mobilizador</a><a class="btn" href="#/doar">Quero doar</a></div></section>
  ${cfg && cfg.setup_necessario ? `<div class="warn" style="margin-top:14px">Primeiro acesso: o administrador ainda não foi criado. <a href="#/setup">Concluir instalação</a></div>` : ''}
  <div class="tiles"><a class="tile" href="#/consulta"><b>Consultar minha doação</b><span class="small muted">Veja o status e os números da Gratidão.</span></a><a class="tile" href="#/empresa-amiga"><b>Sua empresa pode ser Amiga</b><span class="small muted">Apoie as ações sociais do Instituto.</span></a><a class="tile" href="#/bens"><b>Doar móveis e equipamentos</b><span class="small muted">Bens aceitos viram renda para o Instituto.</span></a><a class="tile" href="#/ranking"><b>Ranking dos Amigos</b><span class="small muted">Quem mais mobilizou na semana.</span></a><a class="tile" href="#/entrar"><b>Entrar no painel</b><span class="small muted">Para Amigos Mobilizadores e equipe.</span></a></div>${campanhaInfo()}`);
}
function vEntrar() {
  publicShell(`<div class="card" style="margin-top:8px"><h2>Entrar</h2><form id="f" novalidate><label class="f" for="e">E-mail</label><input id="e" type="email" autocomplete="username" inputmode="email" required><label class="f" for="s">Senha</label><input id="s" type="password" autocomplete="current-password" required><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:14px">Entrar</button></form><p class="small muted center" style="margin-top:14px">Ainda não é Amigo? <a href="#/cadastro">Faça seu cadastro</a>.</p></div>`, true);
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#f button'), async () => {
    const r = await api('POST', '/api/auth/login', { email: $('#e').value, senha: $('#s').value }); me = r.user;
    go(me.role === 'admin' ? '#/admin/resumo' : '#/painel/inicio');
  }, $('#er')); };
}
function vCadastro() {
  publicShell(`<div class="card" style="margin-top:8px"><p class="kicker">Amigo Mobilizador Bem Me Care</p><h2>Trabalhe com propósito. <em>Transforme vidas.</em></h2><p class="small muted" style="margin-top:8px">Preencha para entrar no processo de seleção. Não há promessa de ganhos: remuneração e regras serão informadas no processo.</p>
  <form id="f" novalidate><label class="f" for="n">Nome completo</label><input id="n" autocomplete="name"><label class="f" for="e">E-mail</label><input id="e" type="email" autocomplete="email" inputmode="email"><label class="f" for="w">WhatsApp com DDD</label><input id="w" type="tel" autocomplete="tel" inputmode="tel"><label class="f" for="c">Cidade e estado</label><input id="c" autocomplete="address-level2"><label class="f" for="x">Experiência (atendimento, vendas, relacionamento...)</label><textarea id="x" maxlength="400"></textarea><label class="f" for="s">Crie uma senha (mínimo 10 caracteres)</label><input id="s" type="password" autocomplete="new-password">
  <label class="chk"><input type="checkbox" id="ok"><span>Autorizo o Instituto Bem Me Care a usar estes dados para analisar meu interesse e entrar em contato, conforme a LGPD.</span></label><p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" style="margin-top:14px">Enviar cadastro</button></form></div>`, true);
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#f button'), async () => {
    await api('POST', '/api/public/amigo-cadastro', { nome: $('#n').value, email: $('#e').value, whatsapp: $('#w').value, cidade: $('#c').value, experiencia: $('#x').value, senha: $('#s').value, consentimento: $('#ok').checked });
    $('#f').outerHTML = '<div class="ok-msg" style="margin-top:14px">Cadastro recebido! Assim que for aprovado, você poderá entrar com seu e-mail e senha e receberá seu link oficial.</div><p class="small muted" style="margin-top:12px">Guarde sua senha: ela não pode ser enviada por e-mail.</p>';
  }, $('#er')); };
}
function vRanking() {
  publicShell(`<div class="card" style="margin-top:8px"><h2>Ranking dos Amigos</h2><p class="small muted">Conta apenas doações confirmadas. A semana vai de domingo a sábado.</p><div class="chips" style="margin-top:10px"><button class="chip on" data-p="semana">Esta semana</button><button class="chip" data-p="total">Geral</button></div><div id="lst"><div class="sk"></div></div></div>`, true);
  const load = async p => {
    $$('.chip').forEach(c => c.classList.toggle('on', c.dataset.p === p));
    try { const r = await api('GET', '/api/public/ranking?periodo=' + p); $('#lst').innerHTML = r.ranking.length ? r.ranking.map((a, i) => `<div class="item"><div><b>${i + 1}º ${esc(a.nome)}</b><div class="small muted">${esc(a.nivel)}${a.cidade ? ' · ' + esc(a.cidade) : ''}</div></div><span class="pill green">${a.qtd} doaç${a.qtd === 1 ? 'ão' : 'ões'}</span></div>`).join('') : '<p class="muted" style="padding:14px 0">Ainda não há doações confirmadas neste período.</p>'; } catch (e) { $('#lst').innerHTML = `<p class="err">${esc(e.erro)}</p>`; }
  };
  $$('.chip').forEach(c => c.onclick = () => load(c.dataset.p)); load('semana');
}
function vConsulta() {
  publicShell(`<div class="card" style="margin-top:8px"><h2>Consultar minha doação</h2><p class="small muted">Use o código que apareceu após doar (ex.: BMC-ABC123) e o e-mail informado.</p><form id="f" novalidate><label class="f" for="c">Código</label><input id="c" autocapitalize="characters" placeholder="BMC-"><label class="f" for="e">E-mail</label><input id="e" type="email" inputmode="email"><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:14px">Consultar</button></form><div id="res" style="margin-top:14px"></div></div>`, true);
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#f button'), async () => {
    const r = await api('POST', '/api/public/consulta', { codigo: $('#c').value, email: $('#e').value }); const st = STATUS_DOA[r.status] || [r.status, ''];
    $('#res').innerHTML = `<div class="notice"><div class="row between"><b>${esc(r.codigo)}</b><span class="pill ${st[1]}">${st[0]}</span></div><p style="margin-top:6px">${brl(r.valor_cent)} · ${dt(r.criada_em)}</p></div>${r.status === 'estornada' ? '<p class="small muted" style="margin-top:10px">Esta doação foi estornada.</p>' : r.numeros.length ? `<h3 style="margin:16px 0 4px">Seus números da Gratidão</h3><div>${r.numeros.map(n => `<span class="num">${esc(n)}</span>`).join('')}</div><p class="small muted" style="margin-top:10px">${esc(r.campanha ? r.campanha.nome : '')}${r.campanha && r.campanha.data_sorteio ? ' · sorteio em ' + dt(r.campanha.data_sorteio + 'T12:00:00') : ''}</p>` : r.numeros_devidos > 0 ? '<p class="warn" style="margin-top:12px">Seus números ainda não foram emitidos. Eles só são liberados após a confirmação do pagamento e com a campanha autorizada.</p>' : '<p class="small muted" style="margin-top:12px">Esta doação não gera números.</p>'}`;
    if (r.status === 'confirmada') { $('#res').insertAdjacentHTML('beforeend', '<button class="btn btn-ghost btn-block" id="vrec" type="button" style="margin-top:14px">Ver recibo da doação</button>'); $('#vrec').onclick = () => { try { sessionStorage.setItem('ibmc_rec', JSON.stringify({ codigo: $('#c').value, email: $('#e').value })); } catch (e) { /* ignora */ } location.hash = '#/recibo'; }; }
  }, $('#er')); };
}
/* ---------- doacao: Pix e cartao (Mercado Pago), confirmacao, numero da Gratidao e recibo ---------- */
const ICO_PIX = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l4 4-4 4-4-4 4-4zM12 13l4 4-4 4-4-4 4-4zM3 12l4-4M3 12l4 4M21 12l-4-4M21 12l-4 4"/></svg>';
const ICO_CARD = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6 15h4"/></svg>';
const ICO_LOCK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
const DONA_KEY = 'ibmc_doacao';
/* Meta Pixel: so nas telas publicas de doacao e so no dominio oficial; sem coleta automatica de campos */
const PIXEL_ID = '1564780565469227';
function pixel(evento, dados) {
  if (!/(^|\.)amigosbemmecare\.com\.br$/.test(location.hostname)) return;
  const c = cookiesEscolha();
  if (!c) return avisoCookies();
  if (c !== 'sim') return;
  if (!window.fbq) {
    const n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    window._fbq = window._fbq || n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = []; n.disablePushState = true;
    const s = document.createElement('script'); s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.appendChild(s);
    n('set', 'autoConfig', false, PIXEL_ID); n('init', PIXEL_ID); n('track', 'PageView');
  }
  if (evento) window.fbq('track', evento, dados);
}
/* o Pixel so carrega depois de "Aceitar" */
function cookiesEscolha() { try { return localStorage.getItem('ibmc_cookies'); } catch (e) { return null; } }
function avisoCookies() {
  if (document.getElementById('ibmc-cookies')) return;
  const d = document.createElement('div');
  d.id = 'ibmc-cookies'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Aviso de cookies');
  d.innerHTML = '<style>#ibmc-cookies{position:fixed;left:10px;right:10px;bottom:10px;z-index:2147483000;display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;max-width:920px;margin:0 auto;padding:16px 18px;background:#0B2338;color:#fff;border-radius:16px;box-shadow:0 10px 34px rgba(11,35,56,.35);font:14px/1.45 "Open Sans",system-ui,sans-serif;text-align:left}#ibmc-cookies p{flex:1 1 300px;margin:0;color:#D5E3F0}#ibmc-cookies b{display:block;margin-bottom:2px;color:#fff;font-size:15px}#ibmc-cookies div{display:flex;gap:8px;flex:1 0 100%}#ibmc-cookies button{flex:1;min-height:42px;padding:8px 22px;border-radius:999px;border:1.5px solid rgba(255,255,255,.55);background:transparent;color:#fff;font:700 14px "Open Sans",system-ui,sans-serif;cursor:pointer;white-space:nowrap}#ibmc-cookies button.ibmc-sim{background:#DCB164;border-color:#DCB164;color:#0B2338}@media(min-width:720px){#ibmc-cookies{flex-wrap:nowrap}#ibmc-cookies div{flex:0 0 auto}}</style><p><b>Cookies</b>Com sua permissão, usamos cookies da Meta para medir nossos anúncios e levar esta causa a mais pessoas.</p><div></div>';
  [['nao', 'Recusar'], ['sim', 'Aceitar']].forEach(([valor, texto]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = texto;
    b.className = valor === 'sim' ? 'ibmc-sim' : '';
    b.onclick = () => {
      const antes = cookiesEscolha();
      try { localStorage.setItem('ibmc_cookies', valor); } catch (e) { /* ignora */ }
      d.remove();
      if (valor === 'sim') { if (antes !== 'sim') pixel(); return; }
      for (const n of ['_fbp', '_fbc']) { document.cookie = n + '=; max-age=0; path=/'; document.cookie = n + '=; max-age=0; path=/; domain=.amigosbemmecare.com.br'; }
      if (antes === 'sim') location.reload();
    };
    d.lastChild.appendChild(b);
  });
  document.body.appendChild(d);
}
/* cada doacao confirmada conta uma vez neste navegador */
function pixelDoou(codigo, cent) {
  if (cookiesEscolha() !== 'sim') return pixel();
  try { if (localStorage.getItem('ibmc_px_' + codigo)) return; localStorage.setItem('ibmc_px_' + codigo, '1'); } catch (e) { /* ignora */ }
  pixel('Donate', cent ? { value: cent / 100, currency: 'BRL' } : undefined);
}
function guardaDoacao(codigo, email) { try { const v = JSON.stringify({ codigo, email }); sessionStorage.setItem(DONA_KEY, v); localStorage.setItem(DONA_KEY, v); } catch (e) { /* ignora */ } }
function lerDoacao(codigo) { for (const st of [sessionStorage, localStorage]) { try { const o = JSON.parse(st.getItem(DONA_KEY) || 'null'); if (o && o.codigo === codigo && o.email) return o; } catch (e) { /* ignora */ } } return null; }
function doaHero(kicker, titulo, texto) { return `<section class="don-hero"><img class="don-mascote" src="/mascote-avatar.webp" alt="" width="84" height="84"><div><p class="kicker">${kicker}</p><h1>${titulo}</h1>${texto ? `<p>${texto}</p>` : ''}</div></section>`; }
function passos(atual) {
  const P = ['Pagamento', 'Número da sorte', 'Recibo'];
  return `<ol class="steps" aria-label="Etapas da doação">${P.map((t, i) => `<li class="${i < atual ? 'done' : i === atual ? 'now' : ''}"><i>${i < atual ? '✓' : i + 1}</i><span>${t}</span></li>`).join('')}</ol>`;
}
async function vDoar(code) {
  pixel();
  publicShell('<div class="sk" style="margin-top:8px"></div>', !code);
  let amigo = null;
  if (code) { try { amigo = await api('GET', '/api/public/amigo/' + encodeURIComponent(code)); } catch (e) { return publicShell(`<div class="card" style="margin-top:8px"><h2>Link não encontrado</h2><p class="muted">Confira o link com quem convidou você, ou doe diretamente ao Instituto.</p><a class="btn btn-green" style="margin-top:12px" href="#/doar">Doar ao Instituto</a></div>`); } }
  const min = cfg ? cfg.minimo_cent : 500, temCartao = !!(cfg && cfg.cartao); let valor = 50, forma = 'pix';
  const camp = cfg && cfg.campanha;
  publicShell(`${doaHero(amigo ? 'Convite de ' + esc(amigo.nome) : 'Doação direta', 'Seu gesto <em>muda o dia</em> de alguém.', amigo ? `${esc(amigo.nome)} é Amigo Mobilizador Bem Me Care${amigo.cidade ? ' em ' + esc(amigo.cidade) : ''}. O pagamento é feito direto ao Instituto, nunca ao Amigo.` : 'Cada doação vira cuidado, acolhimento e dignidade para quem precisa. O bem começa com você.')}
  <div class="card don-card"><form id="f" novalidate>
  <h3 style="margin-top:0">Quanto você quer doar?</h3>
  <div class="amounts" role="group" aria-label="Valor">${[25, 50, 100, 250].map(v => `<button type="button" data-v="${v}" class="${v === 50 ? 'on' : ''}">R$ ${v}</button>`).join('')}</div>
  <label class="f" for="v">Outro valor (R$)</label><input id="v" type="number" min="${min / 100}" step="1" inputmode="numeric" value="50">
  <h3 style="margin-top:22px">Seus dados</h3>
  <label class="f" for="n">Seu nome</label><input id="n" autocomplete="name"><label class="f" for="d">CPF ou CNPJ <span class="req">obrigatório</span></label><input id="d" inputmode="numeric" autocomplete="off" maxlength="18" placeholder="000.000.000-00 ou 00.000.000/0000-00" required><p class="small muted" style="margin:4px 2px 0">Usado para identificar o doador no recibo de doação.</p><label class="f" for="e">E-mail (para o comprovante)</label><input id="e" type="email" inputmode="email" autocomplete="email"><label class="f" for="w">WhatsApp (com DDD)</label><input id="w" type="tel" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999" required>
  <h3 style="margin-top:22px">Como prefere pagar?</h3>
  <div class="paychoice" role="radiogroup" aria-label="Forma de pagamento"><label class="opt on" data-f="pix"><input type="radio" name="fp" value="pix" checked><span class="oi">${ICO_PIX}</span><b>Pix</b><small>Aprovação na hora, sem taxa para você</small></label>${temCartao ? `<label class="opt" data-f="cartao"><input type="radio" name="fp" value="cartao"><span class="oi">${ICO_CARD}</span><b>Cartão de crédito</b><small>Parcelamento definido pelo Mercado Pago</small></label>` : ''}</div>
  <label class="chk"><input type="checkbox" id="ok"><span>Autorizo o uso dos meus dados para registrar e confirmar esta doação e enviar comprovante, conforme a LGPD.</span></label><p class="err" id="er" role="alert"></p>
  <button class="btn btn-green btn-block btn-lg" id="go" style="margin-top:14px">Continuar para o Pix</button>
  <p class="seguro">${ICO_LOCK}<span>Pagamento processado pelo <b>Mercado Pago</b>. Os dados do seu cartão nunca passam pelo Instituto.</span></p><p class="small muted center"><button type="button" id="ck" style="background:none;border:0;padding:8px;text-decoration:underline;color:inherit;font:inherit;cursor:pointer">Preferências de cookies</button></p>
  </form></div>
  <div class="card como"><h3>Depois do pagamento</h3><div class="como-g"><div><b>1</b><span>Confirmamos o pagamento automaticamente.</span></div><div><b>2</b><span>${camp ? 'Você recebe seu número da sorte da Gratidão Bem Me Care, ligado à Loteria Federal.' : 'Se houver campanha Gratidão, você recebe seu número da sorte.'}</span></div><div><b>3</b><span>Seu recibo de doação fica disponível na hora.</span></div></div></div>${campanhaInfo()}`, !code);
  $('#ck').onclick = avisoCookies;
  const rotulo = () => { $('#go').textContent = forma === 'cartao' ? 'Pagar com cartão de crédito' : 'Continuar para o Pix'; };
  $$('.paychoice .opt').forEach(o => o.onclick = () => { forma = o.dataset.f; $$('.paychoice .opt').forEach(x => x.classList.toggle('on', x === o)); o.querySelector('input').checked = true; rotulo(); });
  $$('.amounts button').forEach(b => b.onclick = () => { $('#v').value = b.dataset.v; $$('.amounts button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#d').oninput = ev => { const c = ev.target.value.replace(/\D/g, '').slice(0, 14); ev.target.value = c.length <= 11 ? c.replace(/(\d{3})(\d{1,3})?(\d{1,3})?(\d{1,2})?/, (m, a, b2, c2, d2) => a + (b2 ? '.' + b2 : '') + (c2 ? '.' + c2 : '') + (d2 ? '-' + d2 : '')) : c.replace(/(\d{2})(\d{3})?(\d{3})?(\d{4})?(\d{1,2})?/, (m, a, b2, c2, d2, e2) => a + (b2 ? '.' + b2 : '') + (c2 ? '.' + c2 : '') + (d2 ? '/' + d2 : '') + (e2 ? '-' + e2 : '')); };
  $('#v').oninput = () => $$('.amounts button').forEach(x => x.classList.toggle('on', x.dataset.v === $('#v').value));
  { const qv = Number(((location.hash.split('?')[1] || '').match(/(?:^|&)valor=(\d{1,6})/) || [])[1]); if (qv >= min / 100) { $('#v').value = qv; $$('.amounts button').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === qv)); } }
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => {
    const email = $('#e').value.trim();
    const r = await api('POST', '/api/public/doacao', { nome: $('#n').value, documento: $('#d').value, email, whatsapp: $('#w').value, valor: Number($('#v').value), forma, consentimento: $('#ok').checked, amigo: code || undefined, empresa: ((location.hash.split('?')[1] || '').match(/(?:^|&)empresa=([A-Za-z0-9]{4,12})/) || [])[1] || undefined });
    guardaDoacao(r.codigo, email.toLowerCase());
    pixel('InitiateCheckout', { value: r.valor_cent ? r.valor_cent / 100 : Number($('#v').value), currency: 'BRL' });
    if (r.cartao && r.cartao.url) { $('#f').innerHTML = `<div class="center" style="padding:18px 0"><div class="spin" aria-hidden="true"></div><h3 style="margin-top:14px">Abrindo o pagamento seguro…</h3><p class="small muted" style="margin-top:8px">Você será levado ao Mercado Pago para informar os dados do cartão. Depois, voltará para cá.</p><a class="btn btn-blue" style="margin-top:14px" href="${esc(r.cartao.url)}">Ir agora para o pagamento</a></div>`; location.href = r.cartao.url; return; }
    vPix(r, email.toLowerCase());
  }, $('#er')); };
}
function vPix(r, email) {
  const semPix = !r.pix;
  publicShell(`${doaHero('Quase lá', 'Faça o Pix de <em>' + brl(r.valor_cent) + '</em>', '')}
  ${passos(0)}
  <div class="card don-card" id="pgw">${r.pix ? `<p class="small muted">${r.pix.qr_base64 ? 'Aponte a câmera do app do seu banco para o QR Code ou use o Pix copia e cola.' : 'Abra o app do seu banco, escolha Pix copia e cola e cole o código abaixo.'} Recebedor: <b>${esc(r.pix.nome)}</b>.</p>${r.pix.qr_base64 ? `<img class="qr" alt="QR Code Pix" src="data:image/png;base64,${esc(r.pix.qr_base64)}" width="220" height="220">` : ''}<textarea class="pix" id="px" readonly>${esc(r.pix.copia_cola)}</textarea><button class="btn btn-blue btn-block" id="cp" style="margin-top:10px">Copiar código Pix</button>${r.pix.automatico ? '<p class="aguarda" id="pst"><span class="spin sm" aria-hidden="true"></span>Aguardando o pagamento… esta tela confirma sozinha assim que o Pix for aprovado.</p>' : ''}` : '<div class="warn">A chave Pix do Instituto ainda não foi configurada. Sua doação foi registrada e a equipe entrará em contato.</div>'}
  <p class="small muted" style="margin-top:16px">Seu código de doação:</p><div class="code">${esc(r.codigo)}</div><p class="small muted" style="margin-top:10px">Guarde este código. Depois da confirmação você pode <a href="#/consulta">consultar o status</a> com seu e-mail.</p>${r.numeros_previstos > 0 ? `<p class="notice" style="margin-top:12px">${r.numeros_liberados ? `Esta doação gera <b>${r.numeros_previstos}</b> número(s) da Gratidão, emitidos após a confirmação do pagamento.` : 'Há uma campanha Gratidão em preparação. Os números só serão emitidos após a confirmação do pagamento e com a campanha autorizada.'}</p>` : ''}</div>`, true);
  const cp = $('#cp'); if (cp) cp.onclick = () => copy($('#px').value, 'Código Pix copiado');
  if (!semPix && r.pix.automatico) acompanhar(r.codigo, email, { aoConfirmar: () => vConfirmada(r.codigo, email), vivo: () => !!$('#pgw') });
}
/* consulta o status a cada poucos segundos ate confirmar (ou o limite de tempo) */
function acompanhar(codigo, email, o) {
  const t0 = Date.now(), limite = (o.limite || 20) * 60 * 1000;
  const tick = async () => {
    if (!o.vivo() || Date.now() - t0 > limite) return;
    try {
      const { status, pagamento } = await api('POST', '/api/public/doacao/status', { codigo, email });
      if (status === 'confirmada') return o.aoConfirmar();
      if (o.aoPagamento) o.aoPagamento(pagamento);
    } catch (e) { /* tenta de novo */ }
    setTimeout(tick, o.intervalo || 5000);
  };
  setTimeout(tick, o.primeira != null ? o.primeira : 5000);
}
/* tela de sucesso: pagamento validado, numero(s) da sorte, dados do sorteio e recibo */
async function vConfirmada(codigo, email) {
  publicShell('<div class="sk" style="margin-top:8px"></div>');
  let c;
  try { c = await api('POST', '/api/public/consulta', { codigo, email }); } catch (e) { c = null; }
  pixelDoou(codigo, c && c.valor_cent);
  const camp = c && c.campanha, nums = (c && c.numeros) || [], devidos = c ? c.numeros_devidos : 0;
  const sorteio = camp ? `${camp.data_sorteio ? 'Sorteio em <b>' + esc(String(camp.data_sorteio).split('-').reverse().join('/')) + '</b>' : ''}${camp.extracao ? (camp.data_sorteio ? ', ' : '') + 'pela <b>' + esc(camp.extracao) + '</b>' : ''}.` : '';
  let blocoNum = '';
  if (devidos > 0) blocoNum = nums.length ? `<div class="sorte"><p class="kicker">Seu número da sorte</p><div class="balls">${nums.map(n => `<span class="ball">${esc(n)}</span>`).join('')}</div>${nums.length < devidos ? `<p class="small muted" style="margin-top:8px">${nums.length} de ${devidos} número(s) emitidos.</p>` : ''}<p class="small" style="margin-top:10px">${sorteio} ${esc(camp ? camp.nome : '')}</p></div>` : `<div class="notice">Esta doação dá direito a <b>${devidos}</b> número(s) da Gratidão. Eles serão liberados assim que a campanha estiver apta a emitir. Consulte depois em <a href="#/consulta">Consultar minha doação</a>.</div>`;
  publicShell(`<section class="don-ok"><div class="check" aria-hidden="true">✓</div><p class="kicker" style="color:#fff;justify-content:center">Doação confirmada</p><h1>Obrigado${c ? '' : '!'}<br><em>pelo seu gesto.</em></h1><p>${c ? 'Seu pagamento de <b>' + brl(c.valor_cent) + '</b> foi recebido pelo Instituto Bem Me Care.' : 'Seu pagamento foi recebido pelo Instituto Bem Me Care.'}</p></section>
  ${passos(3)}
  <div class="card don-card">${blocoNum}<p class="small muted" style="margin-top:14px">Código da doação:</p><div class="code">${esc(codigo)}</div>
  <button class="btn btn-green btn-block" id="vrec3" style="margin-top:14px">Ver meu recibo</button><a class="btn btn-ghost btn-block" style="margin-top:8px" href="#/consulta">Consultar minha doação</a><a class="btn btn-ghost btn-block" style="margin-top:8px" href="#/">Voltar ao início</a></div>`);
  $('#vrec3').onclick = () => { try { sessionStorage.setItem('ibmc_rec', JSON.stringify({ codigo, email })); } catch (e) { /* ignora */ } location.hash = '#/recibo'; };
}
/* retorno do checkout do cartao: /?pago=BMC-XXXX vira #/doar/retorno/BMC-XXXX */
async function vRetorno(codigo) {
  pixel();
  codigo = String(codigo || '').toUpperCase();
  const g = lerDoacao(codigo);
  if (!g) {
    publicShell(`${doaHero('Doação ' + esc(codigo), 'Vamos <em>conferir</em> seu pagamento', '')}<div class="card don-card"><form id="f" novalidate><p class="small muted">Informe o e-mail usado na doação para acompanharmos o pagamento.</p><label class="f" for="e">E-mail</label><input id="e" type="email" inputmode="email" autocomplete="email"><p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" style="margin-top:14px">Conferir</button></form></div>`);
    $('#f').onsubmit = ev => { ev.preventDefault(); run($('#f button'), async () => { const email = $('#e').value.trim().toLowerCase(); await api('POST', '/api/public/doacao/status', { codigo, email }); guardaDoacao(codigo, email); vRetorno(codigo); }, $('#er')); };
    return;
  }
  const email = g.email;
  publicShell(`${doaHero('Doação ' + esc(codigo), 'Conferindo seu <em>pagamento</em>', '')}${passos(0)}<div class="card don-card center" id="pgw"><div class="spin" aria-hidden="true"></div><h3 style="margin-top:14px" id="rt">Aguardando a confirmação do Mercado Pago…</h3><p class="small muted" id="rs" style="margin-top:8px">Isso costuma levar poucos segundos. Esta tela atualiza sozinha.</p><div id="ra"></div></div>`);
  acompanhar(codigo, email, { primeira: 1500, intervalo: 3500, limite: 15, vivo: () => !!$('#pgw'), aoConfirmar: () => vConfirmada(codigo, email), aoPagamento: pg => {
    if (!$('#rt')) return;
    if (pg === 'rejected' || pg === 'cancelled') { $('#rt').textContent = 'O pagamento não foi aprovado'; $('#rs').textContent = 'O cartão foi recusado ou o pagamento foi cancelado. Nenhum valor foi cobrado. Você pode tentar de novo com outro cartão ou pagar por Pix.'; $('#ra').innerHTML = '<a class="btn btn-green btn-block" style="margin-top:14px" href="#/doar">Tentar novamente</a>'; }
    else if (pg === 'in_process' || pg === 'pending') { $('#rt').textContent = 'Pagamento em análise'; $('#rs').textContent = 'O Mercado Pago está analisando o pagamento. Assim que for aprovado, esta tela mostra seu número e seu recibo. Você também pode voltar depois em “Consultar minha doação”.'; }
  } });
}
function vSetup() {
  publicShell(`<div class="card" style="margin-top:8px"><h2>Instalação</h2><p class="small muted">Cria o administrador do Instituto. Use o código de instalação configurado na Vercel (SETUP_TOKEN).</p><form id="f" novalidate><label class="f" for="t">Código de instalação</label><input id="t" type="password" autocomplete="off"><label class="f" for="n">Seu nome</label><input id="n"><label class="f" for="e">E-mail do administrador</label><input id="e" type="email" inputmode="email"><label class="f" for="s">Senha (mínimo 10 caracteres)</label><input id="s" type="password" autocomplete="new-password"><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:14px">Criar administrador</button></form></div>`, true);
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#f button'), async () => { await api('POST', '/api/setup', { token: $('#t').value, nome: $('#n').value, email: $('#e').value, senha: $('#s').value }); cfg.setup_necessario = false; toast('Administrador criado. Entre com seu e-mail.'); go('#/entrar'); }, $('#er')); };
}

/* ---------- painel do Amigo ---------- */
function senhaSheet(forcada) {
  const d = sheet(forcada ? 'Troque sua senha' : 'Alterar senha', `<form id="fs" novalidate><label class="f" for="a">Senha atual</label><input id="a" type="password" autocomplete="current-password"><label class="f" for="b">Nova senha (mínimo 10 caracteres)</label><input id="b" type="password" autocomplete="new-password"><p class="err" id="ers" role="alert"></p></form>`, '<button class="btn btn-dark" id="ok">Salvar</button>');
  $('#ok', d).onclick = () => run($('#ok', d), async () => { await api('POST', '/api/auth/senha', { atual: $('#a').value, nova: $('#b').value }); if (me) me.must_change = false; closeSheet(); toast('Senha alterada'); route(); }, $('#ers', d));
  if (forcada) d.addEventListener('cancel', e => e.preventDefault());
}
async function vInicio() {
  amigoShell('inicio', '<div class="sk"></div>');
  const d = await api('GET', '/api/amigo/dashboard'), link = d.codigo ? `${origin()}/a/${d.codigo}` : '';
  const f = d.funil, max = Math.max(1, ...Object.values(f));
  const msg = `Olá! Sou Amigo Mobilizador do Instituto Bem Me Care. Você pode ajudar pelo meu link oficial. O pagamento vai direto ao Instituto: ${link}`;
  const pr = d.nivel.proximo ? Math.max(0, Math.min(100, Math.round(d.doacoes_confirmadas / (d.doacoes_confirmadas + d.nivel.proximo.faltam) * 100))) : 100;
  amigoShell('inicio', `<div class="adm-hello"><div><h2>Olá, ${esc(first(me.nome))}!</h2><p>Amigo Mobilizador Bem Me Care</p></div></div>
  ${d.status !== 'ativo' ? '<div class="warn" style="padding:12px 14px;margin-bottom:12px">Seu cadastro está em análise. Quando for aprovado, seu link oficial aparece aqui.</div>' : ''}
  ${link ? `<div class="link-card"><b>Seu link oficial</b><div class="url" id="lk">${esc(link)}</div><div class="btns"><button class="btn btn-sm" id="cl">Copiar link</button><a class="btn btn-green btn-sm" id="sw" href="${waLink('', msg).replace('wa.me/55', 'wa.me/')}">Enviar no WhatsApp</a></div><p class="small" style="margin-top:10px;opacity:.85">Código: ${esc(d.codigo)}. Os pagamentos vão sempre direto ao Instituto.</p></div>` : ''}
  <div class="kpis"><div class="kpi"><b>${d.doacoes_confirmadas}</b><span>Doações confirmadas</span></div><div class="kpi"><b>${d.aguardando}</b><span>Aguardando confirmação</span></div><div class="kpi"><b>${brl(d.comissao.a_pagar)}</b><span>Comissão a receber</span></div><div class="kpi"><b>${d.contatos_para_hoje}</b><span>Contatos para hoje</span></div></div>
  <div class="adm-duo"><div class="card"><div class="row between"><h3>${esc(d.nivel.nome)}</h3><span class="pill gold">Nível</span></div><div class="prog"><i style="width:${pr}%"></i></div><p class="small muted" style="margin-top:8px">${d.nivel.proximo ? `Faltam ${d.nivel.proximo.faltam} doação(ões) confirmada(s) para ${esc(d.nivel.proximo.nome)}.` : 'Você está no nível máximo. Obrigado por mobilizar!'}</p></div>
  <div class="card"><h3>Funil de contatos</h3><div class="bars" style="margin-top:8px">${Object.keys(ESTAGIOS).map(k => `<div class="b"><span>${ESTAGIOS[k]}</span><i><u style="width:${f[k] / max * 100}%"></u></i><b>${f[k]}</b></div>`).join('')}</div><a class="btn btn-ghost btn-sm" style="margin-top:10px" href="#/painel/contatos">Ver contatos</a></div></div>
  <p class="small muted" style="margin-top:12px">Esta semana: ${d.confirmadas_semana} doação(ões) confirmada(s). <a href="#/ranking">Ver ranking</a></p>`);
  if (link) { $('#cl').onclick = () => copy(link, 'Link copiado'); $('#sw').onclick = e => { if (navigator.share) { e.preventDefault(); navigator.share({ title: 'Instituto Bem Me Care', text: msg, url: link }).catch(() => {}); } else { $('#sw').href = 'https://wa.me/?text=' + encodeURIComponent(msg); } }; }
}
let leadFiltro = '', leadBusca = '';
async function vContatos() {
  amigoShell('contatos', '<div class="sk"></div>');
  const q = new URLSearchParams(); if (leadFiltro) q.set('estagio', leadFiltro); if (leadBusca) q.set('q', leadBusca);
  const { leads } = await api('GET', '/api/amigo/leads?' + q.toString());
  amigoShell('contatos', `<div class="adm-hello"><div><h2>Contatos</h2><p>Registre só quem pediu contato ou quem você conhece pessoalmente.</p></div><button class="btn btn-dark btn-sm" id="novo">+ Novo contato</button></div><input id="bq" type="search" placeholder="Buscar por nome" value="${esc(leadBusca)}" style="margin:0 0 10px"><div class="chips"><button class="chip ${!leadFiltro ? 'on' : ''}" data-e="">Todos</button>${Object.keys(ESTAGIOS).map(k => `<button class="chip ${leadFiltro === k ? 'on' : ''}" data-e="${k}">${ESTAGIOS[k]}</button>`).join('')}</div>
  <div class="adm-list" style="margin-top:10px">${leads.length ? leads.map(l => `<div class="item" data-id="${l.id}" style="cursor:pointer"><span class="adm-av" aria-hidden="true">${esc(amIni(l.nome))}</span><div class="im"><b>${esc(l.nome)}</b><div class="small muted">${l.whatsapp ? esc(phone(l.whatsapp)) : 'sem WhatsApp'}${l.proximo_contato ? ' · retorno ' + dt(l.proximo_contato + 'T12:00:00') : ''}</div>${l.proxima_acao ? `<div class="small">${esc(l.proxima_acao)}</div>` : ''}</div><span class="pill ${l.estagio === 'doou' ? 'green' : l.estagio === 'perdido' ? 'red' : ''}">${ESTAGIOS[l.estagio]}</span></div>`).join('') : '<div class="adm-vazio">Nenhum contato ainda. Toque em "+ Novo contato" para adicionar.</div>'}</div>`);
  $$('.chip').forEach(c => c.onclick = () => { leadFiltro = c.dataset.e; vContatos(); });
  let tm; $('#bq').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { leadBusca = e.target.value; vContatos().then(() => { const i = $('#bq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 350); };
  $$('.item[data-id]').forEach(i => i.onclick = () => leadSheet(i.dataset.id));
  $('#novo').onclick = novoLead;
}
function novoLead() {
  const d = sheet('Novo contato', `<form id="fl" novalidate><label class="f" for="n">Nome</label><input id="n"><label class="f" for="w">WhatsApp com DDD</label><input id="w" type="tel" inputmode="tel"><label class="f" for="c">Cidade</label><input id="c"><label class="f" for="o">Como chegou até você?</label><select id="o"><option value="">Escolha</option><option value="solicitou_contato">A pessoa pediu para ser contatada</option><option value="relacao_pessoal">Eu a conheço pessoalmente</option></select><label class="f" for="pc">Próximo contato</label><input id="pc" type="date"><p class="err" id="er" role="alert"></p></form>`, '<button class="btn btn-green" id="sv">Salvar contato</button>');
  $('#sv', d).onclick = () => run($('#sv', d), async () => { await api('POST', '/api/amigo/leads', { nome: $('#n').value, whatsapp: $('#w').value, cidade: $('#c').value, base_legal: $('#o').value, proximo_contato: $('#pc').value }); closeSheet(); toast('Contato salvo'); route(); }, $('#er', d));
}
async function leadSheet(id) {
  const { lead: l, interacoes } = await api('GET', '/api/amigo/leads/' + id);
  const link = `${origin()}/a/${me.codigo}`, msg = `Olá, ${first(l.nome)}! Aqui é ${first(me.nome)}, Amigo Mobilizador do Instituto Bem Me Care. Você pode ajudar pelo meu link oficial. O pagamento vai direto ao Instituto: ${link}`;
  const d = sheet(l.nome, `<form id="fl" novalidate><label class="f" for="es">Estágio</label><select id="es">${Object.keys(ESTAGIOS).map(k => `<option value="${k}" ${k === l.estagio ? 'selected' : ''}>${ESTAGIOS[k]}</option>`).join('')}</select>
  <label class="f" for="w">WhatsApp</label><input id="w" type="tel" value="${esc(l.whatsapp || '')}"><label class="f" for="pa">Próxima ação</label><input id="pa" value="${esc(l.proxima_acao || '')}" maxlength="160"><label class="f" for="pc">Próximo contato</label><input id="pc" type="date" value="${esc(l.proximo_contato || '')}"><label class="f" for="nt">Notas</label><textarea id="nt">${esc(l.notas || '')}</textarea><p class="err" id="er" role="alert"></p></form>
  ${l.whatsapp ? `<a class="btn btn-green btn-block" style="margin-top:12px" target="_blank" rel="noopener" href="${waLink(l.whatsapp, msg)}" id="wa">Chamar no WhatsApp com meu link</a>` : ''}
  <h3 style="margin:20px 0 6px">Registros</h3><div class="row"><select id="tp" style="max-width:130px"><option value="nota">Nota</option><option value="whatsapp">WhatsApp</option><option value="ligacao">Ligação</option><option value="visita">Visita</option></select><input id="tx" placeholder="O que aconteceu?" maxlength="1000"><button class="btn btn-blue btn-sm" id="ai" type="button">Add</button></div>
  <div style="margin-top:8px">${interacoes.map(i => `<div class="item"><div><span class="pill">${esc(i.tipo)}</span> ${esc(i.texto)}</div><span class="small muted">${dtt(i.created_at)}</span></div>`).join('') || '<p class="small muted">Sem registros.</p>'}</div>
  <button class="btn btn-danger btn-sm" id="del" style="margin-top:16px">Excluir contato</button>`, '<button class="btn btn-dark" id="sv">Salvar</button>');
  $('#sv', d).onclick = () => run($('#sv', d), async () => { await api('PATCH', '/api/amigo/leads/' + id, { estagio: $('#es').value, whatsapp: $('#w').value, proxima_acao: $('#pa').value, proximo_contato: $('#pc').value, notas: $('#nt').value }); closeSheet(); toast('Salvo'); route(); }, $('#er', d));
  $('#ai', d).onclick = () => run($('#ai', d), async () => { if (!$('#tx').value.trim()) return; await api('POST', `/api/amigo/leads/${id}/interacoes`, { tipo: $('#tp').value, texto: $('#tx').value }); leadSheet(id); });
  const wa = $('#wa', d); if (wa) wa.onclick = () => api('POST', `/api/amigo/leads/${id}/interacoes`, { tipo: 'whatsapp', texto: 'Mensagem com link enviada' }).catch(() => {});
  $('#del', d).onclick = () => { if (confirm('Excluir este contato e seus registros?')) run(null, async () => { await api('DELETE', '/api/amigo/leads/' + id); closeSheet(); toast('Contato excluído'); route(); }); };
}
async function vAgenda() {
  amigoShell('agenda', '<div class="sk"></div>');
  const { leads } = await api('GET', '/api/amigo/leads');
  const hoje = new Date().toISOString().slice(0, 10), em7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const ab = leads.filter(l => l.proximo_contato && !['doou', 'perdido'].includes(l.estagio)).sort((a, b) => a.proximo_contato.localeCompare(b.proximo_contato));
  const grp = [['Atrasados', ab.filter(l => l.proximo_contato < hoje)], ['Hoje', ab.filter(l => l.proximo_contato === hoje)], ['Próximos 7 dias', ab.filter(l => l.proximo_contato > hoje && l.proximo_contato <= em7)], ['Depois', ab.filter(l => l.proximo_contato > em7)]];
  amigoShell('agenda', `<div class="adm-hello"><div><h2>Agenda</h2><p>Contatos com retorno marcado.</p></div></div>${grp.map(([t, ls]) => ls.length ? `<div class="adm-h"><h3>${t}</h3><span class="pill ${t === 'Atrasados' ? 'red' : t === 'Hoje' ? 'gold' : ''}">${ls.length}</span></div><div class="adm-list">${ls.map(l => `<div class="item" data-id="${l.id}" style="cursor:pointer"><span class="adm-av" aria-hidden="true">${esc(amIni(l.nome))}</span><div class="im"><b>${esc(l.nome)}</b><div class="small muted">${esc(l.proxima_acao || 'Retornar contato')}</div></div><span class="small muted">${dt(l.proximo_contato + 'T12:00:00')}</span></div>`).join('')}</div>` : '').join('') || '<div class="adm-vazio card">Nada agendado. Defina “próximo contato” nos seus contatos.</div>'}`);
  $$('.item[data-id]').forEach(i => i.onclick = () => leadSheet(i.dataset.id));
}
async function vDoacoesAmigo() {
  amigoShell('doacoes', '<div class="sk"></div>');
  const [{ doacoes }, { comissoes }] = await Promise.all([api('GET', '/api/amigo/doacoes'), api('GET', '/api/amigo/comissoes')]);
  const tot = s => comissoes.filter(c => c.status === s).reduce((a, c) => a + c.valor_cent, 0);
  amigoShell('doacoes', `<div class="adm-hello"><div><h2>Doações do meu link</h2><p>Nome do doador aparece abreviado.</p></div><a class="btn btn-ghost btn-sm" href="#/painel/bens">Bens doados pelo meu link</a></div><div class="kpis"><div class="kpi"><b>${brl(tot('a_pagar'))}</b><span>Comissão a receber</span></div><div class="kpi"><b>${brl(tot('paga'))}</b><span>Comissão paga</span></div></div><p class="small muted">Comissões dependem de regras definidas pelo Instituto e de validação jurídica.</p>
  <div class="adm-list" style="margin-top:12px">${doacoes.length ? doacoes.map(x => { const s = STATUS_DOA[x.status] || [x.status, '']; return `<div class="item"><div class="im"><b>${esc(x.doador)}</b><div class="small muted">${esc(x.codigo)} · ${dt(x.criada_em)}</div></div><div class="right"><b>${brl(x.valor_cent)}</b><div><span class="pill ${s[1]}">${s[0]}</span></div></div></div>`; }).join('') : '<div class="adm-vazio">Ainda não há doações pelo seu link.</div>'}</div>`);
}
async function vMais() {
  amigoShell('mais', `<div class="adm-hello"><div><h2>Meu perfil</h2></div></div>
  <div class="card adm-perfil"><span class="adm-av" aria-hidden="true">${esc(amIni(me.nome))}</span><div style="min-width:0"><b>${esc(me.nome)}</b><div class="small muted">${esc(me.email)}</div><p style="margin-top:8px"><span class="pill ${me.status === 'ativo' ? 'green' : 'gold'}">${me.status === 'ativo' ? 'Aprovado' : 'Em análise'}</span> ${me.codigo ? `<span class="pill">Código ${esc(me.codigo)}</span>` : ''}</p></div></div>
  <div class="adm-list" style="margin-top:12px"><button class="adm-mi" id="ps" type="button">Alterar senha ${ic('arrow')}</button><a class="adm-mi" href="#/painel/empresas">Indicar empresas ${ic('arrow')}</a><a class="adm-mi" href="#/ranking">Ver ranking ${ic('arrow')}</a></div>
  <div class="notice" style="margin-top:12px;padding:14px"><b>Conduta do Amigo Mobilizador</b><p class="small" style="margin-top:6px">Apresente o Instituto com respeito, nunca peça depósito em conta pessoal, senhas ou códigos, e envie sempre o link oficial. Contate apenas quem pediu ou quem você conhece.</p></div><div id="inst" style="margin-top:12px"></div><button class="btn btn-danger btn-block" id="out" style="margin-top:12px">Sair</button>`);
  $('#ps').onclick = () => senhaSheet(false); $('#out').onclick = logout;
  let ev = window.__pwa; if (ev) $('#inst').innerHTML = '<button class="btn btn-green btn-block" id="ip">Instalar o app no celular</button>', $('#ip').onclick = () => ev.prompt();
}

/* ---------- admin ---------- */
const lbl = { pendente: ['Pendente', 'gold'], ativo: ['Ativo', 'green'], suspenso: ['Suspenso', 'red'] };
/* ---------- Hoje: jornada em ordem cronologica ---------- */
const ICO = { ok: '✓', pendente: '•' };
function passoHtml(p, fase) {
  const feito = p.status === 'ok';
  const rodape = fase === 3 ? '' : `<div class="small muted" style="margin-top:4px">${p.onde ? 'Onde: ' + esc(p.onde) : ''}</div>`;
  const acao = p.testar ? `<button class="btn btn-ghost btn-sm" data-jt="${p.testar}">Testar agora</button>` : '';
  const man = p.manual ? `<button class="btn btn-ghost btn-sm" data-jm="${p.id}" data-f="${feito ? '0' : '1'}">${feito ? 'Desmarcar' : 'Marcar como feito'}</button>` : '';
  const ir = p.link ? `<a class="btn btn-ghost btn-sm" href="${esc(p.link)}">${feito ? 'Abrir mesmo assim' : 'Abrir'}</a>` : '';
  const q = p.opcional && !feito ? '<span class="pill">opcional</span>' : fase === 3 ? (p.id === 'rotina' ? '<span class="pill green">automático</span>' : `<span class="pill ${p.qtd ? 'gold' : 'green'}">${p.qtd ? p.qtd + ' a fazer' : 'em dia'}</span>`) : `<span class="pill ${feito ? 'green' : 'gold'}">${feito ? 'feito' : 'falta'}</span>`;
  return `<div class="passo ${feito ? 'ok' : ''}"><div class="pn">${fase === 3 ? esc(p.hora) : ICO[p.status] || '•'}</div><div class="pc"><div class="row between" style="gap:8px;align-items:flex-start"><b>${esc(p.titulo)}</b>${q}</div><div class="small muted" style="margin-top:2px">${esc(p.detalhe || '')}</div>${p.ultimo ? `<div class="small" style="margin-top:2px">${esc(p.ultimo)}</div>` : ''}${rodape}<div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">${ir}${acao}${man}</div></div></div>`;
}
function jornadaHtml(j) {
  const pr = j.prontidao, nx = j.proximo, f3 = j.fases.find(f => f.n === 3);
  return `<details class="adm-setup" ${pr.percentual === 100 ? '' : 'open'}><summary><span>Configuração do sistema</span><span class="pill ${pr.percentual === 100 ? 'green' : 'gold'}">${pr.feitos} de ${pr.total}</span></summary><div class="adm-setup-b">
  <p class="small muted" style="margin-bottom:10px">Tudo na ordem em que acontece. Faça de cima para baixo. O sistema marca sozinho o que consegue conferir.</p>
  <div class="card"><div class="row between"><b>Sistema pronto</b><span class="pill ${pr.percentual === 100 ? 'green' : 'gold'}">${pr.feitos} de ${pr.total}</span></div><div class="prog"><i style="width:${pr.percentual}%"></i></div>
  ${nx ? `<p class="small" style="margin-top:8px"><b>Próximo passo (fase ${nx.fase}):</b> ${esc(nx.titulo)}${nx.onde ? '<br><span class="muted">Onde: ' + esc(nx.onde) + '</span>' : ''}</p>${nx.link ? `<a class="btn btn-dark btn-sm" href="${esc(nx.link)}" style="margin-top:6px">Abrir</a>` : ''}` : '<p class="small" style="margin-top:8px">Tudo pronto. Só falta a rotina do dia.</p>'}
  <p class="small muted" style="margin-top:8px">Última rotina automática: ${j.rotina.ultima ? dt(j.rotina.ultima) : 'ainda não rodou (a primeira roda às 08:30)'}</p></div>
  ${j.fases.map(f => { const aberto = f.n === 3 || f.passos.some(p => p.status !== 'ok'); const pend = f.passos.filter(p => p.status !== 'ok').length; return `<details class="fase" ${aberto ? 'open' : ''}><summary><span class="fn">${f.n}</span><span><b>${esc(f.titulo)}</b><br><small class="muted">${esc(f.quando)}${f.n === 3 ? '' : ' · ' + (pend ? pend + ' pendente' + (pend > 1 ? 's' : '') : 'completa')}</small></span></summary>${f.passos.map(p => passoHtml(p, f.n)).join('')}</details>`; }).join('')}</div></details>`;
}
function ligaJornada(recarrega) {
  $$('[data-jt]').forEach(b => b.onclick = () => run(b, async () => { b.textContent = 'Testando…'; const r = await api('POST', '/api/admin/jornada/testar', { alvo: b.dataset.jt }); toast(r.ok ? 'Conexão confirmada' : (r.msg || 'Falhou')); const y = window.scrollY; await recarrega(); window.scrollTo(0, y); }));
  $$('[data-jm]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', '/api/admin/jornada/marcar', { id: b.dataset.jm, feito: b.dataset.f === '1' }); const y = window.scrollY; await recarrega(); window.scrollTo(0, y); }));
  const lb = $('#lote'); if (lb) lb.onclick = () => run(lb, async () => {
    const { itens } = await api('GET', '/api/admin/lote');
    if (!itens.length) { toast('Nada seguro para aprovar agora. O que tem dado pessoal, crítica ou prioridade alta fica para você ler.'); return; }
    const d = sheet('Aprovar em lote', `<p class="small muted">Leia e desmarque o que não quiser. Só entram itens sem dado pessoal, sem crítica e sem prioridade alta. Ao confirmar, as respostas das redes marcadas são enviadas agora. <b>Mensagens para empresas só ficam aprovadas</b>: a equipe envia uma a uma em Enviar WhatsApp.</p>${itens.map((x, i) => `<label class="chk lote-i"><input type="checkbox" data-li="${i}" checked><span><b>${esc(x.titulo)}</b> <span class="pill">${esc(x.canal)}</span>${x.original ? `<span class="small muted" style="display:block">Disseram: ${esc(x.original)}</span>` : ''}<span class="small" style="display:block;margin-top:2px">${esc(x.texto)}</span></span></label>`).join('')}<p class="err" id="er" role="alert"></p>`, '<button class="btn btn-dark btn-block" id="lgo">Enviar os marcados</button>');
    $('#lgo').onclick = () => run($('#lgo'), async () => {
      const sel = $$('[data-li]', d).filter(c => c.checked).map(c => ({ tipo: itens[Number(c.dataset.li)].tipo, id: itens[Number(c.dataset.li)].id }));
      if (!sel.length) { $('#er').textContent = 'Marque ao menos um item.'; return; }
      const r = await api('POST', '/api/admin/lote/aprovar', { itens: sel }); const ok = r.resultado.filter(x => x.ok).length, no = r.resultado.filter(x => !x.ok);
      const nEmp = r.resultado.filter(x => x.ok && x.tipo === 'empresa').length, nRede = r.resultado.filter(x => x.ok && x.tipo !== 'empresa').length;
      closeSheet(); toast([nEmp ? `${nEmp} mensagem(ns) a empresas aprovada(s): envie em "Enviar WhatsApp"` : '', nRede ? `${nRede} resposta(s) das redes enviada(s)` : ''].filter(Boolean).join('. ') + (no.length ? `. ${no.length} não saiu: ${no[0].erro}` : '')); recarrega();
    }, $('#er'));
  });
}
async function vAdmResumo() {
  adminShell('resumo', '<div class="sk"></div>');
  const [d, jr, ro] = await Promise.all([api('GET', '/api/admin/dashboard'), api('GET', '/api/admin/jornada'), api('GET', '/api/admin/rotina').catch(() => null)]), dn = d.doacoes, g = k => dn[k] || { qtd: 0, valor_cent: 0 };
  const c = d.campanha, p = (ro && ro.pendencias) || {};
  const tarefas = [[p.interacoes_pendentes, 'Interagir nas redes', 'Curtir e comentar, uma a uma', '#/admin/interagir'], [p.envios_whatsapp, 'WhatsApps para enviar', 'Aprovados, prontos para um toque', '#/admin/envio'], [p.mensagens_empresas_para_aprovar, 'Mensagens para aprovar', 'Rascunhos para empresas', '#/admin/fila'], [p.empresas_para_retomar, 'Retomar contato', 'Empresas que pediram para falar depois', '#/admin/fila'], [(p.redes_para_aprovar || 0) + (p.redes_precisam_de_pessoa || 0), 'Redes para responder', 'Comentários e mensagens', '#/admin/redes'], [p.empresas_precisam_de_pessoa, 'Empresas pedem atendimento', 'Precisam de uma pessoa', '#/admin/agente'], [d.amigos && d.amigos.pendente, 'Amigos para aprovar', 'Cadastros aguardando', '#/admin/amigos'], [d.mensagens_novas, 'Mensagens novas', 'Do atendimento do site', '#/admin/mensagens'], [d.bens_novos, 'Ofertas de bens', 'Aguardando análise', '#/admin/bens']].filter(x => x[0]);
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  adminShell('resumo', `<div class="adm-hello"><div><h2>Hoje</h2><p>${esc(hoje.charAt(0).toUpperCase() + hoje.slice(1))}</p></div><button class="btn btn-green" id="lote">Aprovar em lote o que é seguro</button></div>
  <div class="adm-h" style="margin-top:0"><h3>Precisa de você agora</h3></div>
  ${tarefas.length ? `<div class="adm-todo">${tarefas.map(x => `<a href="${x[3]}"><b class="n">${x[0]}</b><span><strong>${esc(x[1])}</strong><small>${esc(x[2])}</small></span>${ic('arrow')}</a>`).join('')}</div>` : '<div class="adm-ok">Tudo em dia. Nada espera por você agora.</div>'}
  <div class="adm-h"><h3>Números do Instituto</h3></div><div class="kpis"><div class="kpi"><b>${brl(g('confirmada').valor_cent)}</b><span>Arrecadado (${g('confirmada').qtd} doações)</span></div><div class="kpi"><b>${g('aguardando').qtd}</b><span>Aguardando confirmação (${brl(g('aguardando').valor_cent)})</span></div><div class="kpi"><b>${d.amigos.ativo}</b><span>Amigos ativos</span></div><div class="kpi"><b>${brl(d.comissoes.a_pagar || 0)}</b><span>Comissões a pagar</span></div></div>
  <div class="card" style="margin-top:12px"><b>Esta semana</b><p class="small muted">${d.semana.qtd} doações confirmadas · ${brl(d.semana.valor_cent)}</p></div>
  <div class="card"><b>Gratidão Bem Me Care</b>${c ? `<p style="margin-top:6px"><span class="pill ${c.status === 'autorizada' ? 'green' : 'gold'}">${esc(c.status)}</span> ${esc(c.nome)}</p><p class="small muted" style="margin-top:6px">${c.emitidos} de ${c.total} números emitidos · ${c.pendentes_emissao} aguardando emissão</p>${c.pode_emitir.ok ? '' : `<p class="small" style="margin-top:6px;color:var(--red)">Emissão bloqueada: ${esc(c.pode_emitir.motivo)}</p>`}` : '<p class="small muted" style="margin-top:6px">Nenhuma campanha criada.</p>'}<a class="btn btn-ghost btn-sm" style="margin-top:10px" href="#/admin/gratidao">Abrir campanha</a></div>${jornadaHtml(jr)}`);
  ligaJornada(vAdmResumo);
}
let amFiltro = 'pendente';
async function vAdmAmigos() {
  adminShell('amigos', '<div class="sk"></div>');
  const { amigos } = await api('GET', '/api/admin/amigos?status=' + amFiltro);
  adminShell('amigos', `<h2>Amigos Mobilizadores</h2><div class="chips" style="margin-top:10px">${['pendente', 'ativo', 'suspenso'].map(s => `<button class="chip ${amFiltro === s ? 'on' : ''}" data-s="${s}">${lbl[s][0]}s</button>`).join('')}</div>
  ${amigos.map(a => `<div class="card"><div class="row between"><b>${esc(a.nome)}</b><span class="pill ${lbl[a.status][1]}">${lbl[a.status][0]}</span></div><div class="small muted">${esc(a.email)} · ${esc(phone(a.whatsapp))}${a.cidade ? ' · ' + esc(a.cidade) : ''}</div>${a.experiencia ? `<p class="small" style="margin-top:6px">${esc(a.experiencia)}</p>` : ''}<p class="small muted" style="margin-top:6px">${esc(a.nivel)} · ${a.confirmadas} doações confirmadas (${brl(a.valor)}) · ${a.contatos} contatos${a.codigo ? ' · código ' + esc(a.codigo) : ''}</p><div class="row" style="margin-top:10px">${a.status !== 'ativo' ? `<button class="btn btn-green btn-sm" data-a="aprovar" data-id="${a.id}">${a.status === 'pendente' ? 'Aprovar' : 'Reativar'}</button>` : ''}${a.status !== 'suspenso' ? `<button class="btn btn-danger btn-sm" data-a="suspender" data-id="${a.id}">Suspender</button>` : ''}</div></div>`).join('') || '<div class="card" style="margin-top:12px"><p class="muted">Nenhum cadastro nesta lista.</p></div>'}`);
  $$('.chip').forEach(c => c.onclick = () => { amFiltro = c.dataset.s; vAdmAmigos(); });
  $$('[data-a]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', `/api/admin/amigos/${b.dataset.id}/${b.dataset.a === 'aprovar' ? (amFiltro === 'suspenso' ? 'reativar' : 'aprovar') : 'suspender'}`, {}); toast('Atualizado'); vAdmAmigos(); }));
}
let doFiltro = 'aguardando', doBusca = '';
let rdFiltro = 'analisada';
const CAT_RD = { duvida: 'Dúvida', interesse_doacao: 'Quer doar', empresa: 'Empresa', voluntario: 'Voluntário', critica_suporte: 'Crítica ou suporte', elogio: 'Elogio', spam: 'Spam', outro: 'Outro', pedido_ajuda: 'Pede ajuda', doacao_bens: 'Doação de bens', imprensa: 'Imprensa' };
const ST_RD = { novo: 'Novo', analisada: 'Aguardando', aprovada: 'Aprovada, na fila', enviada: 'Enviada', descartada: 'Descartada', ignorada: 'Ignorada', falhou: 'Falhou', respondida_manual: 'Respondida no app' };
/* ---- Automação: última rotina, pendências que dependem de pessoas e botão para rodar agora ---- */
function cartaoRotina(ro) {
  const u = ro.ultima, p = ro.pendencias, quando = u.quando ? new Date(u.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
  const r = u.resultado || {}, e = r.empresas || {}, rd = r.redes || {};
  const item = (n, t, go) => n ? `<li><b>${n}</b> ${t}${go ? ` — <a href="#" data-go="${go}"><b>abrir</b></a>` : ''}</li>` : '';
  const lista = [item(p.envios_whatsapp, 'mensagens de WhatsApp aprovadas para enviar', 'envio'), item(p.mensagens_empresas_para_aprovar, 'mensagens para empresas aguardando a sua aprovação', 'rascunho'), item(p.empresas_precisam_de_pessoa, 'empresas que pedem atendimento humano', 'humano'), item(p.interacoes_pendentes, 'interações pendentes nas redes das empresas (antes do WhatsApp)', 'interagir'), item(p.empresas_sem_telefone, 'empresas sem telefone para o WhatsApp'), item(p.redes_para_aprovar, 'respostas das redes aguardando aprovação', 'redes'), item(p.redes_precisam_de_pessoa, 'conversas das redes que exigem a equipe', 'redes'), item(p.dm_janela_fechando, 'mensagens diretas a menos de 6 h de fechar a janela de 24 h da Meta (depois só pelo aplicativo)', 'redes'), item(p.mensagens_empresas_aprovadas_na_fila + p.redes_aprovadas_na_fila, 'respostas já aprovadas esperando horário ou limite (' + p.mensagens_empresas_aprovadas_na_fila + ' de empresas, ' + p.redes_aprovadas_na_fila + ' das redes)', p.mensagens_empresas_aprovadas_na_fila ? 'fila' : 'redes'), item(p.falhas_7d, 'falhas de envio nos últimos 7 dias')].join('');
  return `<div class="card" style="margin-top:12px"><div class="row between" style="flex-wrap:wrap;gap:6px"><b>Automação</b><span class="pill ${ro.agendador ? 'green' : 'gold'}">Agendador ${ro.agendador ? 'ligado' : 'não configurado'}</span></div>
  <p class="small muted" style="margin-top:6px">A rotina é contínua: avança as campanhas de varredura iniciadas, cadastra o que acharam, lê os sites, monta os rascunhos de WhatsApp (site e Instagram primeiro) e reanalisa mensagens, sem esperar ninguém. Uma trava evita duas execuções ao mesmo tempo. No <b>modo API</b>, aprovar uma mensagem já a envia; no modo assistido, a equipe aprova e depois envia em <a href="#/admin/envio"><b>Enviar WhatsApp</b></a>. A rotina não aprova nada e passa pelas mesmas travas.</p>
  <a class="btn btn-dark btn-sm" href="#/admin/fila" style="margin-top:8px">Abrir a fila do dia</a> <a class="btn btn-ghost btn-sm" href="#/admin/funil" style="margin-top:8px">Ver o funil</a> <a class="btn btn-ghost btn-sm" href="#/admin/varreduras" style="margin-top:8px">Campanhas</a>
  <p class="small" style="margin-top:6px">${quando ? `Última rotina: <b>${quando}</b> (${esc(r.origem || '')}) · cadastradas: <b>${e.cadastradas || 0}</b> · sites lidos: <b>${e.lidas || 0}</b> · rascunhos: <b>${e.rascunhos || 0}</b> · enviadas: <b>${(e.enviadas || 0) + (rd.enviadas || 0)}</b> · erros: <b>${e.erros || 0}</b>${rd.barrada ? ' · ' + esc(rd.barrada) : ''}` : 'A rotina ainda não rodou.'}</p>
  ${e.sem_insta_instituto ? `<p class="small" style="margin-top:8px;color:var(--red)"><b>${e.sem_insta_instituto} empresa(s) prontas para o WhatsApp, mas falta o @ oficial do Instagram do Instituto.</b> Cadastre em <a href="#/admin/ajustes">Ajustes</a>.</p>` : ''}
  ${lista ? `<p class="small" style="margin-top:8px"><b>Depende de pessoas agora:</b></p><ul class="small" style="margin:4px 0 0 18px;line-height:1.6">${lista}</ul>` : '<p class="small" style="margin-top:8px">Nada pendente com a equipe.</p>'}
  <div class="row" style="margin-top:10px"><button class="btn btn-ghost btn-sm" id="rot_go">Rodar a rotina agora</button></div></div>`;
}
function ligaRotina(recarrega) {
  $$('[data-go]').forEach(a => a.onclick = ev => { ev.preventDefault(); const g = a.dataset.go; if (g === 'envio' || g === 'interagir') { location.hash = '#/admin/' + g; return; } if (g === 'redes') { if (location.hash === '#/admin/redes') recarrega(); else location.hash = '#/admin/redes'; return; } agFiltro = g; if (location.hash === '#/admin/agente') vAdmAgente(); else location.hash = '#/admin/agente'; window.scrollTo(0, 0); });
  const b = $('#rot_go'); if (!b) return;
  b.onclick = () => run(b, async () => { const r = await api('POST', '/api/admin/rotina/executar', {}); const e = r.empresas || {}, rd = r.redes || {}; toast(`Rotina concluída: ${e.lidas || 0} sites, ${e.rascunhos || 0} rascunhos, ${(e.enviadas || 0) + (rd.enviadas || 0)} envios`); recarrega(); });
}
function cartaoInteracoes(lista, recarrega) {
  const L = lista.interacoes || [], MAXI = 5;
  return `<p class="small muted">Empresas com Instagram ou Facebook passam por aqui antes do WhatsApp. O sistema escolhe a empresa e sugere o comentário; <b>a equipe curte e comenta no próprio aplicativo, uma a uma</b>, e marca como feita. Nada é publicado pelo sistema.</p>
  ${L.slice(0, MAXI).map(x => `<div class="adm-msg"><div class="row between" style="flex-wrap:wrap;gap:6px"><a href="#/admin/agente/${x.empresa_id}"><b>${esc(x.empresa)}</b></a><span class="pill">${x.tipo === 'curtir' ? 'Curtir' : 'Comentar'} · ${x.rede === 'instagram' ? 'Instagram' : 'Facebook'}</span></div>
    <p class="small" style="margin-top:6px">${x.post_url ? `<a href="${esc(x.post_url)}" target="_blank" rel="noopener"><b>Abrir a publicação ↗</b></a> · ` : ''}<a href="${esc(x.alvo_url)}" target="_blank" rel="noopener">Abrir perfil ↗</a>${x.cidade ? ' · ' + esc(x.cidade) : ''}</p>
    ${x.rede === 'instagram' ? `<label class="f" for="ip_${x.id}">Sobre o que é a publicação? (um detalhe real)</label><input id="ip_${x.id}" maxlength="120" value="${esc(x.publicacao || '')}" placeholder="ex.: a inauguração da nova unidade"><div class="adm-act" style="margin-top:8px"><button class="btn btn-ghost btn-sm" data-ib="${x.id}">Buscar publicação recente</button>${x.tipo === 'comentar' ? `<button class="btn btn-ghost btn-sm" data-im="${x.id}">Montar o comentário com este detalhe</button>` : ''}</div>` : ''}
    ${x.tipo === 'comentar' ? `<label class="f" for="it_${x.id}">Comentário (edite se quiser)</label><textarea id="it_${x.id}" rows="3" maxlength="400">${esc(x.texto || '')}</textarea>` : '<p class="small muted" style="margin-top:6px">Curta uma publicação recente que tenha a ver com o trabalho da empresa.</p>'}
    <div class="adm-act">${x.tipo === 'comentar' ? `<button class="btn btn-ghost btn-sm" data-ic="${x.id}">Copiar comentário</button>` : ''}<button class="btn btn-green btn-sm" data-if="${x.id}" data-t="${x.tipo}">Já fiz</button><button class="btn btn-ghost btn-sm" data-ip="${x.id}">Pular</button></div></div>`).join('') || '<p class="small muted" style="margin-top:8px">Nenhuma interação pendente.</p>'}
  ${L.length > MAXI ? `<p class="small" style="margin-top:12px">+ ${L.length - MAXI} depois destas. <a href="#/admin/fila"><b>Ver tudo na Fila do dia</b></a></p>` : ''}`;
}
function ligaInteracoes(recarrega) {
  $$('[data-ic]').forEach(b => b.onclick = () => copy($('#it_' + b.dataset.ic).value, 'Comentário copiado'));
  $$('[data-ib]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', `/api/admin/interacoes/${b.dataset.ib}/publicacao`, {}); toast('Publicação encontrada'); const y = window.scrollY; await recarrega(); window.scrollTo(0, y); }));
  $$('[data-im]').forEach(b => b.onclick = () => { const d = ($('#ip_' + b.dataset.im).value || '').trim(); if (d.length < 8) { toast('Escreva antes o detalhe da publicação (mínimo 8 letras).'); return; } $('#it_' + b.dataset.im).value = `Adoramos a publicação sobre ${d.replace(/[.!?\s]+$/, '')}! Parabéns pelo trabalho de vocês. Um abraço do Instituto Bem Me Care.`; });
  $$('[data-if]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', `/api/admin/interacoes/${b.dataset.if}/feita`, Object.assign(b.dataset.t === 'comentar' ? { texto: $('#it_' + b.dataset.if).value } : {}, $('#ip_' + b.dataset.if) ? { publicacao: $('#ip_' + b.dataset.if).value } : {})); toast('Interação registrada'); recarrega(); }));
  $$('[data-ip]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', `/api/admin/interacoes/${b.dataset.ip}/pular`, {}); recarrega(); }));
}
/* Conexao do Instagram em um clique: mostra so o que falta e o proximo passo */
function cartaoConexao(cn) {
  if (!cn) return '';
  const ok = cn.conectado || cn.legado, pend = cn.checks.filter(x => x.ok === false);
  const cab = `<div class="row between"><b>Conexão com o Instagram</b><span class="pill ${ok ? 'green' : 'gold'}">${cn.conectado ? 'Conectado' + (cn.usuario ? ' · @' + esc(cn.usuario) : '') : cn.legado ? 'Conectado (variáveis antigas)' : 'Não conectado'}</span></div>`, tag = ok ? 'details' : 'div';
  return `<${tag} class="card${ok ? ' pv-conn' : ''}" style="margin-top:12px" id="igc">${ok ? `<summary>${cab}<span class="small muted">${pend.length ? pend.length + ' item(ns) na lista de verificação. ' : ''}Toque para ver detalhes, testar ou reconectar.</span></summary>` : cab}
  ${cn.resultado ? `<p class="small" style="margin-top:6px">${esc(cn.resultado.msg)}</p>` : ''}
  <p class="small" style="margin-top:6px">${pend.length ? '<b>Próximo passo:</b> ' : ''}${esc(cn.proximo)}</p>
  <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">${cn.conectar_url ? `<a class="btn btn-green btn-sm" href="${esc(cn.conectar_url)}" id="igcon">${cn.conectado ? 'Reconectar' : 'Conectar Instagram'}</a>` : ''}${cn.conectar_fb_url ? `<a class="btn ${cn.conectar_url ? 'btn-ghost' : 'btn-green'} btn-sm" href="${esc(cn.conectar_fb_url)}" id="igconfb">${cn.conectado && cn.modo === 'facebook' ? 'Reconectar pelo Facebook' : 'Conectar pelo Facebook'}</a>` : ''}${ok ? '<button class="btn btn-ghost btn-sm" id="igt">Testar conexão</button>' : ''}${cn.conectado ? '<button class="btn btn-ghost btn-sm" id="igd">Desconectar</button>' : ''}</div>
  <details style="margin-top:10px"><summary class="small"><b>Lista de verificação</b>${pend.length ? ` · ${pend.length} pendente(s)` : ''}</summary><ul class="small" style="padding-left:0;list-style:none;line-height:1.6;margin-top:6px">${cn.checks.map(x => `<li>${x.ok === true ? '✅' : x.ok === false ? '⬜' : 'ℹ️'} <b>${esc(x.titulo)}</b><br><span class="muted">${esc(x.detalhe)}</span></li>`).join('')}</ul>
  <p class="small" style="margin-top:6px"><b>URL do webhook</b></p><div class="code" style="font-size:12px;word-break:break-all">${esc(cn.webhook)}</div><button class="btn btn-ghost btn-sm" id="igcu" style="margin-top:6px">Copiar URL</button>
  ${cn.verify_token ? `<p class="small" style="margin-top:8px"><b>Token de verificação</b></p><div class="code" style="font-size:12px;word-break:break-all">${esc(cn.verify_token)}</div><button class="btn btn-ghost btn-sm" id="igct" style="margin-top:6px">Copiar token</button>` : ''}</details></${tag}>`;
}
/* Pedidos de exclusao de dados vindos da Meta: a equipe trata conforme a orientacao do DPO e da baixa aqui */
function cartaoExclusoes(ex) {
  if (!ex || !ex.itens.length) return '';
  return `<div class="card" style="margin-top:12px"><div class="row between"><b>Pedidos de exclusão de dados (Meta)</b><span class="pill ${ex.pendentes ? 'gold' : 'green'}">${ex.pendentes ? ex.pendentes + ' pendente(s)' : 'Em dia'}</span></div>
  <p class="small muted" style="margin-top:6px">O sistema só registra o pedido. Quem decide e apaga é a equipe, seguindo a orientação do DPO. Depois de tratar, marque como atendido: a pessoa vê o status pelo código.</p>
  ${ex.itens.map(i => `<div class="row between" style="gap:8px;flex-wrap:wrap;margin-top:8px"><span class="small"><b>${esc(i.codigo)}</b> · ${dtt(i.em)} · ID Meta ${esc(i.meta_user || '—')} · ${i.status === 'atendida' ? 'atendido' : 'pendente'}</span>${i.status === 'atendida' ? '' : `<button class="btn btn-ghost btn-sm" data-exa="${esc(i.codigo)}">Marcar como atendido</button>`}</div>`).join('')}</div>`;
}
function ligaExclusoes(re) { $$('[data-exa]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', '/api/admin/exclusoes/' + b.dataset.exa + '/atendida', {}); toast('Pedido marcado como atendido'); re(); })); }
function ligaConexao(re) {
  const cu = $('#igcu'); if (cu) cu.onclick = () => copy(cu.previousElementSibling.textContent, 'URL copiada');
  const ct = $('#igct'); if (ct) ct.onclick = () => copy(ct.previousElementSibling.textContent, 'Token copiado');
  const t = $('#igt'); if (t) t.onclick = () => run(t, async () => { const r = await api('POST', '/api/admin/social/conexao/testar', {}); toast(r.msg); re(); });
  const d = $('#igd'); if (d) d.onclick = () => { if (confirm('Desconectar o Instagram? O atendimento nas redes para de receber e enviar até conectar de novo.')) run(d, async () => { await api('POST', '/api/admin/social/conexao/desconectar', {}); toast('Instagram desconectado'); re(); }); };
}
/* ---------- painel da tela Redes: o que fazer primeiro, indicadores com tendencia e funil ---------- */
const PN_NIVEL = { urgente: ['Urgente', 'pv-u', '!'], hoje: ['Hoje', 'pv-h', '→'], dica: ['Dica', 'pv-d', 'i'], ok: ['Em dia', 'pv-o', '✓'] };
const PN_FILTRO = { dm_janela: 'analisada', redes_pessoa: 'humano', falhas: 'falhou', redes_aprovar: 'analisada' };
const ddmm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
function pnSpark(serie, rotulo) {
  const W = 132, H = 36, P = 4, tot = serie.reduce((a, x) => a + x.n, 0), max = Math.max(1, ...serie.map(x => x.n)), dx = (W - 2 * P) / (serie.length - 1);
  const pts = serie.map((x, i) => [P + i * dx, H - P - (H - 2 * P) * x.n / max]), fim = pts[pts.length - 1];
  return `<svg class="pv-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(rotulo)}: ${tot} nos últimos 14 dias"><line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" class="pv-base"/>${tot ? `<polyline points="${pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}" class="pv-line"/><circle cx="${fim[0].toFixed(1)}" cy="${fim[1].toFixed(1)}" r="3.5" class="pv-dot"/>` : ''}${pts.map((q, i) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="6" fill="transparent"><title>${ddmm(serie[i].d)}: ${serie[i].n}</title></circle>`).join('')}</svg>`;
}
function pnKpi(rotulo, serie) {
  const a = serie.slice(0, 7).reduce((x, y) => x + y.n, 0), b = serie.slice(7).reduce((x, y) => x + y.n, 0), d = b - a;
  const dt = !a && !b ? 'Sem movimento nas 2 semanas' : d > 0 ? `▲ ${d} a mais que na semana anterior` : d < 0 ? `▼ ${-d} a menos que na semana anterior` : '▬ Igual à semana anterior';
  return `<div class="pv-kpi"><span class="pv-kl">${esc(rotulo)}</span><b class="pv-kv">${b}</b><span class="pv-kd">${dt}</span>${pnSpark(serie, rotulo)}</div>`;
}
const pnCor = (i, n) => { const a = [126, 160, 204], z = [46, 78, 117], t = n > 1 ? i / (n - 1) : 1; return 'rgb(' + a.map((v, k) => Math.round(v + (z[k] - v) * t)).join(',') + ')'; };
function pnFunil(f) {
  const E = [['Cadastradas', f.cadastradas], ['Com Instagram ou Facebook', f.com_rede], ['Site analisado', f.analisadas], ['Interação feita pela equipe', f.interagidas], ['Responderam', f.responderam], ['Autorizaram contato', f.autorizaram], ['Apoiadoras', f.apoiadoras]], base = Math.max(1, f.cadastradas);
  const pct = v => Math.round(1000 * v / base) / 10;
  const gar = f.cadastradas >= 20 && f.com_rede / f.cadastradas < 0.5 ? `<p class="pv-gar"><b>Maior gargalo:</b> só ${f.com_rede} de ${f.cadastradas} empresas (${pct(f.com_rede)}%) têm Instagram ou Facebook. Sem o perfil, a empresa não entra na fila de interação.</p>` : '';
  return `<div class="pv-sec"><b>Funil das empresas</b><span class="small muted">em % das cadastradas</span></div>
  <div class="pv-funil" role="list">${E.map((e, i) => `<div class="pv-f" role="listitem" title="${esc(e[0])}: ${e[1]} (${pct(e[1])}%)"><span class="pv-fn">${esc(e[0])}</span><span class="pv-fb"><i style="width:${Math.max(e[1] ? 2 : 0, Math.min(100, pct(e[1])))}%;background:${pnCor(i, E.length)}"></i></span><b class="pv-fv">${e[1]}<small> · ${pct(e[1])}%</small></b></div>`).join('')}</div>${gar}
  <details class="pv-tab"><summary class="small">Ver em tabela</summary><table class="small"><tr><th>Etapa</th><th>Empresas</th><th>%</th></tr>${E.map(e => `<tr><td>${esc(e[0])}</td><td>${e[1]}</td><td>${pct(e[1])}%</td></tr>`).join('')}</table></details>`;
}
function cartaoPainel(pn) {
  if (!pn) return '';
  const pr = pn.prioridades.map(p => { const [rot, cls, ic] = PN_NIVEL[p.nivel] || PN_NIVEL.dica, corpo = `<span class="pv-ic" aria-hidden="true">${ic}</span><span class="pv-tx"><b>${esc(p.titulo)}</b><span class="small muted">${esc(p.detalhe)}</span></span><span class="pv-tag">${rot}</span>`;
    return !p.href ? `<div class="pv-p ${cls}">${corpo}</div>` : p.href === '#/admin/redes' ? `<button type="button" class="pv-p ${cls}" data-pv-msgs="${esc(PN_FILTRO[p.id] || '')}">${corpo}</button>` : `<a class="pv-p ${cls}" href="${esc(p.href)}">${corpo}</a>`; }).join('');
  return `<div class="card pv"><div class="row between"><h3 style="margin:0">Visão geral</h3><span class="small muted">últimos 14 dias</span></div>
  <div class="pv-sec"><b>O que fazer agora</b></div><div class="pv-list">${pr}</div>
  <div class="pv-kpis">${pnKpi('Recebidas nas redes', pn.series.recebidas)}${pnKpi('Respostas enviadas', pn.series.respondidas)}${pnKpi('Tarefas de interação feitas', pn.series.interacoes)}</div>
  ${pnFunil(pn.funil)}</div>`;
}
function ligaPainel(re) {
  const rola = () => { const el = $('#rmsgs'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  $$('[data-pv-msgs]').forEach(b => b.onclick = () => { const f = b.dataset.pvMsgs; if (f && f !== rdFiltro) { rdFiltro = f; re(); setTimeout(rola, 500); } else rola(); });
}
async function vAdmRedes() {
  adminShell('redes', '<div class="sk"></div>');
  const fq = rdFiltro === 'humano' ? '?humano=1' : rdFiltro ? '?status=' + rdFiltro : '';
  const [st, { msgs }, ro, itr, cn, ex, pn] = await Promise.all([api('GET', '/api/admin/social'), api('GET', '/api/admin/social/msgs' + fq), api('GET', '/api/admin/rotina'), api('GET', '/api/admin/interacoes'), api('GET', '/api/admin/social/conexao').catch(() => null), api('GET', '/api/admin/exclusoes').catch(() => null), api('GET', '/api/admin/redes/painel').catch(() => null)]);
  const c = st.config, mt = st.metricas;
  const grupo = (tit, pill, html, abre) => html ? `<details class="adm-setup" ${abre ? 'open' : ''}><summary><span>${tit}</span>${pill}</summary><div class="adm-setup-b">${html}</div></details>` : '';
  const conOk = cn && (cn.conectado || cn.legado), exPend = ex && ex.pendentes ? ex.pendentes : 0, nItr = (itr.interacoes || []).length;
  adminShell('redes', `<div class="adm-hello"><div><h2>Caixa das redes</h2><p>Comentários e mensagens do Instagram e do Facebook do Instituto. A IA sugere a resposta e <b>nada é publicado sem a sua aprovação</b>. O sistema não curte nem comenta sozinho em perfis de terceiros.</p></div><div class="row" style="gap:8px"><button class="btn btn-ghost btn-sm" id="rcfg">Ajustes e conexão</button><button class="btn btn-dark btn-sm" id="rn">+ Lançar</button></div></div>
  <div class="card adm-strip"><div class="row" style="flex-wrap:wrap;gap:6px"><span class="pill ${st.configurado ? 'green' : 'gold'}">Meta ${st.configurado ? 'conectada' : 'não conectada'}</span><span class="pill ${st.ia ? 'green' : 'gold'}">IA ${st.ia ? 'ligada' : 'sem chave válida'}</span>${st.pausa ? `<span class="pill red">Pausado</span>` : `<span class="pill ${c.so_ativo === '1' ? 'green' : 'gold'}">${c.so_ativo === '1' ? 'Envio liberado' : 'Envio desligado'}</span>`}<span class="pill ${st.dentro_do_horario ? '' : 'gold'}">${esc(c.so_hora_ini)}h às ${esc(c.so_hora_fim)}h ${st.dentro_do_horario ? '' : '· fora do horário'}</span><span class="pill">${st.enviadas_24h} de ${esc(c.so_limite_dia)} respostas em 24 h</span></div>
  ${st.pausa ? `<p class="small" style="margin-top:8px"><b>Pausa automática:</b> ${esc(st.pausa.motivo)}. Revise a conta no aplicativo da Meta antes de retomar.</p>` : ''}
  <div class="adm-act" style="margin-top:10px">${st.pausa ? '<button class="btn btn-green btn-sm" id="rret">Retomar envios</button>' : '<button class="btn btn-ghost btn-sm" id="rpau">Pausar envios</button>'}<button class="btn btn-ghost btn-sm" id="rfila">Enviar próxima aprovada</button></div></div>
  <div class="kpis">${[['Recebidas (30 dias)', mt.recebidas_30d], ['Respondidas', mt.respondidas_30d], ['Aguardando', mt.aguardando], ['Exigem a equipe', mt.exigem_equipe], ['Falhas', mt.falhas_30d]].map(([t, v]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join('')}</div>
  <div class="chips" id="rmsgs" style="scroll-margin-top:110px">${[['analisada', 'Aguardando'], ['humano', 'Exigem a equipe'], ['aprovada', 'Aprovadas'], ['enviada', 'Enviadas'], ['falhou', 'Falhas'], ['ignorada', 'Ignoradas'], ['descartada', 'Descartadas'], ['', 'Todas']].map(f => `<button class="chip ${rdFiltro === f[0] ? 'on' : ''}" data-rf="${f[0]}">${f[1]}${f[0] && st.contagem[f[0]] ? ' · ' + st.contagem[f[0]] : ''}</button>`).join('')}</div>
  ${msgs.length ? msgs.map(m => { const aberta = ['analisada', 'aprovada', 'falhou'].includes(m.status); return `<div class="adm-msg" data-id="${m.id}"><div class="row between" style="gap:8px"><b>${esc(m.autor_nome || (m.tipo === 'dm' ? 'Mensagem direta' : 'Comentário'))}</b><span class="pill ${m.status === 'enviada' ? 'green' : m.status === 'falhou' ? 'red' : ''}">${ST_RD[m.status] || esc(m.status)}</span></div>
  <div class="small muted">${m.plataforma === 'instagram' ? 'Instagram' : 'Facebook'} · ${m.tipo === 'dm' ? 'mensagem direta' : 'comentário'} · ${dtt(m.recebido_em)}${m.origem === 'manual' ? ' · lançado à mão' : ''}</div>
  <div class="adm-msgt">${esc(m.texto)}</div>
  <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${m.categoria ? `<span class="pill">${esc(CAT_RD[m.categoria] || m.categoria)}</span>` : ''}${m.prioridade === 'alta' ? '<span class="pill gold">Prioridade alta</span>' : ''}${m.autor_n > 1 ? `<span class="pill">Já escreveu ${m.autor_n}x${m.autor_resp ? ' · respondida ' + m.autor_resp + 'x' : ''}</span>` : ''}${m.sentimento === 'negativo' ? '<span class="pill red">Negativo</span>' : ''}${m.precisa_humano ? '<span class="pill red">Equipe responde</span>' : ''}${m.modo ? `<span class="pill">${{ ia: 'sugestão da IA', regras: 'modelo padrão', equipe: 'editada pela equipe' }[m.modo] || ''}</span>` : ''}${m.motivo ? `<span class="pill">${esc(m.motivo)}</span>` : ''}</div>
  ${m.erro ? `<p class="small" style="color:#a33;margin-top:6px">${esc(m.erro)}</p>` : ''}
  ${aberta ? `<label class="f" for="r_${m.id}">Resposta</label><textarea id="r_${m.id}" rows="3" maxlength="500">${esc(m.resposta || '')}</textarea><div class="adm-act" style="margin-top:8px"><button class="btn btn-green btn-sm" data-a="aprovar" data-i="${m.id}">${m.origem === 'manual' ? 'Salvar resposta' : 'Aprovar e enviar'}</button>${m.origem === 'meta' && m.plataforma === 'instagram' && m.tipo === 'comentario' && Date.now() - new Date(m.recebido_em).getTime() <= 7 * 864e5 ? `<button class="btn btn-ghost btn-sm" data-a="privada" data-i="${m.id}">Enviar em privado</button>` : ''}<button class="btn btn-ghost btn-sm" data-a="analisar" data-i="${m.id}">Gerar de novo</button>${m.origem === 'manual' ? `<button class="btn btn-ghost btn-sm" data-cp="${m.id}">Copiar</button><button class="btn btn-ghost btn-sm" data-a="respondida" data-i="${m.id}">Já respondi no app</button>` : ''}<button class="btn btn-ghost btn-sm" data-a="descartar" data-i="${m.id}">Descartar</button></div>` : m.resposta ? `<p class="small" style="margin-top:8px"><b>Resposta:</b> ${esc(m.resposta)}</p>` : ''}</div>`; }).join('') : '<div class="adm-vazio card" style="margin-top:12px">Nada nesta fila.</div>'}
  <div class="adm-h"><h3>Conexões e automação</h3></div>
  ${grupo('Visão geral dos últimos 14 dias', '<span class="pill">Painel</span>', cartaoPainel(pn), false)}
  ${grupo('Interações com empresas', `<span class="pill ${nItr ? 'gold' : 'green'}">${nItr} pendente${nItr === 1 ? '' : 's'}</span>`, cartaoInteracoes(itr), false)}
  ${grupo('Conexão com o Instagram', `<span class="pill ${conOk ? 'green' : 'gold'}">${conOk ? 'Conectado' : 'Não conectado'}</span>`, cartaoConexao(cn), !conOk)}
  ${grupo('Pedidos de exclusão de dados (Meta)', `<span class="pill ${exPend ? 'gold' : 'green'}">${exPend ? exPend + ' pendente(s)' : 'Em dia'}</span>`, cartaoExclusoes(ex), !!exPend)}
  ${grupo('Automação da rotina', `<span class="pill ${ro.agendador ? 'green' : 'gold'}">Agendador ${ro.agendador ? 'ligado' : 'não configurado'}</span>`, cartaoRotina(ro), false)}`);
  const re = () => vAdmRedes();
  $$('[data-rf]').forEach(b => b.onclick = () => { rdFiltro = b.dataset.rf; re(); });
  const A = (b, m, fn) => { if (b) b.onclick = () => run(b, async () => { await fn(); if (m) toast(m); re(); }); };
  A($('#rret'), 'Envios retomados', () => api('POST', '/api/admin/social/retomar', {}));
  if ($('#rpau')) $('#rpau').onclick = () => { if (confirm('Pausar todos os envios nas redes?')) run($('#rpau'), async () => { await api('POST', '/api/admin/social/pausar', {}); toast('Envios pausados'); re(); }); };
  A($('#rfila'), 'Enviada', () => api('POST', '/api/admin/social/enviar-fila', {}));
  $$('[data-cp]').forEach(b => b.onclick = () => copy($('#r_' + b.dataset.cp).value, 'Resposta copiada'));
  $$('[data-a]').forEach(b => { const id = b.dataset.i, a = b.dataset.a; b.onclick = () => run(b, async () => {
    const ta = $('#r_' + id);
    if (a === 'aprovar') { if (ta) await api('PATCH', '/api/admin/social/msgs/' + id, { resposta: ta.value }); const manual = b.textContent.startsWith('Salvar'); if (manual) { toast('Resposta salva'); return; } await api('POST', `/api/admin/social/msgs/${id}/aprovar`, {}); toast('Resposta enviada'); }
    else if (a === 'privada') { if (!confirm('Enviar esta resposta em mensagem privada a quem comentou? A Meta permite uma mensagem; a pessoa precisa responder para a conversa continuar.')) return; if (ta) await api('PATCH', '/api/admin/social/msgs/' + id, { resposta: ta.value }); await api('POST', `/api/admin/social/msgs/${id}/aprovar`, { privada: true }); toast('Mensagem privada enviada'); }
    else if (a === 'analisar') { await api('POST', `/api/admin/social/msgs/${id}/analisar`, {}); toast('Nova sugestão'); }
    else if (a === 'descartar') { await api('POST', `/api/admin/social/msgs/${id}/descartar`, {}); toast('Descartada'); }
    else if (a === 'respondida') { await api('POST', `/api/admin/social/msgs/${id}/respondida`, {}); toast('Registrado'); }
    re(); }); });
  ligaRotina(vAdmRedes); ligaInteracoes(vAdmRedes); ligaPainel(vAdmRedes); ligaConexao(vAdmRedes); ligaExclusoes(vAdmRedes);
  $('#rn').onclick = () => { sheet('Lançar comentário ou mensagem', `<form id="fn" novalidate><p class="small muted">Para analisar algo que chegou por outro meio. Não é enviado pela API: a resposta é copiada e publicada por você no aplicativo.</p><div class="grid2"><div><label class="f" for="n_p">Rede</label><select id="n_p"><option value="instagram">Instagram</option><option value="facebook">Facebook</option></select></div><div><label class="f" for="n_t">Tipo</label><select id="n_t"><option value="comentario">Comentário</option><option value="dm">Mensagem direta</option></select></div></div><label class="f" for="n_a">Autor (opcional)</label><input id="n_a" maxlength="80"><label class="f" for="n_x">Texto</label><textarea id="n_x" rows="4" maxlength="2000"></textarea><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" id="go" type="submit">Analisar</button></form>`);
    $('#fn').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('POST', '/api/admin/social/msgs', { plataforma: $('#n_p').value, tipo: $('#n_t').value, autor: $('#n_a').value, texto: $('#n_x').value }); closeSheet(); rdFiltro = 'analisada'; re(); }, $('#er')); }; };
  $('#rcfg').onclick = () => { sheet('Ajustes e conexão', `<form id="fc" novalidate><label class="chk"><input type="checkbox" id="c_a" ${c.so_ativo === '1' ? 'checked' : ''}><span>Envio de respostas liberado</span></label>
    <div class="grid2"><div><label class="f" for="c_l">Máx. de respostas por 24 h</label><input id="c_l" type="number" min="1" max="100" value="${esc(c.so_limite_dia)}"></div><div><label class="f" for="c_i">Intervalo mínimo (segundos)</label><input id="c_i" type="number" min="20" max="3600" value="${esc(c.so_intervalo_seg)}"></div></div>
    <div class="grid2"><div><label class="f" for="c_h1">Atende a partir das (h)</label><input id="c_h1" type="number" min="0" max="23" value="${esc(c.so_hora_ini)}"></div><div><label class="f" for="c_h2">Até as (h)</label><input id="c_h2" type="number" min="1" max="24" value="${esc(c.so_hora_fim)}"></div></div>
    <label class="f" for="c_b">Palavras bloqueadas (separadas por vírgula)</label><input id="c_b" maxlength="600" value="${esc(c.so_bloqueadas)}">
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="c_f" ${c.so_auto_faq === '1' ? 'checked' : ''}><span>Responder sozinho dúvidas simples e pedidos de doação, só com resposta da IA e sem sinal de problema. Deixe desligado até validar o tom.</span></label>
    <p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" id="go" type="submit" style="margin-top:12px">Salvar</button></form>
    <p class="small muted" style="margin-top:14px">A conexão com o Instagram fica no cartão <b>Conexão com o Instagram</b>, no topo desta tela. Token ${st.configurado ? 'ok' : 'ausente'} · segredo do app ${st.app_secret ? 'ok' : 'ausente'} · Instagram ${st.instagram ? 'ok' : 'sem ID'} · Facebook ${st.facebook ? 'ok' : 'sem ID'}.</p>`);
    $('#fc').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('PUT', '/api/admin/social/config', { ativo: $('#c_a').checked, limite_dia: Number($('#c_l').value), intervalo_seg: Number($('#c_i').value), hora_ini: Number($('#c_h1').value), hora_fim: Number($('#c_h2').value), bloqueadas: $('#c_b').value, auto_faq: $('#c_f').checked }); closeSheet(); toast('Ajustes salvos'); re(); }, $('#er')); }; };
}
async function vAdmDoacoes() {
  adminShell('doacoes', '<div class="sk"></div>');
  const q = new URLSearchParams({ status: doFiltro }); if (doBusca) q.set('q', doBusca);
  const { doacoes } = await api('GET', '/api/admin/doacoes?' + q.toString());
  const { assinaturas } = await api('GET', '/api/admin/assinaturas').catch(() => ({ assinaturas: [] }));
  const ST_AS = { aguardando: 'Aguardando autorização', ativa: 'Ativa', pausada: 'Pausada', cancelada: 'Cancelada', falhou: 'Falhou' };
  adminShell('doacoes', `<div class="row between"><h2>Doações</h2><a class="btn btn-ghost btn-sm" href="/api/admin/export/doacoes">Exportar CSV</a></div><input id="bq" type="search" placeholder="Buscar nome, e-mail ou código" value="${esc(doBusca)}" style="margin:12px 0 8px"><div class="chips">${['aguardando', 'confirmada', 'estornada'].map(s => `<button class="chip ${doFiltro === s ? 'on' : ''}" data-s="${s}">${STATUS_DOA[s][0]}s</button>`).join('')}<button class="chip" id="lanc">+ Lançar doação</button></div>
  ${assinaturas.length ? `<details class="card"><summary><b>Apoios recorrentes (${assinaturas.length})</b></summary>${assinaturas.map(x => `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #e5e9ef"><div class="row between"><b>${esc(x.nome || 'Anônimo')}</b><b>${brl(x.valor_cent)} / ${{ 1: 'mês', 3: '3 meses', 12: 'ano' }[x.meses] || x.meses + ' m'}</b></div><div class="small muted">${esc(x.codigo)} · ${ST_AS[x.status] || esc(x.status)} · ${x.cobrancas} cobrança(s) confirmada(s), ${brl(x.total_cent)}</div>${['ativa', 'pausada', 'aguardando'].includes(x.status) ? `<button class="btn btn-ghost btn-sm" style="margin-top:6px" data-ca="${x.id}">Cancelar assinatura</button>` : ''}</div>`).join('')}</details>` : ''}
  ${doacoes.map(x => `<div class="card"><div class="row between"><b>${esc(x.nome || 'Anônimo')}</b><b>${brl(x.valor_cent)}</b></div><div class="small muted">${esc(x.codigo)} · ${dtt(x.created_at)}${x.email ? ' · ' + esc(x.email) : ''}${x.amigo_nome ? ' · via ' + esc(first(x.amigo_nome)) : ''}</div>${x.numeros_devidos ? `<div class="small" style="margin-top:4px">Números: ${x.numeros_emitidos}/${x.numeros_devidos}</div>` : ''}${x.referencia ? `<div class="small muted">Ref.: ${esc(x.referencia)}</div>` : ''}<div class="row wrap-r" style="margin-top:10px">${x.status === 'aguardando' ? `<button class="btn btn-green btn-sm" data-c="${x.id}">Confirmar pagamento</button>` : ''}${x.status === 'aguardando' && cfg && cfg.mp ? `<button class="btn btn-ghost btn-sm" data-mp="${x.id}">Conferir no Mercado Pago</button>` : ''}${x.status === 'confirmada' ? `<a class="btn btn-ghost btn-sm" href="#/recibo/adm/${x.id}">Recibo</a>` : ''}${x.status === 'confirmada' ? `<button class="btn btn-danger btn-sm" data-e="${x.id}">Estornar</button>` : ''}${!x.anonimizado ? `<button class="btn btn-ghost btn-sm" data-an="${x.id}">Anonimizar (LGPD)</button>` : ''}</div></div>`).join('') || '<div class="card"><p class="muted">Nada por aqui.</p></div>'}`);
  $$('[data-ca]').forEach(b => b.onclick = () => { if (!confirm('Cancelar esta assinatura no Mercado Pago? As próximas cobranças deixam de ocorrer.')) return; run(b, async () => { await api('POST', `/api/admin/assinaturas/${b.dataset.ca}/cancelar`, {}); toast('Assinatura cancelada'); vAdmDoacoes(); }); });
  let tm; $('#bq').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { doBusca = e.target.value; vAdmDoacoes().then(() => { const i = $('#bq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 350); };
  $$('.chip[data-s]').forEach(c => c.onclick = () => { doFiltro = c.dataset.s; vAdmDoacoes(); });
  $$('[data-c]').forEach(b => b.onclick = () => { const ref = prompt('Referência do pagamento (ex.: ID do Pix no extrato):', ''); if (ref === null) return; run(b, async () => { const r = await api('POST', `/api/admin/doacoes/${b.dataset.c}/confirmar`, { referencia: ref }); toast(r.numeros_emitidos ? `Confirmada. ${r.numeros_emitidos} número(s) emitido(s).` : 'Confirmada'); vAdmDoacoes(); }); });
  $$('[data-mp]').forEach(b => b.onclick = () => run(b, async () => { const r = await api('POST', `/api/admin/doacoes/${b.dataset.mp}/mp/sincronizar`, {}); toast(r.status === 'approved' ? 'Pagamento aprovado e doação confirmada' : r.ignorado ? 'Não confirmado: ' + r.ignorado.replace(/_/g, ' ') : 'Mercado Pago: ' + (r.status || 'sem pagamento')); vAdmDoacoes(); }));
  $$('[data-e]').forEach(b => b.onclick = () => { if (confirm('Estornar esta doação? Números emitidos serão liberados.')) run(b, async () => { const r = await api('POST', `/api/admin/doacoes/${b.dataset.e}/estornar`, {}); toast(r.comissao_ja_paga ? 'Estornada. Atenção: a comissão já havia sido paga.' : 'Estornada'); vAdmDoacoes(); }); });
  $$('[data-an]').forEach(b => b.onclick = () => { if (confirm('Remover nome, e-mail e WhatsApp desta doação? Não dá para desfazer.')) run(b, async () => { await api('POST', `/api/admin/doacoes/${b.dataset.an}/anonimizar`, {}); toast('Dados removidos'); vAdmDoacoes(); }); });
  $('#lanc').onclick = () => { const d = sheet('Lançar doação', `<form novalidate><label class="f" for="n">Nome</label><input id="n"><label class="f" for="e">E-mail</label><input id="e" type="email"><label class="f" for="v">Valor (R$)</label><input id="v" type="number" step="1" inputmode="numeric"><label class="f" for="f">Forma</label><select id="f"><option value="pix">Pix</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option></select><label class="f" for="am">Código do Amigo (opcional)</label><input id="am" autocapitalize="characters"><p class="err" id="er" role="alert"></p></form>`, '<button class="btn btn-green" id="sv">Lançar</button>'); $('#sv', d).onclick = () => run($('#sv', d), async () => { await api('POST', '/api/admin/doacoes', { nome: $('#n').value, email: $('#e').value, valor: Number($('#v').value), forma: $('#f').value, amigo: $('#am').value }); closeSheet(); toast('Lançada como aguardando'); vAdmDoacoes(); }, $('#er', d)); };
}
async function vAdmGratidao() {
  adminShell('gratidao', '<div class="sk"></div>');
  const { campanhas } = await api('GET', '/api/admin/campanhas'), c = campanhas.find(x => x.status !== 'encerrada') || null;
  const banner = '<div class="warn"><b>Regra do sistema:</b> números só são emitidos com o número e a data da autorização registrados, a campanha marcada como autorizada e até a data do sorteio. Confirme o plano autorizado (prêmios, extração da Loteria Federal e regra de apuração) com o jurídico.</div>';
  if (!c) {
    adminShell('gratidao', `<h2>Gratidão Bem Me Care</h2>${banner}<div class="card" style="margin-top:12px"><h3>Nova campanha</h3><form id="fc" novalidate>${campoCamp({})}<p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:14px">Criar em rascunho</button></form></div>`);
    $('#fc').onsubmit = ev => { ev.preventDefault(); run($('#fc button'), async () => { await api('POST', '/api/admin/campanhas', lerCamp()); toast('Campanha criada'); vAdmGratidao(); }, $('#er')); };
    return;
  }
  const hoje = new Date().toISOString().slice(0, 10);
  const chk = [['Número da autorização', !!c.numero_autorizacao], ['Data da autorização', !!c.data_autorizacao], ['Data do sorteio no futuro', !!c.data_sorteio && c.data_sorteio >= hoje], ['Extração da Loteria Federal', !!c.extracao], ['Marcada como autorizada', c.status === 'autorizada']];
  const apur = c.status === 'apurada';
  adminShell('gratidao', `<h2>Gratidão Bem Me Care</h2>${banner}
  <div class="card" style="margin-top:12px"><div class="row between"><b>${esc(c.nome)}</b><span class="pill ${c.status === 'autorizada' ? 'green' : c.status === 'apurada' ? 'gold' : ''}">${esc(c.status)}</span></div>${chk.map(x => `<div class="small" style="margin-top:4px">${x[1] ? '✅' : '⬜'} ${x[0]}</div>`).join('')}${apur ? `<p class="ok-msg" style="margin-top:12px">Apurada. Resultado ${esc(c.resultado)} · número vencedor <b>${String(c.numero_vencedor).padStart(c.digitos, '0')}</b></p>` : ''}
  <div class="row wrap-r" style="margin-top:12px">${!apur && c.status !== 'autorizada' ? '<button class="btn btn-green btn-sm" id="aut">Marcar como autorizada</button>' : ''}${c.status === 'autorizada' ? '<button class="btn btn-blue btn-sm" id="emit">Emitir números pendentes</button><button class="btn btn-dark btn-sm" id="apu">Apurar sorteio</button><button class="btn btn-ghost btn-sm" id="rasc">Voltar a rascunho</button>' : ''}<button class="btn btn-ghost btn-sm" id="nums">Ver números</button></div></div>
  ${apur ? '' : `<div class="card"><h3>Dados da campanha</h3><form id="fc" novalidate>${campoCamp(c)}<p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:14px">Salvar dados</button></form></div>`}`);
  const patch = body => run(null, async () => { await api('PATCH', '/api/admin/campanhas/' + c.id, body); toast('Atualizado'); vAdmGratidao(); });
  if ($('#fc')) $('#fc').onsubmit = ev => { ev.preventDefault(); run($('#fc button'), async () => { await api('PATCH', '/api/admin/campanhas/' + c.id, lerCamp(true)); toast('Salvo'); vAdmGratidao(); }, $('#er')); };
  if ($('#aut')) $('#aut').onclick = () => patch({ status: 'autorizada' });
  if ($('#rasc')) $('#rasc').onclick = () => patch({ status: 'rascunho' });
  if ($('#emit')) $('#emit').onclick = () => run($('#emit'), async () => { const r = await api('POST', `/api/admin/campanhas/${c.id}/emitir-pendentes`, {}); toast(`${r.emitidos} número(s) emitido(s)`); });
  if ($('#apu')) $('#apu').onclick = () => { const d = sheet('Apurar sorteio', `<p class="small muted">Informe o 1º prêmio da Loteria Federal da extração ${esc(c.extracao || '')}. Regra aplicada pelo sistema: número exato ou o mais próximo; em empate, o maior. Confira com o plano autorizado.</p><form novalidate><label class="f" for="rs">1º prêmio da Loteria Federal</label><input id="rs" inputmode="numeric" placeholder="ex.: 12345"><p class="err" id="er" role="alert"></p></form><div id="out"></div>`, '<button class="btn btn-dark" id="ok">Apurar</button>'); $('#ok', d).onclick = () => { if (!confirm('A apuração encerra a campanha e não pode ser desfeita. Continuar?')) return; run($('#ok', d), async () => { const r = await api('POST', `/api/admin/campanhas/${c.id}/apurar`, { resultado: $('#rs').value }); $('#out', d).innerHTML = `<div class="ok-msg" style="margin-top:12px">Número vencedor <b>${esc(r.numero_vencedor)}</b> ${r.exato ? '(exato)' : '(mais próximo)'}<br>${esc(r.ganhador.nome)} · ${esc(r.ganhador.email || '')} · ${esc(phone(r.ganhador.whatsapp))}<br>Doação ${esc(r.ganhador.doacao)}</div>`; }, $('#er', d)); }; };
  $('#nums').onclick = () => run($('#nums'), async () => { const r = await api('GET', `/api/admin/campanhas/${c.id}/numeros`); sheet('Números emitidos (' + r.numeros.length + ')', r.numeros.length ? `<table><tr><th>Nº</th><th>Doação</th><th>Doador</th></tr>${r.numeros.map(n => `<tr><td><b>${esc(n.numero)}</b></td><td>${esc(n.doacao)}</td><td>${esc(n.nome || '')}</td></tr>`).join('')}</table>` : '<p class="muted">Nenhum número emitido.</p>'); });
}
function campoCamp(c) {
  const v = k => esc(c[k] == null ? '' : c[k]);
  return `<label class="f" for="cn">Nome da campanha</label><input id="cn" value="${v('nome')}"><div class="grid2"><div><label class="f" for="cv">Valor por número (R$)</label><input id="cv" type="number" step="1" inputmode="numeric" value="${c.valor_por_numero_cent ? c.valor_por_numero_cent / 100 : ''}"></div><div><label class="f" for="ct">Total de números</label><input id="ct" type="number" step="1" inputmode="numeric" value="${v('total_numeros')}"></div></div>
  <label class="f" for="ca">Nº da autorização</label><input id="ca" value="${v('numero_autorizacao')}"><div class="grid2"><div><label class="f" for="co">Órgão</label><input id="co" value="${v('orgao')}" placeholder="SPA/MF"></div><div><label class="f" for="cd">Data da autorização</label><input id="cd" type="date" value="${v('data_autorizacao')}"></div></div>
  <div class="grid2"><div><label class="f" for="cs">Data do sorteio</label><input id="cs" type="date" value="${v('data_sorteio')}"></div><div><label class="f" for="cx">Extração</label><input id="cx" value="${v('extracao')}" placeholder="Loteria Federal, concurso..."></div></div><label class="f" for="cr">Regra de apuração (conforme plano autorizado)</label><textarea id="cr">${v('regra')}</textarea>`;
}
function lerCamp(edit) {
  const o = { nome: $('#cn').value, numero_autorizacao: $('#ca').value, orgao: $('#co').value, data_autorizacao: $('#cd').value, data_sorteio: $('#cs').value, extracao: $('#cx').value, regra: $('#cr').value };
  if ($('#cv').value) o.valor_por_numero = Number($('#cv').value); if ($('#ct').value) o.total_numeros = Number($('#ct').value);
  return o;
}
async function vAdmComissoes() {
  adminShell('comissoes', '<div class="sk"></div>');
  const { comissoes } = await api('GET', '/api/admin/comissoes');
  const ap = comissoes.filter(c => c.status === 'a_pagar');
  adminShell('comissoes', `<h2>Comissões</h2><p class="small muted">Somente doações confirmadas geram comissão. Percentuais ficam em Ajustes e valem a partir da próxima confirmação.</p><div class="kpis"><div class="kpi"><b>${brl(ap.reduce((a, c) => a + c.valor_cent, 0))}</b><span>A pagar</span></div><div class="kpi"><b>${brl(comissoes.filter(c => c.status === 'paga').reduce((a, c) => a + c.valor_cent, 0))}</b><span>Pagas</span></div></div>
  <div class="card">${comissoes.map(c => `<div class="item"><label style="display:flex;gap:10px;align-items:flex-start">${c.status === 'a_pagar' ? `<input type="checkbox" data-id="${c.id}">` : ''}<span><b>${esc(c.amigo_nome)}</b><div class="small muted">${esc(c.doacao_codigo)} · ${(c.pct_bp / 100).toFixed(2)}% · ${dt(c.created_at)}${c.referencia ? ' · ref ' + esc(c.referencia) : ''}</div></span></label><div class="right"><b>${brl(c.valor_cent)}</b><div><span class="pill ${c.status === 'paga' ? 'green' : c.status === 'cancelada' ? 'red' : 'gold'}">${esc(c.status.replace('_', ' '))}</span></div></div></div>`).join('') || '<p class="muted">Sem comissões.</p>'}</div>${ap.length ? '<button class="btn btn-dark btn-block" id="pg" style="margin-top:12px">Marcar selecionadas como pagas</button>' : ''}`);
  if ($('#pg')) $('#pg').onclick = () => { const ids = $$('input[data-id]:checked').map(i => i.dataset.id); if (!ids.length) return toast('Selecione ao menos uma'); const ref = prompt('Referência do pagamento (ex.: lote Pix 15/12):', ''); if (!ref) return; run($('#pg'), async () => { const r = await api('POST', '/api/admin/comissoes/pagar', { ids, referencia: ref }); toast(r.pagas + ' paga(s)'); vAdmComissoes(); }); };
}
let msgFiltro = 'nova';
async function vAdmMensagens() {
  adminShell('mensagens', '<div class="sk"></div>');
  const { mensagens } = await api('GET', '/api/admin/mensagens?status=' + msgFiltro);
  adminShell('mensagens', `<h2>Mensagens</h2><p class="small muted">Pedidos de contato feitos pelo atendimento virtual.</p><div class="chips" style="margin-top:10px"><button class="chip ${msgFiltro === 'nova' ? 'on' : ''}" data-s="nova">Novas</button><button class="chip ${msgFiltro === 'respondida' ? 'on' : ''}" data-s="respondida">Respondidas</button></div>
  ${mensagens.map(m => { const w = dig(m.contato); const isMail = m.contato.includes('@'); return `<div class="card"><div class="row between"><b>${esc(m.nome)}</b><span class="small muted">${dtt(m.created_at)}</span></div><div class="small muted">${esc(m.contato)} · ${esc(m.origem || '')}</div><p style="margin-top:8px;white-space:pre-wrap">${esc(m.mensagem)}</p><div class="row wrap-r" style="margin-top:10px">${!isMail && w.length >= 10 ? `<a class="btn btn-green btn-sm" target="_blank" rel="noopener" href="${waLink(w, 'Olá, ' + first(m.nome) + '! Aqui é da equipe do Instituto Bem Me Care, sobre a sua mensagem.')}">Responder no WhatsApp</a>` : ''}${isMail ? `<a class="btn btn-blue btn-sm" href="mailto:${esc(m.contato)}">Responder por e-mail</a>` : ''}${m.status === 'nova' ? `<button class="btn btn-ghost btn-sm" data-r="${m.id}">Marcar como respondida</button>` : ''}</div></div>`; }).join('') || '<div class="card" style="margin-top:12px"><p class="muted">Nenhuma mensagem aqui.</p></div>'}`);
  $$('.chip').forEach(c => c.onclick = () => { msgFiltro = c.dataset.s; vAdmMensagens(); });
  $$('[data-r]').forEach(b => b.onclick = () => run(b, async () => { await api('POST', `/api/admin/mensagens/${b.dataset.r}/responder`, {}); toast('Marcada como respondida'); vAdmMensagens(); }));
}
async function vAdmInteragir(foco) {
  adminShell('redes', '<div class="sk"></div>');
  const carrega = async () => desenha(await api('GET', '/api/admin/interagir/fila'));
  const desenha = f => {
    const L = f.itens, cur = (foco && L.find(x => x.empresa_id === foco)) || L[0];
    const cab = `<div class="adm-hello"><div><h2>Interagir nas redes</h2><p>Etapa antes do WhatsApp: curta e comente uma publicação real de cada empresa. Depois de registrar, a mensagem de WhatsApp da empresa é liberada.</p></div></div><div class="kpis" style="margin-top:0"><div class="kpi"><b>${L.length}</b><span>Empresas na fila</span></div><div class="kpi"><b>${f.feitas_24h}</b><span>Concluídas nas últimas 24 h</span></div></div>`;
    const corpo = cur ? `<div class="card adm-stepw"><div class="row between" style="gap:8px"><a class="adm-lk" href="#/admin/agente/${cur.empresa_id}?de=interagir"><b style="font-size:17px">${esc(cur.empresa)}</b> ›</a><span class="pill">${cur.rede === 'instagram' ? 'Instagram' : 'Facebook'}</span></div><p class="small muted" style="margin-top:4px">${[cur.cidade ? esc(cur.cidade) : '', cur.afinidade != null ? 'Afinidade <b>' + cur.afinidade + '</b>/100' : '', cur.post_url ? 'publicação real encontrada' : 'sem publicação encontrada: abra o perfil'].filter(Boolean).join(' · ')}</p>
      <div class="adm-act"><a class="btn btn-green" id="ab" href="${esc(cur.post_url || cur.alvo_url)}" target="_blank" rel="noopener">1. ${cur.post_url ? 'Abrir a publicação' : 'Abrir o perfil'} ↗</a></div>
      <p class="small muted" style="margin-top:8px">Curta${cur.tipos.includes('comentar') ? ' e comente' : ''} uma publicação recente, com a conta oficial do Instituto.</p>
      ${cur.rede === 'instagram' ? `<label class="f" for="pu">Sobre o que é a publicação? (um detalhe real)</label><input id="pu" maxlength="120" value="${esc(cur.publicacao)}" placeholder="ex.: a inauguração da nova unidade"><div class="adm-act" style="margin-top:8px"><button class="btn btn-ghost btn-sm" id="bu">Buscar publicação recente</button></div>` : ''}
      ${cur.tipos.includes('comentar') ? `<label class="f" for="co">Comentário (edite se quiser)</label><textarea id="co" rows="3" maxlength="400">${esc(cur.comentario)}</textarea><div class="adm-act" style="margin-top:8px"><button class="btn btn-ghost btn-sm" id="cc">Copiar comentário</button><button class="btn btn-ghost btn-sm" id="cm">Montar com o detalhe acima</button></div>` : ''}
      <p class="err" id="er" role="alert"></p>
      <div class="adm-act"><button class="btn btn-dark" id="ok">2. Já curti${cur.tipos.includes('comentar') ? ' e comentei' : ''} ✓ (próxima)</button><button class="btn btn-ghost" id="pu2">Pular esta empresa</button></div></div>` : `<div class="adm-vazio card"><b>Nada na fila</b><p class="small muted" style="margin-top:6px">Quando a rotina das 08:30 ou uma busca no Google criar novas interações, elas aparecem aqui. Depois siga para <a href="#/admin/envio">Enviar WhatsApp</a>.</p></div>`;
    adminShell('redes', cab + corpo + '<p class="small muted" style="margin-top:12px;max-width:680px">O sistema não consegue confirmar que a curtida e o comentário foram publicados: ele confia no seu "Já curti". Só registre depois de fazer.</p>');
    if (!cur) return;
    const base = `/api/admin/interagir/${cur.empresa_id}/${cur.rede}`;
    if ($('#bu')) $('#bu').onclick = () => run($('#bu'), async () => { const r = await api('POST', `/api/admin/interacoes/${cur.task_id}/publicacao`, {}); cur.post_url = r.post_url; cur.publicacao = r.publicacao; await carrega(); toast('Publicação encontrada'); }, $('#er'));
    if ($('#cm')) $('#cm').onclick = () => { const d = ($('#pu').value || '').trim().replace(/[.!?\s]+$/, ''); if (d.length < 8) { toast('Escreva antes o detalhe da publicação (mínimo 8 letras).'); return; } $('#co').value = `Adoramos a publicação sobre ${d}! Parabéns pelo trabalho de vocês. Um abraço do Instituto Bem Me Care.`; };
    if ($('#cc')) $('#cc').onclick = () => copy($('#co').value, 'Comentário copiado');
    $('#ok').onclick = () => run($('#ok'), async () => { await api('POST', base + '/concluir', { publicacao: $('#pu') ? $('#pu').value : '', texto: $('#co') ? $('#co').value : '' }); toast('Registrado. Próxima!'); await carrega(); window.scrollTo(0, 0); }, $('#er'));
    $('#pu2').onclick = () => { if (confirm('Pular esta empresa? O WhatsApp dela será liberado sem mencionar interação.')) run($('#pu2'), async () => { await api('POST', base + '/pular', {}); await carrega(); window.scrollTo(0, 0); }, $('#er')); };
  };
  try { await carrega(); } catch (e) { adminShell('redes', `<p class="err">${esc(e.message || 'Erro ao carregar')}</p>`); }
}
async function vAdmEnvio(foco) {
  adminShell('agente', '<div class="sk"></div>');
  const divulgacao = async () => {
    const d = await api('GET', '/api/admin/divulgacao'), alvo = $('#divulg'); if (!alvo) return;
    const n = Math.min(d.restante, d.pendentes);
    alvo.innerHTML = `<div class="adm-h"><h3>Divulgação: apoio do Residencial</h3><span class="pill gold">${d.pendentes} ainda não receberam</span></div><div class="card"><img src="${esc(d.imagem)}" alt="Arte da divulgação" style="max-width:280px;width:100%;border-radius:8px"><div class="adm-msgt">${esc(d.texto)}</div><p class="small muted">Vai só para quem já recebeu a primeira mensagem pela API. Modelo ${esc(d.modelo)}: precisa estar aprovado pela Meta. Limite diário restante: ${d.restante}. Deixe esta tela aberta até o fim.</p>${d.modo === 'api' && n > 0 ? `<div class="adm-act"><label class="small">Quantidade <input type="number" id="dv_qt" min="1" max="${n}" value="${n}" style="width:110px"></label> <button class="btn btn-dark" id="dv_env">Enviar</button> <button class="btn btn-ghost" id="dv_parar" hidden>Parar</button></div><p class="small" id="dv_prog"></p>` : '<p class="small muted">Nada a enviar agora.</p>'}</div>`;
    const b = $('#dv_env'); if (b) b.onclick = () => {
      const alvoQt = Math.min(n, Math.max(1, Math.floor(Number($('#dv_qt').value)) || n));
      if (!confirm(`Enviar AGORA esta mensagem para até ${alvoQt} empresa(s), pela API do WhatsApp? A Meta cobra por mensagem de divulgação.${d.horario_ok ? '' : ' Atenção: fora do horário comercial.'}`)) return;
      let parar = false; const p = $('#dv_parar'); p.hidden = false; p.onclick = () => { parar = true; p.disabled = true; };
      run(b, async () => {
        let env = 0, fal = 0, motivo = '';
        while (!parar && env < alvoQt) {
          const r = await api('POST', '/api/admin/divulgacao/enviar', { confirmar: true, maximo: alvoQt - env });
          env += r.enviadas; fal += r.falhas;
          const prog = $('#dv_prog'); if (!prog) break; /* saiu da tela: para de pedir novos envios */
          prog.textContent = `${env} enviada(s) de ${alvoQt}${fal ? `, ${fal} falha(s)` : ''}…`;
          if (r.parou) { motivo = r.erro || ''; break; }
          if (!r.enviadas) break;
        }
        toast(motivo ? `${env} enviada(s). Parou: ${motivo}` : `${env} enviada(s)${fal ? `, ${fal} falha(s)` : ''}`);
        await divulgacao();
      });
    };
  };
  const carrega = async () => desenha(await api('GET', '/api/admin/envio/fila'));
  const desenha = f => {
    const L = f.itens, prontos = L.filter(x => x.ok && x.liberado), cur = (foco && prontos.find(x => x.empresa_id === foco)) || prontos[0], aten = L.filter(x => !x.ok), esperando = L.filter(x => x.ok && !x.liberado).length;
    const cabeca = `<div class="adm-hello"><div><h2>Enviar WhatsApp</h2><p>O sistema já montou e você aprovou. Aqui você só abre o WhatsApp, envia e confirma.</p></div></div>
    <div class="kpis" style="margin-top:0"><div class="kpi"><b>${f.restante}</b><span>Podem sair agora</span></div><div class="kpi"><b>${f.enviadas_hoje}/${f.limite}</b><span>Enviadas em 24 h (limite)</span></div></div>
    <p class="small muted">Ajuste o limite em Empresas → Ajustes do agente.</p>${f.horario_ok ? '' : '<div class="warn" style="padding:10px 14px;margin-top:8px"><b>Fora do horário comercial (8h às 20h).</b> Prefira enviar dentro dele.</div>'}`;
    const atual = cur ? `<div class="card adm-stepw" style="margin-top:12px"><div class="row between" style="gap:8px"><a class="adm-lk" href="#/admin/agente/${cur.empresa_id}?de=envio"><b style="font-size:17px">${esc(cur.empresa)}</b> ›</a><span class="pill gold">${prontos.length} na vez${esperando ? ' + ' + esperando + ' amanhã' : ''}</span></div><p class="small muted" style="margin-top:4px">${esc(cur.telefone)}</p>
      <div class="adm-msgt">${esc(cur.texto)}</div>
      <div class="adm-act"><a class="btn btn-green" href="${esc(cur.link)}" target="_blank" rel="noopener">1. Abrir no WhatsApp ↗</a></div>
      <p class="small muted" style="margin-top:8px">O WhatsApp abre com a mensagem pronta. Toque em enviar lá e volte aqui.</p>
      <div class="adm-act"><button class="btn btn-dark" data-a="enviei" data-id="${cur.id}">2. Já enviei ✓ (próxima)</button></div>
      <div class="adm-act"><button class="btn btn-ghost btn-sm" data-a="copiar" data-id="${cur.id}">Copiar texto</button><button class="btn btn-ghost btn-sm" data-a="descartar" data-id="${cur.id}">Descartar</button><button class="btn btn-ghost btn-sm" data-a="parar" data-id="${cur.id}">Pediu para parar</button></div></div>`
      : `<div class="adm-vazio card" style="margin-top:12px"><b>${esperando ? 'Limite diário atingido' : 'Nada na fila'}</b><p class="small muted" style="margin-top:6px">${esperando ? `${esperando} mensagem(ns) ficam para amanhã.` : 'Aprove mensagens em <a href="#/admin/agente">Empresas</a> ou use "Aprovar em lote" na tela <a href="#/admin/resumo">Hoje</a>.'}</p></div>`;
    const atenc = aten.length ? `<div class="adm-h"><h3>Precisam de atenção</h3><span class="pill red">${aten.length}</span></div><div class="card">${aten.map(x => `<div class="adm-kv" style="display:block"><b>${esc(x.empresa)}</b><div class="small muted">${esc(x.motivo)}</div><button class="btn btn-ghost btn-sm" data-a="descartar" data-id="${x.id}" style="margin-top:6px">Descartar</button></div>`).join('')}</div>` : '';
    adminShell('agente', cabeca + atual + atenc + `<p class="small muted" style="margin-top:12px;max-width:680px">As respostas chegam no WhatsApp do Instituto. Se alguém pedir para parar, toque em "Pediu para parar". O número entra na lista de saída.</p><div id="divulg"></div>`);
    divulgacao().catch(() => { });
    const txt = id => (L.find(x => x.id === id) || {}).texto || '';
    $$('[data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a, id = b.dataset.id;
      if (a === 'copiar') { copy(txt(id), 'Mensagem copiada'); return; }
      if (a === 'parar' && !confirm('Registrar que esta empresa pediu para parar? O número entra na lista de saída.')) return;
      if (a === 'descartar' && !confirm('Descartar esta mensagem? Ela não será enviada.')) return;
      const rota = { enviei: 'envio/' + id + '/enviei', parar: 'envio/' + id + '/parar', descartar: 'empresa-msgs/' + id + '/descartar' }[a];
      run(b, async () => { await api('POST', '/api/admin/' + rota, {}); toast(a === 'enviei' ? 'Registrado. Próxima!' : 'Feito'); await carrega(); window.scrollTo(0, 0); });
    });
  };
  try { await carrega(); } catch (e) { adminShell('agente', `<p class="err">${esc(e.message || 'Erro ao carregar')}</p>`); }
}
/* Fila do dia: tudo o que a equipe faz hoje em um lugar so (interagir nas redes e enviar WhatsApp), um toque por cartao.
   Usa as mesmas rotas e travas das telas Interagir e Enviar WhatsApp; nao envia nada sozinha. */
async function vAdmAprovar() {
  adminShell('aprovar', '<div class="sk"></div>');
  const apz = await api('GET', '/api/admin/aprendizado').catch(() => null);
  let d = await api('GET', '/api/admin/aprovacao'), i = 0, aprov = 0, desc = 0, ocupado = false, editando = false;
  const GR = ['Site e Instagram', 'Site ou Instagram', 'Sem site nem Instagram'];
  const fim = () => { document.onkeydown = null; };
  const desenha = () => {
    const L = d.itens, cur = L[i], restam = Math.max(0, L.length - i), bloq = L.filter(x => !x.aprovavel).length;
    const kpi = (v, r) => `<div class="kpi"><b>${v}</b><span>${r}</span></div>`;
    const topo = `<div class="adm-hello"><div><h2>Aprovar mensagens</h2><p>${d.total} rascunho(s) na fila${d.total > L.length ? ' · mostrando os ' + L.length + ' primeiros' : ''}</p></div><a class="btn" href="#/admin/envio">Enviar WhatsApp</a></div>
      <div class="kpis"><div class="kpi"><b>${restam}</b><span>Na sua frente</span></div>${kpi(aprov, 'Aprovadas agora')}${kpi(desc, 'Descartadas agora')}${kpi(bloq, 'Barradas pelo Juiz')}</div>`;
    if (!cur) { adminShell('aprovar', topo + `<div class="card adm-stepw adm-vazio"><b>Tudo em dia.</b><p class="small muted">Não há rascunho esperando aprovação. As mensagens aprovadas seguem para <a href="#/admin/envio"><b>Enviar WhatsApp</b></a>.</p></div>`); fim(); return; }
    const op = cur.opiniao, opHtml = op ? (op.pontos.length ? `<div class="notice" style="margin-top:10px"><b class="small">Segunda opinião (IA): vale olhar</b><ul class="small" style="margin:6px 0 0 16px">${op.pontos.map(x => `<li>"${esc(x.trecho)}": ${esc(x.comentario)}</li>`).join('')}</ul><p class="small muted" style="margin-top:6px">Só um aviso: não impede a aprovação.</p></div>` : '<p class="small muted" style="margin-top:10px">Segunda opinião (IA): nada a apontar.</p>') : (cur.opiniaoOff ? '' : '<p class="small muted" id="ap_op" style="margin-top:10px">Segunda opinião (IA): consultando...</p>');
    const mot = cur.juiz.motivos.map(x => `<li><b>${esc(x.titulo)}.</b> ${esc(x.detalhe)}</li>`).join('');
    const ev = cur.evidencia ? `<details class="adm-det" ${cur.evidencia.fatos.length ? 'open' : ''}><summary>De onde veio a abertura</summary><p class="small">Fonte: <b>${esc({ site: 'site da empresa', instagram: 'Instagram', ambos: 'site e Instagram' }[cur.evidencia.fonte] || 'não registrada')}</b>${cur.evidencia.posts ? ' · ' + cur.evidencia.posts + ' publicação(ões) lida(s)' : ''}</p>${cur.evidencia.fatos.length ? '<ul class="small" style="margin:4px 0 0 18px">' + cur.evidencia.fatos.map(f => `<li>${esc(f)}</li>`).join('') + '</ul>' : ''}</details>` : (cur.variante === 'sem' ? '<p class="small muted">Modelo genérico: sem base de site ou Instagram para personalizar.</p>' : '');
    const corpo = `<div class="card adm-stepw adm-apr">
      <div class="row between" style="gap:8px;flex-wrap:wrap"><div><a class="adm-lk" href="#/admin/agente/${esc(cur.empresa_id)}"><b style="font-size:18px">${esc(cur.empresa)}</b></a><div class="small muted">${esc([cur.cidade, cur.categoria].filter(Boolean).join(' · '))}</div></div>
        <div class="row" style="gap:6px;flex-wrap:wrap"><span class="pill ${cur.base.grupo === 0 ? 'green' : cur.base.grupo === 1 ? 'gold' : ''}">${GR[cur.base.grupo]}</span><span class="pill ${cur.juiz.aprovado ? 'green' : 'red'}">Juiz ${cur.juiz.aprovado ? 'aprovou' : 'reprovou'}</span><span class="pill">${cur.canal === 'email' ? 'E-mail' : 'WhatsApp'}</span></div></div>
      ${cur.assunto ? `<p style="margin-top:12px"><b>Assunto:</b> ${esc(cur.assunto)}</p>` : ''}
      ${editando ? `<textarea id="ap_t" rows="9" style="width:100%;margin-top:10px">${esc(cur.texto)}</textarea>` : `<div class="adm-apr-msg">${esc(cur.texto)}</div>`}
      ${ev}
      ${opHtml}
      ${mot ? `<div class="notice" style="margin-top:10px"><ul class="small" style="margin:0 0 0 16px">${mot}</ul></div>` : ''}
      ${cur.pode ? `<p class="small" style="margin-top:10px;color:#a3202f"><b>Não pode ser contatada agora:</b> ${esc(cur.pode)}</p>` : ''}
      ${cur.erro ? `<p class="err" style="display:block">${esc(cur.erro)}</p>` : ''}
      ${editando ? '' : `<div class="adm-apr-mt"><span class="small muted">Se for descartar, por quê? (opcional)</span><div class="chips">${[['tom', 'Tom'], ['generica', 'Genérica'], ['fato_errado', 'Fato errado'], ['portugues', 'Português'], ['outro', 'Outro']].map(x => `<button type="button" class="chip${cur.motivoDesc === x[0] ? ' on' : ''}" data-mt="${x[0]}">${x[1]}</button>`).join('')}</div></div>`}
      <div class="row adm-apr-bt" style="gap:8px;flex-wrap:wrap;margin-top:14px">
        ${editando ? `<button class="btn btn-green" id="ap_sv">Salvar edição</button><button class="btn" id="ap_cn">Cancelar</button>` : `<button class="btn btn-green" id="ap_ok" ${cur.aprovavel ? '' : 'disabled'}>${cur.canal === 'whatsapp' && d.envia_ao_aprovar ? 'Aprovar e enviar' : 'Aprovar'} <small>(A)</small></button>${cur.mesmo_assim ? '<button class="btn" id="ap_ma">Aprovar mesmo assim</button>' : ''}<button class="btn" id="ap_no">Descartar <small>(D)</small></button><button class="btn btn-ghost" id="ap_sk">Pular <small>(S)</small></button><button class="btn btn-ghost" id="ap_ou">Outra versão</button>${cur.canal === 'email' ? '<button class="btn btn-ghost" id="ap_ed">Editar</button>' : ''}`}
      </div>
      <p class="small muted" style="margin-top:10px">${cur.canal === 'whatsapp' ? 'O WhatsApp usa o modelo aprovado pela Meta: só a frase de abertura muda, por isso a opção é "Outra versão".' : ''} ${cur.canal !== 'whatsapp' ? 'Aprovar não envia o e-mail.' : d.envia_ao_aprovar ? '<b>Atenção: aprovar envia a mensagem agora, pela API do WhatsApp.</b>' : 'Aprovar não envia: a mensagem segue para o envio assistido.'}</p></div>`;
    const rsp = apz && (apz.respostas || []).length ? `<p class="small">Respostas das empresas: ${apz.respostas.map(x => esc(x.rotulo) + ' (' + x.total + ')').join('; ')}</p>` : '';
    const jz = apz && apz.juiz && apz.juiz.rascunhos ? `<p class="small">Juiz: <b>${apz.juiz.reprovados}</b> de <b>${apz.juiz.rascunhos}</b> rascunhos reprovados na criação (<b>${apz.juiz.taxa_reprovacao_pct}%</b>)${apz.juiz.por_regra.length ? ' · por regra: ' + apz.juiz.por_regra.map(x => esc(x.regra) + ' (' + x.total + ')').join(', ') : ''}</p>` : '';
    const ens = apz && (apz.aprovadas + apz.descartadas + apz.outra_versao + apz.editadas + ((apz.juiz || {}).rascunhos || 0) + (apz.respostas || []).length) ? `<details class="adm-det" style="margin-top:12px"><summary>O que a equipe ensinou (últimos ${apz.dias} dias)</summary><p class="small">Aprovadas <b>${apz.aprovadas}</b> · descartadas <b>${apz.descartadas}</b> · outra versão <b>${apz.outra_versao}</b> · e-mails editados <b>${apz.editadas}</b>${apz.taxa_aprovacao_pct != null ? ' · aprovação <b>' + apz.taxa_aprovacao_pct + '%</b>' : ''}</p>${apz.motivos.length ? `<p class="small">Motivos de descarte: ${apz.motivos.map(x => esc(x.rotulo) + ' (' + x.total + ')').join('; ')}</p>` : ''}${jz}${rsp}<p class="small">Aprovadas apesar do aviso da IA: <b>${apz.aprovadas_com_aviso_ia}</b> · descartadas sem aviso da IA: <b>${apz.descartadas_apos_ia_ok}</b></p><p class="small muted">${!apz.ligado ? 'Aprendizado desligado em Ajustes.' : apz.usando ? 'A rotina já usa ' + apz.usando.frases_de_referencia + ' abertura(s) aprovada(s) como referência de tom' + (apz.usando.cuidados.length ? ' e evita: ' + esc(apz.usando.cuidados.join('; ')) : '') + '.' : 'A rotina só passa a usar isto depois de ' + apz.minimo_para_usar + ' aberturas aprovadas.'}</p></details>` : '';
    adminShell('aprovar', topo + corpo + ens);
    document.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { cur.motivoDesc = cur.motivoDesc === b.dataset.mt ? null : b.dataset.mt; document.querySelectorAll('[data-mt]').forEach(x => x.classList.toggle('on', x.dataset.mt === cur.motivoDesc)); });
    const eu = ev2 => { ev2.preventDefault(); };
    const passa = () => { editando = false; i++; desenha(); };
    const age = async (fn) => { if (ocupado) return; ocupado = true; try { await fn(); } catch (e) { cur.erro = e.message || 'Não foi possível concluir.'; desenha(); } ocupado = false; };
    const ok = $('#ap_ok'), ma = $('#ap_ma'), no = $('#ap_no'), sk = $('#ap_sk'), ou = $('#ap_ou'), ed = $('#ap_ed'), sv = $('#ap_sv'), cn = $('#ap_cn');
    if (ok) ok.onclick = () => age(async () => { const r = await api('POST', `/api/admin/empresa-msgs/${cur.id}/aprovar`, {}); aprov++; toast(r.enviada ? 'Enviada pelo WhatsApp.' : cur.canal === 'email' ? 'Aprovada.' : 'Aprovada. Segue para Enviar WhatsApp.'); passa(); });
    if (ma) ma.onclick = () => { if (!confirm('O Juiz reprovou esta mensagem: ' + cur.juiz.motivos.map(x => x.titulo).join('; ') + '. Aprovar mesmo assim? Fica registrado com o seu nome e os motivos.' + (cur.canal === 'whatsapp' && d.envia_ao_aprovar ? ' A mensagem será enviada agora.' : ''))) return; age(async () => { const r = await api('POST', `/api/admin/empresa-msgs/${cur.id}/aprovar`, { mesmo_assim: true }); aprov++; toast((r.enviada ? 'Enviada mesmo assim.' : 'Aprovada mesmo assim.') + ' Registrado na auditoria.'); passa(); }); };
    if (no) no.onclick = () => age(async () => { await api('POST', `/api/admin/empresa-msgs/${cur.id}/descartar`, { motivo: cur.motivoDesc || undefined }); desc++; passa(); });
    if (sk) sk.onclick = () => { cur.erro = null; passa(); };
    if (ou) ou.onclick = () => age(async () => {
      if (cur.canal === 'whatsapp') await api('POST', `/api/admin/empresas/${cur.empresa_id}/personalizar`, {});
      await api('POST', `/api/admin/empresas/${cur.empresa_id}/rascunho`, { canal: cur.canal });
      const n = await api('GET', '/api/admin/aprovacao'), k = n.itens.findIndex(x => x.empresa_id === cur.empresa_id);
      d = n; i = k >= 0 ? k : Math.min(i, n.itens.length); desenha(); toast('Nova versão gerada.');
    });
    if (ed) ed.onclick = () => { editando = true; desenha(); };
    if (cn) cn.onclick = () => { editando = false; desenha(); };
    if (sv) sv.onclick = () => age(async () => { const r = await api('PATCH', `/api/admin/empresa-msgs/${cur.id}`, { texto: $('#ap_t').value, assunto: cur.assunto || undefined }); cur.texto = $('#ap_t').value; cur.opiniao = null; cur.opiniaoOff = false; cur.juiz = { aprovado: !!r.juiz.aprovado, motivos: (r.juiz.motivos || []).map(x => ({ codigo: x.codigo, titulo: x.titulo, detalhe: x.detalhe })) }; cur.aprovavel = cur.juiz.aprovado && !cur.pode; editando = false; desenha(); });
    if (!cur.opiniao && !cur.opiniaoOff && !editando) {
      const alvo = cur;
      api('POST', `/api/admin/empresa-msgs/${alvo.id}/opiniao`, {}).then(r => { if (r.opiniao) alvo.opiniao = r.opiniao; else alvo.opiniaoOff = true; if (L[i] === alvo && !editando) desenha(); }).catch(() => { alvo.opiniaoOff = true; const p = document.getElementById('ap_op'); if (p && L[i] === alvo) p.textContent = 'Segunda opinião (IA) indisponível agora. A decisão segue com o Juiz e com você.'; });
    }
    document.onkeydown = ev2 => {
      if (editando || /^(INPUT|TEXTAREA|SELECT)$/.test((ev2.target || {}).tagName || '') || ev2.ctrlKey || ev2.metaKey || ev2.altKey) return;
      const k = ev2.key.toLowerCase();
      if (k === 'a' && ok && !ok.disabled) { eu(ev2); ok.click(); } else if (k === 'd' && no) { eu(ev2); no.click(); } else if ((k === 's' || k === 'arrowright') && sk) { eu(ev2); sk.click(); }
    };
  };
  window.addEventListener('hashchange', fim, { once: true });
  desenha();
}
async function vAdmFila() {
  adminShell('resumo', '<div class="sk"></div>');
  const carrega = async () => { const [it, en, rt] = await Promise.all([api('GET', '/api/admin/interagir/fila'), api('GET', '/api/admin/envio/fila'), api('GET', '/api/admin/retomadas').catch(() => ({ itens: [], total: 0, aguardando_data: 0 }))]); desenha(it, en, rt); };
  const desenha = (it, en, rt) => {
    const L = en.itens, prontos = L.filter(x => x.ok && x.liberado), esperando = L.filter(x => x.ok && !x.liberado).length;
    const aguardaRede = L.filter(x => !x.ok && /^Aguardando a interação/.test(x.motivo || '')).length, aten = L.filter(x => !x.ok && !/^Aguardando a interação/.test(x.motivo || ''));
    const ig = it.itens.filter(x => x.rede === 'instagram').length, fb = it.itens.length - ig, MAX = 10;
    const kpi = (t, v, d) => `<div class="kpi"><b>${v}</b><span>${t} · ${d}</span></div>`;
    const cont = `<div class="kpis">${kpi('Instagram', ig, 'na fila')}${kpi('Facebook', fb, 'na fila')}${kpi('WhatsApp hoje', `${en.enviadas_hoje}/${en.limite}`, `${en.restante} podem sair agora`)}</div><p class="small muted">${it.feitas_24h} empresa(s) concluídas nas redes nas últimas 24 h${aguardaRede ? ` · ${aguardaRede} mensagem(ns) de WhatsApp esperam a interação nas redes` : ''}${en.horario_ok ? '' : ' · <b>fora do horário comercial (8h às 20h)</b>'}</p>`;
    const cRede = x => `<div class="adm-msg fcard" data-k="rede" data-e="${esc(x.empresa_id)}" data-r="${esc(x.rede)}" data-t="${esc(x.task_id)}"><div class="row between" style="gap:8px"><a class="adm-lk" href="#/admin/agente/${esc(x.empresa_id)}?de=interagir"><b>${esc(x.empresa)}</b> ›</a><span class="pill">${x.rede === 'instagram' ? 'Instagram' : 'Facebook'} · ${x.tipos.includes('comentar') ? 'curtir e comentar' : 'curtir'}</span></div><p class="small muted" style="margin-top:2px">${esc(x.cidade || '')}${x.post_url ? ' · publicação real encontrada' : ' · sem publicação encontrada: abra o perfil'}</p>
      <div class="adm-act"><a class="btn btn-green btn-sm" href="${esc(x.post_url || x.alvo_url)}" target="_blank" rel="noopener">1. ${x.post_url ? 'Abrir a publicação' : 'Abrir o perfil'} ↗</a></div>
      ${x.rede === 'instagram' ? `<label class="f">Sobre o que é a publicação? (um detalhe real)</label><input class="fpu" maxlength="120" value="${esc(x.publicacao)}" placeholder="ex.: a inauguração da nova unidade"><div class="adm-act" style="margin-top:8px"><button class="btn btn-ghost btn-sm" data-f="buscar">Buscar publicação recente</button></div>` : ''}
      ${x.tipos.includes('comentar') ? `<label class="f">Comentário (edite se quiser)</label><textarea class="fco" rows="3" maxlength="400">${esc(x.comentario)}</textarea><div class="adm-act" style="margin-top:8px"><button class="btn btn-ghost btn-sm" data-f="copiar-co">Copiar comentário</button></div>` : ''}
      <p class="err ferr" role="alert"></p><div class="adm-act"><button class="btn btn-dark btn-sm" data-f="feito">2. Já curti${x.tipos.includes('comentar') ? ' e comentei' : ''} ✓</button><button class="btn btn-ghost btn-sm" data-f="pular">Pular</button></div></div>`;
    const cWa = x => `<div class="adm-msg fcard" data-k="wa" data-m="${esc(x.id)}"><div class="row between" style="gap:8px"><a class="adm-lk" href="#/admin/agente/${esc(x.empresa_id)}?de=envio"><b>${esc(x.empresa)}</b> ›</a><span class="pill gold">WhatsApp</span></div><p class="small muted" style="margin-top:2px">${esc(x.telefone)}</p>
      <div class="adm-msgt">${esc(x.texto)}</div>
      <div class="adm-act"><a class="btn btn-green btn-sm" href="${esc(x.link)}" target="_blank" rel="noopener">1. Abrir no WhatsApp ↗</a></div>
      <p class="err ferr" role="alert"></p><div class="adm-act"><button class="btn btn-dark btn-sm" data-f="enviei">2. Já enviei ✓</button><button class="btn btn-ghost btn-sm" data-f="copiar-wa">Copiar texto</button><button class="btn btn-ghost btn-sm" data-f="descartar">Descartar</button><button class="btn btn-ghost btn-sm" data-f="parar">Pediu para parar</button></div></div>`;
    const cRet = x => `<div class="adm-msg fcard" data-k="ret" data-id="${esc(x.id)}"><div class="row between" style="gap:8px"><a class="adm-lk" href="#/admin/agente/${esc(x.empresa_id)}?de=fila"><b>${esc(x.empresa)}</b> ›</a><span class="pill ${x.dias_atraso > 7 ? 'red' : 'gold'}">${x.dias_atraso ? x.dias_atraso + ' dia(s) de atraso' : 'combinado para hoje'}</span></div>
      <p class="small muted">${esc([x.cidade, x.contato, x.telefone].filter(Boolean).join(' · '))}</p>
      <p class="small">Disseram em ${dtt(x.pedida_em)}: <i>${esc(x.resposta)}</i>${x.resumo ? '<br>' + esc(x.resumo) : ''}</p>
      <p class="err ferr" role="alert"></p><div class="adm-act"><a class="btn btn-green btn-sm" href="#/admin/agente/${esc(x.empresa_id)}?de=fila">1. Abrir a ficha</a><button class="btn btn-dark btn-sm" data-f="ret-feita">2. Já retomei ✓</button><button class="btn btn-ghost btn-sm" data-f="ret-adiar">Adiar 30 dias</button><button class="btn btn-ghost btn-sm" data-f="ret-fim">Não retomar</button></div></div>`;
    const sec = (tit, n, html, mais) => `<div class="adm-h"><h3>${tit}</h3><span class="pill ${n ? 'gold' : 'green'}">${n}</span></div>${html ? `<div class="adm-fila">${html}</div>` : '<div class="adm-vazio card">Nada por aqui.</div>'}${mais > 0 ? `<p class="small muted" style="margin-top:8px">+ ${mais} depois destes.</p>` : ''}`;
    const atenc = aten.length ? `<div class="adm-h"><h3>Precisam de atenção</h3><span class="pill red">${aten.length}</span></div><div class="card">${aten.map(x => `<div class="adm-kv" style="display:block"><a href="#/admin/agente/${esc(x.empresa_id)}"><b>${esc(x.empresa)}</b></a><div class="small muted">${esc(x.motivo)}</div></div>`).join('')}</div>` : '';
    adminShell('resumo', `<div class="adm-hello"><div><h2>Fila do dia</h2><p>Um toque por cartão. Nada é enviado por aqui: você abre o aplicativo, faz a ação e confirma. O sistema confia no seu "Já". Quem pediu para parar sai de todas as filas.</p></div></div>${cont}
      ${sec('1. Interagir nas redes', it.itens.length, it.itens.slice(0, MAX).map(cRede).join(''), it.itens.length - MAX)}
      ${sec('2. Enviar WhatsApp', prontos.length, prontos.slice(0, MAX).map(cWa).join(''), prontos.length - MAX)}${esperando ? `<p class="small muted" style="margin-top:8px">${esperando} mensagem(ns) ficam para amanhã por causa do limite diário.</p>` : ''}${sec('3. Retomar contato', rt.total, rt.itens.slice(0, MAX).map(cRet).join(''), rt.total - MAX)}<p class="small muted" style="margin-top:8px">${rt.aguardando_data ? rt.aguardando_data + ' empresa(s) pediram para falar depois e voltam aqui na data' + (rt.proxima_em ? ' (a próxima em ' + dtt(rt.proxima_em) + ')' : '') + '. ' : ''}O sistema só lembra: o WhatsApp só permite uma nova mensagem a quem não escreveu nas últimas 24 h com um modelo aprovado pela Meta, e ainda não há modelo de retomada. Retome pelo seu meio e marque "Já retomei".</p>${atenc}`);
    $$('[data-f]').forEach(b => b.onclick = () => {
      const card = b.closest('.fcard'), er = card.querySelector('.ferr'), f = b.dataset.f, val = c => { const el = card.querySelector(c); return el ? el.value : ''; };
      const depois = async msg => { toast(msg); await carrega(); };
      if (f === 'copiar-co') { copy(val('.fco'), 'Comentário copiado'); return; }
      if (f === 'copiar-wa') { const x = prontos.find(y => y.id === card.dataset.m); copy(x ? x.texto : '', 'Mensagem copiada'); return; }
      if (card.dataset.k === 'ret') {
        const rid = card.dataset.id;
        if (f === 'ret-feita') return run(b, async () => { await api('POST', `/api/admin/retomadas/${rid}/feita`, {}); await depois('Registrado'); }, er);
        if (f === 'ret-adiar') return run(b, async () => { await api('POST', `/api/admin/retomadas/${rid}/adiar`, { dias: 30 }); await depois('Adiado por 30 dias'); }, er);
        if (f === 'ret-fim') { if (confirm('Não retomar esta empresa? O lembrete some e nada mais é feito por ela.')) run(b, async () => { await api('POST', `/api/admin/retomadas/${rid}/encerrar`, {}); await depois('Encerrado'); }, er); return; }
      }
      if (card.dataset.k === 'rede') {
        const base = `/api/admin/interagir/${card.dataset.e}/${card.dataset.r}`;
        if (f === 'buscar') return run(b, async () => { await api('POST', `/api/admin/interacoes/${card.dataset.t}/publicacao`, {}); await depois('Publicação encontrada'); }, er);
        if (f === 'feito') return run(b, async () => { await api('POST', base + '/concluir', { publicacao: val('.fpu'), texto: val('.fco') }); await depois('Registrado'); }, er);
        if (f === 'pular') { if (confirm('Pular esta empresa? O WhatsApp dela será liberado sem mencionar interação.')) run(b, async () => { await api('POST', base + '/pular', {}); await depois('Pulada'); }, er); return; }
      } else {
        const id = card.dataset.m;
        if (f === 'parar' && !confirm('Registrar que esta empresa pediu para parar? Ela sai de todos os canais e filas, para sempre.')) return;
        if (f === 'descartar' && !confirm('Descartar esta mensagem? Ela não será enviada.')) return;
        const rota = { enviei: 'envio/' + id + '/enviei', parar: 'envio/' + id + '/parar', descartar: 'empresa-msgs/' + id + '/descartar' }[f];
        if (rota) run(b, async () => { await api('POST', '/api/admin/' + rota, {}); await depois(f === 'enviei' ? 'Registrado' : 'Feito'); }, er);
      }
    });
  };
  try { await carrega(); } catch (e) { adminShell('resumo', `<p class="err">${esc(e.message || 'Erro ao carregar')}</p>`); }
}

/* Tela do DPO: o que o sistema guarda, pedidos de titulares, lista de saida, retencao e busca de titular. So le e organiza; nao decide nada. */
async function vAdmDpo() {
  adminShell('dpo', '<div class="sk"></div>');
  let d; try { d = await api('GET', '/api/admin/dpo'); } catch (e) { return adminShell('dpo', `<p class="err" style="display:block">${esc(e.message || 'Erro ao carregar')}</p>`); }
  const dt = i => (i ? new Date(i).toLocaleString('pt-BR') : '–'), n = x => Number(x || 0).toLocaleString('pt-BR');
  const AC = { 'empresa.anonimizar': 'Empresa anonimizada', 'empresa.retencao': 'Limpeza por prazo', 'empresa.mesclar': 'Cadastros mesclados', 'empresa.parar_global': 'Pedido de parar', 'exclusao.atendida': 'Exclusão (Meta) marcada como atendida', 'empresa.dpo_busca': 'Busca de titular' };
  const ex = d.exclusoes, sc = d.lista_de_saida.por_canal;
  adminShell('dpo', `<div class="adm-hello"><div><h2>Privacidade (DPO)</h2><p>O que o sistema guarda, pedidos de titulares e prazos. Esta tela só mostra e organiza: quem decide é o DPO.</p></div></div>
  <div class="kpis"><div class="kpi"><b>${ex.pendentes}</b><span>Pedidos de exclusão em aberto</span></div><div class="kpi"><b>${n(d.lista_de_saida.total)}</b><span>Na lista de saída</span></div><div class="kpi"><b>${n(d.retencao.elegiveis)}</b><span>Aguardando anonimização por prazo</span></div><div class="kpi"><b>${n(d.doacoes_com_documento)}</b><span>Doações com CPF/CNPJ guardado</span></div></div>
  <div class="card"><h3>Buscar um titular</h3><p class="small muted">Digite e-mail, telefone, CNPJ/CPF ou nome para ver onde essa pessoa ou empresa aparece. Os dados saem mascarados. A consulta em si não é gravada, só o fato de a busca ter sido feita.</p><div class="row" style="gap:8px;flex-wrap:wrap"><input id="dp_q" placeholder="e-mail, telefone, CNPJ/CPF ou nome" style="flex:1;min-width:200px" autocomplete="off"><button class="btn btn-green" id="dp_b">Buscar</button></div><p class="err" id="dp_er" role="alert"></p><div id="dp_r"></div></div>
  <div class="card"><h3>Pedidos de exclusão de dados (Meta)</h3>${ex.itens.length ? `<div class="adm-list">${ex.itens.map(x => `<div class="adm-row"><span>${dt(x.em)} · código ${esc(x.codigo)}</span><span class="pill ${x.status === 'atendida' ? 'green' : 'red'}">${x.status === 'atendida' ? 'Atendido em ' + dt(x.atendida_em) : 'Em aberto há ' + x.dias_em_aberto + ' dia(s)'}</span></div>`).join('')}</div>` : '<p class="muted">Nenhum pedido recebido.</p>'}<p class="small muted" style="margin-top:8px">O sistema não apaga nada sozinho por esses pedidos. A equipe trata e dá baixa em <a href="#/admin/redes">Caixa > Redes sociais</a>, conforme a orientação do DPO.</p></div>
  <div class="card"><h3>Lista de saída</h3><p class="small">${Object.keys(sc).length ? Object.keys(sc).map(k => `${esc(k)}: <b>${n(sc[k])}</b>`).join(' · ') : 'Vazia.'}</p><p class="small muted">Quem pediu para parar. É guardada de propósito para impedir novo contato e nunca é apagada pelo sistema.</p></div>
  <div class="card"><h3>Prazo de guarda das empresas</h3><p class="small">${d.retencao.automatica ? 'Limpeza automática <b>ligada</b>' : 'Limpeza automática <b>desligada</b>'}: cadastros que recusaram ou pediram para sair há mais de <b>${d.retencao.dias}</b> dias. Aguardando agora: <b>${n(d.retencao.elegiveis)}</b>.</p><p class="small muted">Ajuste o prazo e a limpeza automática em <a href="#/admin/agente">Empresas</a> > Ajustes do agente.</p></div>
  <div class="card"><h3>O que o sistema guarda</h3><div class="adm-list">${d.inventario.map(x => `<div class="adm-row" style="display:block"><div class="row between" style="gap:8px;flex-wrap:wrap"><b>${esc(x.dado)}</b><span class="pill">${n(x.registros)} registro(s)</span></div><div class="small muted">Onde: ${esc(x.onde)} · Guarda: ${esc(x.retencao)}</div></div>`).join('')}</div></div>
  <div class="card"><h3>Registros a conferir</h3><p class="small">Sem data de consentimento: <b>${n(d.sem_registro_de_consentimento.doacoes)}</b> doação(ões) e <b>${n(d.sem_registro_de_consentimento.amigos)}</b> Amigo(s).</p>${d.indicacoes_por_base_legal.length ? `<p class="small">Indicações por base legal registrada: ${d.indicacoes_por_base_legal.map(b => esc(b.base) + ' (<b>' + n(b.total) + '</b>)').join('; ')}.</p>` : ''}</div>
  <div class="card"><h3>Atividade recente de privacidade</h3>${d.atividade.length ? `<div class="adm-list">${d.atividade.map(a => `<div class="adm-row"><span>${esc(AC[a.acao] || a.acao)}${a.nome ? ' · ' + esc(a.nome) : ''}</span><span class="small muted">${dt(a.quando)}</span></div>`).join('')}</div>` : '<p class="muted">Nada registrado ainda.</p>'}</div>`);
  const busca = () => run($('#dp_b'), async () => {
    const q = $('#dp_q').value.trim(); if (q.length < 4) throw new Error('Digite ao menos 4 caracteres.');
    const r = await api('GET', '/api/admin/dpo/buscar?q=' + encodeURIComponent(q));
    const bloco = (tit, itens, f) => itens.length ? `<h4 style="margin:12px 0 4px">${tit} (${itens.length})</h4><div class="adm-list">${itens.map(f).join('')}</div>` : '';
    $('#dp_r').innerHTML = r.total ? bloco('Empresas', r.empresas, e => `<div class="adm-row" style="display:block"><a href="#/admin/agente/${e.id}"><b>${esc(e.nome)}</b></a> <span class="pill">${esc(e.status)}</span><div class="small muted">${[e.cidade, e.email, e.telefone].filter(Boolean).map(esc).join(' · ')} · ${e.mensagens} mensagem(ns)</div></div>`)
      + bloco('Amigos', r.amigos, e => `<div class="adm-row" style="display:block"><b>${esc(e.nome)}</b> <span class="pill">${esc(e.tipo)} · ${esc(e.status)}</span><div class="small muted">${[e.email, e.whatsapp].filter(Boolean).map(esc).join(' · ')}</div></div>`)
      + bloco('Indicações', r.indicacoes, e => `<div class="adm-row" style="display:block"><b>${esc(e.nome)}</b> <span class="pill">${esc(e.estagio)}</span><div class="small muted">Base legal: ${esc(e.base_legal)} · ${[e.email, e.whatsapp].filter(Boolean).map(esc).join(' · ')}</div></div>`)
      + bloco('Doações', r.doacoes, e => `<div class="adm-row" style="display:block"><b>${esc(e.codigo)}</b> ${esc(e.nome || '')} <span class="pill">${esc(e.status)}</span><div class="small muted">${[e.email, e.whatsapp].filter(Boolean).map(esc).join(' · ')} · ${dt(e.em)}</div></div>`)
      + bloco('Redes sociais', r.redes, e => `<div class="adm-row" style="display:block"><b>${esc(e.autor || '')}</b> <span class="pill">${esc(e.plataforma)}</span><div class="small muted">${esc(e.status)} · ${dt(e.em)}</div></div>`)
      + bloco('Lista de saída', r.lista_de_saida, e => `<div class="adm-row"><span>${esc(e.canal)}${e.motivo ? ' · ' + esc(e.motivo) : ''}</span><span class="small muted">${dt(e.em)}</span></div>`)
      : '<p class="muted">Nada encontrado.</p>';
  }, $('#dp_er'));
  $('#dp_b').onclick = busca; $('#dp_q').onkeydown = ev => { if (ev.key === 'Enter') busca(); };
}

/* Qualidade dos dados: completude do cadastro, problemas e possiveis duplicadas. So detecta e revisa: nada e apagado nem mesclado aqui */
async function vAdmQualidade() {
  adminShell('qualidade', '<div class="sk"></div>');
  const ST = { nova: 'Nova', analisada: 'Analisada', rascunho: 'Rascunho', contatada: 'Contatada', interessada: 'Interessada', apoiadora: 'Apoiadora', recusada: 'Recusada', suprimida: 'Lista de saída' };
  const carrega = async () => {
    let q; try { q = await api('GET', '/api/admin/qualidade'); } catch (e) { return adminShell('qualidade', `<p class="err" style="display:block">${esc(e.message || 'Erro ao carregar')}</p>`); }
    const barra = c => `<div class="adm-row" style="display:block"><div class="row between" style="gap:8px"><span>${esc(c.rotulo)}</span><b>${c.pct.toLocaleString('pt-BR')}%</b></div><div style="height:6px;border-radius:3px;background:var(--a-line,#e4e4e4);margin-top:4px"><div style="height:6px;border-radius:3px;width:${Math.min(100, c.pct)}%;background:var(--a-green,#2e7d4f)"></div></div><span class="small muted">${c.n.toLocaleString('pt-BR')} de ${q.total.toLocaleString('pt-BR')}</span></div>`;
    const grupo = g => `<div class="card" data-g="${g.id}"><div class="row between" style="flex-wrap:wrap;gap:6px"><div>${g.razoes.map(r => `<span class="pill ${g.forca === 'forte' ? 'red' : 'gold'}">${esc(r.rotulo)}</span>`).join(' ')}</div><span class="small muted">${g.forca === 'forte' ? 'Muito provável' : 'Possível'} · ${g.empresas.length} cadastros</span></div><div class="adm-list" style="margin-top:8px">${g.empresas.map(e => `<div class="adm-row" style="display:block"><a href="#/admin/agente/${e.id}"><b>${esc(e.nome)}</b></a> <span class="pill">${esc(ST[e.status] || e.status)}</span><div class="small muted">${[e.cidade, e.telefone, e.email, e.site, e.instagram].filter(Boolean).map(esc).join(' · ') || 'Sem dados de contato'} · ${e.mensagens} mensagem(ns) · cadastrada em ${e.criada_em ? new Date(e.criada_em).toLocaleDateString('pt-BR') : '–'}</div></div>`).join('')}</div><div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn btn-sm" data-mg="${g.empresas.map(e => e.id).join(',')}">Mesclar...</button><button class="btn btn-ghost btn-sm" data-ign="${g.empresas.map(e => e.id).join(',')}">Não é duplicada</button></div></div>`;
    adminShell('qualidade', `<div class="adm-hello"><div><h2>Qualidade dos dados</h2><p>${q.total.toLocaleString('pt-BR')} empresa(s) no cadastro · ${q.total_grupos} grupo(s) com possível duplicidade</p></div></div>
    <div class="kpis"><div class="kpi"><b>${q.total_grupos}</b><span>Grupos suspeitos</span></div><div class="kpi"><b>${q.forte}</b><span>Muito prováveis</span></div><div class="kpi"><b>${q.empresas_em_grupos}</b><span>Cadastros envolvidos</span></div></div>
    <div class="card"><h3>Completude do cadastro</h3><div class="adm-list">${q.completude.map(barra).join('')}</div></div>
    <div class="card"><h3>Problemas</h3><div class="adm-list">${q.problemas.map(p => `<div class="adm-row" style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>${esc(p.rotulo)}</span><b>${p.n.toLocaleString('pt-BR')}</b></div>`).join('')}</div></div>
    <div class="card"><h3>Propensão a doação e redes grandes</h3><p class="small muted">Relatórios de revisão humana usados para ordenar a fila de WhatsApp (nunca excluem empresas).</p><div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><button class="btn btn-sm" id="q_cat">Ver painel de propensão</button><button class="btn btn-sm" id="q_redes">Ver redes grandes</button></div></div>
    <div class="notice">Nada é mesclado automaticamente. Para juntar cadastros, use <b>Mesclar...</b>: você escolhe a ficha que fica, vê a prévia e confirma. A mesclagem não pode ser desfeita. ${q.chaves_compartilhadas ? `${q.chaves_compartilhadas} dado(s) repetido(s) em mais de 30 cadastros (como uma central de atendimento) foram ignorados na comparação.` : ''}</div>
    <h3 style="margin-top:14px">Possíveis duplicadas${q.total_grupos > q.grupos.length ? ` <span class="small muted">(mostrando ${q.grupos.length} de ${q.total_grupos})</span>` : ''}</h3>
    ${q.grupos.length ? q.grupos.map(grupo).join('') : '<p class="muted">Nenhuma possível duplicada encontrada.</p>'}`);
    const mesclar = ids => {
      const g = (q.grupos.find(x => x.empresas.map(e => e.id).join(',') === ids) || {}).empresas || [];
      if (g.length < 2) return;
      const ROTC = { site: 'Site', site_host: 'Endereço do site', cidade: 'Cidade', categoria: 'Categoria', contato_nome: 'Nome do contato', contato_cargo: 'Cargo do contato', email: 'E-mail', telefone: 'Telefone', instagram: 'Instagram', facebook: 'Facebook', cnpj: 'CNPJ', place_id: 'Local no Google', campanha: 'Campanha', nota: 'Nota', resumo: 'Resumo da análise', resumo_fonte: 'Fonte do resumo', resumo_em: 'Data do resumo', resumo_modo: 'Modo do resumo', afinidade: 'Afinidade', afinidade_detalhe: 'Detalhe da afinidade', amigo_id: 'Amigo ligado' };
      sheet('Mesclar cadastros duplicados', `<p class="small muted">Escolha a ficha que <b>fica</b>. As outras são esvaziadas e o histórico delas (mensagens, doações, interações) passa para a que fica. <b>Isso não pode ser desfeito.</b> Você verá uma prévia antes de confirmar.</p>
      <div class="adm-list" id="mg_l">${g.map((e, i) => `<label class="adm-row chk" style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="mg_k" value="${e.id}" ${i === 0 ? 'checked' : ''}><span><b>${esc(e.nome)}</b> <span class="small muted">${esc([e.cidade, e.telefone, e.email].filter(Boolean).join(' · '))} · ${e.mensagens} mensagem(ns)</span></span></label>`).join('')}</div>
      <p class="err" id="mg_er" role="alert"></p><div id="mg_pv"></div>
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn" id="mg_prev">Ver a prévia</button></div>`);
      const manter = () => (document.querySelector('input[name=mg_k]:checked') || {}).value;
      document.querySelectorAll('input[name=mg_k]').forEach(r => { r.onchange = () => { $('#mg_pv').innerHTML = ''; }; });
      $('#mg_prev').onclick = () => run($('#mg_prev'), async () => {
        const k = manter(), rem = g.map(e => e.id).filter(x => x !== k);
        const p = await api('POST', '/api/admin/qualidade/mesclar/previa', { manter: k, remover: rem });
        const mv = Object.keys(p.mover).filter(x => p.mover[x] > 0).map(x => `${p.mover[x]} ${x.replace(/_/g, ' ')}`).join(', ') || 'nada para mover';
        $('#mg_pv').innerHTML = `<div class="card" style="margin-top:10px"><h3>Prévia</h3>
          <p class="small">Fica: <b>${esc(p.mantida.nome)}</b> · será esvaziada: ${p.removidas.map(r => '<b>' + esc(r.nome) + '</b>').join(', ')}</p>
          <p class="small">Passa para a ficha que fica: <b>${esc(mv)}</b>. Status final: <b>${esc(p.status_final)}</b>.</p>
          ${p.preenche.length ? `<p class="small">Campos vazios que serão preenchidos: ${p.preenche.map(x => esc(ROTC[x.campo] || x.campo) + (x.valor ? ' (' + esc(x.valor) + ')' : '')).join('; ')}.</p>` : ''}
          ${p.conflitos.length ? `<p class="small"><b>Dados diferentes (vale o da ficha que fica; o outro é descartado):</b></p><ul class="small">${p.conflitos.map(x => `<li>${esc(ROTC[x.campo] || x.campo)}: fica “${esc(x.mantida)}”, descartado “${esc(x.descartada)}”</li>`).join('')}</ul>` : ''}
          ${p.avisos.map(a => `<div class="notice">${esc(a)}</div>`).join('')}
          ${p.bloqueios.length ? p.bloqueios.map(a => `<p class="err" style="display:block">${esc(a)}</p>`).join('') : `<label class="chk" style="margin-top:10px"><input type="checkbox" id="mg_ok"><span>Entendo que a mesclagem não pode ser desfeita.</span></label><div class="row" style="gap:8px;margin-top:10px"><button class="btn btn-green" id="mg_go" disabled>Mesclar agora</button></div>`}</div>`;
        const ok = $('#mg_ok'), go = $('#mg_go');
        if (ok) ok.onchange = () => { go.disabled = !ok.checked; };
        if (go) go.onclick = () => run(go, async () => { const r = await api('POST', '/api/admin/qualidade/mesclar', { manter: k, remover: rem, token: p.token, confirmo: true }); closeSheet(); toast(`Mesclado: ${r.mescladas} ficha(s) na ficha que fica`); carrega(); }, $('#mg_er'));
      }, $('#mg_er'));
    };
    document.querySelectorAll('[data-mg]').forEach(b => { b.onclick = () => mesclar(b.dataset.mg); });
    document.querySelectorAll('[data-ign]').forEach(b => { b.onclick = () => run(b, async () => { await api('POST', '/api/admin/qualidade/ignorar', { ids: b.dataset.ign.split(',') }); toast('Marcado como não duplicada'); carrega(); }); });
    const qCat = $('#q_cat'); if (qCat) qCat.onclick = () => go('#/admin/propensao');
    const qRedes = $('#q_redes'); if (qRedes) qRedes.onclick = () => run(qRedes, async () => {
      const r = await api('GET', '/api/admin/empresas/redes-grandes');
      const linhas = r.redes.map(g => `<div class="adm-row" style="display:block"><div class="row between" style="gap:8px"><span><b>${esc(g.marca)}</b></span><b>${g.empresas.toLocaleString('pt-BR')}</b></div><p class="small muted">Exemplo: ${esc(g.exemplo)}${g.cidades.length ? ' · ' + g.cidades.map(esc).join(', ') : ''}</p></div>`).join('');
      sheet('Redes grandes (filial de marca, não é prioridade no WhatsApp)', `<p class="small muted">Nome repetido ${r.limiar}+ vezes na base, só para ORDENAR a fila (nunca exclui). ${r.considerado.toLocaleString('pt-BR')} empresa(s) considerada(s), ${r.redes.length} marca(s) encontrada(s).</p><div class="adm-list" style="margin-top:8px">${linhas || '<p class="muted">Nenhuma rede grande encontrada.</p>'}</div>`);
    });
  };
  carrega();
}

/* Propensao a doacao: tela dedicada (menu Empresas > Propensao a doacao). So leitura e ORDENACAO da fila de
   WhatsApp; nenhuma empresa e excluida por categoria. O botao "Ver estas empresas" de cada categoria leva
   para a lista de Empresas ja filtrada (acao direta, nao so um numero na tela). */
async function vAdmPropensao() {
  adminShell('propensao', '<div class="sk"></div>');
  let r; try { r = await api('GET', '/api/admin/empresas/categorias'); } catch (e) { return adminShell('propensao', `<p class="err" style="display:block">${esc(e.message || 'Erro ao carregar')}</p>`); }
  const geral = r.categorias.find(c => c.id === 'comercio_servico_geral') || { empresas: 0, porque: '' };
  const naoComercial = r.categorias.find(c => c.id === 'outras') || { empresas: 0 };
  const reconhecidas = r.categorias.filter(c => c.id !== 'outras' && c.id !== 'comercio_servico_geral');
  const altaN = reconhecidas.filter(c => c.hipotese === 'alta' || c.hipotese === 'alta-media').reduce((s, c) => s + c.empresas, 0);
  const comCategoria = r.considerado - naoComercial.empresas;
  const pct = n => (r.considerado ? Math.round(1000 * n / r.considerado) / 10 : 0);
  const max = Math.max(1, ...reconhecidas.map(c => c.empresas), geral.empresas);
  const barraCat = c => {
    const idx = TIERS_PROP.indexOf(c.hipotese), cor = RAMP_PROP[idx < 0 ? RAMP_PROP.length - 1 : idx];
    const w = Math.max(2, Math.round(100 * c.empresas / max));
    return `<div class="adm-row" style="display:block"><div class="row between" style="gap:8px"><span><b>${esc(c.rotulo)}</b> <span class="pill" style="background:${cor}26;color:${cor}">${esc(TIER_ROTULO_PROP[c.hipotese] || c.hipotese)}</span></span><b>${c.empresas.toLocaleString('pt-BR')}</b></div><div style="height:8px;border-radius:4px;background:var(--a-line,#e4e4e4);margin-top:6px"><div style="height:8px;border-radius:4px;width:${w}%;background:${cor}"></div></div><p class="small muted" style="margin:6px 0 0">${esc(c.porque)}</p>${(c.exemplos || []).length ? `<p class="small muted">Exemplos: ${c.exemplos.map(esc).join(' · ')}</p>` : ''}${c.empresas ? `<button class="btn btn-ghost btn-sm" data-vercat="${esc(c.id)}" style="margin-top:8px">Ver estas empresas</button>` : ''}</div>`;
  };
  const kpis = `<div class="kpis"><div class="kpi"><b>${r.considerado.toLocaleString('pt-BR')}</b><span>Empresas consideradas</span></div><div class="kpi"><b>${pct(comCategoria)}%</b><span>Com categoria (reconhecida ou genérica)</span></div><div class="kpi"><b>${altaN.toLocaleString('pt-BR')}</b><span>Alta propensão (${pct(altaN)}%)</span></div><div class="kpi"><b>${geral.empresas.toLocaleString('pt-BR')}</b><span>Comércio/serviço genérico (${pct(geral.empresas)}%)</span></div></div>`;
  const legenda = `<div class="row" style="gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap"><span class="small muted">Propensão:</span>${TIERS_PROP.map((t, i) => `<span class="small" style="display:inline-flex;align-items:center;gap:4px"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${RAMP_PROP[i]}"></i>${TIER_ROTULO_PROP[t]}</span>`).join('')}</div>`;
  adminShell('propensao', `<div class="adm-hello"><div><h2>Propensão a doação</h2><p>Classificação pelo nome da empresa, só para ORDENAR a fila de WhatsApp (nunca exclui ninguém). Toda empresa comercial sai com uma categoria.</p></div></div>
  ${kpis}${legenda}
  <div class="card" style="margin-top:12px"><h3>Categorias reconhecidas por palavra do nome</h3><div class="adm-list" style="margin-top:8px">${reconhecidas.map(barraCat).join('')}</div></div>
  <div class="card" style="margin-top:12px"><h3>Comércio ou serviço genérico</h3><p class="small muted">Nome sem palavra de ramo reconhecida (muitas vezes é uma marca própria). Entra na fila com propensão neutra, não fica de fora.</p><div class="adm-list" style="margin-top:8px">${barraCat(geral)}</div></div>
  ${naoComercial.empresas ? `<p class="small muted" style="margin-top:10px">${naoComercial.empresas.toLocaleString('pt-BR')} cadastro(s) (${pct(naoComercial.empresas)}%) são órgão público ou de classe — fora do alcance comercial desta classificação.</p>` : ''}`);
  $$('[data-vercat]').forEach(b => b.onclick = () => {
    const id = b.dataset.vercat, cat = r.categorias.find(c => c.id === id);
    agFiltro = 'cat:' + id; agFiltroRotulo = cat ? cat.rotulo : id; go('#/admin/agente');
  });
}

/* Acompanhamento da geracao de rascunhos em tempo real: a tela consulta o painel de poucos em poucos segundos enquanto estiver aberta e visivel */
async function vAdmRascunhos() {
  adminShell('rascunhos', '<div class="sk"></div>');
  const GN = ['Site e Instagram', 'Site ou Instagram', 'Sem site nem Instagram'], RES = { criado: ['Criado', 'green'], generico: ['Modelo genérico', 'gold'], falhou: ['Falhou', 'red'], pulado: ['Pulado', ''] };
  const num = n => (n == null ? '–' : Number(n).toLocaleString('pt-BR')), hora = i => (i ? new Date(i).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–');
  let pausado = false, timer = null, lote = null, msgLote = '', ultimo = null, falhaRede = 0;
  const viva = () => admSeg() === 'rascunhos' && document.getElementById('pn');
  const eta = h => (h == null ? 'sem ritmo ainda' : h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : h < 48 ? String(h).replace('.', ',') + ' h' : Math.round(h / 24) + ' dias');
  const kpi = (v, t, d) => `<div class="kpi"><b>${v}</b><span>${t}${d ? ' · ' + d : ''}</span></div>`;
  const barras = serie => {
    const max = Math.max(1, ...serie.map(x => x.criados + x.falhas));
    return `<div class="pn-bars" role="img" aria-label="Rascunhos criados e falhas por hora nas últimas 24 horas">${serie.map(x => `<div class="pn-b" title="${hora(x.ate).slice(0, 5)}: ${x.criados} criados, ${x.falhas} falhas"><i class="f" style="height:${Math.round(100 * x.falhas / max)}%"></i><i class="c" style="height:${Math.round(100 * x.criados / max)}%"></i></div>`).join('')}</div>
      <div class="pn-leg"><span><i class="c"></i> Criados</span><span><i class="f"></i> Falhas</span><span class="muted">últimas 24 h, uma barra por hora (pico: ${max})</span></div>
      <details class="adm-det"><summary>Ver em tabela</summary><table class="pn-t"><tr><th>Até</th><th>Criados</th><th>Falhas</th></tr>${serie.filter(x => x.criados + x.falhas).map(x => `<tr><td>${esc(hora(x.ate).slice(0, 5))}</td><td>${x.criados}</td><td>${x.falhas}</td></tr>`).join('') || '<tr><td colspan="3">Sem atividade nas últimas 24 h.</td></tr>'}</table></details>`;
  };
  const desenha = p => {
    const e = p.estado, pr = p.prontidao, u = p.ultimas_24h, f = p.funil_24h, alertas = [];
    if (!pr.insta_instituto) alertas.push('O @ do Instagram do Instituto não está cadastrado (Ajustes): <b>nenhum rascunho de WhatsApp é gerado</b>.');
    if (!pr.ia) alertas.push('A IA não está conectada (chave ausente): as aberturas não são personalizadas e tudo sai no modelo genérico.');
    if (!pr.rotina_automatica) alertas.push('A rotina automática está desligada em Ajustes: só o lote manual gera rascunhos.');
    if (!pr.agendador) alertas.push('O agendador não está configurado (segredo do cron): a rotina só roda pelo botão.');
    const estado = lote ? ['Lote manual em andamento', 'green'] : e.rotina_rodando ? ['Rotina rodando agora', 'green'] : e.gerando_agora ? ['Gerando agora', 'green'] : ['Parado', ''];
    const grupos = p.por_grupo.map(g => `<tr><td><b>${GN[g.grupo]}</b></td><td>${num(g.elegiveis)}</td><td>${num(g.criados)}</td><td>${num(g.genericos)}</td><td>${num(g.falhas)}</td></tr>`).join('');
    const lista = (l, vazio) => l.length ? `<ul class="small" style="margin:6px 0 0 18px;line-height:1.5">${l.map(x => `<li>${esc(x.motivo)} <b>(${x.total})</b></li>`).join('')}</ul>` : `<p class="small muted" style="margin-top:6px">${vazio}</p>`;
    const feed = p.feed.length ? p.feed.map(x => { const r = RES[x.resultado] || [x.resultado, '']; return `<div class="pn-f"><span class="pn-h">${hora(x.quando)}</span><span class="pn-e"><a href="#/admin/agente/${esc(x.empresa_id)}"><b>${esc(x.empresa)}</b></a> <span class="small muted">${esc(GN[x.grupo] || '')}</span></span><span class="pill ${r[1]}">${r[0]}${x.resultado !== 'falhou' && x.juiz_ok === 0 ? ' · Juiz reprovou' : ''}</span><span class="small muted pn-m">${esc(x.motivo || '')}${x.ms != null ? (x.motivo ? ' · ' : '') + (x.ms / 1000).toFixed(1).replace('.', ',') + ' s' : ''}</span></div>`; }).join('') : '<p class="small muted">Nenhuma tentativa nas últimas 24 h. Clique em "Gerar agora" ou rode a rotina.</p>';
    $('#pn').innerHTML = `
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:6px 0 4px"><span class="pill ${estado[1]}">${estado[0]}</span><span class="pill ${pr.ia ? 'green' : 'red'}">IA ${pr.ia ? 'ligada' : 'sem chave'}</span><span class="pill ${pr.insta_instituto ? 'green' : 'red'}">@ do Instituto ${pr.insta_instituto ? 'cadastrado' : 'faltando'}</span><span class="pill ${pr.agendador ? 'green' : 'gold'}">Agendador ${pr.agendador ? 'configurado' : 'não configurado'}</span>${pr.so_com_base ? '<span class="pill gold">Só com site ou Instagram</span>' : ''}</div>
      <p class="small muted">Última rotina: ${e.ultima_rotina ? dtt(e.ultima_rotina) + ' (' + esc(e.origem_ultima || '') + (e.ms_ultima ? ', ' + (e.ms_ultima / 1000).toFixed(0) + ' s' : '') + ')' : 'nunca'} · último rascunho: ${e.ultimo_registro ? dtt(e.ultimo_registro) : 'nenhum nas últimas 24 h'}</p>
      ${alertas.length ? `<div class="notice" style="margin-top:8px"><ul class="small" style="margin:0 0 0 16px">${alertas.map(a => '<li>' + a + '</li>').join('')}</ul></div>` : ''}
      ${msgLote ? `<p class="small" role="status" style="margin-top:8px"><b>${esc(msgLote)}</b></p>` : ''}
      <div class="kpis pn-k">${kpi(num(p.elegiveis.total), 'Faltam gerar', 'elegíveis agora')}${kpi(num(u.criados + u.genericos), 'Criados', '24 h')}${kpi(num(u.genericos), 'Modelo genérico', '24 h')}${kpi(num(u.falhas + u.pulados), 'Falhas e pulados', '24 h')}${kpi(num(u.reprovados_juiz), 'Reprovados no Juiz', 'na criação, 24 h')}${kpi(String(p.velocidade.por_minuto).replace('.', ',') + '/min', 'Ritmo', u.ms_medio != null ? (u.ms_medio / 1000).toFixed(1).replace('.', ',') + ' s por empresa' : '')}${kpi(eta(p.velocidade.eta_horas), 'Tempo para zerar', 'no ritmo atual')}${kpi(num(p.teto.usados_24h) + '/' + num(p.teto.por_dia), 'Teto diário', 'restam ' + num(p.teto.restante))}</div>
      <div class="adm-h"><h3>Por grupo de prioridade</h3></div>
      <div class="card"><table class="pn-t"><tr><th>Grupo</th><th>Faltam</th><th>Criados 24 h</th><th>Genéricos</th><th>Falhas</th></tr>${grupos}</table><p class="small muted" style="margin-top:8px">A fila segue esta ordem: primeiro quem tem site e Instagram, depois um dos dois, por último nenhum. Dentro do grupo, maior afinidade primeiro.</p></div>
      <div class="adm-h"><h3>Do rascunho ao envio (24 h)</h3></div>
      <div class="card"><div class="pn-fn">${[['Gerados', f.gerados], ['Aguardando aprovação', f.aguardando_aprovacao], ['Aprovados', f.aprovados_24h], ['Descartados', f.descartados_24h], ['Enviados', f.enviados_24h]].map(x => `<div><b>${num(x[1])}</b><span>${x[0]}</span></div>`).join('')}</div><p class="small" style="margin-top:8px"><a href="#/admin/aprovar"><b>Aprovar mensagens ›</b></a> · <a href="#/admin/envio"><b>Enviar WhatsApp ›</b></a></p></div>
      <div class="adm-h"><h3>Ritmo nas últimas 24 horas</h3></div><div class="card">${barras(p.serie_24h)}</div>
      <div class="adm-h"><h3>Por que falharam</h3></div><div class="card">${lista(p.falhas_por_motivo, 'Nenhuma falha nas últimas 24 h.')}</div>
      <div class="adm-h"><h3>Genéricos em empresas que têm site ou Instagram</h3></div><div class="card">${lista(p.genericos_motivos, 'Nenhum nas últimas 24 h.')}<p class="small muted" style="margin-top:8px">Quando uma empresa com site ou Instagram sai no modelo genérico, o motivo aparece aqui (site ilegível, Instagram sem permissão de leitura, falha da IA).</p></div>
      <div class="adm-h"><h3>Ao vivo</h3><span class="pill green">últimas 40</span></div><div class="card pn-feed">${feed}</div>`;
    const lv = $('#pn_live'); if (lv) { lv.className = 'pill ' + (pausado ? 'gold' : falhaRede ? 'red' : 'green'); lv.textContent = pausado ? 'Pausado' : falhaRede ? 'Sem conexão: tentando de novo' : 'Ao vivo · ' + hora(p.atualizado_em); }
  };
  const busca = async () => {
    if (!viva()) { clearInterval(timer); return; }
    if (pausado || document.hidden) return;
    try { ultimo = await api('GET', '/api/admin/rascunhos/painel'); falhaRede = 0; desenha(ultimo); } catch (er) { falhaRede++; const lv = $('#pn_live'); if (lv) { lv.className = 'pill red'; lv.textContent = 'Sem conexão: tentando de novo'; } if (!ultimo) $('#pn').innerHTML = `<p class="err" style="display:block">${esc(er.message || 'Não foi possível carregar o painel.')}</p>`; }
  };
  const gerar = async () => {
    const b = $('#pn_gerar'), pare = $('#pn_pare'); lote = { parar: false, criados: 0, falhas: 0 }; b.style.display = 'none'; pare.style.display = '';
    try {
      const ign = [];
      for (let i = 0; i < 400 && !lote.parar && viva(); i++) {
        const r = await api('POST', '/api/admin/rascunhos-lote', { limite: 25, ignorar: ign });
        lote.criados += r.criados; lote.falhas += r.falhas.length; ign.push(...r.falhas);
        msgLote = `Lote manual: ${lote.criados} criado(s), ${lote.falhas} falha(s), restam ${r.restantes}` + (r.segundos ? ` · último passo ${r.segundos} s` : '');
        busca();
        if (r.parar || !r.restantes || (!r.criados && !r.falhas.length)) break;
      }
      msgLote = (lote.parar ? 'Lote parado. ' : 'Lote concluído. ') + `${lote.criados} criado(s), ${lote.falhas} falha(s).`;
    } catch (er) { msgLote = 'O lote parou: ' + (er.message || 'erro') + `. Criados até aqui: ${lote.criados}.`; }
    lote = null; if ($('#pn_gerar')) { $('#pn_gerar').style.display = ''; $('#pn_pare').style.display = 'none'; } busca();
  };
  adminShell('rascunhos', `<div class="adm-hello"><div><h2>Acompanhamento dos rascunhos</h2><p>Geração de mensagens de WhatsApp em tempo real: o que está sendo feito, o que falhou e por quê.</p></div><div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill green" id="pn_live" role="status" aria-live="polite">Carregando...</span><button class="btn btn-ghost btn-sm" id="pn_pausa">Pausar</button></div></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn btn-green btn-sm" id="pn_gerar">Gerar agora</button><button class="btn btn-sm" id="pn_pare" style="display:none">Parar</button><button class="btn btn-sm" id="pn_rot">Rodar a rotina agora</button><a class="btn btn-ghost btn-sm" href="#/admin/agente">Empresas</a></div>
    <p class="small muted">Nada é enviado por aqui: cada mensagem gerada passa pelo Juiz e espera a sua aprovação.</p><div id="pn"><div class="sk"></div></div>`);
  $('#pn_pausa').onclick = () => { pausado = !pausado; $('#pn_pausa').textContent = pausado ? 'Retomar' : 'Pausar'; if (pausado) { const lv = $('#pn_live'); lv.className = 'pill gold'; lv.textContent = 'Pausado'; } else busca(); };
  $('#pn_gerar').onclick = gerar; $('#pn_pare').onclick = () => { if (lote) lote.parar = true; msgLote = 'Parando ao fim do passo atual...'; };
  $('#pn_rot').onclick = () => run($('#pn_rot'), async () => { const r = await api('POST', '/api/admin/rotina/executar', {}); toast(r.ocupada ? 'Já há uma rotina rodando' : 'Rotina concluída'); busca(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && viva()) busca(); });
  await busca(); timer = setInterval(busca, 4000);
}
/* Funil e Kanban das empresas: a etapa e calculada pelos registros (ver /api/admin/funil), por isso o quadro e so de leitura. */
/* Evidencias dos envios: indicadores, grafico por dia, insights automaticos e lista com os retornos da Meta (telefone so com 4 digitos). */
const EV_CSS = `.ev-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:12px 0}.ev-kpi{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:14px}.ev-kpi b{display:block;font-size:24px}.ev-kpi span{font-size:12px;color:#6b7280}.ev-bar{height:8px;background:#e5e7eb;border-radius:4px;overflow:hidden;margin-top:8px}.ev-bar i{display:block;height:8px;background:#16a34a}.ev-grafico{display:flex;align-items:flex-end;gap:6px;height:150px;padding:10px 0;overflow-x:auto}.ev-barra{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-width:34px;height:100%}.ev-barra i{display:block;width:22px;background:#16a34a;border-radius:4px 4px 0 0;min-height:2px}.ev-barra span{font-size:11px;color:#6b7280;margin-top:4px}.ev-barra b{font-size:11px}.ev-ins li{margin:4px 0}.ev-tab td{vertical-align:top;font-size:13px}.ev-tab{min-width:1180px;border-collapse:collapse}.ev-tab th{text-align:left;font-size:12px;color:#6b7280;padding:8px;border-bottom:1px solid #e5e7eb;white-space:nowrap}.ev-tab td{padding:10px 8px;border-bottom:1px solid #f1f5f9}.ev-col-quando{white-space:nowrap;width:140px}.ev-col-tel{white-space:nowrap;width:90px}.ev-col-status{width:90px}.ev-col-id{width:200px}.ev-col-id span{display:block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:#6b7280}.ev-col-aprov{width:130px}.ev-msg{white-space:pre-wrap;min-width:340px;width:auto;color:#374151;font-size:13px;line-height:1.45}`;
function evCsv(linhas) {
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const cab = ['data_hora', 'empresa', 'cidade', 'categoria', 'telefone', 'status', 'id_meta', 'modelo', 'aprovado_por', 'mensagem'];
  return [cab.join(';')].concat(linhas.map(x => [x.enviada_em, x.empresa, x.cidade, x.categoria, x.telefone_mascarado, x.status, x.wa_id, x.modelo, x.aprovado_por, x.mensagem].map(q).join(';'))).join('\r\n');
}
async function vAdmEvidencias() {
  if (!document.getElementById('ev-css')) { const st = document.createElement('style'); st.id = 'ev-css'; st.textContent = EV_CSS; document.head.appendChild(st); }
  adminShell('evidencias', '<div class="sk"></div>');
  let dias = 7, pag = 0, busca = '';
  const desenha = async () => {
    const [r, e] = await Promise.all([
      api('GET', `/api/admin/evidencias/resumo?dias=${dias}`),
      api('GET', `/api/admin/evidencias/envios?dias=${dias}&pagina=${pag}&limite=50&busca=${encodeURIComponent(busca)}`)
    ]);
    const maxDia = Math.max(1, ...r.por_dia.map(d => d.enviadas));
    const barras = r.por_dia.length ? r.por_dia.map(d => `<div class="ev-barra" title="${esc(d.dia)}: ${d.enviadas}"><b>${d.enviadas}</b><i style="height:${Math.round(100 * d.enviadas / maxDia)}%"></i><span>${esc(d.dia.slice(5))}</span></div>`).join('') : '<p class="small muted">Nenhum envio no período.</p>';
    const pct = Math.min(100, Math.round(100 * r.enviadas_24h / r.limite_dia));
    const kpis = `<div class="ev-kpis">
      <div class="ev-kpi"><span>Enviadas nas últimas 24 h</span><b>${r.enviadas_24h}</b><small class="muted">de ${r.limite_dia} do limite</small><div class="ev-bar"><i style="width:${pct}%"></i></div></div>
      <div class="ev-kpi"><span>Enviadas no período (${r.janela.dias} dia(s))</span><b>${r.enviadas_periodo}</b></div>
      <div class="ev-kpi"><span>Falhas no período</span><b>${r.falhas_periodo}</b><small class="muted">${r.taxa_falha_pct}% dos envios</small></div>
      <div class="ev-kpi"><span>Respostas recebidas</span><b>${r.respostas.reduce((a, x) => a + x.total, 0)}</b></div>
      <div class="ev-kpi"><span>Interessadas</span><b>${(r.respostas.find(x => x.classe === 'interesse') || { total: 0 }).total}</b></div>
    </div>`;
    const ins = r.insights.length ? `<ul class="small ev-ins">${r.insights.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '';
    const motivos = r.motivos_falha.length ? `<p class="small muted" style="margin-top:8px"><b>Motivos de falha:</b> ${r.motivos_falha.map(m => `${esc(m.nome)} (${m.total})`).join(' · ')}</p>` : '';
    const aprovadores = r.por_aprovador.length ? `<p class="small muted"><b>Quem aprovou:</b> ${r.por_aprovador.map(a => `${esc(a.nome)} (${a.total})`).join(' · ')}</p>` : '';
    const linhas = e.envios.length ? e.envios.map(x => `<tr><td class="ev-col-quando">${esc(new Date(x.enviada_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</td><td><b>${esc(x.empresa)}</b><div class="small muted">${esc(x.cidade || '')}${x.categoria ? ' · ' + esc(x.categoria) : ''}</div></td><td class="ev-col-tel">${esc(x.telefone_mascarado)}</td><td class="ev-col-status"><span class="pill green">${esc(x.status)}</span></td><td class="ev-col-id"><span title="${esc(x.wa_id || '')}">${esc(x.wa_id || '—')}</span></td><td class="ev-col-aprov">${esc(x.aprovado_por)}</td><td class="ev-msg">${esc(x.mensagem)}</td></tr>`).join('') : '<tr><td colspan="7" class="muted">Nenhum envio encontrado.</td></tr>';
    const paginas = Math.max(1, Math.ceil(e.total / e.limite));
    adminShell('evidencias', `<div class="adm-hello"><div><h2>Evidências de envio</h2><p>Cada mensagem enviada pela API oficial da Meta, com quando saiu, para quem (telefone parcial), quem aprovou e o retorno da Meta.</p></div><div class="row" style="gap:8px;flex-wrap:wrap"><select id="ev_d" aria-label="Período">${[1, 7, 30, 90].map(d => `<option value="${d}" ${d === dias ? 'selected' : ''}>${d === 1 ? 'Últimas 24 h' : 'Últimos ' + d + ' dias'}</option>`).join('')}</select><button class="btn btn-ghost btn-sm" id="ev_csv">Exportar CSV</button></div></div>
      ${kpis}
      <div class="card"><h3>Envios por dia</h3><div class="ev-grafico">${barras}</div>${ins}${motivos}${aprovadores}</div>
      <div class="card" style="margin-top:12px"><div class="row between" style="gap:8px;flex-wrap:wrap"><h3>Evidências</h3><input id="ev_q" type="search" placeholder="Buscar empresa" value="${esc(busca)}" aria-label="Buscar empresa" style="max-width:260px"></div>
      <div style="overflow-x:auto"><table class="ev-tab" style="margin-top:8px"><thead><tr><th class="ev-col-quando">Quando (SP)</th><th>Empresa</th><th class="ev-col-tel">Telefone</th><th class="ev-col-status">Status</th><th class="ev-col-id">ID da Meta</th><th class="ev-col-aprov">Aprovado por</th><th>Mensagem enviada</th></tr></thead><tbody>${linhas}</tbody></table></div>
      <div class="row between" style="margin-top:10px"><button class="btn btn-ghost btn-sm" id="ev_ant" ${pag === 0 ? 'disabled' : ''}>← Anterior</button><span class="small muted">Página ${pag + 1} de ${paginas} · ${e.total} envio(s)</span><button class="btn btn-ghost btn-sm" id="ev_prox" ${pag + 1 >= paginas ? 'disabled' : ''}>Próxima →</button></div></div>`);
    $('#ev_d').onchange = () => { dias = Number($('#ev_d').value); pag = 0; desenha(); };
    $('#ev_q').onchange = () => { busca = $('#ev_q').value.trim(); pag = 0; desenha(); };
    $('#ev_ant').onclick = () => { pag = Math.max(0, pag - 1); desenha(); };
    $('#ev_prox').onclick = () => { pag++; desenha(); };
    $('#ev_csv').onclick = () => run($('#ev_csv'), async () => { const t = await api('GET', `/api/admin/evidencias/envios?dias=${dias}&pagina=0&limite=5000&busca=${encodeURIComponent(busca)}`); const b = new Blob(['﻿' + evCsv(t.envios)], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `evidencias-envios-${dias}d.csv`; a.click(); });
  };
  await desenha();
}

/* Radar de escala: a IA sugere o plano da cidade; a equipe ajusta, cria a campanha e inicia (a rotina avanca sozinha). */
/* Radar de cadastro: tudo numa tela. Planeja com a IA, cria e inicia campanhas, roda a rotina e acompanha o progresso. */
async function vAdmRadar() {
  const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
  adminShell('radar', `<div class="adm-hello"><div><h2>Radar de cadastro</h2><p>Tudo nesta tela: a IA sugere o plano da cidade, você cria e inicia a campanha, a rotina avança sozinha e cadastra só quem passa no critério de nota, avaliações, telefone e operação.</p></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-green" id="rd_rot" type="button">Rodar a rotina agora</button><button class="btn btn-ghost btn-sm" id="rd_atual" type="button">Atualizar</button></div></div>
    <div id="rd_kpi"><div class="sk"></div></div>
    <div class="card" style="margin-top:12px"><h3>Nova cidade</h3>
      <div class="grid2" style="margin-top:8px"><div><label class="f" for="rd_c">Cidade</label><input id="rd_c" maxlength="60" placeholder="ex.: Campinas"></div><div><label class="f" for="rd_e">Estado</label><select id="rd_e">${UFS.map(u => `<option value="${u}" ${u === 'SP' ? 'selected' : ''}>${u}</option>`).join('')}</select></div></div>
      <label class="f" for="rd_r">Região (opcional)</label><input id="rd_r" maxlength="60" placeholder="ex.: Zona Sul">
      <button class="btn btn-dark btn-block" id="rd_ia" type="button" style="margin-top:10px">Sugerir plano com IA</button>
      <p class="err" id="rd_er" role="alert"></p>
      <div id="rd_plano"></div></div>
    <div class="card" style="margin-top:12px"><h3>Campanhas</h3><div id="rd_camp"></div></div>
    <div class="card" style="margin-top:12px"><div class="row between" style="gap:8px;flex-wrap:wrap"><h3>Empresas para cadastrar</h3><button class="btn btn-green btn-sm" id="rd_cadtodas" type="button">Cadastrar todas com telefone</button></div><p class="small muted" style="margin-top:4px">Achados das campanhas que ainda não estão na base. Só cadastra quem tem telefone (critério de WhatsApp).</p><p class="err" id="rd_cader" role="alert"></p><div id="rd_ach"></div></div>
    <div class="card" style="margin-top:12px"><h3>Cobertura por cidade</h3><div id="rd_cov"></div></div>`);

  const tela = async () => {
    const [cov, vs, rot] = await Promise.all([api('GET', '/api/admin/radar/cobertura'), api('GET', '/api/admin/varreduras'), api('GET', '/api/admin/rotina').catch(() => null)]);
    const camps = vs.campanhas || [];
    const ultima = rot && rot.ultima ? new Date(rot.ultima.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'ainda não rodou';
    $('#rd_kpi').innerHTML = `<div class="ev-kpis">
      <div class="ev-kpi"><span>Empresas cadastradas pela busca</span><b>${cov.total.cadastradas}</b></div>
      <div class="ev-kpi"><span>Achados qualificados</span><b>${cov.total.achados}</b></div>
      <div class="ev-kpi"><span>Campanhas ativas</span><b>${camps.filter(c => c.status === 'executando').length}</b><small class="muted">de ${camps.length} criadas</small></div>
      <div class="ev-kpi"><span>Última rotina</span><b style="font-size:15px">${esc(ultima)}</b></div></div>`;
    $('#rd_camp').innerHTML = camps.length ? camps.map(c => {
      const pct = c.consultas_total ? Math.round(100 * c.consultas_feitas / c.consultas_total) : 0;
      const acao = c.status === 'executando' ? `<button class="btn btn-ghost btn-sm" data-vp="${esc(c.id)}">Parar</button>` : (['pronta', 'pausada', 'parada'].includes(c.status) ? `<button class="btn btn-green btn-sm" data-vi="${esc(c.id)}">Iniciar</button>` : '');
      return `<div class="card" style="margin-top:8px"><div class="row between" style="gap:8px;flex-wrap:wrap"><b>${esc(c.nome)}</b><span class="pill ${c.status === 'executando' ? 'green' : 'gold'}">${esc(VR_ST[c.status] || c.status)}</span></div>
        <div class="small muted" style="margin-top:4px">${c.consultas_feitas} de ${c.consultas_total} consultas · ${c.chamadas} de ${c.teto_chamadas} chamadas · ${c.encontradas} achados</div>
        <div class="ev-bar"><i style="width:${pct}%"></i></div>
        <div class="row" style="gap:8px;margin-top:8px">${acao}</div></div>`;
    }).join('') : '<p class="small muted">Nenhuma campanha ainda. Planeje uma cidade acima.</p>';
    const ach = await api('GET', '/api/admin/radar/achados');
    window.__achados = ach.achados;
    const comTel = ach.achados.filter(a => a.telefone).length;
    $('#rd_cadtodas').textContent = `Cadastrar todas com telefone (${comTel})`;
    $('#rd_cadtodas').disabled = comTel === 0;
    $('#rd_ach').innerHTML = ach.achados.length ? `<div style="overflow-x:auto"><table class="ev-tab" style="margin-top:8px"><thead><tr><th>Empresa</th><th>Cidade</th><th>Nota</th><th>Telefone</th><th>Site</th><th></th></tr></thead><tbody>${ach.achados.map(a => `<tr><td><b>${esc(a.nome)}</b><div class="small muted">${esc(a.endereco)}</div></td><td>${esc(a.cidade)} <span class="small muted">${esc(a.estado)}</span></td><td>${a.avaliacao != null ? '★ ' + a.avaliacao.toFixed(1) + ' · ' + a.avaliacoes : '—'}</td><td>${a.telefone ? esc(a.telefone) : '<span class="pill gold">sem telefone</span>'}</td><td class="small">${esc((a.site || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</td><td>${a.telefone ? `<button class="btn btn-green btn-sm" data-cad="${esc(a.place_id)}">Cadastrar</button>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="small muted" style="margin-top:6px">Mostrando ${ach.achados.length} de ${ach.total} achados.</p>` : '<p class="small muted">Nenhum achado pendente. Quando as campanhas encontrarem empresas, elas aparecem aqui.</p>';
    $('#rd_cov').innerHTML = cov.cobertura.length ? `<div style="overflow-x:auto"><table class="ev-tab" style="margin-top:8px"><thead><tr><th>Cidade</th><th>Campanhas</th><th>Ativas</th><th>Chamadas</th><th>Achados</th><th>Com telefone</th><th>Cadastradas</th></tr></thead><tbody>${cov.cobertura.map(c => `<tr><td><b>${esc(c.cidade)}</b> <span class="small muted">${esc(c.estado)}</span></td><td>${c.campanhas}</td><td>${c.ativas}</td><td>${c.chamadas}</td><td>${c.achados}</td><td>${c.com_telefone}</td><td><b>${c.cadastradas}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Nenhuma cidade pesquisada ainda.</p>';
  };
  await tela();

  $('#rd_atual').onclick = () => run($('#rd_atual'), tela);
  $('#rd_rot').onclick = () => run($('#rd_rot'), async () => {
    const r = await api('POST', '/api/admin/rotina/executar', {});
    const e = r.empresas || {}, v = r.varreduras || {};
    toast(`Rotina concluída: ${v.passos || 0} passos nas campanhas, ${v.telefones ? v.telefones.com_telefone : 0} telefones achados, ${e.cadastradas || 0} empresas cadastradas.`);
    await tela();
  });
  const cadastrarUma = async (a) => {
    await api('POST', '/api/admin/empresas', { nome: a.nome, cidade: a.cidade, estado: a.estado, uf: a.estado, endereco: a.endereco, telefone: a.telefone || '', site: a.site || '', place_id: a.place_id, origem: 'google_places' });
  };
  $('#rd_ach').onclick = ev => {
    const b = ev.target.closest('[data-cad]'); if (!b) return;
    run(b, async () => {
      const a = (window.__achados || []).find(x => x.place_id === b.dataset.cad); if (!a) return;
      await cadastrarUma(a); toast(`${a.nome} cadastrada.`); await tela();
    }, $('#rd_cader'));
  };
  $('#rd_cadtodas').onclick = () => run($('#rd_cadtodas'), async () => {
    const ach = await api('GET', '/api/admin/radar/achados');
    const lista = ach.achados.filter(a => a.telefone);
    let ok = 0, erro = 0;
    for (const a of lista) { try { await cadastrarUma(a); ok++; } catch (e) { erro++; } }
    toast(`${ok} cadastrada(s)${erro ? ', ' + erro + ' com erro' : ''}.`);
    await tela();
  }, $('#rd_cader'));
  $('#rd_camp').onclick = ev => {
    const i = ev.target.closest('[data-vi]'), p = ev.target.closest('[data-vp]');
    if (i) run(i, async () => { await api('POST', `/api/admin/varreduras/${i.dataset.vi}/iniciar`, {}); toast('Campanha iniciada.'); await tela(); });
    if (p) run(p, async () => { await api('POST', `/api/admin/varreduras/${p.dataset.vp}/parar`, {}); toast('Campanha parada.'); await tela(); });
  };
  $('#rd_ia').onclick = () => run($('#rd_ia'), async () => {
    const p = await api('POST', '/api/admin/radar/planejar', { cidade: $('#rd_c').value, estado: $('#rd_e').value, regiao: $('#rd_r').value });
    $('#rd_plano').innerHTML = `${p.aviso ? `<p class="small muted" style="margin-top:8px">${esc(p.aviso)}</p>` : ''}
      <div class="card" style="margin-top:12px"><h3>Plano sugerido</h3>
        <label class="f" for="rd_s">Segmentos (separe por vírgula)</label><textarea id="rd_s" rows="2">${esc(p.segmentos.join(', '))}</textarea>
        <label class="f" for="rd_b">Bairros (separe por vírgula)</label><textarea id="rd_b" rows="3">${esc(p.bairros.join(', '))}</textarea>
        <div class="grid2" style="margin-top:8px"><div><label class="f" for="rd_t">Teto de chamadas ao Google</label><input id="rd_t" type="number" min="1" max="20000" value="${p.sugestao.teto_chamadas}"></div><div style="align-self:end"><label class="chk"><input type="checkbox" id="rd_a" checked><span>Iniciar agora</span></label></div></div>
        <p class="small muted" style="margin-top:6px">Critério de cadastro: nota 4,0 ou mais, 10 avaliações ou mais, telefone e operando.</p>
        <p class="err" id="rd_er2" role="alert"></p>
        <button class="btn btn-green btn-block" id="rd_go" type="button" style="margin-top:8px">Criar campanha</button></div>`;
    $('#rd_go').onclick = () => run($('#rd_go'), async () => {
      const segmentos = $('#rd_s').value.split(',').map(x => x.trim()).filter(Boolean);
      const bairros = $('#rd_b').value.split(',').map(x => x.trim()).filter(Boolean);
      const cr = await api('POST', '/api/admin/varreduras', { nome: p.nome, segmentos, cidade: p.cidade, estado: p.estado, zona: p.regiao || '', bairros, teto_chamadas: Number($('#rd_t').value), contato: true, amplo: false });
      if ($('#rd_a').checked) await api('POST', `/api/admin/varreduras/${cr.id}/iniciar`, {});
      toast($('#rd_a').checked ? 'Campanha criada e iniciada.' : 'Campanha criada. Inicie quando quiser.');
      $('#rd_plano').innerHTML = '';
      await tela();
    }, $('#rd_er2'));
  }, $('#rd_er'));

  const timer = setInterval(() => { if (!/#\/admin\/radar/.test(location.hash)) { clearInterval(timer); return; } tela().catch(() => {}); }, 30000);
}

async function vAdmFunil() {
  adminShell('resumo', '<div class="sk"></div>');
  try {
    const f = await api('GET', '/api/admin/funil'), E = f.etapas, topo = Math.max(1, E[0].alcancaram), brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const barras = E.map((e, k) => `<div class="fnl-l" style="margin-top:8px"><div class="row between" style="gap:6px;flex-wrap:wrap"><b>${esc(e.nome)}</b><span class="small muted">${e.alcancaram} empresa(s) chegaram${k && e.conversao_pct != null ? ` · ${String(e.conversao_pct).replace('.', ',')}% da etapa anterior` : ''}</span></div><div class="fnl-t" style="background:var(--line);border-radius:8px;height:14px;margin-top:4px"><div class="fnl-b" style="background:var(--blue);height:14px;border-radius:8px;width:${Math.max(e.alcancaram ? 2 : 0, Math.round(100 * e.alcancaram / topo))}%"></div></div>${k && e.dias_medios != null ? `<div class="small muted" style="margin-top:2px">tempo médio até aqui: ${String(e.dias_medios).replace('.', ',')} dia(s) (${e.amostra_tempo} empresa(s))</div>` : ''}</div>`).join('');
    const card = c => `<a class="card" href="#/admin/agente/${esc(c.id)}?de=funil" style="display:block;margin:8px 0;padding:10px 12px;text-decoration:none;color:inherit"><b style="font-size:14px">${esc(c.nome)}</b><div class="small muted">${esc(c.cidade)}${c.afinidade != null ? ` · afinidade ${c.afinidade}` : ''}</div><div class="small muted">${c.mobilizador ? 'Indicada por ' + esc(c.mobilizador) + ' · ' : ''}${c.parado_dias} dia(s) sem mudança${c.sem_site ? ' · sem site' : ''}${c.redes ? '' : ' · sem redes'}</div></a>`;
    const colunas = E.map(e => `<div class="kb-col" style="flex:0 0 min(78vw,260px);scroll-snap-align:start"><div class="row between" style="gap:6px"><b>${esc(e.nome)}</b><span class="pill ${e.total ? 'gold' : ''}">${e.total}</span></div>${e.cards.map(card).join('') || '<p class="small muted" style="margin-top:8px">Ninguém aqui agora.</p>'}${e.total > e.cards.length ? `<p class="small muted">+ ${e.total - e.cards.length} nesta etapa</p>` : ''}</div>`).join('');
    adminShell('resumo', `<h2>Funil e Kanban</h2><p class="small muted">Onde cada empresa está na jornada: descoberta, análise, aproximação nas redes, contato, conversa e apoio.</p>
      <div class="card" style="margin-top:12px"><b>Funil</b><p class="small muted" style="margin-top:4px">${f.empresas} empresa(s) no cadastro · apoio confirmado de empresas: ${brl(f.apoio_total_cent)} · encerradas: ${f.encerradas.paradas + f.encerradas.suprimidas + f.encerradas.recusadas} (pediram para parar ${f.encerradas.paradas}, lista de saída ${f.encerradas.suprimidas}, recusaram ${f.encerradas.recusadas})</p>${barras}</div>
      <h3 style="margin-top:18px">Kanban</h3><div class="kb" style="display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:8px;margin-top:8px">${colunas}</div>
      <div class="card" style="margin-top:12px"><b>Como ler</b><ul class="small muted" style="margin:6px 0 0 18px">${f.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div><div style="height:110px"></div>`);
  } catch (e) { adminShell('resumo', `<p class="err">${esc(e.message || 'Erro ao carregar')}</p>`); }
}
/* Campanhas de varredura: recortes salvos (segmentos + lugar) com teto de chamadas ao Google. Nada e contatado aqui. */
const VR_ST = { pronta: 'Pronta', executando: 'Em andamento', pausada: 'Pausada', teto: 'Teto atingido', concluida: 'Concluída', parada: 'Parada', erro: 'Com erro' };
const vrBrl = c => c == null ? '—' : (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const vrEst = e => `<div class="notice" style="margin-top:10px"><b>Antes de iniciar</b><ul class="small" style="margin:6px 0 0 18px"><li>${e.consultas} consulta(s) no plano (${e.locais} lugar(es)).</li><li>Entre <b>${e.chamadas_min}</b> e <b>${e.chamadas_max}</b> chamadas ao Google${e.custo_max_cent != null ? ` · custo possível de ${vrBrl(e.custo_min_cent)} a ${vrBrl(e.custo_max_cent)}` : ''}.</li>${e.teto_basta ? '' : `<li>O teto definido é menor que o máximo: a campanha pode parar antes de terminar${e.custo_teto_cent != null ? ` (no máximo ${vrBrl(e.custo_teto_cent)})` : ''}.</li>`}<li>Empresas prováveis: <b>${e.empresas_provaveis ? esc(e.empresas_provaveis) : 'sem estimativa'}</b>.</li>${e.cortado ? '<li>O plano passou do limite e foi cortado.</li>' : ''}</ul><ul class="small muted" style="margin:6px 0 0 18px">${e.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`;
async function vAdmVarreduras(id) {
  if (id) return vAdmVarredura(id);
  adminShell('resumo', '<div class="sk"></div>');
  try {
    const d = await api('GET', '/api/admin/varreduras');
    adminShell('resumo', `<h2>Campanhas de varredura</h2><p class="small muted">Um recorte salvo (segmentos e lugar) que procura empresas no Google, com um teto de chamadas que a campanha nunca passa. Nada é contatado: o que for achado fica numa lista para você conferir e cadastrar.</p>
      ${d.configurado ? '' : '<p class="err">A busca no Google ainda não está conectada (falta GOOGLE_PLACES_KEY na Vercel). Dá para montar a campanha, mas não iniciar.</p>'}
      <button class="btn btn-green btn-sm" id="vn" style="margin-top:8px">Nova campanha</button>
      <div style="margin-top:12px">${d.campanhas.length ? d.campanhas.map(c => `<a class="card" href="#/admin/varreduras/${esc(c.id)}" style="display:block;margin:8px 0;text-decoration:none;color:inherit"><div class="row between" style="gap:8px"><b>${esc(c.nome)}</b><span class="pill ${c.status === 'concluida' ? '' : 'gold'}">${esc(VR_ST[c.status] || c.status)}</span></div><div class="small muted">${esc(c.segmentos.join(', '))} · ${esc([c.zona, c.cidade, c.estado].filter(Boolean).join(', ') || 'Brasil')}</div><div class="small" style="margin-top:4px">${c.consultas_feitas}/${c.consultas_total} consultas · ${c.chamadas}/${c.teto_chamadas} chamadas · ${c.encontradas} empresa(s) achada(s)</div></a>`).join('') : '<p class="small muted">Nenhuma campanha ainda.</p>'}</div><div style="height:110px"></div>`);
    $('#vn').onclick = () => {
      const d2 = sheet('Nova campanha de varredura', `<form id="vf"><label class="f" for="v_n">Nome</label><input id="v_n" maxlength="80" placeholder="Padarias da Zona Leste" required>
        <label class="f" for="v_s">Segmentos (um por linha, até ${d.segmentos_max})</label><textarea id="v_s" rows="3" placeholder="padaria&#10;confeitaria"></textarea>
        <div class="row" style="gap:8px;flex-wrap:wrap"><div style="flex:1;min-width:120px"><label class="f" for="v_e">Estado (sigla)</label><input id="v_e" maxlength="2" placeholder="SP" style="text-transform:uppercase"></div><div style="flex:2;min-width:160px"><label class="f" for="v_c">Cidade</label><input id="v_c" maxlength="60" placeholder="São Paulo"></div></div>
        <label class="f" for="v_z">Zona ou região (opcional)</label><input id="v_z" maxlength="60" placeholder="Zona Leste">
        <label class="f" for="v_b">Bairros (opcional, separados por vírgula)</label><input id="v_b" placeholder="Mooca, Tatuapé">
        <label class="f"><input type="checkbox" id="v_a"> Busca ampla (termos parecidos: mais chamadas, mais empresas)</label>
        <label class="f"><input type="checkbox" id="v_t"> Trazer telefone e site (consulta de contato)</label>
        <label class="f"><input type="checkbox" id="v_br"> Brasil inteiro (só se não escolher estado nem cidade)</label>
        <div class="row" style="gap:8px;flex-wrap:wrap"><div style="flex:1;min-width:140px"><label class="f" for="v_k">Teto de chamadas (1 a ${d.teto_max})</label><input id="v_k" type="number" min="1" max="${d.teto_max}" inputmode="numeric" required></div><div style="flex:1;min-width:140px"><label class="f" for="v_p">Preço por mil chamadas, R$ (opcional)</label><input id="v_p" inputmode="decimal" placeholder="conforme a tabela do Google Cloud"></div></div>
        <div id="v_est"></div><p class="err" id="v_er"></p>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn btn-ghost btn-sm" type="button" id="v_calc">Calcular estimativa</button><button class="btn btn-green btn-sm" type="submit">Salvar campanha</button></div></form>`);
      const corpo = () => { const p = String($('#v_p', d2).value || '').replace(/\./g, '').replace(',', '.'), v = parseFloat(p);
        return { nome: $('#v_n', d2).value, segmentos: $('#v_s', d2).value.split('\n').map(x => x.trim()).filter(Boolean), estado: $('#v_e', d2).value.trim().toUpperCase(), cidade: $('#v_c', d2).value, zona: $('#v_z', d2).value, bairros: $('#v_b', d2).value.split(',').map(x => x.trim()).filter(Boolean),
          amplo: $('#v_a', d2).checked, contato: $('#v_t', d2).checked, brasil: $('#v_br', d2).checked, teto_chamadas: Number($('#v_k', d2).value) || undefined, preco_mil_cent: isFinite(v) && v > 0 ? Math.round(v * 100) : null }; };
      $('#v_calc', d2).onclick = ev => run(ev.target, async () => { const b = corpo(); $('#v_est', d2).innerHTML = vrEst(await api('POST', '/api/admin/varreduras/estimar', b)); }, $('#v_er', d2));
      $('#vf', d2).onsubmit = ev => { ev.preventDefault(); run(null, async () => { const r = await api('POST', '/api/admin/varreduras', corpo()); closeSheet(); toast('Campanha salva. Confira a estimativa e inicie.'); go('#/admin/varreduras/' + r.id); }, $('#v_er', d2)); };
    };
  } catch (e) { adminShell('resumo', `<p class="err">${esc(e.message || e.erro || 'Erro ao carregar')}</p>`); }
}
async function vAdmVarredura(id) {
  adminShell('resumo', '<div class="sk"></div>');
  let rodando = false, parar = false;
  const desenha = async () => {
    const d = await api('GET', '/api/admin/varreduras/' + encodeURIComponent(id)), c = d.campanha, pct = c.consultas_total ? Math.round(100 * c.consultas_feitas / c.consultas_total) : 0, ptc = c.teto_chamadas ? Math.min(100, Math.round(100 * c.chamadas / c.teto_chamadas)) : 0;
    const pode = ['pronta', 'pausada', 'parada'].includes(c.status) && c.chamadas < c.teto_chamadas;
    adminShell('resumo', `<a class="small" href="#/admin/varreduras">← Campanhas</a><h2 style="margin-top:6px">${esc(c.nome)}</h2>
      <div class="card"><div class="row between" style="gap:8px"><b>${esc(VR_ST[c.status] || c.status)}</b><span class="small muted">${esc(c.segmentos.join(', '))} · ${esc([c.zona, c.cidade, c.estado].filter(Boolean).join(', ') || 'Brasil')}</span></div>
        <p class="small" style="margin-top:8px">Consultas: <b>${c.consultas_feitas}/${c.consultas_total}</b></p><div style="background:#e8eef5;border-radius:6px;height:10px"><i style="display:block;height:10px;border-radius:6px;background:#2E4E75;width:${pct}%"></i></div>
        <p class="small" style="margin-top:8px">Chamadas ao Google: <b>${c.chamadas}/${c.teto_chamadas}</b>${c.custo_cent != null ? ` · custo até agora ${vrBrl(c.custo_cent)}` : ''}</p><div style="background:#e8eef5;border-radius:6px;height:10px"><i style="display:block;height:10px;border-radius:6px;background:${ptc >= 100 ? '#b3261e' : '#84A844'};width:${ptc}%"></i></div>
        <p class="small" style="margin-top:8px">${c.encontradas} empresa(s) achada(s) · ${d.novas} ainda não cadastrada(s)</p>${c.erro ? `<p class="err">${esc(c.erro)}</p>` : ''}
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">${pode ? `<button class="btn btn-green btn-sm" id="vi">${c.status === 'pronta' ? 'Iniciar' : 'Continuar'}</button>` : ''}${c.status === 'executando' ? '<button class="btn btn-dark btn-sm" id="vp">Parar</button>' : ''}${['teto', 'pausada', 'parada', 'pronta'].includes(c.status) ? '<button class="btn btn-ghost btn-sm" id="vt">Mudar o teto</button>' : ''}</div></div>
      ${c.status === 'pronta' ? vrEst(d.estimativa) : ''}
      <h3 style="margin-top:16px">Empresas achadas</h3>${d.novas ? `<button class="btn btn-dark btn-sm" id="vc" style="margin:6px 0">Cadastrar as ${d.novas} novas</button><p class="small muted">Cadastrar não contata ninguém: a empresa entra sem permissão, na fila de consentimento, e quem pediu para parar continua barrado.</p>` : ''}
      ${d.achados.length ? d.achados.slice(0, 200).map(a => `<div class="card" style="margin:6px 0;padding:8px 12px"><div class="row between" style="gap:8px"><b style="font-size:14px">${esc(a.nome)}</b>${a.ja_cadastrada ? `<a class="pill" href="#/admin/agente/${esc(a.ja_cadastrada)}">Cadastrada</a>` : ''}</div><div class="small muted">${esc(a.tipo || '')} · ${esc(a.endereco || '')}</div></div>`).join('') + (d.achados.length > 200 ? `<p class="small muted">Mostrando 200 de ${d.achados.length}.</p>` : '') : '<p class="small muted">Ainda não há empresas nesta campanha.</p>'}
      <div style="height:110px"></div>`);
    if ($('#vi')) $('#vi').onclick = () => run($('#vi'), async () => { if (c.status === 'pronta' && !confirm(`Iniciar? Serão feitas até ${Math.min(c.teto_chamadas, d.estimativa.chamadas_max)} chamadas ao Google (teto ${c.teto_chamadas}).`)) return; await api('POST', `/api/admin/varreduras/${id}/iniciar`, {}); roda(); });
    if ($('#vp')) $('#vp').onclick = () => { parar = true; run($('#vp'), async () => { await api('POST', `/api/admin/varreduras/${id}/parar`, {}); toast('Campanha parada'); await desenha(); }); };
    if ($('#vt')) $('#vt').onclick = () => { const n = prompt(`Novo teto de chamadas (você já usou ${c.chamadas}; máximo permitido 2000):`, String(c.teto_chamadas)); if (n) run(null, async () => { await api('PATCH', '/api/admin/varreduras/' + id, { teto_chamadas: Number(n) }); await desenha(); }); };
    if ($('#vc')) $('#vc').onclick = () => run($('#vc'), async () => {
      if (!confirm(`Cadastrar ${d.novas} empresa(s) novas? Ninguém será contatado.`)) return; let ok = 0, falha = 0;
      for (const a of d.achados.filter(x => !x.ja_cadastrada)) { try { await api('POST', '/api/admin/empresas', { nome: a.nome, cidade: c.cidade || '', origem: 'google_places', place_id: a.place_id, site: a.site || '', telefone: a.telefone || '', nota: 'Campanha: ' + c.nome }); ok++; } catch (e) { falha++; } }
      toast(`${ok} cadastrada(s)${falha ? `, ${falha} não puderam ser cadastradas` : ''}`); await desenha();
    });
    return d;
  };
  const roda = async () => {
    if (rodando) return; rodando = true; parar = false;
    try { for (let i = 0; i < 400 && !parar; i++) { const r = await api('POST', `/api/admin/varreduras/${id}/avancar`, {}); if (r.ocupada) { await new Promise(s => setTimeout(s, 3000)); continue; } await desenha(); if (r.campanha.status !== 'executando') break; } }
    catch (e) { toast(e.erro || 'Erro.'); } finally { rodando = false; await desenha().catch(() => 0); }
  };
  try { const d = await desenha(); if (d.campanha.status === 'executando') roda(); }
  catch (e) { adminShell('resumo', `<p class="err">${esc(e.message || e.erro || 'Erro ao carregar')}</p>`); }
}
async function vAdmAjustes() {
  adminShell('ajustes', '<div class="sk"></div>');
  const { config: c } = await api('GET', '/api/admin/config'), pc = k => (Number(c['comissao_bp_' + k]) / 100).toString();
  let ii = ''; try { ii = ((await api('GET', '/api/admin/agente/config')).config || {}).ag_insta_instituto || ''; } catch (e) { /* sem acesso */ }
  adminShell('ajustes', `<h2>Ajustes</h2><div class="card" id="cardii"><h3>Instagram oficial do Instituto</h3><p class="small muted">Usado nas mensagens de abordagem às empresas ("Nosso Instagram é …"). Sem este @, o sistema não cria rascunhos de WhatsApp.</p><label class="f" for="ii">@ do Instagram do Instituto</label><input id="ii" maxlength="31" placeholder="@institutobemmecare" value="${esc(ii)}" autocapitalize="off" autocomplete="off"><p class="err" id="erii" role="alert"></p><button class="btn btn-green btn-block" id="goii" type="button" style="margin-top:10px">Salvar o @ do Instituto</button></div><form id="fa" novalidate><div class="card"><h3>Recebimento</h3><label class="f" for="pk">Chave Pix do Instituto</label><input id="pk" value="${esc(c.pix_chave)}" autocomplete="off"><div class="grid2"><div><label class="f" for="pn">Nome do recebedor</label><input id="pn" value="${esc(c.pix_nome)}" maxlength="25"></div><div><label class="f" for="pci">Cidade</label><input id="pci" value="${esc(c.pix_cidade)}" maxlength="15"></div></div><label class="f" for="vm">Valor mínimo de doação (R$)</label><input id="vm" type="number" step="1" value="${Number(c.valor_minimo_cent) / 100}"><label class="f" for="wi">WhatsApp do Instituto</label><input id="wi" value="${esc(c.whatsapp_instituto)}"></div>
  <div class="card"><h3>Comissão por nível (%)</h3><p class="small muted">Deixe 0 até o percentual ser definido e validado pelo jurídico.</p><div class="grid2">${[['semente', 'Amigo Semente'], ['mobilizador', 'Amigo Mobilizador'], ['referencia', 'Amigo Referência'], ['embaixador', 'Amigo Embaixador']].map(([k, n]) => `<div><label class="f" for="cb_${k}">${n}</label><input id="cb_${k}" type="number" step="0.5" min="0" max="50" value="${pc(k)}"></div>`).join('')}</div></div>
  <div class="card"><h3>Comissão sobre venda de bens (%)</h3><p class="small muted">Percentual sobre o valor vendido no outlet, para bens vinculados a um Amigo Mobilizador. Mantenha 0 até a definição.</p><label class="f" for="cbb">Percentual</label><input id="cbb" type="number" step="0.5" min="0" max="50" value="${Number(c.comissao_bens_bp || 0) / 100}"></div>
  <div class="card"><h3>Níveis (doações confirmadas)</h3><div class="grid2">${[['mobilizador', 'Mobilizador'], ['referencia', 'Referência'], ['embaixador', 'Embaixador']].map(([k, n]) => `<div><label class="f" for="nv_${k}">A partir de: ${n}</label><input id="nv_${k}" type="number" step="1" min="1" value="${c['nivel_min_' + k]}"></div>`).join('')}</div></div><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:12px">Salvar ajustes</button></form>
  <div class="card" style="margin-top:12px"><h3>Equipe administradora</h3><p class="small muted">Administradores veem e alteram tudo: doações, dados de doadores, empresas e redes. Convide apenas quem precisa.</p><div id="eqp" class="small" style="margin-top:8px">Carregando…</div><div class="row" style="margin-top:10px"><button class="btn btn-ghost btn-sm" type="button" id="eqn">+ Adicionar administrador</button></div></div>`);
  const eqLista = async () => {
    const { equipe } = await api('GET', '/api/admin/equipe'); const el = $('#eqp'); if (!el) return;
    el.innerHTML = equipe.map(a => `<div class="row between" style="padding:6px 0;border-top:1px solid var(--line,#e5e9ef)"><span><b>${esc(a.nome)}</b><br>${esc(a.email)} · ${a.status === 'suspenso' ? 'suspenso' : a.must_change ? 'aguardando o primeiro acesso' : 'ativo'}</span>${a.email === (me && me.email) ? '' : `<button class="btn btn-ghost btn-sm" data-eq="${a.id}" data-s="${a.status === 'suspenso' ? 0 : 1}">${a.status === 'suspenso' ? 'Reativar' : 'Suspender'}</button>`}</div>`).join('');
    $$('[data-eq]').forEach(b => b.onclick = () => { if (b.dataset.s === '1' && !confirm('Suspender o acesso deste administrador?')) return; run(b, async () => { await api('POST', `/api/admin/equipe/${b.dataset.eq}/status`, { suspenso: b.dataset.s === '1' }); eqLista(); }); });
  };
  eqLista();
  $('#eqn').onclick = () => { const d = sheet('Adicionar administrador', `<form id="fq" novalidate><label class="f" for="qn">Nome completo</label><input id="qn" autocomplete="off"><label class="f" for="qe">E-mail</label><input id="qe" type="email" autocomplete="off" inputmode="email"><p class="small muted" style="margin-top:8px">Se a pessoa for nova, o sistema gera uma senha provisória que aparece uma única vez nesta tela. Ela será obrigada a trocar no primeiro acesso. Confira o e-mail antes de confirmar.</p><div class="err" id="er" role="alert"></div><button class="btn btn-green btn-block" id="go" type="submit" style="margin-top:12px">Tornar administrador</button></form>`);
    $('#fq', d).onsubmit = ev => { ev.preventDefault(); run($('#go', d), async () => { const r = await api('POST', '/api/admin/equipe', { nome: $('#qn', d).value, email: $('#qe', d).value });
      if (r.senha_provisoria) { d.querySelector('form').outerHTML = `<div class="ok-msg">Administrador criado. Passe esta senha provisória diretamente à pessoa, por um canal seguro. Ela não será exibida de novo.</div><div class="code" style="font-size:20px;margin-top:10px;user-select:all">${esc(r.senha_provisoria)}</div><button class="btn btn-ghost btn-block" id="fim" style="margin-top:12px">Concluir</button>`; $('#fim', d).onclick = () => { closeSheet(); eqLista(); }; }
      else { closeSheet(); toast('Conta existente promovida a administrador'); eqLista(); } }, $('#er', d)); }; };
  $('#goii').onclick = () => run($('#goii'), async () => { const r = await api('PUT', '/api/admin/agente/config', { insta_instituto: $('#ii').value }); toast('@ do Instituto salvo'); }, $('#erii'));
  $('#fa').onsubmit = ev => { ev.preventDefault(); run($('#fa button'), async () => {
    const b = { pix_chave: $('#pk').value, pix_nome: $('#pn').value, pix_cidade: $('#pci').value, valor_minimo_cent: String(Math.round(Number($('#vm').value) * 100)), whatsapp_instituto: $('#wi').value };
    ['semente', 'mobilizador', 'referencia', 'embaixador'].forEach(k => b['comissao_bp_' + k] = String(Math.round(Number($('#cb_' + k).value) * 100)));
    b.comissao_bens_bp = String(Math.round(Number($('#cbb').value) * 100));
    ['mobilizador', 'referencia', 'embaixador'].forEach(k => b['nivel_min_' + k] = String(Math.round(Number($('#nv_' + k).value))));
    await api('PUT', '/api/admin/config', b); toast('Ajustes salvos'); cfg = await api('GET', '/api/public/config');
  }, $('#er')); };
}
async function vAdmAuditoria() {
  adminShell('auditoria', '<div class="sk"></div>');
  const { eventos } = await api('GET', '/api/admin/auditoria');
  adminShell('auditoria', `<h2>Auditoria</h2><p class="small muted">Últimas 200 ações sensíveis.</p><div class="card" style="margin-top:12px">${eventos.map(e => `<div class="item"><div><b>${esc(e.acao)}</b><div class="small muted">${esc(e.nome || 'sistema')}${e.detalhe ? ' · ' + esc(e.detalhe) : ''}</div></div><span class="small muted">${dtt(e.quando)}</span></div>`).join('') || '<p class="muted">Sem eventos.</p>'}</div>`);
}


/* ---------- recibo ---------- */
const FORMA = { pix: 'Pix', cartao: 'Cartão de crédito', transferencia: 'Transferência bancária', dinheiro: 'Dinheiro', recorrente: 'Apoio recorrente (Mercado Pago)' };
const dlong = iso => { try { return new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }); } catch (e) { return ''; } };
async function vRecibo(admId) {
  app.innerHTML = '<div class="wrap page"><div class="sk"></div></div>';
  let rec;
  try {
    if (admId) rec = (await api('GET', `/api/admin/doacoes/${encodeURIComponent(admId)}/recibo`)).recibo;
    else {
      let q = null; try { q = JSON.parse(sessionStorage.getItem('ibmc_rec') || 'null'); } catch (e) { /* ignora */ }
      if (!q) { location.hash = '#/consulta'; return; }
      rec = (await api('POST', '/api/public/recibo', q)).recibo;
    }
  } catch (e) {
    app.innerHTML = `<div class="wrap page"><div class="card"><h2>Recibo indisponível</h2><p class="warn" style="margin-top:10px">${esc(e.erro || 'Não foi possível gerar o recibo.')}</p><a class="btn btn-dark btn-block" style="margin-top:14px" href="${admId ? '#/admin/doacoes' : '#/consulta'}">Voltar</a></div></div>`;
    return;
  }
  const g = rec.gratidao, I = rec.instituto;
  app.innerHTML = `<div class="wrap page"><div class="row between noprint" style="margin-bottom:12px"><a class="btn btn-ghost btn-sm" href="${admId ? '#/admin/doacoes' : '#/consulta'}">← Voltar</a><button class="btn btn-dark btn-sm" id="imp">Imprimir / salvar PDF</button></div>
  <article class="recibo" aria-label="Recibo de doação ${esc(rec.numero)}">
    <header class="rc-head"><img src="/logo.jpg" alt="" width="56" height="56"><div><b>${esc(I.nome)}</b><div>CNPJ ${esc(I.cnpj)}</div><div>${esc(I.endereco)}</div></div></header>
    <h1 class="rc-t">Recibo de doação</h1><p class="rc-n">Recibo nº ${esc(rec.numero)}</p>
    <p class="rc-v">${brl(rec.valor_cent)}</p><p class="rc-ext">(${esc(rec.valor_extenso)})</p>
    <p class="rc-txt">O <b>${esc(I.nome)}</b>, associação civil sem fins lucrativos, inscrito no CNPJ sob o nº <b>${esc(I.cnpj)}</b>, com sede na ${esc(I.endereco)}, neste ato representado por sua Diretora Presidente, <b>Ana Aparecida da Silva</b>, declara que recebeu em doação de:</p>
    <dl class="rc-dl"><div><dt>Doador</dt><dd>${esc(rec.doador || 'Doador não identificado')}</dd></div><div><dt>${rec.doador_documento_tipo || 'CPF / CNPJ'}</dt><dd>${rec.doador_documento ? esc(rec.doador_documento) : 'Não informado'}</dd></div><div><dt>Forma de recebimento</dt><dd>${esc(FORMA[rec.forma] || rec.forma)}</dd></div>${rec.doador_endereco ? `<div><dt>Endereço</dt><dd>${esc(rec.doador_endereco)}</dd></div>` : ''}<div><dt>Data do recebimento</dt><dd>${dt(rec.confirmada_em)} <small>(data efetiva de entrada do recurso)</small></dd></div><div><dt>Código da doação</dt><dd>${esc(rec.codigo)}</dd></div>${rec.referencia ? `<div><dt>Referência do pagamento</dt><dd>${esc(rec.referencia)}</dd></div>` : ''}</dl>
    <h2 class="rc-h">Objeto da doação</h2>
    <p class="rc-txt">A importância em dinheiro de <b>${brl(rec.valor_cent)}</b> (${esc(rec.valor_extenso)}).</p>
    <h2 class="rc-h">Declaração de destinação</h2>
    <p class="rc-txt">Os recursos ou bens recebidos serão aplicados integralmente nos objetivos estatutários da entidade, vedada a distribuição de lucros ou vantagens a dirigentes ou associados.</p>
    <p class="rc-data">São Paulo/SP, ${esc(dlong(rec.emitido_em))}.</p>
    ${g ? `<section class="rc-g"><h2>Gratidão Bem Me Care</h2><p>${esc(g.campanha)}: a cada ${brl(g.valor_por_numero_cent)} doados, 1 número da sorte (frações abaixo desse valor não geram número). Esta doação dá direito a <b>${g.numeros_devidos}</b> número(s)${g.emitidos < g.numeros_devidos ? `; <b>${g.emitidos}</b> já emitido(s). Os demais serão emitidos assim que a emissão estiver liberada para a campanha` : ''}.</p>${g.numeros.length ? `<div class="rc-nums">${g.numeros.map(n => `<span>${esc(n)}</span>`).join('')}</div>` : ''}<p class="rc-sm">O resultado é definido pela ${g.extracao && /loteria federal/i.test(g.extracao) ? 'extração da ' + esc(g.extracao) : 'extração da Loteria Federal' + (g.extracao ? ' (' + esc(g.extracao) + ')' : '')}${g.data_sorteio ? ', em ' + dt(g.data_sorteio + 'T12:00:00') : ''}.${g.autorizacao ? ` Autorização nº ${esc(g.autorizacao.numero)}${g.autorizacao.orgao ? ' · ' + esc(g.autorizacao.orgao) : ''}${g.autorizacao.data ? ' · ' + dt(g.autorizacao.data + 'T12:00:00') : ''}.` : ''}</p></section>` : ''}
    <div class="rc-sign"><img class="rc-ass" src="/assinatura-diretora.png" alt="Assinatura de Ana Aparecida da Silva" width="300" height="67"><div class="rc-line"></div><b>ANA APARECIDA DA SILVA</b><span>Diretora Presidente</span><span>${esc(I.nome)}</span></div>
    <footer class="rc-foot">Documento emitido eletronicamente em ${dtt(rec.emitido_em)}. Para conferir a autenticidade, use o código e o e-mail da doação em ${esc(location.origin)}/#/consulta. Para fins tributários, consulte seu contador.</footer>
  </article></div>`;
  $('#imp').onclick = () => window.print();
}

/* ---------- doacao de bens ---------- */
const BCAT = { movel: 'Móvel', eletrodomestico: 'Eletrodoméstico', equipamento: 'Equipamento', utensilio: 'Utensílio', outros: 'Outros' };
const BEST = { novo: 'Novo', bom: 'Bom estado', regular: 'Regular', precisa_reparo: 'Precisa de reparo' };
const BSTAT = { oferecido: ['Oferecido', 'gold'], aceito: ['Aceito', 'green'], recusado: ['Recusado', 'red'], recebido: ['Recebido', 'green'], em_outlet: ['No outlet', 'green'], vendido: ['Vendido', 'green'], cancelado: ['Cancelado', 'red'] };
const bpill = st => `<span class="pill ${(BSTAT[st] || ['', 'gold'])[1]}">${esc((BSTAT[st] || [st])[0])}</span>`;
function vBens() {
  const code = ((location.hash.split('?')[1] || '').match(/amigo=([A-Za-z0-9]{4,12})/) || [])[1] || '';
  publicShell(`<div class="card" style="margin-top:8px"><p class="kicker">Doação de bens</p><h2>Móveis, equipamentos e <em>utensílios</em>.</h2><p class="small muted" style="margin-top:8px">O que você não usa mais pode virar apoio ao Instituto: os bens aceitos são vendidos no nosso outlet e a renda é revertida em ações do Instituto Bem Me Care.${code ? ' Esta doação ficará vinculada ao Amigo Mobilizador que convidou você.' : ''}</p>
  <div id="ok" hidden></div>
  <form id="f" novalidate><label class="f" for="b_d">O que você quer doar?</label><textarea id="b_d" rows="3" maxlength="600" placeholder="Ex.: sofá de 3 lugares, couro, 2,10 m"></textarea>
  <div class="grid2"><div><label class="f" for="b_c">Tipo</label><select id="b_c">${Object.keys(BCAT).map(k => `<option value="${k}">${BCAT[k]}</option>`).join('')}</select></div><div><label class="f" for="b_q">Quantidade</label><input id="b_q" type="number" min="1" max="999" value="1" inputmode="numeric"></div></div>
  <div class="grid2"><div><label class="f" for="b_e">Estado</label><select id="b_e">${Object.keys(BEST).map(k => `<option value="${k}" ${k === 'bom' ? 'selected' : ''}>${BEST[k]}</option>`).join('')}</select></div><div><label class="f" for="b_v">Valor estimado (R$, opcional)</label><input id="b_v" type="number" min="0" step="1" inputmode="numeric"></div></div>
  <label class="f" for="b_l">Bairro / cidade onde o bem está</label><input id="b_l" maxlength="200" autocomplete="address-level2">
  <label class="f" for="b_t">Como será a entrega?</label><select id="b_t"><option value="retirada">Preciso que o Instituto retire</option><option value="doador_entrega">Eu levo até o Instituto</option></select>
  <label class="f" for="b_n">Seu nome</label><input id="b_n" autocomplete="name"><label class="f" for="b_m">E-mail</label><input id="b_m" type="email" inputmode="email" autocomplete="email"><label class="f" for="b_w">WhatsApp (com DDD)</label><input id="b_w" type="tel" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999" required>
  <label class="chk"><input type="checkbox" id="b_k"> <span>Autorizo o Instituto a usar meus dados para tratar esta doação de bens.</span></label><p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" id="go" type="submit">Oferecer doação</button></form></div>
  <div class="card"><h3>Consultar uma doação de bens</h3><form id="fc" novalidate><label class="f" for="c_c">Código (BEM-…)</label><input id="c_c" autocapitalize="characters"><label class="f" for="c_e">E-mail da doação</label><input id="c_e" type="email" inputmode="email"><p class="err" id="er2" role="alert"></p><button class="btn btn-ghost btn-block" type="submit">Consultar</button></form><div id="cres"></div></div>`);
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => {
    const r = await api('POST', '/api/public/bem', { descricao: $('#b_d').value, categoria: $('#b_c').value, quantidade: Number($('#b_q').value), estado: $('#b_e').value, valor_estimado: $('#b_v').value, local_retirada: $('#b_l').value, entrega: $('#b_t').value, nome: $('#b_n').value, email: $('#b_m').value, telefone: $('#b_w').value, consentimento: $('#b_k').checked, amigo: code });
    $('#f').hidden = true; const ok = $('#ok'); ok.hidden = false;
    ok.innerHTML = `<div class="card" style="margin-top:12px;border-color:#84A844"><b>Obrigado, ${esc(first($('#b_n').value))}! Recebemos sua oferta.</b><p class="small muted" style="margin-top:6px">Seu código:</p><div class="code">${esc(r.codigo)}</div><p class="small muted" style="margin-top:8px">A equipe vai analisar e entrar em contato. Guarde o código para consultar o andamento com o seu e-mail.${r.indicado_por ? ' Indicação de ' + esc(r.indicado_por) + '.' : ''}</p></div>`;
  }, $('#er')); };
  $('#fc').onsubmit = ev => { ev.preventDefault(); run($('#fc button'), async () => {
    const { bem } = await api('POST', '/api/public/bem/consulta', { codigo: $('#c_c').value, email: $('#c_e').value });
    $('#cres').innerHTML = `<div style="margin-top:12px"><div class="row between"><b>${esc(BCAT[bem.categoria] || '')}${bem.quantidade > 1 ? ' (' + bem.quantidade + ')' : ''}</b>${bpill(bem.status)}</div><p class="small muted">${esc(bem.descricao)}</p>${bem.motivo ? `<p class="small" style="margin-top:6px">${esc(bem.motivo)}</p>` : ''}<p class="small muted" style="margin-top:6px">Oferecido em ${dt(bem.created_at)}</p></div>`;
  }, $('#er2')); };
}
async function vBensAmigo() {
  amigoShell('doacoes', '<div class="sk"></div>');
  const { bens, totais } = await api('GET', '/api/amigo/bens'), link = `${origin()}/#/bens?amigo=${me.codigo}`;
  amigoShell('doacoes', `<div class="row between"><h2>Bens doados</h2><a class="btn btn-ghost btn-sm" href="#/painel/doacoes">← Doações</a></div>
  <div class="link-card"><b>Seu link para doação de bens</b><div class="url" id="lk">${esc(link)}</div><div class="btns"><button class="btn btn-sm" id="cl">Copiar link</button><a class="btn btn-green btn-sm" target="_blank" rel="noopener" href="${waLink('', 'Você tem móveis ou equipamentos para doar ao Instituto Bem Me Care? Ofereça por aqui: ' + link)}">Enviar por WhatsApp</a></div></div>
  <div class="kpis"><div class="kpi"><b>${brl(totais.a_pagar)}</b><span>Comissão a receber</span></div><div class="kpi"><b>${brl(totais.paga)}</b><span>Comissão paga</span></div></div>
  <p class="small muted">A comissão é calculada sobre o valor da venda do bem no outlet, conforme regra definida pelo Instituto. Nome do doador aparece abreviado.</p>
  <div class="card">${bens.map(b => `<div class="item"><div><b>${esc(BCAT[b.categoria] || '')}${b.quantidade > 1 ? ' (' + b.quantidade + ')' : ''} · ${esc(b.nome)}</b><div class="small muted">${esc(b.descricao.slice(0, 80))} · ${dt(b.created_at)}</div>${b.status === 'vendido' ? `<div class="small muted">Vendido por ${brl(b.valor_venda_cent)}${b.comissao_cent ? ` · comissão ${brl(b.comissao_cent)} (${b.comissao_status === 'paga' ? 'paga' : 'a pagar'})` : ''}</div>` : ''}</div>${bpill(b.status)}</div>`).join('') || '<p class="muted">Ainda não há bens doados pelo seu link.</p>'}</div>`);
  $('#cl').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Link copiado'); } catch (e) { toast('Copie o link manualmente'); } };
}
const BFILT = [['oferecido', 'Novos'], ['aceito', 'Aceitos'], ['recebido', 'Em estoque'], ['em_outlet', 'No outlet'], ['vendido', 'Vendidos'], ['recusado', 'Recusados'], ['', 'Todos']];
async function vAdmBens() {
  adminShell('bens', '<div class="sk"></div>');
  let filtro = sessionStorage.getItem('bens_f'); if (filtro === null) filtro = 'oferecido'; let q = '';
  const draw = async () => {
    const { bens, contagem } = await api('GET', `/api/admin/bens?status=${filtro}&q=${encodeURIComponent(q)}`);
    $('#bl').innerHTML = (bens.map(b => {
      const acts = [];
      const A = (id, t, cls) => acts.push(`<button class="btn ${cls || 'btn-ghost'} btn-sm" data-a="${id}" data-i="${b.id}">${t}</button>`);
      if (b.status === 'oferecido') { A('aceito', 'Aceitar', 'btn-green'); A('recusado', 'Recusar'); }
      if (b.status === 'aceito') { A('recebido', 'Marcar recebido', 'btn-green'); A('cancelado', 'Cancelar'); }
      if (b.status === 'recebido') { A('outlet', 'Enviar ao outlet', 'btn-green'); }
      if (b.status === 'em_outlet') { A('venda', 'Registrar venda', 'btn-green'); A('voltar', 'Voltar ao estoque'); }
      if (b.status === 'vendido') { if (b.comissao_status === 'a_pagar') A('pagar', 'Pagar comissão', 'btn-green'); if (b.comissao_status !== 'paga') A('desfazer', 'Desfazer venda'); }
      if (b.status === 'recusado') A('reabrir', 'Reabrir');
      const w = dig(b.telefone || '');
      return `<div class="card"><div class="row between"><b>${esc(BCAT[b.categoria] || '')}${b.quantidade > 1 ? ' (' + b.quantidade + ')' : ''} · ${esc(b.codigo)}</b>${bpill(b.status)}</div>
      <p style="margin-top:6px">${esc(b.descricao)}</p><div class="small muted">${esc(BEST[b.estado] || '')}${b.valor_estimado_cent != null ? ' · estimado ' + brl(b.valor_estimado_cent) : ''} · ${b.entrega === 'retirada' ? 'precisa de retirada' : 'doador entrega'}${b.local_retirada ? ' · ' + esc(b.local_retirada) : ''}</div>
      <div class="small muted">${esc(b.nome || '')} · ${esc(b.email || '')}${w ? ` · <a target="_blank" rel="noopener" href="${waLink(w, 'Olá! Aqui é do Instituto Bem Me Care, sobre a sua oferta de doação ' + b.codigo + '.')}">WhatsApp</a>` : ''} · ${dtt(b.created_at)}</div>
      <div class="small muted">${b.amigo_nome ? 'Amigo Mobilizador: ' + esc(b.amigo_nome) + ' (' + esc(b.amigo_codigo) + ')' : 'Sem Amigo vinculado'}${b.preco_outlet_cent ? ' · outlet ' + brl(b.preco_outlet_cent) : ''}${b.status === 'vendido' ? ' · vendido ' + brl(b.valor_venda_cent) + (b.comissao_cent ? ' · comissão ' + brl(b.comissao_cent) + ' (' + (b.comissao_status === 'paga' ? 'paga' : 'a pagar') + ')' : '') : ''}</div>
      ${b.motivo ? `<div class="small">${esc(b.motivo)}</div>` : ''}<div class="btns" style="margin-top:10px">${acts.join('')}</div></div>`;
    }).join('') || '<p class="muted">Nada por aqui.</p>');
    $('#bc').innerHTML = BFILT.map(([k, n]) => `<button class="chip ${k === filtro ? 'on' : ''}" data-f="${k}">${n}${k && contagem[k] ? ' (' + contagem[k] + ')' : ''}</button>`).join('');
    $$('#bc [data-f]').forEach(x => x.onclick = () => { filtro = x.dataset.f; sessionStorage.setItem('bens_f', filtro); draw(); });
    $$('#bl [data-a]').forEach(x => x.onclick = async () => {
      const id = x.dataset.i, a = x.dataset.a, ask = (m, d) => { const v = window.prompt(m, d || ''); return v === null ? null : v.replace(',', '.'); };
      try {
        if (a === 'aceito' || a === 'recebido' || a === 'cancelado') await api('POST', `/api/admin/bens/${id}/status`, { status: a });
        else if (a === 'recusado') { const m = window.prompt('Motivo da recusa (aparece para o doador):', ''); if (m === null) return; await api('POST', `/api/admin/bens/${id}/status`, { status: 'recusado', motivo: m }); }
        else if (a === 'reabrir') await api('POST', `/api/admin/bens/${id}/status`, { status: 'oferecido' });
        else if (a === 'voltar') await api('POST', `/api/admin/bens/${id}/status`, { status: 'recebido' });
        else if (a === 'outlet') { const v = ask('Preço de venda no outlet (R$):'); if (!v) return; await api('POST', `/api/admin/bens/${id}/outlet`, { preco: v }); }
        else if (a === 'venda') { const v = ask('Valor efetivamente vendido (R$):'); if (!v) return; const r = await api('POST', `/api/admin/bens/${id}/venda`, { valor: v }); toast(r.comissao_cent ? 'Venda registrada. Comissão: ' + brl(r.comissao_cent) : 'Venda registrada'); }
        else if (a === 'desfazer') { if (!window.confirm('Desfazer a venda e voltar o bem ao outlet?')) return; await api('POST', `/api/admin/bens/${id}/venda/desfazer`, {}); }
        else if (a === 'pagar') { const ref = window.prompt('Referência do pagamento (ex.: comprovante Pix):', ''); if (ref === null) return; await api('POST', `/api/admin/bens/${id}/comissao/pagar`, { referencia: ref }); }
        draw();
      } catch (e) { toast(e.erro || 'Não foi possível concluir'); }
    });
  };
  adminShell('bens', `<div class="row between"><h2>Bens doados</h2><button class="btn btn-ghost btn-sm" id="nb">+ Cadastrar</button></div><p class="small muted">Fluxo: oferecido → aceito → recebido → outlet → vendido. O bem vinculado a um Amigo gera comissão sobre o valor da venda (percentual em Ajustes).</p><div class="chips" id="bc" style="margin:10px 0"></div><input id="bq" type="search" placeholder="Buscar por doador, descrição ou código"><div id="bl"></div>`);
  let tm; $('#bq').oninput = () => { clearTimeout(tm); tm = setTimeout(() => { q = $('#bq').value; draw(); }, 250); };
  $('#nb').onclick = () => bemNovoSheet(draw);
  draw();
}
function bemNovoSheet(done) {
  sheet('Cadastrar doação de bens', `<form id="fn" novalidate><label class="f" for="n_d">Descrição</label><textarea id="n_d" rows="2" maxlength="600"></textarea><div class="grid2"><div><label class="f" for="n_c">Tipo</label><select id="n_c">${Object.keys(BCAT).map(k => `<option value="${k}">${BCAT[k]}</option>`).join('')}</select></div><div><label class="f" for="n_q">Quantidade</label><input id="n_q" type="number" min="1" value="1"></div></div>
  <label class="f" for="n_n">Doador</label><input id="n_n"><label class="f" for="n_m">E-mail</label><input id="n_m" type="email"><label class="f" for="n_w">WhatsApp (opcional)</label><input id="n_w" type="tel"><label class="f" for="n_a">Código do Amigo Mobilizador (opcional)</label><input id="n_a" maxlength="12" autocapitalize="characters"><p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" id="go" type="submit">Cadastrar</button></form>`);
  $('#fn').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('POST', '/api/admin/bens', { descricao: $('#n_d').value, categoria: $('#n_c').value, quantidade: Number($('#n_q').value), nome: $('#n_n').value, email: $('#n_m').value, telefone: $('#n_w').value, amigo_codigo: $('#n_a').value }); closeSheet(); toast('Cadastrado'); done(); }, $('#er')); };
}
/* ---------- Empresas Amigas: formulario publico, indicacao pelo Amigo e painel do agente ---------- */
const EST_EMP = { nova: ['Nova', ''], em_analise: ['Em análise', 'gold'], aprovada: ['Aprovada', 'green'], contatada: ['Contatada', 'gold'], interessada: ['Interessada', 'green'], apoiadora: ['Apoiadora', 'green'], recusada: ['Recusada', 'red'], suprimida: ['Saída', 'red'] };
const epill = s => { const e = EST_EMP[s] || [s, '']; return `<span class="pill ${e[1]}">${esc(e[0])}</span>`; };
async function vEmpresaAmiga() {
  const code = ((location.hash.split('?')[1] || '').match(/c=([A-Za-z0-9]{4,12})/) || [])[1] || '';
  let pre = null, tx = { email: '', whatsapp: '' };
  try { tx = await api('GET', '/api/public/empresa-amiga/textos'); } catch (e) { /* usa vazio */ }
  if (code) { try { pre = (await api('GET', '/api/public/empresa-amiga/' + code.toUpperCase())).empresa; } catch (e) { pre = null; } }
  publicShell(`<div class="card" style="margin-top:8px"><p class="kicker">Rede Nacional de Solidariedade Bem Me Care</p><h2>Sua empresa pode ser uma <em>Empresa Amiga</em>.</h2><p class="small muted" style="margin-top:8px">Empresas Amigas apoiam as ações sociais do Instituto Bem Me Care. Conte quem é a sua empresa e a nossa equipe entra em contato para apresentar o projeto e as formas de apoio. Sem compromisso.</p>${pre ? `<p class="notice" style="margin-top:12px">Você recebeu este convite para <b>${esc(pre.nome)}</b>. Confirme os dados abaixo.</p>` : ''}</div>
  <div id="ok" hidden></div>
  <form id="f" class="card" novalidate><label class="f" for="e_n">Nome da empresa</label><input id="e_n" maxlength="140" autocomplete="organization" value="${esc(pre ? pre.nome : '')}">
  <label class="f" for="e_c">Seu nome (responsável pelo contato)</label><input id="e_c" maxlength="120" autocomplete="name" value="${esc(pre && pre.contato_nome || '')}"><label class="f" for="e_g">Cargo (opcional)</label><input id="e_g" maxlength="80" autocomplete="organization-title">
  <label class="f" for="e_m">E-mail</label><input id="e_m" type="email" inputmode="email" autocomplete="email"><label class="f" for="e_t">Telefone ou WhatsApp com DDD</label><input id="e_t" type="tel" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999">
  <div class="grid2"><div><label class="f" for="e_s">Site (opcional)</label><input id="e_s" maxlength="200" inputmode="url" placeholder="suaempresa.com.br" value="${esc(pre && pre.site || '')}"></div><div><label class="f" for="e_ci">Cidade</label><input id="e_ci" maxlength="80" autocomplete="address-level2" value="${esc(pre && pre.cidade || '')}"></div></div>
  <label class="f" for="e_x">Quer nos contar algo? (opcional)</label><textarea id="e_x" rows="2" maxlength="600"></textarea>
  <label class="chk"><input type="checkbox" id="e_k1"> <span>${esc(tx.email)}</span></label>
  <label class="chk"><input type="checkbox" id="e_k2"> <span>${esc(tx.whatsapp)} <span class="small muted">(opcional)</span></span></label>
  <p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block btn-lg" id="go" type="submit">Quero ser Empresa Amiga</button></form>
  <p class="small muted" style="margin:0 4px 90px">Usamos estes dados só para falar com você sobre o Instituto. Você pode pedir para sair a qualquer momento respondendo SAIR.</p>`, true);
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => {
    await api('POST', '/api/public/empresa-amiga', { codigo: code, nome: $('#e_n').value, contato_nome: $('#e_c').value, contato_cargo: $('#e_g').value, email: $('#e_m').value, telefone: $('#e_t').value, site: $('#e_s').value, cidade: $('#e_ci').value, mensagem: $('#e_x').value, consentimento: $('#e_k1').checked, consentimento_whatsapp: $('#e_k2').checked });
    $('#f').hidden = true; const ok = $('#ok'); ok.hidden = false;
    ok.innerHTML = `<div class="card" style="margin-top:12px;border-color:#84A844"><b>Obrigado, ${esc(first($('#e_c').value))}! Recebemos o cadastro da ${esc($('#e_n').value)}.</b><p class="small muted" style="margin-top:6px">Nossa equipe vai entrar em contato pelos canais que você autorizou. O bem começa com você.</p><a class="btn btn-ghost btn-block" style="margin-top:12px" href="#/">Voltar ao início</a></div>`; scrollTo(0, 0);
  }, $('#er')); };
}
async function vEmpresasAmigo() {
  amigoShell('mais', '<div class="sk"></div>');
  const { empresas, base } = await api('GET', '/api/amigo/empresas');
  amigoShell('mais', `<div class="row between"><h2>Empresas que indiquei</h2><button class="btn btn-green btn-sm" id="ni">+ Indicar</button></div><p class="small muted">Indique empresas que você conhece. Você envia o convite pessoalmente e é a própria empresa que autoriza o contato do Instituto.</p>
  ${empresas.length ? empresas.map(e => `<div class="card"><div class="row between"><b>${esc(e.nome)}</b>${epill(e.status)}</div><div class="small muted">${esc(e.cidade || '')} · indicada em ${dt(e.created_at)}</div><p class="small" style="margin-top:6px">${e.cons_email_at || e.cons_whatsapp_at ? 'A empresa já autorizou o contato do Instituto.' : 'Aguardando a empresa autorizar pelo convite.'}</p><div class="row" style="margin-top:8px;gap:8px"><button class="btn btn-ghost btn-sm" data-cp="${esc(e.codigo)}">Copiar convite</button><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${esc(waLink('', 'Olá! Convido a sua empresa para conhecer o Instituto Bem Me Care e ser uma Empresa Amiga: ' + base + '/#/empresa-amiga?c=' + e.codigo))}">Enviar por WhatsApp</a></div></div>`).join('') : '<div class="card muted" style="margin-top:12px">Você ainda não indicou nenhuma empresa.</div>'}`);
  $$('[data-cp]').forEach(b => b.onclick = () => copy(`${base}/#/empresa-amiga?c=${b.dataset.cp}`, 'Convite copiado'));
  $('#ni').onclick = () => {
    sheet('Indicar uma empresa', `<form id="fi" novalidate><label class="f" for="i_n">Nome da empresa</label><input id="i_n" maxlength="140"><label class="f" for="i_c">Pessoa de contato (opcional)</label><input id="i_c" maxlength="120"><div class="grid2"><div><label class="f" for="i_s">Site (opcional)</label><input id="i_s" maxlength="200" inputmode="url"></div><div><label class="f" for="i_ci">Cidade</label><input id="i_ci" maxlength="80"></div></div><label class="f" for="i_o">Como você conhece a empresa? (opcional)</label><input id="i_o" maxlength="400"><p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" id="go" type="submit">Gerar convite</button></form>`);
    $('#fi').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { const r = await api('POST', '/api/amigo/empresas', { nome: $('#i_n').value, contato_nome: $('#i_c').value, site: $('#i_s').value, cidade: $('#i_ci').value, nota: $('#i_o').value }); closeSheet(); copy(r.convite, 'Indicação criada. Convite copiado'); vEmpresasAmigo(); }, $('#er')); };
  };
}
let agFiltro = '', agBusca = '', agFiltroRotulo = '';
async function vAdmAgente(id) {
  if (id) return vAdmEmpresa(id);
  adminShell('agente', '<div class="sk"></div>');
  const qs = []; if (agFiltro === 'humano') qs.push('humano=1'); else if (agFiltro === 'permissao') qs.push('permissao=1'); else if (agFiltro === 'rascunho') qs.push('rascunho=1'); else if (agFiltro === 'fila') qs.push('fila=1'); else if (agFiltro === 'falhas') qs.push('falhas=1'); else if (agFiltro.startsWith('c:')) qs.push('campanha=' + encodeURIComponent(agFiltro.slice(2))); else if (agFiltro.startsWith('cat:')) qs.push('categoria=' + encodeURIComponent(agFiltro.slice(4))); else if (agFiltro) qs.push('status=' + agFiltro);
  if (agBusca) qs.push('q=' + encodeURIComponent(agBusca));
  const fq = qs.length ? '?' + qs.join('&') : '';
  const [st, { empresas, campanhas }, { metricas: mt }, ro] = await Promise.all([api('GET', '/api/admin/agente'), api('GET', '/api/admin/empresas' + fq), api('GET', '/api/admin/agente/metricas'), api('GET', '/api/admin/rotina')]);
  const pc = (a, b) => b ? Math.round(1000 * a / b) / 10 + '%' : '–';
  const wa = st.whatsapp, total = Object.values(st.contagem).reduce((a, b) => a + b, 0);
  const pp = ro.pendencias || {}, u = ro.ultima || {}, ini = x => String(x || '').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  const goCard = (n, t, sub, go) => n ? `<a href="#" data-go="${go}"><b class="n">${n}</b><span><strong>${t}</strong><small>${sub}</small></span>${ic('arrow')}</a>` : '';
  const todo = [goCard(pp.envios_whatsapp, 'WhatsApps para enviar', 'Aprovados, prontos para um toque', 'envio'), goCard(pp.mensagens_empresas_para_aprovar, 'Mensagens para aprovar', 'Rascunhos para empresas', 'rascunho'), goCard(pp.empresas_precisam_de_pessoa, 'Pedem atendimento', 'Precisam de uma pessoa', 'humano'), goCard(pp.interacoes_pendentes, 'Interações nas redes', 'Curtir e comentar, uma a uma', 'interagir')].join('');
  const fila = [['', 'Todas'], ['rascunho', 'Para aprovar' + (st.rascunhos ? ' · ' + st.rascunhos : '')], ['fila', 'Na fila de envio'], ['humano', 'Aguardando a equipe']].concat(st.exige_permissao ? [['permissao', 'Fila de permissão' + (mt.aguardando_permissao ? ' · ' + mt.aguardando_permissao : '')]] : []).concat([['falhas', 'Falhas']]);
  const selSt = Object.keys(EST_EMP).includes(agFiltro) ? agFiltro : '', selCa = agFiltro.startsWith('c:') ? agFiltro : '';
  const quando = u.quando ? new Date(u.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null, rr = u.resultado || {}, re = rr.empresas || {};
  const aten = [[pp.empresas_sem_telefone, 'empresas sem telefone para o WhatsApp'], [pp.dm_janela_fechando, 'mensagens diretas a menos de 6 h de fechar a janela de 24 h da Meta'], [pp.falhas_7d, 'falhas de envio nos últimos 7 dias'], [re.sem_insta_instituto, 'empresas prontas, mas falta o @ oficial do Instagram do Instituto (cadastre em Ajustes)']].filter(x => x[0]);
  adminShell('agente', `<div class="adm-hello"><div><h2>Empresas</h2><p>${total} cadastrada(s)${st.precisa_humano ? ' · ' + st.precisa_humano + ' aguardando a equipe' : ''}</p></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-dark" id="gb">Buscar no Google</button><button class="btn" id="gr">Gerar rascunhos de WhatsApp</button><button class="btn" id="ne">+ Nova empresa</button><a class="btn" href="/api/admin/export/publico-meta-empresas">Baixar público para a Meta</a></div></div>
  ${agFiltro.startsWith('cat:') ? `<div class="notice">Filtrando por categoria de propensão: <b>${esc(agFiltroRotulo || agFiltro.slice(4))}</b> <button class="btn btn-ghost btn-sm" id="ag_catx" type="button" style="margin-left:8px">Limpar filtro</button></div>` : ''}
  ${todo ? `<div class="adm-todo">${todo}</div>` : ''}
  <div class="kpis"><div class="kpi"><b>${mt.cadastradas}</b><span>Cadastradas</span></div><div class="kpi"><b>${mt.contatadas}</b><span>Contatadas</span></div><div class="kpi"><b>${mt.responderam}</b><span>Responderam${mt.taxa_resposta == null ? '' : ' (' + mt.taxa_resposta + '%)'}</span></div><div class="kpi"><b>${mt.interessadas}</b><span>Interessadas</span></div><div class="kpi"><b>${mt.apoiadoras}</b><span>Apoiadoras</span></div><div class="kpi"><b>${brl(mt.apoio_total_cent)}</b><span>Apoio confirmado</span></div></div>
  <div class="adm-bar"><input id="ag_q" type="search" placeholder="Buscar por nome, e-mail ou contato" value="${esc(agBusca)}" aria-label="Buscar empresas"><select id="ag_st" aria-label="Filtrar por status"><option value="">Todos os status</option>${Object.keys(EST_EMP).map(k => `<option value="${k}" ${selSt === k ? 'selected' : ''}>${EST_EMP[k][0]}${st.contagem[k] ? ' (' + st.contagem[k] + ')' : ''}</option>`).join('')}</select>${(campanhas || []).length ? `<select id="ag_ca" aria-label="Filtrar por campanha"><option value="">Todas as campanhas</option>${campanhas.map(c => `<option value="c:${esc(c)}" ${selCa === 'c:' + c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}</div>
  <div class="chips" style="margin:8px 0 12px">${fila.map(f => `<button class="chip ${agFiltro === f[0] ? 'on' : ''}" data-f="${f[0]}">${f[1]}</button>`).join('')}</div>
  <div class="adm-list">${empresas.length ? empresas.map(e => `<a class="adm-row" href="#/admin/agente/${e.id}"><i class="adm-av">${esc(ini(e.nome))}</i><span class="adm-rm"><strong>${esc(e.nome)}</strong><small>${esc([e.cidade, e.categoria, e.contato_nome].filter(Boolean).join(' · ') || 'sem detalhes')}</small></span><span class="adm-rc">${e.precisa_humano ? '<span class="pill red">Responder</span>' : ''}${e.afinidade != null ? `<span class="adm-af" title="Afinidade">${e.afinidade}</span>` : ''}<small class="adm-ch">${[e.cons_whatsapp_at ? 'WhatsApp' : '', e.instagram ? 'Instagram' : '', e.facebook ? 'Facebook' : '', e.cons_email_at ? 'E-mail' : ''].filter(Boolean).join(' · ')}</small></span><span class="adm-rs">${epill(e.status)}</span></a>`).join('') : '<div class="adm-vazio">Nenhuma empresa neste filtro.</div>'}</div>
  <details class="adm-setup"><summary><span>Automação e configurações</span><span class="pill ${ro.agendador ? 'green' : 'gold'}">Agendador ${ro.agendador ? 'ligado' : 'não configurado'}</span></summary><div class="adm-setup-b">
    <div class="row" style="flex-wrap:wrap;gap:6px"><span class="pill ${st.ia ? 'green' : 'gold'}">IA ${st.ia ? 'ligada' : 'sem chave válida'}</span><span class="pill ${wa.configurado ? 'green' : 'gold'}">WhatsApp ${wa.configurado ? 'configurado' : 'não configurado'}</span><span class="pill ${st.rascunhos ? 'gold' : ''}">${st.rascunhos} na fila</span><span class="pill ${st.precisa_humano ? 'red' : ''}">${st.precisa_humano} aguardando a equipe</span><span class="pill">${st.suprimidos} na lista de saída</span></div>
    <p class="small muted" style="margin-top:10px">A rotina lê os sites, monta os rascunhos de WhatsApp (depois da análise do site e das interações nas redes) e reanalisa mensagens. Ela não aprova nem envia nada: isso depende da aprovação da equipe (no modo API, aprovar já envia).</p>
    <p class="small" style="margin-top:8px">${quando ? `Última rotina: <b>${quando}</b> (${esc(rr.origem || '')}) · cadastradas <b>${re.cadastradas || 0}</b> · sites lidos <b>${re.lidas || 0}</b> · rascunhos <b>${re.rascunhos || 0}</b> · enviadas <b>${(re.enviadas || 0) + ((rr.redes || {}).enviadas || 0)}</b> · erros <b>${re.erros || 0}</b>` : 'A rotina ainda não rodou.'}</p>
    ${aten.length ? `<ul class="small" style="margin:8px 0 0 18px;line-height:1.6">${aten.map(x => `<li><b>${x[0]}</b> ${x[1]}</li>`).join('')}</ul>` : ''}
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn btn-sm" id="rot_go">Rodar a rotina agora</button><button class="btn btn-sm" id="cfgw">Configurar WhatsApp Business</button><button class="btn btn-sm" id="cfga">Ajustes do agente</button></div>
    <p class="small muted" style="margin-top:12px">Cadastradas ${mt.cadastradas} · autorizaram contato ${mt.autorizaram} (${pc(mt.autorizaram, mt.cadastradas)}) · pediram para sair ${mt.pediram_para_sair} (${mt.taxa_saida == null ? '–' : mt.taxa_saida + '%'}) · falhas de envio em 30 dias ${mt.falhas_30d} · primeiros contatos nas últimas 24 h ${mt.primeiras_24h} de ${st.limite_dia || '–'} · fase ${esc(st.fase || 'piloto')}. Números do próprio sistema; entrega e leitura dependem do retorno da Meta.</p>
  </div></details>`);
  { const q = $('#ag_q'); let t; if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(() => { agBusca = q.value.trim(); vAdmAgente().then(() => { const n = $('#ag_q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }, 350); }; }
  { const a1 = $('#ag_st'), a2 = $('#ag_ca'); if (a1) a1.onchange = () => { agFiltro = a1.value; vAdmAgente(); }; if (a2) a2.onchange = () => { agFiltro = a2.value; vAdmAgente(); }; }
  $$('[data-f]').forEach(b => b.onclick = () => { agFiltro = b.dataset.f; vAdmAgente(); });
  { const cx = $('#ag_catx'); if (cx) cx.onclick = () => { agFiltro = ''; agFiltroRotulo = ''; vAdmAgente(); }; }
  $('#ne').onclick = () => { sheet('Cadastrar empresa', `<form id="fe" novalidate><p class="small muted">Cadastro manual não dá autorização de contato. Registre o consentimento depois, com a origem.</p><label class="f" for="x_n">Nome da empresa</label><input id="x_n" maxlength="140"><label class="f" for="x_c">Contato (opcional)</label><input id="x_c" maxlength="120"><div class="grid2"><div><label class="f" for="x_m">E-mail</label><input id="x_m" type="email"></div><div><label class="f" for="x_t">Telefone</label><input id="x_t" type="tel"></div></div><div class="grid2"><div><label class="f" for="x_s">Site</label><input id="x_s" maxlength="200"></div><div><label class="f" for="x_ci">Cidade</label><input id="x_ci" maxlength="80"></div></div><div class="grid2"><div><label class="f" for="x_cn">CNPJ (opcional)</label><input id="x_cn" inputmode="numeric" maxlength="18"></div><div><label class="f" for="x_ca">Campanha (opcional)</label><input id="x_ca" maxlength="60" placeholder="ex.: Natal 2026"></div></div><label class="f" for="x_p">ID do lugar no Google Maps (opcional)</label><input id="x_p" maxlength="200" placeholder="place_id"><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" id="go" type="submit">Cadastrar</button></form>`);
    $('#fe').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { const r = await api('POST', '/api/admin/empresas', { nome: $('#x_n').value, contato_nome: $('#x_c').value, email: $('#x_m').value, telefone: $('#x_t').value, site: $('#x_s').value, cidade: $('#x_ci').value, place_id: $('#x_p').value, cnpj: $('#x_cn').value, campanha: $('#x_ca').value }); closeSheet(); location.hash = '#/admin/agente/' + r.id; }, $('#er')); };
  };
  $('#cfgw').onclick = () => sheet('WhatsApp Business (API oficial da Meta)', `<ol class="small" style="padding-left:18px;line-height:1.6"><li>No painel da Meta, crie o app com o produto WhatsApp e um número do Instituto.</li><li>Na Vercel, projeto <b>amigos-bem-me-care</b>, crie as variáveis: <b>WHATSAPP_TOKEN</b>, <b>WHATSAPP_PHONE_ID</b>, <b>WHATSAPP_APP_SECRET</b>, <b>WHATSAPP_VERIFY_TOKEN</b> (texto à sua escolha) e, se quiser outro nome, <b>WHATSAPP_TEMPLATE</b>.</li><li>No webhook do app Meta, use a URL abaixo, o mesmo token de verificação e assine o campo <b>messages</b>.</li><li>Cadastre na Meta o modelo <b>${esc(wa.template)}</b> (categoria Marketing, idioma pt_BR) com o texto abaixo.</li></ol>
  <p class="small" style="margin-top:8px"><b>URL do webhook</b></p><div class="code" style="font-size:12px;word-break:break-all">${esc(wa.webhook)}</div><p class="small" style="margin-top:8px"><b>Modelos a aprovar na Meta (${(st.templates || []).length})</b></p>${(st.templates || []).map(t => `<p class="small" style="margin-top:8px"><b>${esc(t.nome)}</b> · idioma pt_BR · categoria Marketing</p><div class="code" style="font-size:12px;text-align:left;white-space:pre-wrap">${esc(t.texto)}</div>`).join('')}<p class="small muted" style="margin-top:8px">Variáveis (exemplos para o formulário da Meta): nos modelos recente e anterior, {{1}} @perfil da empresa (ex.: @padariaboamassa), {{2}} detalhe da publicação (ex.: a nova linha de pães), {{3}} @ do Instituto. No modelo "sem", {{1}} @perfil ou nome da empresa e {{2}} @ do Instituto. Nenhum modelo pede doação. Verifique: token ${wa.configurado ? 'ok' : 'ausente'}, segredo do app ${wa.app_secret ? 'ok' : 'ausente'}, token de verificação ${wa.verify_token ? 'ok' : 'ausente'}.</p>`);
  ligaRotina(vAdmAgente);
  $('#gr').onclick = async () => {
    const info = await api('GET', '/api/admin/rascunhos-lote');
    sheet('Gerar rascunhos de WhatsApp', `<p class="small muted">O sistema lê o site de cada empresa, consulta o Instagram pela API oficial, personaliza a abertura e, sem base nenhuma, usa o modelo genérico aprovado. Ninguém precisa interagir antes. <b>Nada é enviado:</b> cada mensagem passa pelo Juiz e pela sua aprovação.</p>
      <p style="margin:12px 0"><b id="lt_n">${info.elegiveis}</b> empresa(s) elegível(is) agora.</p>
      <p class="small"><b>Ordem de prioridade:</b> 1º empresas com <b>site e Instagram</b> (${info.site_e_instagram}), 2º com um dos dois (${info.um_dos_dois}), por último as sem nenhum (${info.sem_base})${info.so_com_base ? ', que ficam <b>de fora</b> pelo ajuste "só com base"' : ', que recebem o modelo genérico'}. Dentro de cada grupo, a maior afinidade vem primeiro.</p>
      ${info.instagram_instituto ? '' : '<p class="err" style="display:block">Cadastre o @ oficial do Instagram do Instituto em Ajustes antes de gerar.</p>'}
      <div class="prog" style="margin:10px 0"><i id="lt_b" style="width:0%"></i></div>
      <p class="small" id="lt_s" role="status">Pronto para começar.</p>
      <div class="small" id="lt_g" style="margin-top:6px"></div>
      <div class="small" id="lt_m" style="margin-top:6px"></div>
      <p class="small muted">Cada rascunho sem interação nas redes consulta o site (e a IA) uma vez, e isso tem custo por chamada. Dá para parar a qualquer momento.</p>
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn btn-green" id="lt_go" ${info.elegiveis && info.instagram_instituto ? '' : 'disabled'}>Gerar rascunhos</button><button class="btn" id="lt_pare" style="display:none">Parar</button></div>`);
    let parar = false, tot = 0, semBase = 0, rep = 0; const falhas = [], porMotivo = {}, grupos = [[0, 0], [0, 0], [0, 0]], gMot = {}, ini = info.elegiveis; let seg = 0;
    $('#lt_pare').onclick = () => { parar = true; $('#lt_s').textContent = 'Parando ao fim do lote atual...'; };
    $('#lt_go').onclick = async () => {
      $('#lt_go').style.display = 'none'; $('#lt_pare').style.display = '';
      try {
        for (let i = 0; i < 400 && !parar; i++) {
          const r = await api('POST', '/api/admin/rascunhos-lote', { limite: 25, ignorar: falhas });
          tot += r.criados; semBase += r.genericos; rep += r.reprovados_juiz; falhas.push(...r.falhas); seg += r.segundos || 0; (r.por_grupo || []).forEach((g, k) => { grupos[k][0] += g.criados; grupos[k][1] += g.genericos; }); for (const x of r.genericos_com_base || []) gMot[x.motivo] = (gMot[x.motivo] || 0) + 1; for (const x of r.por_motivo || []) porMotivo[x.motivo] = (porMotivo[x.motivo] || 0) + x.total;
          const feito = tot + falhas.length;
          $('#lt_b').style.width = Math.min(100, ini ? Math.round(100 * feito / ini) : 100) + '%';
          $('#lt_n').textContent = r.restantes;
          $('#lt_s').textContent = tot + ' rascunho(s) criado(s)' + (semBase ? ' · ' + semBase + ' com o modelo genérico' : '') + (rep ? ' · ' + rep + ' reprovado(s) pelo Juiz' : '') + ' · restam ' + r.restantes + ' · ' + falhas.length + ' sem rascunho · ' + Math.round(seg) + ' s';
          $('#lt_g').innerHTML = '<b>Criados por grupo de prioridade:</b> ' + ['Site e Instagram', 'Site ou Instagram', 'Sem site nem Instagram'].map((n, k) => n + ': <b>' + grupos[k][0] + '</b>' + (grupos[k][1] ? ' (' + grupos[k][1] + ' no modelo genérico)' : '')).join(' · ') + (Object.keys(gMot).length ? '<br>Genéricos em empresas que TÊM site ou Instagram, porque não deu para ler: ' + Object.keys(gMot).map(k => esc(k)).join('; ') : '');
          $('#lt_m').innerHTML = Object.keys(porMotivo).length ? '<b>Por que ' + falhas.length + ' empresa(s) ficaram sem rascunho:</b><ul style="margin:4px 0 0 18px">' + Object.keys(porMotivo).map(k => '<li>' + esc(k) + ' (' + porMotivo[k] + ')</li>').join('') + '</ul>' : '';
          if (r.parar || !r.restantes || (!r.criados && !r.falhas.length)) break;
        }
      } catch (e) { $('#lt_s').textContent = 'Parou: ' + (e.message || 'erro') + '. Criados até aqui: ' + tot + '.'; }
      $('#lt_pare').style.display = 'none';
      toast(tot + ' rascunho(s) para aprovar');
    };
  };
  $('#gb').onclick = async () => {
    const ps = await api('GET', '/api/admin/places/status');
    sheet('Buscar empresas no Google', `<form id="fg" novalidate><p class="small muted">Busca pela API oficial do Google, ao vivo. As empresas que atendem o critério de qualidade já vêm marcadas: nota 4,0 ou mais, 10 avaliações ou mais, telefone e operando. Você revisa e cadastra. Quem entra aqui <b>não recebe mensagem nesta etapa</b>.</p>${ps.configurado ? '' : '<p class="err" style="display:block">A chave do Google ainda não está conectada. Crie GOOGLE_PLACES_KEY na Vercel (projeto amigos-bem-me-care).</p>'}<label class="f" for="g_q">Tipo de empresa</label><input id="g_q" maxlength="80" placeholder="ex.: padaria, clínica, indústria"><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">${[['Bancos e corretoras','banco'],['Seguradoras','seguradora'],['Alimentos e bebidas','indústria de alimentos e bebidas'],['Mineração','mineradora']].map(x => `<button type="button" class="btn btn-ghost btn-sm g_set" data-t="${x[1]}">${x[0]}</button>`).join('')}</div><label class="f" for="g_c">Cidade</label><input id="g_c" maxlength="60" placeholder="ex.: São Paulo" autocomplete="off"><label class="f" for="g_e">Estado</label><select id="g_e"><option value="">Escolha o estado</option><option value="BR">Todo o Brasil (um estado por vez, 27 buscas)</option>${['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].map(u => `<option value="${u}">${u}</option>`).join('')}</select><p class="small muted" id="g_dica" style="margin:4px 0 0"></p><label class="f" for="g_z">Zona ou região (opcional)</label><input id="g_z" maxlength="60" list="g_zl" placeholder="ex.: Zona Leste, Recife Antigo" autocomplete="off"><datalist id="g_zl"><option value="Zona Leste"><option value="Zona Sul"><option value="Zona Norte"><option value="Zona Oeste"><option value="Centro"></datalist><button class="btn btn-ghost btn-block" id="g_sug" type="button" style="margin-top:8px">Sugerir bairros com a IA</button><div id="g_bs"></div><label class="chk" style="margin-top:8px"><input type="checkbox" id="g_w" checked><span><b>Busca ampla</b>: repete a busca com termos próximos (ex.: pizzaria, cantina, churrascaria) e junta tudo sem repetir. O Google limita cada busca a 60 resultados; esta opção passa disso e faz mais consultas (custo maior).</span></label><label class="chk" style="margin-top:8px"><input type="checkbox" id="g_k" checked><span><b>Trazer nota, avaliações, site e telefone</b>: necessário para o critério de qualidade e para enviar WhatsApp. Consulta de custo maior no Google.</span></label><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" id="go" type="submit" ${ps.configurado ? '' : 'disabled'}>Buscar</button></form><div id="gres"></div>`);
    const limpaBairros = () => { $('#g_bs').innerHTML = ''; };
    $('#g_c').oninput = limpaBairros; $('#g_z').oninput = limpaBairros; $('#g_e').onchange = () => { limpaBairros(); const br = $('#g_e').value === 'BR'; $('#g_dica').textContent = br ? 'Roda uma busca por estado (27) e junta tudo sem repetir. Gasta 27 das 200 buscas permitidas por hora. Deixe a cidade em branco.' : ($('#g_e').value && !$('#g_c').value.trim() ? 'Sem cidade, a busca cobre o estado inteiro.' : ''); $('#g_w').checked = br ? false : $('#g_w').checked; };
    $$('.g_set').forEach(b => { b.onclick = () => { $('#g_q').value = b.dataset.t; }; });
    const itemBairro = b => `<label class="chk" style="margin-top:6px"><input type="checkbox" class="gbx" value="${esc(b)}" checked><span>${esc(b)}</span></label>`;
    $('#g_sug').onclick = () => run($('#g_sug'), async () => {
      const r = await api('POST', '/api/admin/places/bairros', { cidade: $('#g_c').value, estado: $('#g_e').value, zona: $('#g_z').value });
      $('#g_bs').innerHTML = `<div class="card" style="margin-top:8px"><p class="small"><b>${r.bairros.length ? r.bairros.length + ' bairros sugeridos' : 'Sem sugestão'}</b></p><p class="small muted">${esc(r.aviso)}</p><div id="g_bl">${r.bairros.map(itemBairro).join('')}</div><div class="row" style="gap:8px;margin-top:8px"><input id="g_bn" maxlength="60" placeholder="Adicionar bairro" aria-label="Adicionar bairro" style="flex:1;min-width:0"><button class="btn btn-ghost btn-sm" id="g_ba" type="button">Adicionar</button></div><p class="small muted" style="margin-top:6px">Cada bairro marcado vira uma busca (até ${r.max}). Nenhum marcado: busca pelo nome da região.</p></div>`;
      $('#g_ba').onclick = () => { const v = $('#g_bn').value.trim(); if (v.length < 2) return; if ($$('.gbx').length >= r.max) { toast('Máximo de ' + r.max + ' bairros por busca.'); return; } $('#g_bl').insertAdjacentHTML('beforeend', itemBairro(v)); $('#g_bn').value = ''; };
    }, $('#er'));
    $('#fg').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => {
      const br = $('#g_e').value === 'BR', UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
      const corpo = uf => ({ consulta: $('#g_q').value, cidade: br ? '' : $('#g_c').value, estado: uf, zona: br ? '' : $('#g_z').value, bairros: br ? [] : $$('.gbx').filter(k => k.checked).map(k => k.value), contato: $('#g_k').checked, amplo: $('#g_w').checked });
      let r;
      if (br) {
        if ($('#g_c').value.trim()) throw { erro: 'Para o Brasil inteiro deixe a cidade em branco, ou escolha um estado.' };
        const vistos = new Map(); let feitas = 0, falhou = 0, variacoes = 0, semCota = '';
        const um = async () => { while (UFS.length) { const uf = UFS.shift(); try { const x = await api('POST', '/api/admin/places/buscar', corpo(uf)); variacoes += x.variacoes; x.resultados.forEach(q => { if (!vistos.has(q.place_id)) vistos.set(q.place_id, q); }); } catch (e) { falhou++; if (e && e.status === 429) UFS.length = 0; if (e && e.codigo === 'cota_diaria') semCota = e.erro; } feitas++; $('#er').textContent = ''; $('#gres').innerHTML = `<p class="small muted" role="status" style="margin-top:12px">Buscando… ${feitas} de 27 estados${falhou ? ' (' + falhou + ' sem resposta)' : ''}.</p>`; } };
        await Promise.all([um(), um()]);
        const resultados = Array.from(vistos.values()).sort((a, b) => (b.avaliacoes || 0) - (a.avaliacoes || 0));
        if (!resultados.length && semCota) throw { erro: semCota };
        if (!resultados.length && falhou) throw { erro: 'Nenhum estado respondeu. Pode ser o limite de 200 buscas por hora ou a chave do Google. Tente mais tarde.' };
        r = { resultados, total: resultados.length, variacoes, locais: 1 };
        if (semCota) $('#er').textContent = semCota + ' A lista abaixo está incompleta: só os estados buscados antes disso.';
        if (semCota) $('#er').style.display = 'block';
        else if (falhou) toast(falhou + ' estados não responderam; os demais estão na lista.');
      } else r = await api('POST', '/api/admin/places/buscar', corpo($('#g_e').value));
      /* cidade de cada empresa: a digitada ou, na busca ampla, a que vem no endereco do Google ("..., Cidade - UF, CEP") */
      const cidDe = x => { const m = /,\s*([^,]+?)\s*-\s*[A-Z]{2}\b/.exec(x.endereco || ''); return m ? m[1].trim() : ''; }, cid = $('#g_c').value.split(',').pop().trim();
      const nj = r.resultados.filter(x => x.ja_cadastrada).length, novas = r.total - nj;
      const qualDe = x => { const m = []; if (x.avaliacao == null) m.push('sem dados de avaliação'); else { if (x.avaliacao < 4) m.push('nota abaixo de 4,0'); if ((x.avaliacoes || 0) < 10) m.push('menos de 10 avaliações'); } if (!x.telefone) m.push('sem telefone'); if (x.status && x.status !== 'OPERATIONAL') m.push(x.status === 'CLOSED_PERMANENTLY' ? 'fechada' : 'não está operando'); return m; };
      const cartao = (x, i) => { const m = qualDe(x), q = !m.length, nota = x.avaliacao, barra = nota != null ? `<div style="height:6px;width:160px;max-width:100%;background:#e5e7eb;border-radius:3px;overflow:hidden"><i style="display:block;height:6px;width:${Math.round(nota / 5 * 100)}%;background:${nota >= 4 ? '#16a34a' : '#d97706'}"></i></div>` : '';
        return `<div class="card gcard${q ? ' gq' : ''}" data-card="${i}" style="${q ? 'border-left:4px solid #16a34a' : ''}"><div class="row" style="gap:10px;align-items:flex-start">${x.ja_cadastrada ? '' : `<input type="checkbox" class="gsel" data-gs="${i}" data-q="${q ? 1 : 0}" ${q ? 'checked' : ''} aria-label="Selecionar ${esc(x.nome)}" style="margin-top:4px;width:20px;height:20px;flex:none">`}<div style="min-width:0;flex:1"><div class="row between" style="gap:8px;align-items:flex-start"><b>${esc(x.nome)}</b>${x.ja_cadastrada ? '<span class="pill green">Já cadastrada</span>' : q ? '<span class="pill green">Atende o critério</span>' : `<span class="pill gold">${esc(m.join(' · '))}</span>`}</div><div class="small muted">${esc(x.tipo)}${x.tipo ? ' · ' : ''}${esc(x.endereco)}</div>${nota != null ? `<div class="row" style="gap:10px;align-items:center;margin-top:6px"><b style="font-size:18px">★ ${nota.toFixed(1)}</b>${barra}<span class="small muted">${x.avaliacoes} avaliações</span></div>` : ''}<div class="row" style="gap:14px;margin-top:6px;flex-wrap:wrap">${x.telefone ? `<span class="small"><span class="muted">Telefone</span> ${esc(x.telefone)}</span>` : ''}${x.site ? `<span class="small"><span class="muted">Site</span> ${esc(x.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</span>` : ''}</div></div></div><div class="row" style="gap:8px;margin-top:8px">${x.ja_cadastrada ? '' : `<button class="btn btn-green btn-sm" data-gi="${i}">Cadastrar</button>`}${x.maps ? `<a class="lnk" href="${esc(x.maps)}" target="_blank" rel="noopener">Ver no Google Maps</a>` : ''}</div></div>`; };
      const qn = r.resultados.filter(x => !x.ja_cadastrada && !qualDe(x).length).length;
      const resumo = `<div class="card" style="margin-top:12px"><div class="row between" style="gap:12px;flex-wrap:wrap"><div><b style="font-size:18px">${r.total} encontradas</b> <span class="small muted">· ${nj} já na base · ${novas} novas · ${r.variacoes} ${r.variacoes > 1 ? 'buscas' : 'busca'}${r.locais > 1 ? ' em ' + r.locais + ' bairros' : ''}</span></div><span class="pill green">${qn} atendem o critério</span></div><p class="small muted" style="margin-top:6px">Critério: nota 4,0 ou mais no Google, pelo menos 10 avaliações, telefone cadastrado e operando. As campanhas de varredura usam o mesmo critério.</p>${r.total >= 60 * r.variacoes ? '<p class="small" style="margin-top:4px">Pode haver mais empresas: tente bairros vizinhos.</p>' : ''}${novas ? '<label class="chk" style="margin-top:8px"><input type="checkbox" id="g_so"><span>Mostrar só as que atendem o critério</span></label>' : ''}</div>`;
      $('#gres').innerHTML = r.resultados.length ? resumo + (novas ? `<div class="card" style="position:sticky;top:0;z-index:2;margin-top:10px"><label class="chk"><input type="checkbox" id="g_all" checked><span><b>Cadastrar as ${qn} qualificadas</b> (marca ou desmarca)</span></label><button class="btn btn-dark btn-block" id="g_lote" type="button" style="margin-top:8px">Cadastrar selecionadas (<span id="g_n">${qn}</span>)</button><p class="small muted" id="g_prog" role="status" style="margin-top:6px"></p></div>` : '') + r.resultados.map(cartao).join('') : '<p class="muted" style="margin-top:12px">Nada encontrado. Tente outro termo ou bairro.</p>';
      if ($('#g_so')) $('#g_so').onchange = () => $$('.gcard:not(.gq)').forEach(c => { c.style.display = $('#g_so').checked ? 'none' : ''; });
      /* cadastra uma empresa; devolve 'ok' | 'ja' | texto do erro */
      const cadastra = async (idx) => {
        const x = r.resultados[idx], card = document.querySelector(`[data-card="${idx}"]`), b = card.querySelector('[data-gi]');
        let ee = card.querySelector('.gerr'); if (!ee) { ee = document.createElement('p'); ee.className = 'err gerr'; ee.setAttribute('role', 'alert'); card.appendChild(ee); } ee.style.display = 'none'; ee.textContent = '';
        const fim = (txt) => { if (b) b.outerHTML = `<span class="pill green">${txt}</span>`; const k = card.querySelector('.gsel'); if (k) k.remove(); x.ja_cadastrada = true; };
        try { const rr = await api('POST', '/api/admin/empresas', { nome: x.nome, cidade: br ? cidDe(x) : cid, site: x.site || '', telefone: x.telefone || '', place_id: x.place_id, origem: 'google_places' }); fim('Cadastrada'); if (rr && rr.aviso) { ee.style.display = 'block'; ee.style.color = 'inherit'; ee.textContent = rr.aviso; } return 'ok'; }
        catch (er) { if (er && er.status === 409) { fim('Já cadastrada'); return 'ja'; } const m = 'Não cadastrou: ' + ((er && er.erro) || 'erro inesperado') + ' Tente de novo.'; ee.style.display = 'block'; ee.textContent = m; return m; }
      };
      const marcadas = () => $$('.gsel').filter(k => k.checked), cont = () => { const n = $('#g_n'); if (n) n.textContent = marcadas().length; };
      $$('[data-gi]').forEach(b => b.onclick = () => run(b, async () => { await cadastra(Number(b.dataset.gi)); cont(); }));
      $$('.gsel').forEach(k => k.onchange = () => { const all = $('#g_all'); if (all) all.checked = $$('.gsel').length > 0 && $$('.gsel').every(c => c.checked); cont(); });
      if ($('#g_all')) $('#g_all').onchange = ev => { $$('.gsel').forEach(k => { k.checked = ev.target.checked && k.dataset.q === '1'; }); cont(); };
      if ($('#g_lote')) $('#g_lote').onclick = () => run($('#g_lote'), async () => {
        const alvo = marcadas().map(k => Number(k.dataset.gs)); if (!alvo.length) { toast('Marque ao menos uma empresa.'); return; }
        let ok = 0, ja = 0, falhas = 0;
        for (let n = 0; n < alvo.length; n++) { $('#g_prog').textContent = `Cadastrando ${n + 1} de ${alvo.length}…`; const res = await cadastra(alvo[n]); if (res === 'ok') ok++; else if (res === 'ja') ja++; else falhas++; }
        $('#g_prog').textContent = `Pronto: ${ok} cadastradas${ja ? ', ' + ja + ' já existiam' : ''}${falhas ? ', ' + falhas + ' com erro (veja o texto em vermelho no cartão e tente de novo)' : ''}.`; cont();
      });
    }, $('#er')); }; };
  $('#cfga').onclick = async () => {
    const c = await api('GET', '/api/admin/agente/config'), cf = c.config, cr = c.criterios, rt = await api('GET', '/api/admin/agente/retencao');
    sheet('Ajustes do agente', `<form id="fc" novalidate><label class="f" for="a_f">Fase</label><select id="a_f">${[['piloto', 'Piloto (poucas empresas, tudo revisado)'], ['gradual', 'Gradual'], ['expansao', 'Expansão']].map(o => `<option value="${o[0]}" ${cf.ag_fase === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
    <label class="f" for="a_l">Limite diário de primeiros contatos no WhatsApp</label><input id="a_l" type="number" min="1" max="3000" value="${esc(cf.ag_limite_dia || '20')}">
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_q" ${cf.ag_faq_auto === '0' ? '' : 'checked'}><span>A IA responde dúvidas frequentes sozinha (desmarcado: tudo vai para a equipe)</span></label>
    <label class="f" for="a_wm">Envio de WhatsApp</label><select id="a_wm"><option value="assistido" ${(cf.ag_wa_modo || 'assistido') !== 'api' ? 'selected' : ''}>Assistido: a equipe envia com um toque (não precisa de API)</option><option value="api" ${cf.ag_wa_modo === 'api' ? 'selected' : ''}>Automático pela API da Meta (exige token e modelos aprovados)</option></select>
    <label class="f" for="a_ii">@ oficial do Instagram do Instituto (citado na mensagem)</label><input id="a_ii" maxlength="31" placeholder="@institutobemmecare" value="${esc(cf.ag_insta_instituto || '')}">
    <label class="f" for="a_rh">"Acabamos de passar" só vale até quantas horas depois da interação</label><input id="a_rh" type="number" min="1" max="168" value="${esc(cf.ag_recente_h || '12')}">
    <label class="f" for="a_id">Empresas novas por dia na etapa de redes</label><input id="a_id" type="number" min="1" max="100" value="${esc(cf.ag_interacoes_dia || '8')}">
    <label class="f" for="a_eh">Espera entre a última interação e o WhatsApp (horas)</label><input id="a_eh" type="number" min="0" max="720" value="${esc(cf.ag_espera_h || '2')}">
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_ca" ${cf.ag_cadastro_auto !== '0' ? 'checked' : ''}><span>Cadastrar sozinho as empresas achadas pelas campanhas de varredura que o dono iniciou (cadastrar não é contatar)</span></label>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_sb" ${cf.ag_so_com_base === '1' ? 'checked' : ''}><span>Gerar rascunho só para empresa com site ou Instagram (sem o modelo genérico). A prioridade é sempre site e Instagram primeiro.</span></label>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_oi" ${cf.ag_opiniao_ia === '0' ? '' : 'checked'}><span>Segunda opinião da IA em Aprovar mensagens: só avisa de tom, português e afirmação sem apoio na leitura do site. Não reprova nem aprova (uma chamada de IA por mensagem vista).</span></label>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_ap" ${cf.ag_aprende === '0' ? '' : 'checked'}><span>Aprender com a equipe: usar as aberturas que a equipe aprova como referência de tom e evitar o que ela descarta (nunca copia fato de outra empresa; toda mensagem continua passando por você)</span></label>
    <label class="f" for="a_rd" style="margin-top:10px">Teto de rascunhos por dia na rotina automática</label><input id="a_rd" type="number" min="0" max="5000" value="${esc(cf.ag_rascunhos_dia || '200')}">
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_ei" ${cf.ag_exige_interacao === '1' ? 'checked' : ''}><span>Exigir curtida e comentário feitos pela equipe nas redes antes do WhatsApp (desligado: o sistema lê site e Instagram sozinho e prepara o rascunho sem esperar pessoa)</span></label>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_ep" ${cf.ag_exige_permissao === '1' ? 'checked' : ''}><span>Exigir autorização registrada da empresa antes do primeiro WhatsApp (a política do WhatsApp Business pede opt-in para mensagens iniciadas pela empresa)</span></label>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_au" ${cf.ag_auto === '0' ? '' : 'checked'}><span>Rotina automática: ler sites, montar rascunhos e enviar o que já foi aprovado</span></label>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="a_ra" ${cf.ag_retencao_auto === '1' ? 'checked' : ''}><span>Anonimizar automaticamente cadastros antigos que saíram ou recusaram (apaga os dados e não pode ser desfeito)</span></label>
    <label class="f" for="a_r">Resumo do projeto na primeira mensagem (uma frase)</label><textarea id="a_r" rows="3" maxlength="240">${esc(cf.ag_resumo_projeto || '')}</textarea>
    <label class="f" for="a_k">Palavras que indicam afinidade (separadas por vírgula)</label><input id="a_k" maxlength="400" value="${esc(Array.isArray(cr.palavras) ? cr.palavras.join(', ') : cr.palavras || '')}">
    <label class="f" for="a_d">Retenção de cadastros que saíram ou recusaram (dias)</label><input id="a_d" type="number" min="30" max="3650" value="${esc(cf.ag_retencao_dias || '365')}">
    <p class="err" id="er" role="alert"></p><button class="btn btn-green btn-block" id="go" type="submit" style="margin-top:12px">Salvar ajustes</button></form>
    <div class="card" style="margin-top:14px"><p class="small"><b>Retenção:</b> ${rt.elegiveis} cadastro(s) elegível(is) para anonimização. A lista de saída é preservada.</p><button class="btn btn-ghost btn-sm" id="rr" ${rt.elegiveis ? '' : 'disabled'}>Anonimizar agora</button></div>`);
    $('#fc').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('PUT', '/api/admin/agente/config', { fase: $('#a_f').value, limite_dia: Number($('#a_l').value), faq_auto: $('#a_q').checked, auto: $('#a_au').checked, exige_permissao: $('#a_ep').checked, exige_interacao: $('#a_ei').checked, cadastro_auto: $('#a_ca').checked, so_com_base: $('#a_sb').checked, rascunhos_dia: Number($('#a_rd').value), opiniao_ia: $('#a_oi').checked, aprende: $('#a_ap').checked, insta_instituto: $('#a_ii').value, wa_modo: $('#a_wm').value, recente_h: Number($('#a_rh').value), espera_h: Number($('#a_eh').value), interacoes_dia: Number($('#a_id').value), retencao_auto: $('#a_ra').checked, resumo_projeto: $('#a_r').value, retencao_dias: Number($('#a_d').value), criterios: { ...cr, palavras: $('#a_k').value } }); closeSheet(); toast('Ajustes salvos'); vAdmAgente(); }, $('#er')); };
    $('#rr').onclick = () => run($('#rr'), async () => { const r = await api('POST', '/api/admin/agente/retencao', {}); closeSheet(); toast(r.anonimizadas + ' cadastro(s) anonimizado(s)'); vAdmAgente(); });
  };
}
/* O Juiz: veredito automatico da mensagem (regras em saas/lib/juiz.js). Reprovada nao pode ser aprovada nem enviada. */
function juizHtml(j) {
  if (!j) return '';
  if (j.aprovado) return `<div class="adm-juiz ok"><b>Juiz: aprovada</b><span>${j.caracteres} de ${j.max} caracteres${(j.avisos || []).length ? ' · ' + esc(j.avisos.join(' ')) : ''}</span></div>`;
  return `<div class="adm-juiz no"><b>Juiz: reprovada</b><ul>${j.motivos.map(x => `<li><b>${esc(x.titulo)}.</b> ${esc(x.detalhe)}</li>`).join('')}</ul><p>Não dá para aprovar assim. Descarte e gere outro rascunho (e-mail: edite o texto).</p></div>`;
}
/* Tres estilos por canal (Calorosa, Direta, Institucional): fatos usados, veredito do Juiz e escolha com um toque */
const EST_CANAIS = [['whatsapp', 'Abertura do WhatsApp'], ['comentario', 'Comentário no Instagram'], ['email', 'Abertura do e-mail']];
function estilosHtml(r) {
  const E = (r && r.estilos) || {};
  return `<div class="card"><h3>Três estilos de mensagem</h3><p class="small muted" style="margin-top:4px">Calorosa, Direta e Institucional, escritas a partir do site e das publicações. Cada uma mostra os fatos em que se apoia e o veredito do Juiz. Você escolhe uma.</p>
    ${EST_CANAIS.map(([c, nome]) => { const g = E[c]; return `<div class="adm-sec"><div class="adm-sec-h"><b>${esc(nome)}</b><button class="btn btn-ghost btn-sm" data-eg="${c}">${g ? 'Gerar de novo' : 'Gerar os 3 estilos'}</button></div>
      ${g ? g.itens.map(x => x.ok ? `<div class="adm-sty"><div class="row between" style="gap:8px"><b>${esc(x.nome)}</b>${g.escolhido && g.escolhido.estilo === x.estilo ? '<span class="pill green">Em uso</span>' : ''}</div><div class="adm-msgt">${esc(x.texto || x.frase)}</div><p class="small muted" style="margin-top:8px"><b>Fatos usados:</b> ${(x.fatos || []).map(f => esc(f.texto) + ' (' + (f.onde === 'site' ? 'site' : 'Instagram') + ')').join('; ') || 'nenhum'}</p>${juizHtml(x.juiz)}${x.juiz && x.juiz.aprovado ? `<div class="adm-act"><button class="btn btn-green btn-sm" data-eu="${c}|${x.estilo}">Usar este</button></div>` : ''}</div>` : `<div class="adm-sty"><b>${esc(x.nome)}</b><p class="small muted" style="margin-top:4px">Não saiu: ${esc(x.motivo || '')}</p></div>`).join('') : '<p class="small muted" style="margin-top:6px">Ainda não gerado.</p>'}</div>`; }).join('')}</div>`;
}
async function vAdmEmpresa(id) {
  adminShell('agente', '<div class="sk"></div>');
  const d = await api('GET', '/api/admin/empresas/' + id), e = d.empresa, r = e.resumo || {};
  const fila = d.msgs.filter(m => m.direcao === 'saida' && ['rascunho', 'aprovada'].includes(m.status));
  const conv = d.msgs.filter(m => !['rascunho', 'aprovada', 'cancelada'].includes(m.status) || m.direcao === 'entrada');
  const de = (location.hash.match(/[?&]de=(\w+)/) || [])[1], DE = { interagir: ['#/admin/interagir', 'Interagir nas redes'], envio: ['#/admin/envio', 'Enviar WhatsApp'], redes: ['#/admin/redes', 'Caixa das redes'], funil: ['#/admin/funil', 'Funil'] }[de] || ['#/admin/agente', 'Empresas'];
  const pend = (d.interacoes || []).some(x => x.status === 'pendente');
  const ini = (e.nome || '?').replace(/[^A-Za-zÀ-ÿ0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const tel = e.telefone ? phone(e.telefone.replace(/^55/, '')) : '';
  const ETAPA = { analise: 'Em análise', interacao: 'Interação nas redes', espera: 'Aguardando prazo', pronta: 'Pronta para mensagem', sem_telefone: 'Sem telefone', contatada: 'Contatada', encerrada: 'Encerrada' };
  const kv = (k, v) => v ? `<div class="adm-kv"><span>${k}</span><b>${v}</b></div>` : '';
  const chk = (ok, t, tip) => `<div class="adm-chk ${ok ? 'ok' : 'no'}" title="${esc(tip || '')}"><i></i>${t}</div>`;
  const podeWa = d.pode.whatsapp.ok && e.telefone;
  adminShell('agente', `<a class="adm-back" href="${DE[0]}">← ${DE[1]}</a>
  <div class="card adm-fh"><span class="adm-av big" aria-hidden="true">${esc(ini)}</span>
    <div style="min-width:0"><h2>${esc(e.nome)}</h2><p class="small muted">${esc([e.contato_nome, e.contato_cargo, e.cidade].filter(Boolean).join(' · ')) || 'Sem contato informado'}</p>
    <div class="adm-fh-p">${epill(e.status)}${ETAPA[d.etapa] && ETAPA[d.etapa] !== (EST_EMP[e.status] || [])[0] ? `<span class="pill gold">${ETAPA[d.etapa]}</span>` : ''}${e.afinidade != null ? `<span class="pill green">Afinidade ${e.afinidade}/100</span>` : ''}${d.apoio && d.apoio.doacoes ? `<span class="pill green">Apoio ${brl(d.apoio.total_cent)}</span>` : ''}${e.precisa_humano ? '<span class="pill red">Aguardando a equipe</span>' : ''}</div></div>
    <div class="adm-fh-a">${pend ? `<a class="btn btn-dark btn-sm" href="#/admin/interagir/${e.id}">Interagir nas redes</a>` : ''}${podeWa ? `<a class="btn btn-green btn-sm" href="#/admin/envio/${e.id}">Enviar WhatsApp</a>` : ''}<button class="btn btn-ghost btn-sm" id="ed">Editar dados</button></div>
  </div>
  <div class="adm-fg"><div>
    <div class="card"><div class="row between"><h3>Abordagem</h3></div>
    <p class="small muted" style="margin-top:4px">Gere o rascunho, confira o veredito do Juiz e aprove. Nada sai sem a sua aprovação.</p>
    <div class="adm-act"><button class="btn btn-green btn-sm" id="rw" ${d.pode.whatsapp.ok ? '' : 'disabled'}>Gerar WhatsApp</button><button class="btn btn-green btn-sm" id="re" ${d.pode.email.ok ? '' : 'disabled'}>Gerar e-mail</button></div>
    ${fila.length ? fila.map(m => `<div class="adm-msg"><div class="row between" style="gap:8px"><b>${m.canal === 'whatsapp' ? 'WhatsApp (modelo aprovado)' : 'E-mail'}</b><span class="pill gold">${m.status === 'rascunho' ? 'Aguardando aprovação' : 'Aprovada'}</span></div>${m.assunto ? `<p style="margin-top:8px"><b>${esc(m.assunto)}</b></p>` : ''}<div class="adm-msgt">${esc(m.texto)}</div>${juizHtml(m.juiz)}<div class="adm-act">${m.canal === 'whatsapp' ? `<button class="btn btn-green btn-sm" data-m="${m.id}" data-a="aprovar">Aprovar e enviar</button>` : `${m.status === 'rascunho' ? `<button class="btn btn-ghost btn-sm" data-m="${m.id}" data-a="editar">Editar</button><button class="btn btn-dark btn-sm" data-m="${m.id}" data-a="aprovar">Aprovar</button>` : `<button class="btn btn-ghost btn-sm" data-cp2="${m.id}">Copiar texto</button><button class="btn btn-green btn-sm" data-m="${m.id}" data-a="enviado">Marcar como enviado</button>`}`}<button class="btn btn-ghost btn-sm" data-m="${m.id}" data-a="descartar">Descartar</button></div></div>`).join('') : '<p class="small muted" style="margin-top:12px">Nenhum rascunho no momento.</p>'}</div>
    ${estilosHtml(r)}
    <details class="card adm-det" ${r.personalizacao ? '' : 'open'}><summary>Abertura personalizada ${r.personalizacao ? '<span class="pill green">Pronta</span>' : '<span class="pill gold">Sem frase</span>'}</summary>
    ${r.personalizacao ? `<div class="adm-msgt">${esc(r.personalizacao.frase)}</div><p class="small muted" style="margin-top:8px">Lido para escrever: ${esc({ site: 'site', instagram: 'Instagram', ambos: 'site e Instagram' }[r.personalizacao.fonte] || '')}. Gerada em ${dtt(r.personalizacao.gerada_em)}; vale 14 dias. Escrita pela IA a partir do que a empresa publica (site e as 3 últimas publicações do Instagram); leia antes de aprovar.</p>` : `<p class="small muted">A primeira mensagem de WhatsApp só sai com uma abertura baseada no que a empresa publicou (site e as 3 últimas publicações do Instagram).${r.personalizacao_falha ? ' <b>Última tentativa:</b> ' + esc(r.personalizacao_falha.motivo) : ''}</p>`}
    <div class="adm-act"><button class="btn btn-dark btn-sm" id="pz" ${e.site || e.instagram ? '' : 'disabled'}>${r.personalizacao ? 'Gerar de novo' : 'Gerar abertura'}</button></div></details>
    <div class="card"><h3>Conversa</h3>${conv.length ? `<div class="chat-l" style="margin-top:10px">${conv.map(m => `<div class="bub ${m.direcao === 'entrada' ? 'in' : 'out'}"><div>${esc(m.texto)}</div>${m.classe_rotulo ? `<div class="small" style="margin-top:4px"><span class="pill ${m.classe === 'interesse' ? 'green' : ['recusa', 'sensivel'].includes(m.classe) ? 'red' : 'gold'}">${esc(m.classe_rotulo)}</span>${m.classe_resumo ? ' ' + esc(m.classe_resumo) : ''}${m.retomar_dias ? ' · retomar em ' + m.retomar_dias + ' dias' : ''}</div>` : ''}<span>${m.direcao === 'entrada' ? 'Empresa' : esc({ faq: 'Assistente virtual', humano: 'Equipe', sistema: 'Sistema', agente: 'Agente' }[m.autor] || '')} · ${m.canal === 'email' ? 'e-mail · ' : ''}${esc({ enviada: 'enviada', entregue: 'entregue', lida: 'lida', falhou: 'falhou', recebida: '' }[m.status] || '')} ${dtt(m.created_at)}${m.erro ? ' · ' + esc(m.erro) : ''}</span></div>`).join('')}</div>` : '<p class="small muted" style="margin-top:8px">Nenhuma mensagem ainda.</p>'}
    ${d.janela_whatsapp ? `<form id="fr" style="margin-top:12px"><label class="f" for="rt">Responder pelo WhatsApp (janela de 24 h aberta)</label><textarea id="rt" rows="2" maxlength="1200"></textarea><button class="btn btn-green btn-sm" style="margin-top:8px" id="rs" type="submit">Enviar resposta</button></form>` : '<p class="small muted" style="margin-top:10px">Resposta livre só dentro de 24 h depois que a empresa escrever.</p>'}</div>
  </div><div>
    <div class="card"><h3>Contato</h3><div style="margin-top:6px">${kv('E-mail', esc(e.email || ''))}${kv('Telefone', esc(tel))}${kv('Site', e.site ? `<a href="${esc(e.site)}" target="_blank" rel="noopener">${esc(e.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : '')}${kv('Cidade', esc(e.cidade || ''))}${kv('Indicada por', esc(e.amigo || ''))}</div>
    ${d.maps || e.instagram || e.facebook ? `<div class="adm-act" style="margin-top:8px">${d.maps ? `<a class="pill" href="${esc(d.maps)}" target="_blank" rel="noopener">Google Maps ↗</a>` : ''}${e.instagram ? `<a class="pill" href="${esc(e.instagram)}" target="_blank" rel="noopener">Instagram ↗</a>` : ''}${e.facebook ? `<a class="pill" href="${esc(e.facebook)}" target="_blank" rel="noopener">Facebook ↗</a>` : ''}</div>` : ''}
    ${e.nota ? `<p class="small muted" style="margin-top:10px">${esc(e.nota)}</p>` : ''}
    <label class="f" for="st">Status</label><select id="st" aria-label="Status">${Object.keys(EST_EMP).map(k => `<option value="${k}" ${k === e.status ? 'selected' : ''}>${EST_EMP[k][0]}</option>`).join('')}</select></div>
    <div class="card"><h3>Permissões</h3><div style="margin-top:6px">${chk(d.pode.whatsapp.ok, 'WhatsApp ' + (d.pode.whatsapp.ok ? (d.exige_permissao ? 'autorizado' : 'liberado') : 'bloqueado'), d.pode.whatsapp.motivo)}${chk(d.pode.email.ok, 'E-mail ' + (d.pode.email.ok ? 'autorizado' : 'sem autorização'), d.pode.email.motivo)}</div>
    ${!d.pode.whatsapp.ok && d.pode.whatsapp.motivo ? `<p class="small muted" style="margin-top:4px">${esc(d.pode.whatsapp.motivo)}</p>` : ''}
    ${d.exige_permissao && !e.cons_email_at && !e.cons_whatsapp_at && e.status !== 'suprimida' ? `<div class="notice" style="margin-top:10px;padding:12px"><b>Obter permissão</b><p class="small" style="margin-top:4px">${e.permissao_via ? 'Convite entregue por: <b>' + esc({ apresentacao_amigo: 'apresentação por um Amigo', evento: 'evento', pagina_campanha: 'página da campanha', formulario: 'formulário', parceiro: 'parceiro', ligacao_humana: 'ligação da equipe' }[e.permissao_via] || e.permissao_via) + '</b>. ' : 'Ainda sem autorização. '}A empresa só entra na fila de envio depois de autorizar.</p>${d.convite ? `<p class="small" style="margin-top:6px"><a href="#" id="cv">Copiar link do convite</a></p>` : ''}<div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap"><select id="pv" aria-label="Como o convite foi entregue"><option value="">Como entregou o convite?</option><option value="apresentacao_amigo">Apresentação por um Amigo</option><option value="evento">Evento</option><option value="pagina_campanha">Página da campanha</option><option value="formulario">Formulário</option><option value="parceiro">Parceiro</option><option value="ligacao_humana">Ligação da equipe</option></select><button class="btn btn-ghost btn-sm" id="pvb">Registrar</button></div></div>` : ''}
    <div class="adm-act"><button class="btn btn-ghost btn-sm" id="cw">Registrar autorização</button></div></div>
    ${(d.interacoes || []).length ? `<div class="card"><h3>Interação nas redes</h3><div style="margin-top:6px">${d.interacoes.map(x => chk(x.status === 'feita', `${x.tipo === 'curtir' ? 'Curtir' : 'Comentar'} no ${x.rede === 'instagram' ? 'Instagram' : 'Facebook'}: ${{ pendente: 'pendente', feita: 'feita', pulada: 'pulada' }[x.status]}`)).join('')}</div>${pend ? `<p class="small muted">Use o botão Interagir nas redes, no topo.</p>` : ''}</div>` : ''}
    <div class="card"><div class="row between"><h3>Resumo e afinidade</h3></div>
    ${r.atividade || r.observacao ? `<p style="margin-top:8px;font-size:14px;line-height:1.55">${esc(r.atividade || '')}</p>${r.observacao ? `<p class="small" style="margin-top:8px"><b>Observação verificável:</b> ${esc(r.observacao)}</p>` : '<p class="small muted" style="margin-top:8px">Sem observação específica. A mensagem usa saudação neutra.</p>'}${r.evidencia ? `<p class="small muted" style="margin-top:8px"><b>Trecho do site que sustenta a observação:</b> “${esc(r.evidencia)}”</p>` : ''}<p class="small muted" style="margin-top:8px">Fonte: <a href="${esc(e.resumo_fonte || '#')}" target="_blank" rel="noopener">${esc(e.resumo_fonte || '')}</a> · ${e.resumo_modo === 'ia' ? 'resumo da IA' : e.resumo_modo === 'manual' ? 'editado pela equipe' : 'trecho do site, sem IA'} · ${dtt(e.resumo_em)}</p>${(r.redes || []).length ? `<p class="small muted" style="margin-top:6px">Redes divulgadas no site: ${r.redes.map(x => `<a href="${esc(x)}" target="_blank" rel="noopener">${esc(x.replace(/^https?:\/\/(www\.)?/, ''))}</a>`).join(' · ')}</p>` : ''}` : '<p class="small muted" style="margin-top:8px">Ainda não analisada. O agente lê só o site oficial informado e não coleta dados de redes sociais.</p>'}
    ${e.afinidade_detalhe ? `<ul class="small" style="margin:8px 0 0;padding-left:18px">${e.afinidade_detalhe.map(i => `<li>+${i.pontos} ${esc(i.motivo)}</li>`).join('')}</ul><p class="small muted" style="margin-top:4px">A pontuação só organiza a fila. Quem decide é a equipe.</p>` : ''}
    <div class="adm-act"><button class="btn btn-dark btn-sm" id="en" ${e.site ? '' : 'disabled'}>${e.resumo_em ? 'Reanalisar' : 'Analisar'} o site</button><button class="btn btn-ghost btn-sm" id="ob">Editar observação</button></div></div>
    <details class="card adm-det"><summary>Privacidade e histórico</summary><div class="adm-act" style="margin-top:0"><button class="btn btn-ghost btn-sm" id="su">Colocar na lista de saída</button><button class="btn btn-danger btn-sm" id="an">Anonimizar cadastro</button></div>
    <div style="margin-top:12px">${d.historico.map(h => `<div class="small adm-kv"><span>${dtt(h.quando)}</span><b>${esc(h.acao.replace('empresa.', ''))}${h.quem ? ' · ' + esc(h.quem) : ' · sistema'}</b></div>`).join('') || '<p class="small muted">Sem eventos.</p>'}</div></details>
  </div></div>`);
  const re = () => vAdmEmpresa(id), A = (b, m, fn) => { if (b) b.onclick = () => run(b, async () => { await fn(); if (m) toast(m); re(); }); };
  A($('#en'), 'Site analisado', () => api('POST', `/api/admin/empresas/${id}/enriquecer`, {}));
  A($('#pz'), 'Abertura personalizada gerada', () => api('POST', `/api/admin/empresas/${id}/personalizar`, {}));
  A($('#rw'), 'Rascunho na fila', () => api('POST', `/api/admin/empresas/${id}/rascunho`, { canal: 'whatsapp' }));
  A($('#re'), 'Rascunho na fila', () => api('POST', `/api/admin/empresas/${id}/rascunho`, { canal: 'email' }));
  if ($('#st')) $('#st').onchange = () => run(null, async () => { await api('PATCH', '/api/admin/empresas/' + id, { status: $('#st').value }); toast('Status atualizado'); re(); });
  if ($('#pvb')) $('#pvb').onclick = () => run($('#pvb'), async () => { if (!$('#pv').value) throw new Error('Escolha como o convite foi entregue.'); await api('POST', `/api/admin/empresas/${id}/permissao`, { via: $('#pv').value }); toast('Registrado'); re(); });
  if ($('#cv')) $('#cv').onclick = ev => { ev.preventDefault(); copy(d.convite, 'Convite copiado'); };
  $$('[data-cp2]').forEach(b => { const m = d.msgs.find(x => x.id === b.dataset.cp2); b.onclick = () => copy((m.assunto ? m.assunto + '\n\n' : '') + m.texto, 'Texto copiado'); });
  $$('[data-eg]').forEach(b => b.onclick = () => run(b, async () => { toast('Escrevendo os três estilos...'); await api('POST', `/api/admin/empresas/${id}/estilos`, { canal: b.dataset.eg }); re(); }));
  $$('[data-eu]').forEach(b => b.onclick = () => run(b, async () => { const [c, k] = b.dataset.eu.split('|'); const x = await api('POST', `/api/admin/empresas/${id}/estilos/escolher`, { canal: c, estilo: k }); toast(x.aviso || 'Estilo escolhido'); re(); }));
  $$('[data-m]').forEach(b => b.onclick = () => run(b, async () => {
    const mid = b.dataset.m, a = b.dataset.a;
    if (a === 'aprovar') { const r2 = await api('POST', `/api/admin/empresa-msgs/${mid}/aprovar`, {}); toast(r2.enviada ? 'Enviada pelo WhatsApp' : 'Aprovada'); }
    else if (a === 'descartar') { await api('POST', `/api/admin/empresa-msgs/${mid}/descartar`, {}); toast('Descartada'); }
    else if (a === 'enviado') { await api('POST', `/api/admin/empresa-msgs/${mid}/marcar-enviada`, {}); toast('Marcada como enviada'); }
    else if (a === 'editar') { const m = d.msgs.find(x => x.id === mid); sheet('Editar e-mail', `<form id="fm"><label class="f" for="m_a">Assunto</label><input id="m_a" maxlength="200" value="${esc(m.assunto || '')}"><label class="f" for="m_t">Texto</label><textarea id="m_t" rows="12" maxlength="4000">${esc(m.texto)}</textarea><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" id="go" type="submit">Salvar</button></form>`); $('#fm').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('PATCH', '/api/admin/empresa-msgs/' + mid, { assunto: $('#m_a').value, texto: $('#m_t').value }); closeSheet(); re(); }, $('#er')); }; return; }
    re();
  }));
  if ($('#fr')) $('#fr').onsubmit = ev => { ev.preventDefault(); run($('#rs'), async () => { await api('POST', `/api/admin/empresas/${id}/whatsapp-texto`, { texto: $('#rt').value }); toast('Resposta enviada'); re(); }); };
  $('#ed').onclick = () => { sheet('Editar dados', `<form id="fd" novalidate><label class="f" for="d_n">Empresa</label><input id="d_n" maxlength="140" value="${esc(e.nome)}"><label class="f" for="d_c">Contato</label><input id="d_c" maxlength="120" value="${esc(e.contato_nome || '')}"><div class="grid2"><div><label class="f" for="d_m">E-mail</label><input id="d_m" type="email" value="${esc(e.email || '')}"></div><div><label class="f" for="d_t">Telefone</label><input id="d_t" type="tel" value="${esc(e.telefone ? phone(e.telefone.replace(/^55/, '')) : '')}"></div></div><div class="grid2"><div><label class="f" for="d_s">Site</label><input id="d_s" maxlength="200" value="${esc(e.site || '')}"></div><div><label class="f" for="d_ci">Cidade</label><input id="d_ci" maxlength="80" value="${esc(e.cidade || '')}"></div></div><div class="grid2"><div><label class="f" for="d_cn">CNPJ</label><input id="d_cn" inputmode="numeric" maxlength="18" value="${esc(e.cnpj || '')}"></div><div><label class="f" for="d_ca">Campanha</label><input id="d_ca" maxlength="60" value="${esc(e.campanha || '')}"></div></div><div class="grid2"><div><label class="f" for="d_ig">Instagram</label><input id="d_ig" maxlength="200" placeholder="link ou @usuario" value="${esc(e.instagram || '')}"></div><div><label class="f" for="d_fb">Facebook</label><input id="d_fb" maxlength="200" placeholder="link da página" value="${esc(e.facebook || '')}"></div></div><label class="f" for="d_p">place_id do Google Maps</label><input id="d_p" maxlength="200" value="${esc(e.place_id || '')}"><label class="f" for="d_x">Nota interna</label><textarea id="d_x" rows="2" maxlength="600">${esc(e.nota || '')}</textarea><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" id="go" type="submit">Salvar</button></form>`);
    $('#fd').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('PATCH', '/api/admin/empresas/' + id, { nome: $('#d_n').value, contato_nome: $('#d_c').value, email: $('#d_m').value, telefone: $('#d_t').value, site: $('#d_s').value, cidade: $('#d_ci').value, place_id: $('#d_p').value, cnpj: $('#d_cn').value, campanha: $('#d_ca').value, instagram: $('#d_ig').value, facebook: $('#d_fb').value, nota: $('#d_x').value }); closeSheet(); re(); }, $('#er')); };
  };
  $('#ob').onclick = () => { sheet('Observação verificável', `<form id="fo"><p class="small muted">Uma frase factual que apareça no site da empresa. Ela entra na mensagem como "Vimos no site da empresa que…". Deixe vazio para usar a saudação neutra.</p><label class="f" for="o_t">Observação</label><textarea id="o_t" rows="3" maxlength="220">${esc(r.observacao || '')}</textarea><button class="btn btn-dark btn-block" id="go" type="submit" style="margin-top:10px">Salvar</button></form>`);
    $('#fo').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('PATCH', '/api/admin/empresas/' + id, { observacao: $('#o_t').value }); closeSheet(); re(); }); };
  };
  $('#cw').onclick = () => { sheet('Registrar autorização', `<form id="fa" novalidate><p class="small muted">Use quando a empresa autorizou por outro meio (evento, reunião, formulário externo). Guarde a evidência: ela fica registrada na auditoria.</p><label class="f" for="a_c">Canal</label><select id="a_c"><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option></select><label class="f" for="a_t">Telefone (para WhatsApp)</label><input id="a_t" type="tel" value="${esc(e.telefone ? phone(e.telefone.replace(/^55/, '')) : '')}"><label class="f" for="a_e">Como e quando autorizou?</label><textarea id="a_e" rows="3" maxlength="400" placeholder="Ex.: autorizou por escrito no evento X, em 10/12"></textarea><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" id="go" type="submit">Registrar</button></form>`);
    $('#fa').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => { await api('POST', `/api/admin/empresas/${id}/consentimento`, { canal: $('#a_c').value, telefone: $('#a_t').value, evidencia: $('#a_e').value }); closeSheet(); toast('Autorização registrada'); re(); }, $('#er')); };
  };
  A($('#su'), 'Empresa na lista de saída', async () => { if (!confirm('Colocar esta empresa na lista de saída? Ela não receberá mais mensagens do Instituto.')) throw { erro: 'Cancelado' }; await api('POST', `/api/admin/empresas/${id}/suprimir`, {}); });
  $('#an').onclick = () => { if (!confirm('Anonimizar apaga os dados e as mensagens desta empresa. A lista de saída continua valendo. Continuar?')) return; run($('#an'), async () => { await api('POST', `/api/admin/empresas/${id}/anonimizar`, {}); toast('Cadastro anonimizado'); location.hash = '#/admin/agente'; }); };
}
/* ---------- Trafego pago: somente leitura ---------- */
let trDias = 30;
const trN = (v, casas = 0) => v == null ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const trR = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const trP = v => v == null ? '—' : trN(v, 1) + '%';
const trData = d => d ? d.split('-').reverse().join('/') : '—';
const trBarra = (v, max, rotulo) => `<div class="prog" title="${esc(rotulo)}" style="margin:4px 0"><i style="display:block;height:100%;width:${max > 0 ? Math.min(100, v * 100 / max) : 0}%;background:var(--blue);border-radius:99px"></i></div>`;
const trTabela = (cab, linhas) => `<div style="overflow-x:auto"><table><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr>${linhas.map(l => `<tr>${l.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
function trAlertas(d, lim) {
  const a = [], t = d.total;
  if (d.pixel_pageview_dia != null && t.lpv) a.push(['Medição a verificar', `Na leitura de ${trData(d.lida_em)}, a Meta contava ${trN(t.lpv)} visualizações da página de destino e o pixel mostrava ${trN(d.pixel_pageview_dia)} PageViews no dia. A causa não foi verificada: o pixel só dispara depois de "Aceitar" no aviso de cookies, e os eventos podem atrasar. Não otimize por conversão antes de conferir.`]);
  if (d.dias_com_entrega < 7) a.push(['Amostra pequena', `Há ${d.dias_com_entrega} dia(s) com entrega no período. Ainda é cedo para pausar ou trocar com base nestes números.`]);
  if (lim.custo && t.custo_lpv > lim.custo) a.push(['Custo acima do seu limite', `Cada visualização da página custa ${trR(t.custo_lpv)}; seu limite é ${trR(lim.custo)}.`]);
  const orc = d.campanhas.reduce((s, c) => s + (c.status === 'ACTIVE' ? (c.orcamento_total || 0) : 0), 0);
  if (lim.verba && orc > lim.verba) a.push(['Orçamento acima da verba', `As campanhas ativas somam ${trR(orc)} de orçamento total; a verba informada é ${trR(lim.verba)}.`]);
  if (!d.doacoes.qtd) a.push(['Nenhuma doação confirmada', 'Não há doação confirmada no período, então não existe custo por doação para avaliar.']);
  return a;
}
async function vAdmTrafego() {
  adminShell('trafego', '<div class="sk"></div>');
  const d = await api('GET', '/api/admin/trafego?dias=' + trDias), t = d.total, an = d.anterior;
  let lim = {}; try { lim = JSON.parse(localStorage.getItem('ibmc_trafego') || '{}'); } catch (e) { /* armazenamento bloqueado */ }
  const delta = k => an && an[k] ? ` <small style="color:var(--muted)">${t[k] >= an[k] ? '+' : ''}${trN((t[k] - an[k]) * 100 / an[k])}%</small>` : '';
  const kpi = (nome, valor, k) => `<div class="kpi"><b>${valor}${k ? delta(k) : ''}</b><span>${nome}</span></div>`;
  const maxId = Math.max(0, ...d.idades.map(x => x.impressoes)), maxDia = Math.max(0, ...d.dias.map(x => x.gasto));
  const funil = [['Impressões', t.impressoes], ['Cliques no link', t.cliques], ['Visualizações da página', t.lpv], ['Doações confirmadas (todas as origens)', d.doacoes.qtd]];
  adminShell('trafego', `<div class="adm-hello"><div><h2>Tráfego pago</h2><p>Campanha IBMC - Ninguém Sem Amparo - Tráfego 35-65, conta ${esc(d.conta)}. Este painel só lê; nada aqui altera a Meta.</p></div>${d.fonte === 'api' ? `<select id="tr_d" aria-label="Período">${[1, 7, 30, 90].map(x => `<option value="${x}" ${x === trDias ? 'selected' : ''}>${x === 1 ? 'Hoje' : 'Últimos ' + x + ' dias'}</option>`).join('')}</select>` : ''}</div>
  <div class="card">${d.fonte === 'api' ? `<b>Ao vivo pela API da Meta</b><p class="small muted">${trData(d.periodo.de)} a ${trData(d.periodo.ate)}${an ? ' · percentuais comparam com o período anterior de mesmo tamanho' : ''}</p>` : `<b>Foto de ${trData(d.lida_em)}, lida à mão</b><p class="small muted">Os números não se atualizam sozinhos. Para atualizar ao vivo, cadastre na Vercel a variável META_ADS_TOKEN (permissão ads_read).</p>${d.erro ? `<p class="small" style="color:var(--red)">A Meta recusou a consulta: ${esc(d.erro)}</p>` : ''}`}</div>
  <div class="kpis">${kpi('Valor gasto', trR(t.gasto), 'gasto')}${kpi('Impressões', trN(t.impressoes), 'impressoes')}${kpi('Alcance', trN(t.alcance), 'alcance')}${kpi('Frequência', trN(t.frequencia, 2))}${kpi('CPM', trR(t.cpm))}${kpi('Cliques no link', trN(t.cliques), 'cliques')}${kpi('CTR do link', trP(t.ctr))}${kpi('Custo por clique', trR(t.cpc))}${kpi('Visualizações da página', trN(t.lpv), 'lpv')}${kpi('Custo por visualização', trR(t.custo_lpv))}${kpi('Doações confirmadas', trN(d.doacoes.qtd))}${kpi('Valor doado', trR(d.doacoes.valor))}</div>
  <p class="small muted">As doações são todas as confirmadas no período. Elas não são atribuídas aos anúncios.</p>
  ${trAlertas(d, lim).map(a => `<div class="card" style="border-left:4px solid var(--gold);margin-top:10px"><b>${esc(a[0])}</b><p class="small" style="margin-top:4px">${esc(a[1])}</p></div>`).join('')}
  <div class="card" style="margin-top:12px"><b>Caminho até a doação</b>${funil.map(f => `<p class="small" style="margin-top:8px">${f[0]}: <b>${trN(f[1])}</b></p>${trBarra(f[1], t.impressoes, f[0] + ': ' + trN(f[1]))}`).join('')}<p class="small muted">Dos cliques, ${trP(t.chegada)} viraram visualização da página.</p></div>
  <div class="card" style="margin-top:12px"><b>Orçamento e prazo</b>${d.campanhas.map(c => `<p class="small" style="margin-top:8px"><b>${esc(c.nome)}</b><br>${c.status === 'ACTIVE' ? 'Ativa' : 'Parada'} · ${c.orcamento_total ? 'total de ' + trR(c.orcamento_total) : c.orcamento_dia ? trR(c.orcamento_dia) + ' por dia' : 'orçamento nos conjuntos'} · ${trData(c.inicio)} a ${trData(c.fim)}</p>`).join('') || '<p class="muted small">Nenhuma campanha do Instituto.</p>'}</div>
  <div class="card" style="margin-top:12px"><b>Por idade</b>${d.idades.length ? d.idades.map(x => `<p class="small" style="margin-top:8px">${esc(x.idade)} anos: <b>${trN(x.impressoes)}</b> impressões</p>${trBarra(x.impressoes, maxId, trN(x.impressoes) + ' impressões')}`).join('') + trTabela(['Idade', 'Gasto', 'Impressões', 'Cliques', 'CTR', 'Visualizações', 'Custo por visualização'], d.idades.map(x => [`<span style="white-space:nowrap">${esc(x.idade)}</span>`, trR(x.gasto), trN(x.impressoes), trN(x.cliques), trP(x.ctr), trN(x.lpv), trR(x.custo_lpv)])) : '<p class="muted small">Sem entrega no período.</p>'}</div>
  ${d.dias.length ? `<div class="card" style="margin-top:12px"><b>Gasto por dia</b>${d.dias.map(x => `<p class="small" style="margin-top:8px">${trData(x.dia)}: ${trR(x.gasto)} · ${trN(x.lpv)} visualizações</p>${trBarra(x.gasto, maxDia, trR(x.gasto))}`).join('')}</div>` : ''}
  <div class="card" style="margin-top:12px"><b>Anúncios</b>${d.anuncios.length ? trTabela(['Anúncio', 'Gasto', 'Impressões', 'Cliques', 'CTR', 'CPM', 'Visualizações', 'Custo por visualização'], d.anuncios.map(x => [`${esc(x.nome)}<br><small>${esc(x.campanha)}</small>`, trR(x.gasto), trN(x.impressoes), trN(x.cliques), trP(x.ctr), trR(x.cpm), trN(x.lpv), trR(x.custo_lpv)])) : '<p class="muted small">Sem entrega no período.</p>'}</div>
  <form class="card" id="tr_f" style="margin-top:12px"><b>Seus limites</b><p class="small muted">Usados nos alertas acima. Ficam salvos só neste aparelho.</p><label class="f" for="tr_v">Verba máxima mensal (R$)</label><input id="tr_v" type="number" min="0" step="1" value="${lim.verba || ''}"><label class="f" for="tr_c">Custo aceitável por visualização da página (R$)</label><input id="tr_c" type="number" min="0" step="0.01" value="${lim.custo || ''}"><button class="btn btn-dark btn-sm" style="margin-top:10px">Salvar</button></form>`);
  const s = $('#tr_d'); if (s) s.onchange = () => { trDias = Number(s.value); vAdmTrafego(); };
  $('#tr_f').onsubmit = ev => { ev.preventDefault(); try { localStorage.setItem('ibmc_trafego', JSON.stringify({ verba: Number($('#tr_v').value) || 0, custo: Number($('#tr_c').value) || 0 })); } catch (e) { toast('Não foi possível salvar neste aparelho'); return; } toast('Limites salvos'); vAdmTrafego(); };
}
/* ---------- rotas ---------- */
async function route() {
  closeSheet();
  const m = location.pathname.match(/^\/a\/([A-Za-z0-9]{4,12})\/?$/);
  try {
    if (m) return await vDoar(m[1].toUpperCase());
    const h = (location.hash || '#/').slice(1).split('?')[0].replace(/\/+$/, '') || '/', p = h.split('/').filter(Boolean);
    const need = role => { if (!me || (role && me.role !== role)) { location.hash = '#/entrar'; return false; } return true; };
    if (!p.length) return vHome();
    if (p[0] === 'entrar') return me ? go(me.role === 'admin' ? '#/admin/resumo' : '#/painel/inicio') : vEntrar();
    if (p[0] === 'cadastro') return vCadastro();
    if (p[0] === 'ranking') return vRanking();
    if (p[0] === 'consulta') return vConsulta();
    if (p[0] === 'recibo') { if (p[1] === 'adm') { if (!need('admin')) return; return vRecibo(p[2]); } return vRecibo(null); }
    if (p[0] === 'doar') return p[1] === 'retorno' && p[2] ? vRetorno(p[2]) : vDoar(null);
    if (p[0] === 'empresa-amiga') return vEmpresaAmiga();
    if (p[0] === 'bens') return vBens();
    if (p[0] === 'setup') return vSetup();
    if (p[0] === 'painel') {
      if (!need('amigo')) return;
      if (me.must_change) senhaSheet(true);
      const t = p[1] || 'inicio'; const V = { inicio: vInicio, contatos: vContatos, agenda: vAgenda, doacoes: vDoacoesAmigo, bens: vBensAmigo, empresas: vEmpresasAmigo, mais: vMais };
      return await (V[t] || vInicio)();
    }
    if (p[0] === 'admin') {
      if (!need('admin')) return;
      const t = p[1] || 'resumo'; const V = { resumo: vAdmResumo, amigos: vAdmAmigos, doacoes: vAdmDoacoes, gratidao: vAdmGratidao, comissoes: vAdmComissoes, bens: vAdmBens, mensagens: vAdmMensagens, ajustes: vAdmAjustes, auditoria: vAdmAuditoria, agente: vAdmAgente, aprovar: vAdmAprovar, rascunhos: vAdmRascunhos, qualidade: vAdmQualidade, propensao: vAdmPropensao, dpo: vAdmDpo, varreduras: vAdmVarreduras, redes: vAdmRedes, envio: vAdmEnvio, interagir: vAdmInteragir, fila: vAdmFila, funil: vAdmFunil, evidencias: vAdmEvidencias, radar: vAdmRadar, trafego: vAdmTrafego };
      return await (V[t] || vAdmResumo)(p[2]);
    }
    vHome();
  } catch (e) {
    if (e.status === 401) return;
    if (e.trocar_senha) return senhaSheet(true);
    const msg = e.codigo === 'db' ? 'O banco de dados ainda não foi configurado. Adicione a variável DATABASE_URL na Vercel e publique de novo.' : e.codigo === 'cfg' ? 'Falta configurar variáveis de segurança na Vercel (SESSION_SECRET).' : (e.erro || 'Erro inesperado.');
    publicShell(`<div class="card" style="margin-top:8px"><h2>Não foi possível carregar</h2><p class="muted" style="margin-top:8px">${esc(msg)}</p><button class="btn btn-dark" style="margin-top:12px" onclick="location.reload()">Tentar de novo</button></div>`);
  }
}
async function boot() {
  { const pg = (location.search.match(/[?&]pago=(BMC-[A-Z0-9]{4,10})/i) || [])[1]; if (pg) { try { history.replaceState(null, '', '/#/doar/retorno/' + pg.toUpperCase()); } catch (e) { location.hash = '#/doar/retorno/' + pg.toUpperCase(); } } }
  try { cfg = await api('GET', '/api/public/config'); } catch (e) { cfg = null; if (e.codigo === 'db' || e.codigo === 'cfg') { await route(); return; } }
  try { me = (await api('GET', '/api/me')).user; } catch (e) { me = null; if (e.trocar_senha) me = { must_change: true, role: 'amigo' }; }
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__pwa = e; });
  await route();
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
boot();
})();
