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
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }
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
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
};
const ic = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const brand = (href) => `<a class="brand" href="${href || '#/'}" aria-label="Amigos Bem Me Care"><img src="/logo.jpg" alt="Logo do Instituto Bem Me Care" width="44" height="44"><span><b>Instituto Bem Me Care</b><small>Amigos Bem Me Care</small></span></a>`;
function publicShell(inner, back) {
  app.innerHTML = `<div class="wrap"><div class="top">${brand('#/')}${me ? `<a class="btn btn-ghost btn-sm" href="${me.role === 'admin' ? '#/admin/resumo' : '#/painel/inicio'}">Meu painel</a>` : `<a class="btn btn-ghost btn-sm" href="#/entrar">Entrar</a>`}</div>${back ? `<p class="small" style="margin:4px 0 10px"><a href="#/">← Voltar</a></p>` : ''}${inner}<p class="small muted center" style="padding:26px 0 130px">Instituto Bem Me Care · CNPJ 01.741.695/0001-25<br>O bem começa com você.</p></div>`;
  window.scrollTo(0, 0);
}
function amigoShell(tab, inner) {
  const T = [['inicio', 'Início', 'home'], ['contatos', 'Contatos', 'users'], ['agenda', 'Agenda', 'cal'], ['doacoes', 'Doações', 'heart'], ['mais', 'Mais', 'user']];
  app.innerHTML = `<div class="shell"><header class="bar"><div class="wrap">${brand('#/painel/inicio')}<span class="small muted">${esc(first(me.nome))}</span></div></header>
  <main class="page wrap">${inner}</main><nav class="nav" aria-label="Painel do Amigo">${T.map(t => `<a href="#/painel/${t[0]}" class="${tab === t[0] ? 'on' : ''}" ${tab === t[0] ? 'aria-current="page"' : ''}>${ic(t[2])}${t[1]}</a>`).join('')}</nav></div>`;
}
function adminShell(tab, inner) {
  const T = [['resumo', 'Resumo'], ['amigos', 'Amigos'], ['doacoes', 'Doações'], ['gratidao', 'Gratidão'], ['comissoes', 'Comissões'], ['bens', 'Bens'], ['mensagens', 'Mensagens'], ['ajustes', 'Ajustes'], ['auditoria', 'Auditoria']];
  app.innerHTML = `<div class="shell" style="padding-bottom:30px"><header class="bar"><div class="wrap">${brand('#/admin/resumo')}<button class="btn btn-ghost btn-sm" id="sair">Sair</button></div><nav class="tabs" aria-label="Administração">${T.map(t => `<a href="#/admin/${t[0]}" class="${tab === t[0] ? 'on' : ''}">${t[1]}</a>`).join('')}</nav></header><main class="page wrap">${inner}</main></div>`;
  $('#sair').onclick = logout;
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
  <div class="tiles"><a class="tile" href="#/consulta"><b>Consultar minha doação</b><span class="small muted">Veja o status e os números da Gratidão.</span></a><a class="tile" href="#/bens"><b>Doar móveis e equipamentos</b><span class="small muted">Bens aceitos viram renda para o Instituto.</span></a><a class="tile" href="#/ranking"><b>Ranking dos Amigos</b><span class="small muted">Quem mais mobilizou na semana.</span></a><a class="tile" href="#/entrar"><b>Entrar no painel</b><span class="small muted">Para Amigos Mobilizadores e equipe.</span></a></div>${campanhaInfo()}`);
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
function guardaDoacao(codigo, email) { try { const v = JSON.stringify({ codigo, email }); sessionStorage.setItem(DONA_KEY, v); localStorage.setItem(DONA_KEY, v); } catch (e) { /* ignora */ } }
function lerDoacao(codigo) { for (const st of [sessionStorage, localStorage]) { try { const o = JSON.parse(st.getItem(DONA_KEY) || 'null'); if (o && o.codigo === codigo && o.email) return o; } catch (e) { /* ignora */ } } return null; }
function doaHero(kicker, titulo, texto) { return `<section class="don-hero"><img class="don-mascote" src="/mascote-avatar.webp" alt="" width="84" height="84"><div><p class="kicker">${kicker}</p><h1>${titulo}</h1>${texto ? `<p>${texto}</p>` : ''}</div></section>`; }
function passos(atual) {
  const P = ['Pagamento', 'Número da sorte', 'Recibo'];
  return `<ol class="steps" aria-label="Etapas da doação">${P.map((t, i) => `<li class="${i < atual ? 'done' : i === atual ? 'now' : ''}"><i>${i < atual ? '✓' : i + 1}</i><span>${t}</span></li>`).join('')}</ol>`;
}
async function vDoar(code) {
  publicShell('<div class="sk" style="margin-top:8px"></div>', !code);
  let amigo = null;
  if (code) { try { amigo = await api('GET', '/api/public/amigo/' + encodeURIComponent(code)); } catch (e) { return publicShell(`<div class="card" style="margin-top:8px"><h2>Link não encontrado</h2><p class="muted">Confira o link com quem convidou você, ou doe diretamente ao Instituto.</p><a class="btn btn-green" style="margin-top:12px" href="#/doar">Doar ao Instituto</a></div>`); } }
  const min = cfg ? cfg.minimo_cent : 500, temCartao = !!(cfg && cfg.cartao); let valor = 50, forma = 'pix';
  const camp = cfg && cfg.campanha;
  publicShell(`${doaHero(amigo ? 'Convite de ' + esc(amigo.nome) : 'Doação direta', 'Seu gesto <em>muda o dia</em> de alguém.', amigo ? `${esc(amigo.nome)} é Amigo Mobilizador Bem Me Care${amigo.cidade ? ' em ' + esc(amigo.cidade) : ''}. O pagamento é feito direto ao Instituto, nunca ao Amigo.` : 'Cada doação vira cuidado, acolhimento e dignidade para quem precisa. O bem começa com você.')}
  <div class="card don-card"><form id="f" novalidate>
  <h3>Quanto você quer doar?</h3>
  <div class="amounts" role="group" aria-label="Valor">${[25, 50, 100, 250].map(v => `<button type="button" data-v="${v}" class="${v === 50 ? 'on' : ''}">R$ ${v}</button>`).join('')}</div>
  <label class="f" for="v">Outro valor (R$)</label><input id="v" type="number" min="${min / 100}" step="1" inputmode="numeric" value="50">
  <h3 style="margin-top:22px">Seus dados</h3>
  <label class="f" for="n">Seu nome</label><input id="n" autocomplete="name"><label class="f" for="d">CPF ou CNPJ <span class="req">obrigatório</span></label><input id="d" inputmode="numeric" autocomplete="off" maxlength="18" placeholder="000.000.000-00 ou 00.000.000/0000-00" required><p class="small muted" style="margin:4px 2px 0">Usado para identificar o doador no recibo de doação.</p><label class="f" for="e">E-mail (para o comprovante)</label><input id="e" type="email" inputmode="email" autocomplete="email"><label class="f" for="w">WhatsApp (com DDD)</label><input id="w" type="tel" inputmode="tel" autocomplete="tel" placeholder="(11) 99999-9999" required>
  <h3 style="margin-top:22px">Como prefere pagar?</h3>
  <div class="paychoice" role="radiogroup" aria-label="Forma de pagamento"><label class="opt on" data-f="pix"><input type="radio" name="fp" value="pix" checked><span class="oi">${ICO_PIX}</span><b>Pix</b><small>Aprovação na hora, sem taxa para você</small></label>${temCartao ? `<label class="opt" data-f="cartao"><input type="radio" name="fp" value="cartao"><span class="oi">${ICO_CARD}</span><b>Cartão de crédito</b><small>Parcelamento definido pelo Mercado Pago</small></label>` : ''}</div>
  <label class="chk"><input type="checkbox" id="ok"><span>Autorizo o uso dos meus dados para registrar e confirmar esta doação e enviar comprovante, conforme a LGPD.</span></label><p class="err" id="er" role="alert"></p>
  <button class="btn btn-green btn-block btn-lg" id="go" style="margin-top:14px">Continuar para o Pix</button>
  <p class="seguro">${ICO_LOCK}<span>Pagamento processado pelo <b>Mercado Pago</b>. Os dados do seu cartão nunca passam pelo Instituto.</span></p>
  </form></div>
  <div class="card como"><h3>Depois do pagamento</h3><div class="como-g"><div><b>1</b><span>Confirmamos o pagamento automaticamente.</span></div><div><b>2</b><span>${camp ? 'Você recebe seu número da sorte da Gratidão Bem Me Care, ligado à Loteria Federal.' : 'Se houver campanha Gratidão, você recebe seu número da sorte.'}</span></div><div><b>3</b><span>Seu recibo de doação fica disponível na hora.</span></div></div></div>${campanhaInfo()}`, !code);
  const rotulo = () => { $('#go').textContent = forma === 'cartao' ? 'Pagar com cartão de crédito' : 'Continuar para o Pix'; };
  $$('.paychoice .opt').forEach(o => o.onclick = () => { forma = o.dataset.f; $$('.paychoice .opt').forEach(x => x.classList.toggle('on', x === o)); o.querySelector('input').checked = true; rotulo(); });
  $$('.amounts button').forEach(b => b.onclick = () => { $('#v').value = b.dataset.v; $$('.amounts button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#d').oninput = ev => { const c = ev.target.value.replace(/\D/g, '').slice(0, 14); ev.target.value = c.length <= 11 ? c.replace(/(\d{3})(\d{1,3})?(\d{1,3})?(\d{1,2})?/, (m, a, b2, c2, d2) => a + (b2 ? '.' + b2 : '') + (c2 ? '.' + c2 : '') + (d2 ? '-' + d2 : '')) : c.replace(/(\d{2})(\d{3})?(\d{3})?(\d{4})?(\d{1,2})?/, (m, a, b2, c2, d2, e2) => a + (b2 ? '.' + b2 : '') + (c2 ? '.' + c2 : '') + (d2 ? '/' + d2 : '') + (e2 ? '-' + e2 : '')); };
  $('#v').oninput = () => $$('.amounts button').forEach(x => x.classList.toggle('on', x.dataset.v === $('#v').value));
  { const qv = Number(((location.hash.split('?')[1] || '').match(/(?:^|&)valor=(\d{1,6})/) || [])[1]); if (qv >= min / 100) { $('#v').value = qv; $$('.amounts button').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === qv)); } }
  $('#f').onsubmit = ev => { ev.preventDefault(); run($('#go'), async () => {
    const email = $('#e').value.trim(), r = await api('POST', '/api/public/doacao', { nome: $('#n').value, documento: $('#d').value, email, whatsapp: $('#w').value, valor: Number($('#v').value), forma, consentimento: $('#ok').checked, amigo: code || undefined });
    guardaDoacao(r.codigo, email.toLowerCase());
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
  amigoShell('inicio', `<p class="kicker">Amigo Mobilizador Bem Me Care</p><h2>Olá, ${esc(first(me.nome))}!</h2>
  ${d.status !== 'ativo' ? '<div class="warn" style="margin:12px 0">Seu cadastro está em análise. Quando for aprovado, seu link oficial aparece aqui.</div>' : ''}
  <div class="card" style="margin-top:12px"><div class="row between"><b>${esc(d.nivel.nome)}</b><span class="pill gold">Nível</span></div><div class="progress"><u style="width:${pr}%"></u></div><p class="small muted" style="margin-top:6px">${d.nivel.proximo ? `Faltam ${d.nivel.proximo.faltam} doação(ões) confirmada(s) para ${esc(d.nivel.proximo.nome)}.` : 'Você está no nível máximo. Obrigado por mobilizar!'}</p></div>
  <div class="kpis"><div class="kpi"><b>${d.doacoes_confirmadas}</b><span>Doações confirmadas</span></div><div class="kpi"><b>${d.aguardando}</b><span>Aguardando confirmação</span></div><div class="kpi"><b>${brl(d.comissao.a_pagar)}</b><span>Comissão a receber</span></div><div class="kpi"><b>${d.contatos_para_hoje}</b><span>Contatos para hoje</span></div></div>
  ${link ? `<div class="link-card"><b>Seu link oficial</b><div class="url" id="lk">${esc(link)}</div><div class="btns"><button class="btn btn-sm" id="cl">Copiar link</button><a class="btn btn-green btn-sm" id="sw" href="${waLink('', msg).replace('wa.me/55', 'wa.me/')}">Enviar no WhatsApp</a></div><p class="small" style="margin-top:10px;opacity:.85">Código: ${esc(d.codigo)}. Os pagamentos vão sempre direto ao Instituto.</p></div>` : ''}
  <div class="card"><b>Funil de contatos</b><div class="bars" style="margin-top:8px">${Object.keys(ESTAGIOS).map(k => `<div class="b"><span>${ESTAGIOS[k]}</span><i><u style="width:${f[k] / max * 100}%"></u></i><b>${f[k]}</b></div>`).join('')}</div><a class="btn btn-ghost btn-sm" style="margin-top:8px" href="#/painel/contatos">Ver contatos</a></div>
  <p class="small muted" style="margin-top:12px">Esta semana: ${d.confirmadas_semana} doação(ões) confirmada(s). <a href="#/ranking">Ver ranking</a></p>`);
  if (link) { $('#cl').onclick = () => copy(link, 'Link copiado'); $('#sw').onclick = e => { if (navigator.share) { e.preventDefault(); navigator.share({ title: 'Instituto Bem Me Care', text: msg, url: link }).catch(() => {}); } else { $('#sw').href = 'https://wa.me/?text=' + encodeURIComponent(msg); } }; }
}
let leadFiltro = '', leadBusca = '';
async function vContatos() {
  amigoShell('contatos', '<div class="sk"></div>');
  const q = new URLSearchParams(); if (leadFiltro) q.set('estagio', leadFiltro); if (leadBusca) q.set('q', leadBusca);
  const { leads } = await api('GET', '/api/amigo/leads?' + q.toString());
  amigoShell('contatos', `<h2>Contatos</h2><p class="small muted">Registre só quem pediu contato ou quem você conhece pessoalmente.</p><input id="bq" type="search" placeholder="Buscar por nome" value="${esc(leadBusca)}" style="margin:12px 0 8px"><div class="chips"><button class="chip ${!leadFiltro ? 'on' : ''}" data-e="">Todos</button>${Object.keys(ESTAGIOS).map(k => `<button class="chip ${leadFiltro === k ? 'on' : ''}" data-e="${k}">${ESTAGIOS[k]}</button>`).join('')}</div>
  <div class="card">${leads.length ? leads.map(l => `<div class="item" data-id="${l.id}" style="cursor:pointer"><div><b>${esc(l.nome)}</b><div class="small muted">${l.whatsapp ? esc(phone(l.whatsapp)) : 'sem WhatsApp'}${l.proximo_contato ? ' · retorno ' + dt(l.proximo_contato + 'T12:00:00') : ''}</div>${l.proxima_acao ? `<div class="small">${esc(l.proxima_acao)}</div>` : ''}</div><span class="pill ${l.estagio === 'doou' ? 'green' : l.estagio === 'perdido' ? 'red' : ''}">${ESTAGIOS[l.estagio]}</span></div>`).join('') : '<p class="muted" style="padding:10px 0">Nenhum contato ainda. Toque em + para adicionar.</p>'}</div><button class="fab" id="novo" aria-label="Novo contato">+</button>`);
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
  amigoShell('agenda', `<h2>Agenda</h2><p class="small muted">Contatos com retorno marcado.</p>${grp.map(([t, ls]) => ls.length ? `<h3 style="margin:18px 0 8px">${t}</h3><div class="card">${ls.map(l => `<div class="item" data-id="${l.id}" style="cursor:pointer"><div><b>${esc(l.nome)}</b><div class="small">${esc(l.proxima_acao || 'Retornar contato')}</div></div><span class="small muted">${dt(l.proximo_contato + 'T12:00:00')}</span></div>`).join('')}</div>` : '').join('') || '<div class="card" style="margin-top:12px"><p class="muted">Nada agendado. Defina “próximo contato” nos seus contatos.</p></div>'}`);
  $$('.item[data-id]').forEach(i => i.onclick = () => leadSheet(i.dataset.id));
}
async function vDoacoesAmigo() {
  amigoShell('doacoes', '<div class="sk"></div>');
  const [{ doacoes }, { comissoes }] = await Promise.all([api('GET', '/api/amigo/doacoes'), api('GET', '/api/amigo/comissoes')]);
  const tot = s => comissoes.filter(c => c.status === s).reduce((a, c) => a + c.valor_cent, 0);
  amigoShell('doacoes', `<h2>Doações do meu link</h2><a class="btn btn-ghost btn-block" href="#/painel/bens" style="margin-bottom:10px">Bens doados pelo meu link</a><div class="kpis"><div class="kpi"><b>${brl(tot('a_pagar'))}</b><span>Comissão a receber</span></div><div class="kpi"><b>${brl(tot('paga'))}</b><span>Comissão paga</span></div></div><p class="small muted">Comissões dependem de regras definidas pelo Instituto e de validação jurídica. Nome do doador aparece abreviado.</p>
  <div class="card" style="margin-top:12px">${doacoes.length ? doacoes.map(x => { const s = STATUS_DOA[x.status] || [x.status, '']; return `<div class="item"><div><b>${esc(x.doador)}</b><div class="small muted">${esc(x.codigo)} · ${dt(x.criada_em)}</div></div><div class="right"><b>${brl(x.valor_cent)}</b><div><span class="pill ${s[1]}">${s[0]}</span></div></div></div>`; }).join('') : '<p class="muted">Ainda não há doações pelo seu link.</p>'}</div>`);
}
async function vMais() {
  amigoShell('mais', `<h2>Meu perfil</h2><div class="card" style="margin-top:12px"><b>${esc(me.nome)}</b><div class="small muted">${esc(me.email)}</div><p style="margin-top:8px"><span class="pill ${me.status === 'ativo' ? 'green' : 'gold'}">${me.status === 'ativo' ? 'Aprovado' : 'Em análise'}</span> ${me.codigo ? `<span class="pill">Código ${esc(me.codigo)}</span>` : ''}</p></div>
  <div class="stack" style="margin-top:12px"><button class="btn btn-ghost btn-block" id="ps">Alterar senha</button><a class="btn btn-ghost btn-block" href="#/ranking">Ver ranking</a><button class="btn btn-dark btn-block" id="out">Sair</button></div>
  <div class="card" style="margin-top:16px"><b>Conduta do Amigo Mobilizador</b><p class="small muted" style="margin-top:6px">Apresente o Instituto com respeito, nunca peça depósito em conta pessoal, senhas ou códigos, e envie sempre o link oficial. Contate apenas quem pediu ou quem você conhece.</p></div><div id="inst" style="margin-top:14px"></div>`);
  $('#ps').onclick = () => senhaSheet(false); $('#out').onclick = logout;
  let ev = window.__pwa; if (ev) $('#inst').innerHTML = '<button class="btn btn-green btn-block" id="ip">Instalar o app no celular</button>', $('#ip').onclick = () => ev.prompt();
}

/* ---------- admin ---------- */
const lbl = { pendente: ['Pendente', 'gold'], ativo: ['Ativo', 'green'], suspenso: ['Suspenso', 'red'] };
async function vAdmResumo() {
  adminShell('resumo', '<div class="sk"></div>');
  const d = await api('GET', '/api/admin/dashboard'), dn = d.doacoes, g = k => dn[k] || { qtd: 0, valor_cent: 0 };
  const c = d.campanha;
  adminShell('resumo', `<h2>Resumo</h2><div class="kpis"><div class="kpi"><b>${brl(g('confirmada').valor_cent)}</b><span>Arrecadado (${g('confirmada').qtd} doações)</span></div><div class="kpi"><b>${g('aguardando').qtd}</b><span>Aguardando confirmação (${brl(g('aguardando').valor_cent)})</span></div><div class="kpi"><b>${d.amigos.ativo}</b><span>Amigos ativos</span></div><div class="kpi"><b>${brl(d.comissoes.a_pagar || 0)}</b><span>Comissões a pagar</span></div></div>
  ${d.bens_novos ? `<div class="warn"><b>${d.bens_novos} oferta(s) de bens aguardando análise.</b> <a href="#/admin/bens">Ver</a></div>` : ''}
  ${d.mensagens_novas ? `<div class="warn"><b>${d.mensagens_novas} mensagem(ns) nova(s) do atendimento.</b> <a href="#/admin/mensagens">Ver</a></div>` : ''}
  ${d.amigos.pendente ? `<div class="warn"><b>${d.amigos.pendente} cadastro(s) de Amigos aguardando aprovação.</b> <a href="#/admin/amigos">Revisar</a></div>` : ''}
  <div class="card" style="margin-top:12px"><b>Esta semana</b><p class="small muted">${d.semana.qtd} doações confirmadas · ${brl(d.semana.valor_cent)}</p></div>
  <div class="card"><b>Gratidão Bem Me Care</b>${c ? `<p style="margin-top:6px"><span class="pill ${c.status === 'autorizada' ? 'green' : 'gold'}">${esc(c.status)}</span> ${esc(c.nome)}</p><p class="small muted" style="margin-top:6px">${c.emitidos} de ${c.total} números emitidos · ${c.pendentes_emissao} aguardando emissão</p>${c.pode_emitir.ok ? '' : `<p class="small" style="margin-top:6px;color:var(--red)">Emissão bloqueada: ${esc(c.pode_emitir.motivo)}</p>`}` : '<p class="small muted" style="margin-top:6px">Nenhuma campanha criada.</p>'}<a class="btn btn-ghost btn-sm" style="margin-top:10px" href="#/admin/gratidao">Abrir campanha</a></div>`);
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
async function vAdmDoacoes() {
  adminShell('doacoes', '<div class="sk"></div>');
  const q = new URLSearchParams({ status: doFiltro }); if (doBusca) q.set('q', doBusca);
  const { doacoes } = await api('GET', '/api/admin/doacoes?' + q.toString());
  adminShell('doacoes', `<div class="row between"><h2>Doações</h2><a class="btn btn-ghost btn-sm" href="/api/admin/export/doacoes">Exportar CSV</a></div><input id="bq" type="search" placeholder="Buscar nome, e-mail ou código" value="${esc(doBusca)}" style="margin:12px 0 8px"><div class="chips">${['aguardando', 'confirmada', 'estornada'].map(s => `<button class="chip ${doFiltro === s ? 'on' : ''}" data-s="${s}">${STATUS_DOA[s][0]}s</button>`).join('')}<button class="chip" id="lanc">+ Lançar doação</button></div>
  ${doacoes.map(x => `<div class="card"><div class="row between"><b>${esc(x.nome || 'Anônimo')}</b><b>${brl(x.valor_cent)}</b></div><div class="small muted">${esc(x.codigo)} · ${dtt(x.created_at)}${x.email ? ' · ' + esc(x.email) : ''}${x.amigo_nome ? ' · via ' + esc(first(x.amigo_nome)) : ''}</div>${x.numeros_devidos ? `<div class="small" style="margin-top:4px">Números: ${x.numeros_emitidos}/${x.numeros_devidos}</div>` : ''}${x.referencia ? `<div class="small muted">Ref.: ${esc(x.referencia)}</div>` : ''}<div class="row wrap-r" style="margin-top:10px">${x.status === 'aguardando' ? `<button class="btn btn-green btn-sm" data-c="${x.id}">Confirmar pagamento</button>` : ''}${x.status === 'aguardando' && cfg && cfg.mp ? `<button class="btn btn-ghost btn-sm" data-mp="${x.id}">Conferir no Mercado Pago</button>` : ''}${x.status === 'confirmada' ? `<a class="btn btn-ghost btn-sm" href="#/recibo/adm/${x.id}">Recibo</a>` : ''}${x.status === 'confirmada' ? `<button class="btn btn-danger btn-sm" data-e="${x.id}">Estornar</button>` : ''}${!x.anonimizado ? `<button class="btn btn-ghost btn-sm" data-an="${x.id}">Anonimizar (LGPD)</button>` : ''}</div></div>`).join('') || '<div class="card"><p class="muted">Nada por aqui.</p></div>'}`);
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
async function vAdmAjustes() {
  adminShell('ajustes', '<div class="sk"></div>');
  const { config: c } = await api('GET', '/api/admin/config'), pc = k => (Number(c['comissao_bp_' + k]) / 100).toString();
  adminShell('ajustes', `<h2>Ajustes</h2><form id="fa" novalidate><div class="card"><h3>Recebimento</h3><label class="f" for="pk">Chave Pix do Instituto</label><input id="pk" value="${esc(c.pix_chave)}" autocomplete="off"><div class="grid2"><div><label class="f" for="pn">Nome do recebedor</label><input id="pn" value="${esc(c.pix_nome)}" maxlength="25"></div><div><label class="f" for="pci">Cidade</label><input id="pci" value="${esc(c.pix_cidade)}" maxlength="15"></div></div><label class="f" for="vm">Valor mínimo de doação (R$)</label><input id="vm" type="number" step="1" value="${Number(c.valor_minimo_cent) / 100}"><label class="f" for="wi">WhatsApp do Instituto</label><input id="wi" value="${esc(c.whatsapp_instituto)}"></div>
  <div class="card"><h3>Comissão por nível (%)</h3><p class="small muted">Deixe 0 até o percentual ser definido e validado pelo jurídico.</p><div class="grid2">${[['semente', 'Amigo Semente'], ['mobilizador', 'Amigo Mobilizador'], ['referencia', 'Amigo Referência'], ['embaixador', 'Amigo Embaixador']].map(([k, n]) => `<div><label class="f" for="cb_${k}">${n}</label><input id="cb_${k}" type="number" step="0.5" min="0" max="50" value="${pc(k)}"></div>`).join('')}</div></div>
  <div class="card"><h3>Comissão sobre venda de bens (%)</h3><p class="small muted">Percentual sobre o valor vendido no outlet, para bens vinculados a um Amigo Mobilizador. Mantenha 0 até a definição.</p><label class="f" for="cbb">Percentual</label><input id="cbb" type="number" step="0.5" min="0" max="50" value="${Number(c.comissao_bens_bp || 0) / 100}"></div>
  <div class="card"><h3>Níveis (doações confirmadas)</h3><div class="grid2">${[['mobilizador', 'Mobilizador'], ['referencia', 'Referência'], ['embaixador', 'Embaixador']].map(([k, n]) => `<div><label class="f" for="nv_${k}">A partir de: ${n}</label><input id="nv_${k}" type="number" step="1" min="1" value="${c['nivel_min_' + k]}"></div>`).join('')}</div></div><p class="err" id="er" role="alert"></p><button class="btn btn-dark btn-block" style="margin-top:12px">Salvar ajustes</button></form>`);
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
const FORMA = { pix: 'Pix', cartao: 'Cartão de crédito', transferencia: 'Transferência bancária', dinheiro: 'Dinheiro' };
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
    ok.innerHTML = `<div class="card" style="margin-top:12px;border-color:#8CBF46"><b>Obrigado, ${esc(first($('#b_n').value))}! Recebemos sua oferta.</b><p class="small muted" style="margin-top:6px">Seu código:</p><div class="code">${esc(r.codigo)}</div><p class="small muted" style="margin-top:8px">A equipe vai analisar e entrar em contato. Guarde o código para consultar o andamento com o seu e-mail.${r.indicado_por ? ' Indicação de ' + esc(r.indicado_por) + '.' : ''}</p></div>`;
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
    if (p[0] === 'bens') return vBens();
    if (p[0] === 'setup') return vSetup();
    if (p[0] === 'painel') {
      if (!need('amigo')) return;
      if (me.must_change) senhaSheet(true);
      const t = p[1] || 'inicio'; const V = { inicio: vInicio, contatos: vContatos, agenda: vAgenda, doacoes: vDoacoesAmigo, bens: vBensAmigo, mais: vMais };
      return await (V[t] || vInicio)();
    }
    if (p[0] === 'admin') {
      if (!need('admin')) return;
      const t = p[1] || 'resumo'; const V = { resumo: vAdmResumo, amigos: vAdmAmigos, doacoes: vAdmDoacoes, gratidao: vAdmGratidao, comissoes: vAdmComissoes, bens: vAdmBens, mensagens: vAdmMensagens, ajustes: vAdmAjustes, auditoria: vAdmAuditoria };
      return await (V[t] || vAdmResumo)();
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
