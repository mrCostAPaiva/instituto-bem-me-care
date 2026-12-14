process.env.DB_DRIVER = 'sqlite'; process.env.SESSION_SECRET = 'segredo-de-teste-com-mais-de-16'; process.env.COOKIE_INSECURE = '1';
process.env.SETUP_TOKEN = 'token-instalacao-0123456789'; process.env.WEBHOOK_TOKEN = 'webhook-token-0123456789';
const assert = require('assert');
const { handle } = require('../lib/app');
const { pixPayload, crc16 } = require('../lib/pix');
let ok = 0; const t = (n, f) => f().then(() => { ok++; console.log('  ok  ' + n); }).catch(e => { console.log('FAIL  ' + n + '\n      ' + (e.stack || e).split('\n').slice(0, 3).join('\n      ')); process.exitCode = 1; });
let ipn = 0;
async function call(method, path, body, cookie, opts = {}) {
  const [p, qs] = path.split('?'); const query = Object.fromEntries(new URLSearchParams(qs || ''));
  const headers = { 'x-requested-with': 'fetch', ...(cookie ? { cookie } : {}), ...(opts.headers || {}) };
  const r = await handle({ method, path: p, query, headers, body: body || {}, ip: opts.ip || ('10.0.0.' + (++ipn)) });
  const ck = r.headers['Set-Cookie'] ? r.headers['Set-Cookie'].split(';')[0] : null;
  let j = null; try { j = JSON.parse(r.body); } catch (e) { j = r.body; }
  return { s: r.status, j, ck };
}
const amanha = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), ontem = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
(async () => {
  await t('pix: crc16 padrao e payload consistente', async () => {
    assert.strictEqual(crc16('123456789'), '29B1');
    const p = pixPayload({ chave: 'contato@ibmc.org.br', nome: 'Instituto Bem Me Care', cidade: 'São Paulo', valor_cent: 12345, txid: 'BMCABC123' });
    assert.strictEqual(p.slice(-4), crc16(p.slice(0, -4))); assert(p.includes('540612.34'.replace('12.34', '123.45')) || p.includes('123.45'));
    assert(p.includes('br.gov.bcb.pix')); assert(p.includes('INSTITUTO BEM ME CARE'));
  });
  let amigoCod, adm, amigo, amigo2, camp, don1, don2, lead;
  await t('csrf: POST sem cabecalho e bloqueado', async () => { const r = await handle({ method: 'POST', path: '/api/auth/login', headers: {}, body: {}, ip: '1.1.1.1' }); assert.strictEqual(r.status, 403); });
  await t('config publica indica setup necessario', async () => { const r = await call('GET', '/api/public/config'); assert.strictEqual(r.s, 200); assert.strictEqual(r.j.setup_necessario, true); });
  await t('setup: token errado 403, certo 200, repetido 409', async () => {
    assert.strictEqual((await call('POST', '/api/setup', { token: 'errado', email: 'a@b.co', nome: 'Adm', senha: '1234567890' })).s, 403);
    assert.strictEqual((await call('POST', '/api/setup', { token: process.env.SETUP_TOKEN, email: 'admin@ibmc.org', nome: 'Admin IBMC', senha: 'senha-forte-123' })).s, 200);
    assert.strictEqual((await call('POST', '/api/setup', { token: process.env.SETUP_TOKEN, email: 'x@ibmc.org', nome: 'Outro', senha: 'senha-forte-123' })).s, 409);
  });
  await t('login admin e /api/me', async () => {
    const r = await call('POST', '/api/auth/login', { email: 'admin@ibmc.org', senha: 'senha-forte-123' }); assert.strictEqual(r.s, 200); adm = r.ck;
    assert.strictEqual((await call('GET', '/api/me', null, adm)).j.user.role, 'admin');
    assert.strictEqual((await call('GET', '/api/me')).s, 401);
  });
  await t('login: senha errada 401 e bloqueio apos 8 tentativas', async () => {
    assert.strictEqual((await call('POST', '/api/auth/login', { email: 'admin@ibmc.org', senha: 'x' })).s, 401);
    let last; for (let i = 0; i < 9; i++) last = await call('POST', '/api/auth/login', { email: 'admin@ibmc.org', senha: 'errada' });
    assert.strictEqual(last.s, 429);
  });
  await t('cadastro de Amigo: valida, duplicado 409, pendente nao cria contato', async () => {
    assert.strictEqual((await call('POST', '/api/public/amigo-cadastro', { nome: 'Ana Paula Souza', email: 'ana@x.com', senha: 'curta', whatsapp: '11999990000', consentimento: true })).s, 400);
    const b = { nome: 'Ana Paula Souza', email: 'ana@x.com', senha: 'senha-ana-12345', whatsapp: '11999990000', cidade: 'Mogi das Cruzes', consentimento: true };
    assert.strictEqual((await call('POST', '/api/public/amigo-cadastro', b)).s, 200);
    assert.strictEqual((await call('POST', '/api/public/amigo-cadastro', b)).s, 409);
    await call('POST', '/api/public/amigo-cadastro', { ...b, nome: 'Bruno Lima Santos', email: 'bruno@x.com' });
    const l = await call('POST', '/api/auth/login', { email: 'ana@x.com', senha: 'senha-ana-12345' }); amigo = l.ck;
    assert.strictEqual((await call('POST', '/api/amigo/leads', { nome: 'Zé', base_legal: 'relacao_pessoal' }, amigo)).s, 403);
  });
  await t('admin aprova Amigos e gera codigo; amigo nao acessa admin', async () => {
    const lista = (await call('GET', '/api/admin/amigos?status=pendente', null, adm)).j.amigos; assert.strictEqual(lista.length, 2);
    const ana = lista.find(a => a.email === 'ana@x.com'), bruno = lista.find(a => a.email === 'bruno@x.com');
    const r = await call('POST', `/api/admin/amigos/${ana.id}/aprovar`, {}, adm); assert.strictEqual(r.j.codigo.length, 6); amigoCod = r.j.codigo;
    const r2 = await call('POST', `/api/admin/amigos/${bruno.id}/aprovar`, {}, adm); amigo2 = { codigo: r2.j.codigo };
    amigo2.ck = (await call('POST', '/api/auth/login', { email: 'bruno@x.com', senha: 'senha-ana-12345' })).ck;
    assert.strictEqual((await call('GET', '/api/admin/dashboard', null, amigo)).s, 403);
    assert.strictEqual((await call('GET', '/api/admin/dashboard', null, adm)).s, 200);
  });
  await t('configuracoes: Pix e comissao 10% no nivel semente', async () => {
    assert.strictEqual((await call('PUT', '/api/admin/config', { pix_chave: 'contato@ibmc.org.br', comissao_bp_semente: '1000' }, adm)).s, 200);
    assert.strictEqual((await call('PUT', '/api/admin/config', { comissao_bp_semente: '9999' }, adm)).s, 400);
    assert.strictEqual((await call('GET', '/api/public/config')).j.pix_configurado, true);
  });
  await t('campanha: cria em rascunho; nao autoriza sem dados legais', async () => {
    const r = await call('POST', '/api/admin/campanhas', { nome: 'Gratidão Bem Me Care Natal', valor_por_numero: 25, total_numeros: 600 }, adm); assert.strictEqual(r.s, 200); camp = r.j.id;
    const x = await call('PATCH', `/api/admin/campanhas/${camp}`, { status: 'autorizada' }, adm); assert.strictEqual(x.s, 400); assert(/autorização/i.test(x.j.erro));
  });
  await t('doacao publica com link do Amigo: valida, gera Pix e codigo', async () => {
    assert.strictEqual((await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Carlos Doador', whatsapp: '11999990001', email: 'carlos@x.com', valor: 2, consentimento: true })).s, 400);
    assert.strictEqual((await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Carlos Doador', whatsapp: '11999990001', email: 'carlos@x.com', valor: 100 })).s, 400);
    const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Carlos Doador', email: 'carlos@x.com', whatsapp: '(11) 98888-7777', valor: 100, consentimento: true, amigo: amigoCod });
    assert.strictEqual(r.s, 200); assert(/^BMC-/.test(r.j.codigo)); assert.strictEqual(r.j.numeros_previstos, 4); assert.strictEqual(r.j.numeros_liberados, false); assert(r.j.pix.copia_cola.startsWith('000201'));
    don1 = r.j.codigo;
  });
  await t('confirmar sem autorizacao: comissao nasce, numeros NAO sao emitidos', async () => {
    const d = (await call('GET', '/api/admin/doacoes?status=aguardando', null, adm)).j.doacoes[0];
    const r = await call('POST', `/api/admin/doacoes/${d.id}/confirmar`, { referencia: 'E2E-001' }, adm); assert.strictEqual(r.s, 200);
    assert.strictEqual(r.j.numeros_emitidos, 0); assert.strictEqual(r.j.comissao_cent, 1000);
    assert.strictEqual((await call('POST', `/api/admin/doacoes/${d.id}/confirmar`, {}, adm)).s, 409);
    don1 = { codigo: don1, id: d.id };
  });
  await t('autorizar campanha com dados legais e emitir pendentes', async () => {
    const p = await call('PATCH', `/api/admin/campanhas/${camp}`, { numero_autorizacao: 'SPA/MF 99999/2026', orgao: 'SPA/MF', data_autorizacao: ontem, data_sorteio: amanha, extracao: 'Loteria Federal, concurso a definir', status: 'autorizada' }, adm);
    assert.strictEqual(p.s, 200, JSON.stringify(p.j));
    const e = await call('POST', `/api/admin/campanhas/${camp}/emitir-pendentes`, {}, adm); assert.strictEqual(e.j.emitidos, 4);
    const c = await call('POST', '/api/public/consulta', { codigo: don1.codigo.toLowerCase(), email: 'CARLOS@x.com' });
    assert.strictEqual(c.s, 200); assert.strictEqual(c.j.numeros.length, 4); assert(c.j.numeros.every(n => /^\d{5}$/.test(n))); assert.strictEqual(new Set(c.j.numeros).size, 4);
    assert.strictEqual((await call('POST', `/api/admin/campanhas/${camp}/emitir-pendentes`, {}, adm)).j.emitidos, 0);
  });
  await t('nao permite mudar total/valor depois de emitir numeros', async () => {
    assert.strictEqual((await call('PATCH', `/api/admin/campanhas/${camp}`, { total_numeros: 900 }, adm)).s, 409);
  });
  await t('webhook: token invalido 401; valor divergente 409; ok emite na hora', async () => {
    const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Dora Doadora', whatsapp: '11999990001', email: 'dora@x.com', valor: 60, consentimento: true, amigo: amigo2.codigo }); don2 = r.j.codigo;
    assert.strictEqual((await call('POST', '/api/webhook/pagamento', { codigo: don2 }, null, { headers: { 'x-webhook-token': 'ruim' } })).s, 401);
    const h = { 'x-webhook-token': process.env.WEBHOOK_TOKEN };
    assert.strictEqual((await call('POST', '/api/webhook/pagamento', { codigo: don2, valor_cent: 1 }, null, { headers: h })).s, 409);
    const ok = await call('POST', '/api/webhook/pagamento', { codigo: don2, valor_cent: 6000, referencia: 'psp-1' }, null, { headers: h });
    assert.strictEqual(ok.s, 200); assert.strictEqual(ok.j.numeros_emitidos, 2);
  });
  await t('contatos do Amigo: CRUD, funil, isolamento entre Amigos, base legal obrigatoria', async () => {
    assert.strictEqual((await call('POST', '/api/amigo/leads', { nome: 'Marta' }, amigo)).s, 400);
    const r = await call('POST', '/api/amigo/leads', { nome: 'Carlos Doador', whatsapp: '11988887777', base_legal: 'solicitou_contato', proximo_contato: ontem, proxima_acao: 'Enviar link' }, amigo); assert.strictEqual(r.s, 200); lead = r.j.id;
    assert.strictEqual((await call('GET', `/api/amigo/leads/${lead}`, null, amigo2.ck)).s, 404);
    assert.strictEqual((await call('PATCH', `/api/amigo/leads/${lead}`, { estagio: 'inexistente' }, amigo)).s, 400);
    assert.strictEqual((await call('PATCH', `/api/amigo/leads/${lead}`, { estagio: 'interessado' }, amigo)).s, 200);
    assert.strictEqual((await call('POST', `/api/amigo/leads/${lead}/interacoes`, { tipo: 'whatsapp', texto: 'Mandei o link' }, amigo)).s, 200);
    const d = (await call('GET', `/api/amigo/leads/${lead}`, null, amigo)).j; assert.strictEqual(d.interacoes.length, 2);
    const dash = (await call('GET', '/api/amigo/dashboard', null, amigo)).j; assert.strictEqual(dash.contatos_para_hoje, 1); assert.strictEqual(dash.funil.interessado, 1);
  });
  await t('doacao confirmada de contato existente marca "doou" automaticamente', async () => {
    const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Carlos Doador', email: 'carlos@x.com', whatsapp: '11988887777', valor: 25, consentimento: true, amigo: amigoCod });
    const d = (await call('GET', `/api/admin/doacoes?q=${r.j.codigo}`, null, adm)).j.doacoes[0];
    await call('POST', `/api/admin/doacoes/${d.id}/confirmar`, {}, adm);
    assert.strictEqual((await call('GET', `/api/amigo/leads/${lead}`, null, amigo)).j.lead.estagio, 'doou');
  });
  await t('painel do Amigo: nivel, doacoes confirmadas, comissao a pagar', async () => {
    const dash = (await call('GET', '/api/amigo/dashboard', null, amigo)).j;
    assert.strictEqual(dash.doacoes_confirmadas, 2); assert.strictEqual(dash.nivel.id, 'mobilizador'); assert(dash.comissao.a_pagar >= 1000);
    const dn = (await call('GET', '/api/amigo/doacoes', null, amigo)).j.doacoes; assert(dn.every(x => !/carlos doador/i.test(x.doador) || x.doador === 'Carlos D.'));
  });
  await t('ranking publico mostra so primeiro nome', async () => {
    const r = (await call('GET', '/api/public/ranking?periodo=total')).j.ranking; assert(r.length >= 2); assert.strictEqual(r[0].nome, 'Ana'); assert(!JSON.stringify(r).includes('Souza'));
    assert((await call('GET', '/api/public/ranking')).j.ranking.length >= 1);
  });
  await t('comissoes: admin lista e paga; nao paga duas vezes', async () => {
    const l = (await call('GET', '/api/admin/comissoes?status=a_pagar', null, adm)).j.comissoes; assert(l.length >= 2);
    assert.strictEqual((await call('POST', '/api/admin/comissoes/pagar', { ids: l.map(c => c.id) }, adm)).s, 400);
    const p = await call('POST', '/api/admin/comissoes/pagar', { ids: l.map(c => c.id), referencia: 'PIX-15/12' }, adm); assert.strictEqual(p.j.pagas, l.length);
    assert.strictEqual((await call('POST', '/api/admin/comissoes/pagar', { ids: l.map(c => c.id), referencia: 'X' }, adm)).j.pagas, 0);
  });
  await t('estorno libera numeros e cancela comissao pendente', async () => {
    const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Eva', whatsapp: '11999990001', email: 'eva@x.com', valor: 50, consentimento: true, amigo: amigo2.codigo });
    const d = (await call('GET', `/api/admin/doacoes?q=${r.j.codigo}`, null, adm)).j.doacoes[0];
    const c = await call('POST', `/api/admin/doacoes/${d.id}/confirmar`, {}, adm); assert.strictEqual(c.j.numeros_emitidos, 2);
    const e = await call('POST', `/api/admin/doacoes/${d.id}/estornar`, {}, adm); assert.strictEqual(e.s, 200);
    assert.strictEqual((await call('POST', '/api/public/consulta', { codigo: r.j.codigo, email: 'eva@x.com' })).j.numeros.length, 0);
    assert.strictEqual((await call('POST', `/api/admin/doacoes/${d.id}/estornar`, {}, adm)).s, 409);
  });
  await t('apuracao: bloqueada antes da data; depois escolhe exato ou mais proximo', async () => {
    assert.strictEqual((await call('POST', `/api/admin/campanhas/${camp}/apurar`, { resultado: '12345' }, adm)).s, 409);
    await call('PATCH', `/api/admin/campanhas/${camp}`, { data_sorteio: ontem }, adm);
    const nums = (await call('GET', `/api/admin/campanhas/${camp}/numeros`, null, adm)).j.numeros.map(n => parseInt(n.numero, 10)); assert(nums.length >= 6);
    const alvo = nums[2]; const r = await call('POST', `/api/admin/campanhas/${camp}/apurar`, { resultado: '9' + String(alvo).padStart(5, '0') }, adm);
    assert.strictEqual(r.s, 200); assert.strictEqual(r.j.exato, true); assert.strictEqual(parseInt(r.j.numero_vencedor, 10), alvo);
    assert.strictEqual((await call('PATCH', `/api/admin/campanhas/${camp}`, { nome: 'x' }, adm)).s, 409);
  });
  await t('anonimizar remove dados pessoais e some da consulta', async () => {
    const d = (await call('GET', '/api/admin/doacoes?q=carlos', null, adm)).j.doacoes[0];
    assert.strictEqual((await call('POST', `/api/admin/doacoes/${d.id}/anonimizar`, {}, adm)).s, 200);
    assert.strictEqual((await call('POST', '/api/public/consulta', { codigo: d.codigo, email: 'carlos@x.com' })).s, 404);
  });
  await t('exportacao CSV protege contra injecao de formula', async () => {
    await call('POST', '/api/admin/doacoes', { nome: '=HYPERLINK("x")', valor: 10, forma: 'dinheiro' }, adm);
    const r = await handle({ method: 'GET', path: '/api/admin/export/doacoes', query: {}, headers: { cookie: adm, 'x-requested-with': 'fetch' }, body: {}, ip: 'z' });
    assert(r.headers['Content-Type'].startsWith('text/csv')); assert(r.body.includes(`"'=HYPERLINK`));
  });
  await t('auditoria registra acoes sensiveis', async () => {
    const a = (await call('GET', '/api/admin/auditoria', null, adm)).j.eventos.map(e => e.acao);
    ['setup.admin', 'amigo.aprovar', 'doacao.confirmar', 'campanha.apurar', 'comissao.pagar'].forEach(k => assert(a.includes(k), k));
  });
  await t('sessao adulterada e invalida', async () => {
    const bad = adm.replace(/.$/, c => (c === 'A' ? 'B' : 'A')); assert.strictEqual((await call('GET', '/api/me', null, bad)).s, 401);
  });
  await t('chat: sem chave da IA -> 503 com encaminhamento; valida entrada', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const r = await call('POST', '/api/public/chat', { messages: [{ role: 'user', content: 'Oi' }] });
    assert.strictEqual(r.s, 503); assert.strictEqual(r.j.encaminhar, true);
    assert.strictEqual((await call('POST', '/api/public/chat', { messages: [] })).s, 400);
    assert.strictEqual((await call('POST', '/api/public/chat', { messages: [{ role: 'assistant', content: 'oi' }] })).s, 400);
  });
  await t('chat: com IA simulada, envia base de conhecimento e remove marca de encaminhar', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-teste'; let enviado = null; const realFetch = global.fetch;
    global.fetch = async (url, o) => { enviado = { url, o, body: JSON.parse(o.body) }; return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'Posso ajudar sim.\n[[ENCAMINHAR]]' }] }) }; };
    try {
      const r = await call('POST', '/api/public/chat', { messages: [{ role: 'user', content: 'Quanto ganho de comissao?' }, { role: 'user', content: 'me diga' }] });
      assert.strictEqual(r.s, 200); assert.strictEqual(r.j.encaminhar, true); assert(!r.j.resposta.includes('[[')); assert.strictEqual(r.j.resposta, 'Posso ajudar sim.');
      assert.strictEqual(enviado.url, 'https://api.anthropic.com/v1/messages'); assert.strictEqual(enviado.o.headers['x-api-key'], 'sk-teste');
      assert(enviado.body.system.includes('CNPJ 01.741.695/0001-25')); assert(enviado.body.system.includes('Nunca use os termos'));
      assert.strictEqual(enviado.body.messages.length, 1); assert.strictEqual(enviado.body.messages[0].role, 'user');
      global.fetch = async () => ({ ok: false, status: 500, text: async () => 'x' });
      const e = await call('POST', '/api/public/chat', { messages: [{ role: 'user', content: 'oi' }] }); assert.strictEqual(e.s, 502); assert.strictEqual(e.j.encaminhar, true);
    } finally { global.fetch = realFetch; delete process.env.ANTHROPIC_API_KEY; }
  });
  await t('chat: limite por IP (30/h) e CORS so para origens permitidas', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-teste'; const realFetch = global.fetch;
    global.fetch = async () => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: 'ok' }] }) });
    try {
      let last; for (let i = 0; i < 31; i++) last = await call('POST', '/api/public/chat', { messages: [{ role: 'user', content: 'oi' }] }, null, { ip: '9.9.9.9' });
      assert.strictEqual(last.s, 429); assert.strictEqual(last.j.encaminhar, true);
    } finally { global.fetch = realFetch; delete process.env.ANTHROPIC_API_KEY; }
    const pre = await handle({ method: 'OPTIONS', path: '/api/public/chat', query: {}, headers: { origin: 'https://institutobemmecare.com.br' }, body: {}, ip: 'c1' });
    assert.strictEqual(pre.status, 204); assert.strictEqual(pre.headers['Access-Control-Allow-Origin'], 'https://institutobemmecare.com.br'); assert(pre.headers['Access-Control-Allow-Headers'].includes('X-Requested-With'));
    const ruim = await handle({ method: 'OPTIONS', path: '/api/public/chat', query: {}, headers: { origin: 'https://malicioso.example' }, body: {}, ip: 'c2' });
    assert(!ruim.headers['Access-Control-Allow-Origin']);
    const outra = await handle({ method: 'OPTIONS', path: '/api/public/doacao', query: {}, headers: { origin: 'https://institutobemmecare.com.br' }, body: {}, ip: 'c3' });
    assert(!outra.headers['Access-Control-Allow-Origin']);
  });
  await t('contato com a equipe: valida, grava e admin responde', async () => {
    assert.strictEqual((await call('POST', '/api/public/contato', { nome: 'Rita', contato: 'x', mensagem: 'Preciso de ajuda com minha doacao', consentimento: true })).s, 400);
    assert.strictEqual((await call('POST', '/api/public/contato', { nome: 'Rita', contato: 'rita@x.com', mensagem: 'Preciso de ajuda com minha doacao', consentimento: false })).s, 400);
    assert.strictEqual((await call('POST', '/api/public/contato', { nome: 'Rita', contato: 'rita@x.com', mensagem: 'Preciso de ajuda com minha doacao', consentimento: true, origem: 'site' })).s, 200);
    assert.strictEqual((await call('GET', '/api/admin/mensagens')).s, 401);
    const l = (await call('GET', '/api/admin/mensagens', null, adm)).j.mensagens; assert.strictEqual(l.length, 1); assert.strictEqual(l[0].nome, 'Rita');
    assert.strictEqual((await call('GET', '/api/admin/dashboard', null, adm)).j.mensagens_novas, 1);
    assert.strictEqual((await call('POST', `/api/admin/mensagens/${l[0].id}/responder`, {}, adm)).s, 200);
    assert.strictEqual((await call('GET', '/api/admin/mensagens', null, adm)).j.mensagens.length, 0);
    assert.strictEqual((await call('GET', '/api/admin/mensagens?status=respondida', null, adm)).j.mensagens.length, 1);
  });
  await t('recibo: so apos confirmacao, com extenso, numeros e protecao de acesso', async () => {
    const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Marta Lima', whatsapp: '11999990001', email: 'marta@x.com', valor: 120, consentimento: true });
    assert.strictEqual((await call('POST', '/api/public/recibo', { codigo: r.j.codigo, email: 'marta@x.com' })).s, 409);
    const d = (await call('GET', `/api/admin/doacoes?q=${r.j.codigo}`, null, adm)).j.doacoes[0];
    await call('POST', `/api/admin/doacoes/${d.id}/confirmar`, { referencia: 'E2E-REC' }, adm);
    const rc = await call('POST', '/api/public/recibo', { codigo: r.j.codigo.toLowerCase(), email: 'MARTA@x.com' });
    assert.strictEqual(rc.s, 200, JSON.stringify(rc.j));
    const x = rc.j.recibo; assert.strictEqual(x.numero, 'REC-' + r.j.codigo); assert.strictEqual(x.valor_cent, 12000);
    assert.strictEqual(x.valor_extenso, 'cento e vinte reais'); assert.strictEqual(x.doador, 'Marta Lima'); assert.strictEqual(x.instituto.cnpj, '01.741.695/0001-25');
    assert.strictEqual(x.gratidao, null); // campanha ja apurada: nova doacao nao gera numeros
    const g = (await call('POST', '/api/public/recibo', { codigo: don1.codigo, email: 'carlos@x.com' })).j.recibo.gratidao;
    assert(g && g.numeros_devidos === 4 && g.numeros.length === 4 && g.autorizacao.numero && g.extracao);
    assert.strictEqual((await call('POST', '/api/public/recibo', { codigo: r.j.codigo, email: 'outro@x.com' })).s, 404);
    assert.strictEqual((await call('GET', `/api/admin/doacoes/${d.id}/recibo`)).s, 401);
    assert.strictEqual((await call('GET', `/api/admin/doacoes/${d.id}/recibo`, null, adm)).j.recibo.numero, x.numero);
    await call('POST', `/api/admin/doacoes/${d.id}/estornar`, {}, adm);
    assert.strictEqual((await call('POST', '/api/public/recibo', { codigo: r.j.codigo, email: 'marta@x.com' })).s, 409);
  });
  await t('bens: cadastro por link do Amigo, estoque, outlet, venda e comissao', async () => {
    assert.strictEqual((await call('POST', '/api/public/bem', { nome: 'Rui', email: 'rui@x.com', descricao: 'Sofá 3 lugares', consentimento: false })).s, 400);
    const r = await call('POST', '/api/public/bem', { nome: 'Rui Barbosa', email: 'rui@x.com', telefone: '(11) 97777-6666', categoria: 'movel', descricao: 'Sofá de 3 lugares em couro, 2,10 m', quantidade: 1, estado: 'bom', valor_estimado: 800, local_retirada: 'Mooca', entrega: 'retirada', consentimento: true, amigo: amigoCod });
    assert.strictEqual(r.s, 200, JSON.stringify(r.j)); assert(/^BEM-/.test(r.j.codigo));
    const c1 = await call('POST', '/api/public/bem/consulta', { codigo: r.j.codigo.toLowerCase(), email: 'RUI@x.com' });
    assert.strictEqual(c1.j.bem.status, 'oferecido'); assert.strictEqual(c1.j.bem.valor_venda_cent, undefined);
    assert.strictEqual((await call('POST', '/api/public/bem/consulta', { codigo: r.j.codigo, email: 'x@x.com' })).s, 404);
    assert.strictEqual((await call('GET', '/api/admin/bens')).s, 401);
    const l = (await call('GET', '/api/admin/bens?status=oferecido', null, adm)).j.bens.find(x => x.codigo === r.j.codigo);
    assert(l && l.amigo_codigo === amigoCod);
    assert.strictEqual((await call('GET', '/api/admin/dashboard', null, adm)).j.bens_novos >= 1, true);
    const st = (s2, b2) => call('POST', `/api/admin/bens/${l.id}/${s2}`, b2 || {}, adm);
    assert.strictEqual((await st('outlet', { preco: 500 })).s, 400);            // ainda nao recebido
    assert.strictEqual((await st('status', { status: 'recebido' })).s, 400);    // precisa aceitar antes
    assert.strictEqual((await st('status', { status: 'aceito' })).s, 200);
    assert.strictEqual((await st('status', { status: 'recebido' })).s, 200);
    assert.strictEqual((await st('venda', { valor: 600 })).s, 400);             // nao esta no outlet
    assert.strictEqual((await st('outlet', { preco: 650 })).s, 200);
    assert.strictEqual((await call('PUT', '/api/admin/config', { comissao_bens_bp: '1000' }, adm)).s, 200);
    const v = await st('venda', { valor: 600 }); assert.strictEqual(v.j.comissao_cent, 6000);
    const meus = await call('GET', '/api/amigo/bens', null, amigo);
    const mb = meus.j.bens.find(x => x.codigo === r.j.codigo); assert(mb && mb.status === 'vendido' && mb.comissao_cent === 6000 && mb.nome === 'Rui');
    assert.strictEqual(meus.j.totais.a_pagar, 6000);
    assert.strictEqual((await st('venda/desfazer')).s, 200);
    assert.strictEqual((await st('venda', { valor: 700 })).j.comissao_cent, 7000);
    assert.strictEqual((await st('comissao/pagar', { referencia: 'PIX-1' })).s, 200);
    assert.strictEqual((await st('comissao/pagar')).s, 400);
    assert.strictEqual((await st('venda/desfazer')).s, 400);                     // comissao ja paga
    assert.strictEqual((await call('GET', '/api/amigo/bens', null, amigo)).j.totais.paga, 7000);
    // bem sem Amigo nao gera comissao; cadastro manual pelo admin
    const m = await call('POST', '/api/admin/bens', { nome: 'Lia', email: 'lia@x.com', descricao: 'Cadeira de rodas', categoria: 'equipamento' }, adm); assert.strictEqual(m.s, 200);
    const id2 = m.j.id; for (const x of ['aceito', 'recebido']) await call('POST', `/api/admin/bens/${id2}/status`, { status: x }, adm);
    await call('POST', `/api/admin/bens/${id2}/outlet`, { preco: 300 }, adm);
    assert.strictEqual((await call('POST', `/api/admin/bens/${id2}/venda`, { valor: 250 }, adm)).j.comissao_cent, null);
    await call('PUT', '/api/admin/config', { comissao_bens_bp: '0' }, adm);
  });
  await t('mercado pago: Pix automatico, webhook confirma sozinho, valida valor/assinatura e e idempotente', async () => {
    const crypto = require('crypto'), realFetch = global.fetch; process.env.MERCADOPAGO_ACCESS_TOKEN = 'APP_USR-teste';
    let pagto = { id: 777, status: 'pending', transaction_amount: 40, external_reference: null }, chamadas = [];
    global.fetch = async (url, o) => {
      chamadas.push({ url, method: o.method, headers: o.headers, body: o.body && JSON.parse(o.body) });
      if (o.method === 'POST') { pagto.external_reference = JSON.parse(o.body).external_reference; return { ok: true, json: async () => ({ id: 777, status: 'pending', point_of_interaction: { transaction_data: { qr_code: '00020126MPQR', qr_code_base64: 'QUJD', ticket_url: 'https://mp.test/t' } } }) }; }
      return { ok: true, json: async () => pagto };
    };
    try {
      const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Paula Mota', whatsapp: '11999990001', email: 'paula@x.com', valor: 40, consentimento: true });
      assert.strictEqual(r.s, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.pix.provider, 'mercadopago'); assert.strictEqual(r.j.pix.copia_cola, '00020126MPQR'); assert.strictEqual(r.j.pix.qr_base64, 'QUJD');
      const c0 = chamadas[0]; assert(c0.url.endsWith('/v1/payments')); assert.strictEqual(c0.body.transaction_amount, 40); assert.strictEqual(c0.body.payment_method_id, 'pix'); assert.strictEqual(c0.body.external_reference, r.j.codigo);
      assert(c0.body.notification_url.endsWith('/api/webhook/mercadopago')); assert.strictEqual(c0.headers['X-Idempotency-Key'], 'ibmc-' + r.j.codigo); assert.strictEqual(c0.headers.Authorization, 'Bearer APP_USR-teste');
      const st = async () => (await call('POST', '/api/public/doacao/status', { codigo: r.j.codigo, email: 'paula@x.com' })).j.status;
      assert.strictEqual(await st(), 'aguardando');
      const wh = (body, q, h) => call('POST', '/api/webhook/mercadopago' + (q || ''), body, null, { headers: h || {} });
      assert.strictEqual((await wh({ type: 'merchant_order', data: { id: '1' } })).j.ignorado, 'merchant_order');
      // pendente nao confirma
      await wh({ type: 'payment', data: { id: '777' } }); assert.strictEqual(await st(), 'aguardando');
      // valor divergente nao confirma
      pagto.status = 'approved'; pagto.transaction_amount = 10; assert.strictEqual((await wh({ type: 'payment', data: { id: '777' } })).j.ignorado, 'valor_divergente'); assert.strictEqual(await st(), 'aguardando');
      // pagamento que nao criamos e ignorado
      pagto.transaction_amount = 40; const outro = { ...pagto, id: 999 }; const f0 = global.fetch; global.fetch = async () => ({ ok: true, json: async () => outro });
      assert.strictEqual((await wh({ type: 'payment', data: { id: '999' } })).j.ignorado, 'pagamento_desconhecido'); global.fetch = f0;
      // assinatura obrigatoria quando ha segredo
      process.env.MP_WEBHOOK_SECRET = 'segredo-mp-123';
      assert.strictEqual((await wh({ type: 'payment', data: { id: '777' } }, '?data.id=777')).s, 401);
      const ts = '1700000000', rid = 'req-1', v1 = crypto.createHmac('sha256', 'segredo-mp-123').update(`id:777;request-id:${rid};ts:${ts};`).digest('hex');
      assert.strictEqual((await wh({ type: 'payment', data: { id: '777' } }, '?data.id=777', { 'x-signature': `ts=${ts},v1=${'0'.repeat(64)}`, 'x-request-id': rid })).s, 401);
      const ok = await wh({ type: 'payment', data: { id: '777' } }, '?data.id=777', { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': rid });
      assert.strictEqual(ok.s, 200, JSON.stringify(ok.j)); assert.strictEqual(ok.j.doacao, 'confirmada'); assert.strictEqual(await st(), 'confirmada');
      delete process.env.MP_WEBHOOK_SECRET;
      // idempotente: segundo aviso nao duplica nem falha
      const again = await wh({ type: 'payment', data: { id: '777' } }); assert.strictEqual(again.s, 200);
      const d = (await call('GET', `/api/admin/doacoes?q=${r.j.codigo}`, null, adm)).j.doacoes[0]; assert.strictEqual(d.status, 'confirmada'); assert(String(d.referencia).startsWith('mercadopago:777'));
      { const rp = await call('POST', '/api/public/recibo', { codigo: r.j.codigo, email: 'paula@x.com' }); assert.strictEqual(rp.s, 200); assert.strictEqual(rp.j.recibo.doador_documento_tipo, 'CPF'); assert.strictEqual(rp.j.recibo.doador_documento, '529.982.247-25'); }
      // sem token configurado, o webhook recusa e a doacao cai no Pix estatico
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;
      assert.strictEqual((await wh({ type: 'payment', data: { id: '777' } })).s, 503);
      const r2 = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Paula Mota', whatsapp: '11999990001', email: 'paula@x.com', valor: 40, consentimento: true }); assert.notStrictEqual((r2.j.pix || {}).provider, 'mercadopago');
    } finally { global.fetch = realFetch; delete process.env.MERCADOPAGO_ACCESS_TOKEN; delete process.env.MP_WEBHOOK_SECRET; }
  });
  await t('mercado pago: cartao (Checkout Pro) cria preferencia, vincula o pagamento e confirma pelo webhook ou pela reconciliacao', async () => {
    const realFetch = global.fetch; process.env.MERCADOPAGO_ACCESS_TOKEN = 'APP_USR-teste'; let chamadas = [], pay = null;
    global.fetch = async (url, o) => {
      chamadas.push({ url, method: o.method, body: o.body && JSON.parse(o.body) });
      if (url.endsWith('/checkout/preferences')) return { ok: true, json: async () => ({ id: 'PREF-1', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=PREF-1' }) };
      if (url.includes('/v1/payments/search')) return { ok: true, json: async () => ({ results: pay ? [pay] : [] }) };
      return { ok: true, json: async () => pay };
    };
    try {
      const r = await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Caio Lima', whatsapp: '11999990002', email: 'caio@x.com', valor: 60, forma: 'cartao', consentimento: true });
      assert.strictEqual(r.s, 200, JSON.stringify(r.j)); assert.strictEqual(r.j.forma, 'cartao'); assert(r.j.cartao.url.includes('PREF-1')); assert.strictEqual(r.j.pix, null);
      const pref = chamadas[0].body; assert.strictEqual(pref.items[0].unit_price, 60); assert.strictEqual(pref.external_reference, r.j.codigo); assert(pref.back_urls.success.includes('pago=' + r.j.codigo)); assert(pref.notification_url.endsWith('/api/webhook/mercadopago'));
      assert(pref.payment_methods.excluded_payment_types.some(x => x.id === 'ticket'));
      const st = async () => (await call('POST', '/api/public/doacao/status', { codigo: r.j.codigo, email: 'caio@x.com' })).j.status;
      assert.strictEqual(await st(), 'aguardando');
      pay = { id: 555, status: 'approved', transaction_amount: 60, external_reference: r.j.codigo };
      // reconciliacao sem webhook: a consulta de status acha o pagamento aprovado
      await new Promise(rs => setTimeout(rs, 8100));
      assert.strictEqual(await st(), 'confirmada');
      assert.strictEqual((await call('POST', '/api/public/recibo', { codigo: r.j.codigo, email: 'caio@x.com' })).j.recibo.forma, 'cartao');
      // webhook posterior e idempotente
      assert.strictEqual((await call('POST', '/api/webhook/mercadopago', { type: 'payment', data: { id: '555' } })).s, 200);
      // sem Mercado Pago, cartao e recusado com mensagem clara
      delete process.env.MERCADOPAGO_ACCESS_TOKEN;
      assert.strictEqual((await call('POST', '/api/public/doacao', { documento: '529.982.247-25', nome: 'Caio Lima', whatsapp: '11999990002', email: 'caio@x.com', valor: 60, forma: 'cartao', consentimento: true })).s, 400);
    } finally { global.fetch = realFetch; delete process.env.MERCADOPAGO_ACCESS_TOKEN; }
  });
  await t('doacao exige CPF/CNPJ valido e o recibo mostra o documento do doador', async () => {
    const base = { nome: 'Ana Souza', whatsapp: '11999990003', email: 'ana@x.com', valor: 30, consentimento: true };
    const sem = await call('POST', '/api/public/doacao', base); assert.strictEqual(sem.s, 400); assert(/CPF ou CNPJ/.test(sem.j.erro));
    assert.strictEqual((await call('POST', '/api/public/doacao', { ...base, documento: '111.111.111-11' })).s, 400);
    assert.strictEqual((await call('POST', '/api/public/doacao', { ...base, documento: '529.982.247-24' })).s, 400);
    assert.strictEqual((await call('POST', '/api/public/doacao', { ...base, documento: '12.345.678/0001-00' })).s, 400);
    const ok = await call('POST', '/api/public/doacao', { ...base, documento: '11.222.333/0001-81' }); assert.strictEqual(ok.s, 200, JSON.stringify(ok.j));
    const dj = (await call('GET', `/api/admin/doacoes?q=${ok.j.codigo}`, null, adm)).j.doacoes[0]; assert.strictEqual((await call('POST', `/api/admin/doacoes/${dj.id}/confirmar`, { referencia: 'E2E-CNPJ' }, adm)).s, 200);
    const rj = (await call('POST', '/api/public/recibo', { codigo: ok.j.codigo, email: 'ana@x.com' })).j.recibo; assert.strictEqual(rj.doador_documento_tipo, 'CNPJ'); assert.strictEqual(rj.doador_documento, '11.222.333/0001-81');
  });
  console.log(`\n${ok} testes passaram` + (process.exitCode ? ' (com falhas)' : ''));
})();
