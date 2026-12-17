'use strict';
/* Jornada do administrador: tudo na ORDEM em que acontece, com o estado calculado pelo sistema.
   1) Preparar (uma vez)  2) Conectar os canais (uma vez)  3) Rotina do dia, por horário  4) Rotina da semana e do mês.
   O sistema marca sozinho o que consegue verificar; o que só uma pessoa confirma fica como "confirmar".
   Nenhum segredo é lido ou exibido: só se a variável existe. */
const chat = require('./chat');
const mp = require('./mp');
const wa = require('./wa');
const rotina = require('./rotina');

const env = k => String(process.env[k] || '').trim();
const tem = k => !!env(k);
const num = v => Number(v || 0);
const nowIso = () => new Date().toISOString();

async function cfgMap(db) { const o = {}; (await db.q(`SELECT chave, valor FROM @config`)).forEach(r => { o[r.chave] = r.valor; }); return o; }
const n = async (db, sql, p) => num((await db.q(sql, p || []))[0].c);

const MANUAIS = ['modelo_whatsapp', 'webhook_meta', 'webhook_mp', 'teste_pix', 'autorizacao_gratidao', 'assinatura_teste'];

async function montar(db) {
  const c = await cfgMap(db);
  const feito = id => c['jornada_ok_' + id] === '1';
  const adm = await n(db, `SELECT COUNT(*) AS c FROM @users WHERE role = 'admin' AND status = 'ativo'`);
  const S = (id, titulo, ok, detalhe, onde, link, extra) => Object.assign({ id, titulo, status: ok ? 'ok' : 'pendente', detalhe, onde: onde || '', link: link || '' }, extra || {});
  const M = (id, titulo, detalhe, onde, link) => S(id, titulo, feito(id), detalhe, onde, link, { manual: true });

  // FASE 1: preparar
  const f1 = [
    S('pix', 'Chave Pix do Instituto cadastrada', !!c.pix_chave, 'Sem ela o Pix copia e cola não funciona.', 'Ajustes → Recebimento', '#/admin/ajustes'),
    S('equipe', 'Pelo menos 2 administradores ativos', adm >= 2, 'Evita ficar sem acesso se alguém perder a senha.', 'Ajustes → Equipe administradora', '#/admin/ajustes'),
    S('sessao', 'Segredos de segurança definidos (SESSION_SECRET e WEBHOOK_TOKEN)', tem('SESSION_SECRET') && tem('WEBHOOK_TOKEN'), 'Variáveis na Vercel, projeto amigos-bem-me-care.', 'Vercel → Settings → Environment Variables', ''),
    S('setup', 'SETUP_TOKEN removido (instalação concluída)', !tem('SETUP_TOKEN'), 'Depois que o primeiro administrador existe, a variável não serve mais e deve ser apagada.', 'Vercel → Environment Variables → apagar SETUP_TOKEN', ''),
    S('cron', 'Agendador diário ligado (CRON_SECRET)', tem('CRON_SECRET'), 'A rotina automática roda sozinha todos os dias às 08:30 (Brasília).', 'Vercel → Environment Variables', '')
  ];
  // FASE 2: conectar canais
  const f2 = [
    S('mp_token', 'Mercado Pago conectado (MERCADOPAGO_ACCESS_TOKEN)', mp.configurado(), 'Habilita cartão e apoio mensal.', 'Vercel → Environment Variables', ''),
    M('webhook_mp', 'Webhook do Mercado Pago com os eventos de pagamento e de assinatura', 'No painel do Mercado Pago, aponte para https://amigosbemmecare.com.br/api/webhook/mercadopago e marque pagamentos, subscription_preapproval e subscription_authorized_payment.', 'Mercado Pago → Suas integrações → Webhooks', ''),
    S('ia', 'Chave da IA conectada (ANTHROPIC_API_KEY)', tem('ANTHROPIC_API_KEY') && c.jt_ia === 'ok', c.jt_ia === 'ok' ? 'Teste feito com sucesso em ' + (c.jt_ia_em || '') + '.' : (tem('ANTHROPIC_API_KEY') ? 'A chave existe, mas ainda não foi testada (ou o último teste falhou). Toque em "Testar agora".' : 'Sem a chave, o atendimento usa só respostas prontas.'), 'Vercel → Environment Variables; depois "Testar agora" aqui', '', { testar: 'ia', ultimo: c.jt_ia_msg || '' }),
    S('places', 'Busca de empresas no Google (GOOGLE_PLACES_KEY)', env('GOOGLE_PLACES_KEY').length > 20, 'Habilita a coleta de empresas por tipo e cidade. Para usar: aba Empresas → "Buscar empresas no Google".', 'Vercel → Environment Variables (chave); uso em Empresas', '#/admin/agente'),
    S('wa_vars', '(Opcional) WhatsApp Business API conectada (token, número e segredos)', wa.configurado() && !!process.env.WHATSAPP_APP_SECRET && !!process.env.WHATSAPP_VERIFY_TOKEN, 'Variáveis WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, WHATSAPP_APP_SECRET e WHATSAPP_VERIFY_TOKEN.' + (['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'].filter(k => !process.env[k]).length ? ' Faltam: ' + ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'].filter(k => !process.env[k]).join(', ') + '.' : ''), 'Vercel → Environment Variables', '', { testar: 'meta', ultimo: c.jt_meta_msg || '', opcional: true }),
    S('insta_instituto', '@ oficial do Instagram do Instituto cadastrado', !!c.ag_insta_instituto, 'A mensagem de abordagem cita o perfil do Instituto. Sem ele, nenhum rascunho de WhatsApp é criado.', 'Ajustes → Instagram oficial do Instituto', '#/admin/ajustes'),
    Object.assign(M('modelo_whatsapp', '(Opcional, só no modo API) Três modelos de mensagem aprovados pela Meta (convite_empresa_amiga_v3_recente, _anterior e _sem, pt_BR)', 'Sem os modelos aprovados a Meta recusa a primeira mensagem. Os textos exatos estão em Empresas → botão Ajustes do agente → Modelos.', 'Meta → WhatsApp Manager → Modelos de mensagem', ''), { opcional: true }),
    S('social_vars', 'Instagram e Facebook oficiais conectados', tem('SOCIAL_TOKEN') && (tem('IG_USER_ID') || tem('FB_PAGE_ID')), 'Variáveis SOCIAL_TOKEN e IG_USER_ID ou FB_PAGE_ID.', 'Vercel → Environment Variables', ''),
    Object.assign(M('webhook_meta', '(Opcional) Webhooks da Meta apontando para o sistema', 'WhatsApp: /api/webhook/whatsapp  ·  Redes: /api/webhook/social (em https://amigosbemmecare.com.br).', 'Meta for Developers → Webhooks', ''), { opcional: true })
  ];
  // FASE 3: o dia
  const pend = await rotina.pendencias(db);
  const doaAg = await n(db, `SELECT COUNT(*) AS c FROM @doacoes WHERE status = 'aguardando'`);
  const amPend = await n(db, `SELECT COUNT(*) AS c FROM @users WHERE role = 'amigo' AND status = 'pendente'`);
  const bens = await n(db, `SELECT COUNT(*) AS c FROM @bens WHERE status = 'oferecido'`);
  const msgs = await n(db, `SELECT COUNT(*) AS c FROM @mensagens WHERE status = 'nova'`);
  const D = (hora, id, titulo, qtd, detalhe, link, pronto) => ({ hora, id, titulo, qtd, detalhe, link, status: qtd ? 'pendente' : 'ok', pronto: pronto || '' });
  const dia = [
    D('08:30', 'rotina', 'Rotina automática (já feita pelo sistema)', 0, 'Lê sites de empresas, cria tarefas de interação e prepara os rascunhos. O envio de WhatsApp é feito pela equipe no passo abaixo.', '#/admin/agente'),
    D('1º', 'doacoes', 'Conferir doações aguardando confirmação', doaAg, 'Pix manual precisa de conferência; cartão confirma sozinho.', '#/admin/doacoes'),
    D('2º', 'amigos', 'Aprovar cadastros de Amigos', amPend, 'Cadastro novo só entra depois da sua aprovação.', '#/admin/amigos'),
    D('3º', 'respostas_redes', 'Responder comentários e mensagens das redes', pend.redes_para_aprovar, 'Use "Aprovar em lote" no Resumo para as respostas seguras.', '#/admin/redes'),
    D('4º', 'interacoes', 'Interagir nas redes das empresas (antes do WhatsApp)', pend.interacoes_pendentes, 'Uma empresa por vez: curtir e comentar, depois um toque para registrar. O WhatsApp só libera depois desta etapa.', '#/admin/interagir'),
    D('5º', 'msgs_empresas', 'Aprovar mensagens para empresas', pend.mensagens_empresas_para_aprovar, 'Use "Aprovar em lote" no Resumo.', '#/admin/agente'),
    D('6º', 'envios_whatsapp', 'Enviar as mensagens de WhatsApp aprovadas', pend.envios_whatsapp, 'Um toque abre o WhatsApp com a mensagem pronta; depois toque em "Já enviei".', '#/admin/envio'),
    D('7º', 'empresas_humano', 'Atender empresas que pediram uma pessoa', pend.empresas_precisam_de_pessoa, 'Respostas que a IA não pode dar sozinha.', '#/admin/agente'),
    D('8º', 'mensagens', 'Responder mensagens do atendimento do site', msgs, 'Pessoas que pediram para falar com a equipe.', '#/admin/mensagens'),
    D('9º', 'bens', 'Analisar ofertas de bens', bens, 'Aceitar ou recusar o que foi oferecido.', '#/admin/bens'),
    D('10º', 'falhas', 'Rever envios que falharam (7 dias)', pend.falhas_7d, 'Mensagens recusadas pela Meta ou com erro.', '#/admin/redes')
  ];
  // FASE 4: semana e mês
  const comPag = await n(db, `SELECT COUNT(*) AS c FROM @comissoes WHERE status = 'a_pagar'`);
  const f4 = [
    { id: 'comissoes', titulo: 'Pagar comissões aprovadas', qtd: comPag, status: comPag ? 'pendente' : 'ok', detalhe: 'Só depois de o jurídico validar os percentuais.', link: '#/admin/comissoes' },
    M('autorizacao_gratidao', 'Registrar a autorização da campanha Gratidão antes de emitir números', 'Sem autorização registrada, nenhum número da sorte é emitido.', 'Gratidão → campanha', '#/admin/gratidao'),
    M('teste_pix', 'Teste real de Pix de R$ 5 (feito por você) e conferência do recibo', 'Confirma o caminho completo: Pix, confirmação, recibo.', 'Doar → Pix', '#/doar'),
    M('assinatura_teste', 'Teste mínimo de apoio mensal com o seu cartão', 'Confirma o ciclo: assinatura, cobrança e recibo.', 'Doar → Todo mês', '#/doar'),
    { id: 'auditoria', titulo: 'Olhar a auditoria da semana', qtd: 0, status: 'ok', detalhe: 'Tudo que o sistema e a equipe fizeram, com data e hora.', link: '#/admin/auditoria' }
  ];

  const fases = [
    { n: 1, titulo: 'Preparar o Instituto', quando: 'Uma vez, antes de tudo', passos: f1 },
    { n: 2, titulo: 'Conectar pagamentos, IA e canais', quando: 'Uma vez, nesta ordem', passos: f2 },
    { n: 3, titulo: 'Rotina do dia', quando: 'Todo dia, de cima para baixo', passos: dia },
    { n: 4, titulo: 'Semana, mês e testes finais', quando: 'Toda semana e antes de divulgar', passos: f4 }
  ];
  // o primeiro passo pendente das fases 1, 2 e 4 que não seja da rotina do dia
  let proximo = null;
  for (const f of fases.filter(x => x.n !== 3)) { const p = f.passos.find(x => x.status !== 'ok' && !x.opcional); if (p) { proximo = { fase: f.n, id: p.id, titulo: p.titulo, onde: p.onde || '', link: p.link || '' }; break; } }
  const cont = fases.filter(x => x.n !== 3).flatMap(f => f.passos).filter(x => !x.opcional);
  const prontos = cont.filter(x => x.status === 'ok').length;
  const u = await rotina.ultima(db);
  return { fases, proximo, prontidao: { feitos: prontos, total: cont.length, percentual: Math.round(100 * prontos / cont.length) }, rotina: { ultima: u.quando }, hoje_pendente: dia.filter(x => x.status === 'pendente').reduce((a, x) => a + x.qtd, 0) };
}

async function testarIa() {
  try { const t = await chat.chamar({ system: 'Responda apenas com a palavra ok.', messages: [{ role: 'user', content: 'Teste.' }], max_tokens: 8 }); return t ? { ok: true } : { ok: false, msg: 'A IA respondeu vazio.' }; }
  catch (e) { return { ok: false, msg: e.code === 'CHAT_OFF' ? 'A chave ANTHROPIC_API_KEY não está definida.' : 'A Anthropic recusou ou não respondeu (chave inválida, sem saldo ou instável). Veja o saldo em console.anthropic.com.' }; }
}
async function graphGet(path, token) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 12000);
  try { const r = await fetch('https://graph.facebook.com/v21.0/' + path, { signal: ac.signal, headers: { authorization: 'Bearer ' + token } }); const j = await r.json().catch(() => ({})); return { ok: r.ok, msg: r.ok ? '' : ((j.error && j.error.message) || ('HTTP ' + r.status)).slice(0, 160) }; }
  catch (e) { return { ok: false, msg: 'Sem resposta da Meta.' }; } finally { clearTimeout(t); }
}
async function testarMeta() {
  const out = [];
  if (tem('WHATSAPP_TOKEN') && tem('WHATSAPP_PHONE_ID')) { const r = await graphGet(encodeURIComponent(env('WHATSAPP_PHONE_ID')) + '?fields=id', env('WHATSAPP_TOKEN')); out.push('WhatsApp: ' + (r.ok ? 'conectado' : 'falhou (' + r.msg + ')')); } else out.push('WhatsApp: faltam variáveis');
  if (tem('SOCIAL_TOKEN')) { const r = await graphGet('me?fields=id', env('SOCIAL_TOKEN')); out.push('Redes: ' + (r.ok ? 'conectado' : 'falhou (' + r.msg + ')')); } else out.push('Redes: faltam variáveis');
  return { ok: out.every(x => /conectado/.test(x)), msg: out.join(' · ') };
}
async function grava(db, k, v) { await db.q(`DELETE FROM @config WHERE chave = $1`, [k]); await db.q(`INSERT INTO @config (chave, valor) VALUES ($1,$2)`, [k, String(v)]); }

function register(c) {
  const { route, bad, audit, adminOnly } = c;
  route('GET', '/api/admin/jornada', adminOnly, async ({ db }) => montar(db));
  route('POST', '/api/admin/jornada/marcar', adminOnly, async ({ db, user, body }) => {
    const id = String(body.id || ''); if (!MANUAIS.includes(id)) throw bad('Passo desconhecido.');
    await grava(db, 'jornada_ok_' + id, body.feito === false ? '0' : '1'); await audit(db, user, 'jornada.marcar', id, { feito: body.feito !== false }); return { ok: true };
  });
  route('POST', '/api/admin/jornada/testar', adminOnly, async ({ db, user, body }) => {
    const alvo = String(body.alvo || ''); if (!['ia', 'meta'].includes(alvo)) throw bad('Teste desconhecido.');
    const r = alvo === 'ia' ? await testarIa() : await testarMeta();
    await grava(db, 'jt_' + alvo, r.ok ? 'ok' : 'falhou'); await grava(db, 'jt_' + alvo + '_msg', r.msg || ''); await grava(db, 'jt_' + alvo + '_em', nowIso().slice(0, 16).replace('T', ' '));
    await audit(db, user, 'jornada.testar', alvo, { ok: r.ok }); return r;
  });
}
module.exports = { register, montar, MANUAIS };
