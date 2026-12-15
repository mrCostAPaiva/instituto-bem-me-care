'use strict';
/* Agente de Empresas Amigas: cadastro, consentimento por canal, lista de saida, resumo, afinidade,
   fila de aprovacao, WhatsApp Business oficial e atendimento com perguntas frequentes. */
const crypto = require('crypto');
const ag = require('./agente');
const wa = require('./wa');
const mp = require('./mp');
const { getDb, isUnique } = require('./db');
const { migrate } = require('./schema');

const STATUS = ['nova', 'em_analise', 'aprovada', 'contatada', 'interessada', 'apoiadora', 'recusada', 'suprimida'];
const TXT_EMAIL = 'Autorizo o Instituto Bem Me Care a entrar em contato com a minha empresa por e-mail e telefone sobre as ações sociais e a rede de Empresas Amigas.';
const TXT_WA = 'Autorizo o Instituto Bem Me Care a me enviar mensagens pelo WhatsApp sobre as ações sociais e a rede de Empresas Amigas. Posso responder SAIR a qualquer momento.';
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rcode = n => { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALFA[b[i] % ALFA.length]; return s; };
const num = v => Number(v || 0);
const hostDe = s => { try { return new URL(s).hostname.replace(/^www\./, ''); } catch (e) { return null; } };
const parseResumo = e => { try { return e.resumo ? JSON.parse(e.resumo) : null; } catch (x) { return null; } };
const comObs = e => Object.assign({}, e, { resumo_obs: (parseResumo(e) || {}).observacao || '' });

async function suprimido(db, canal, chave) {
  if (!chave) return false;
  return !!(await db.q(`SELECT id FROM @supressao WHERE canal = $1 AND chave = $2`, [canal, chave]))[0];
}
async function suprimir(db, canal, chave, motivo) {
  if (!chave) return;
  try { await db.q(`INSERT INTO @supressao (id, canal, chave, motivo, created_at) VALUES ($1,$2,$3,$4,$5)`, [uid(), canal, chave, motivo || null, nowIso()]); }
  catch (e) { if (!isUnique(e)) throw e; }
}
// regra unica antes de QUALQUER envio: consentimento do canal, contato, lista de saida, cadastro ativo
async function podeContatar(db, e, canal) {
  if (e.anonimizada) return { ok: false, motivo: 'Cadastro anonimizado.' };
  if (canal === 'whatsapp') {
    if (!e.cons_whatsapp_at || !e.cons_whatsapp_numero) return { ok: false, motivo: 'A empresa ainda não autorizou contato por WhatsApp.' };
    if (await suprimido(db, 'whatsapp', e.cons_whatsapp_numero)) return { ok: false, motivo: 'Este número está na lista de saída (SAIR).' };
    return { ok: true };
  }
  if (!e.cons_email_at || !e.email) return { ok: false, motivo: 'A empresa ainda não autorizou contato por e-mail.' };
  if (await suprimido(db, 'email', String(e.email).toLowerCase())) return { ok: false, motivo: 'Este e-mail está na lista de saída.' };
  return { ok: true };
}

async function janelaAberta(db, empresaId) {
  const r = (await db.q(`SELECT created_at FROM @empresa_msgs WHERE empresa_id = $1 AND direcao = 'entrada' ORDER BY created_at DESC LIMIT 1`, [empresaId]))[0];
  return !!r && Date.now() - new Date(r.created_at).getTime() < 23.5 * 3600e3;
}

function register(c) {
  const { route, HttpError, bad, str, emailOk, digits, limited, audit, campanhaVigente, adminOnly, amigoOnly } = c;
  const base = () => mp.baseUrl();
  const evento = (db, user, acao, id, det) => audit(db, user, 'empresa.' + acao, id, det);
  const get = async (db, id) => { const e = (await db.q(`SELECT * FROM @empresas WHERE id = $1`, [id]))[0]; if (!e) throw new HttpError(404, 'Empresa não encontrada.'); return e; };
  const toca = (db, id, sets, vals) => db.q(`UPDATE @empresas SET ${sets}, updated_at = $${vals.length + 1} WHERE id = $${vals.length + 2}`, [...vals, nowIso(), id]);

  async function novoCodigo(db, fn) { for (let i = 0; i < 5; i++) { try { return await fn(rcode(8)); } catch (e) { if (!isUnique(e) || i === 4) throw e; } } }
  async function criar(db, d) {
    const id = uid(), t = nowIso();
    const codigo = await novoCodigo(db, async cod => { await db.q(`INSERT INTO @empresas (id, codigo, nome, site, cidade, categoria, contato_nome, contato_cargo, email, telefone, origem, amigo_id, place_id, nota, status, cons_email_at, cons_email_texto, cons_whatsapp_at, cons_whatsapp_texto, cons_whatsapp_numero, precisa_humano, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'nova',$15,$16,$17,$18,$19,$20,$21,$21)`,
      [id, cod, d.nome, d.site || null, d.cidade || null, d.categoria || null, d.contato_nome || null, d.contato_cargo || null, d.email || null, d.telefone || null, d.origem, d.amigo_id || null, d.place_id || null, d.nota || null,
        d.cons_email ? t : null, d.cons_email ? TXT_EMAIL : null, d.cons_wa ? t : null, d.cons_wa ? TXT_WA : null, d.cons_wa ? d.telefone : null, d.precisa_humano ? 1 : 0, t]); return cod; });
    return { id, codigo };
  }
  function validaCampos(body, { exigeContato }) {
    const nome = str(body.nome, 140), cn = str(body.contato_nome, 120), email = str(body.email, 160).toLowerCase();
    const tel = body.telefone ? wa.normTel(body.telefone) : null;
    if (nome.length < 2) throw bad('Informe o nome da empresa.');
    if (exigeContato) {
      if (cn.length < 3) throw bad('Informe o nome do responsável pelo contato.');
      if (!emailOk(email)) throw bad('Informe um e-mail válido.');
    } else if (email && !emailOk(email)) throw bad('E-mail inválido.');
    if (body.telefone && !tel) throw bad('Informe um telefone com DDD.');
    let site = null; if (body.site) { site = ag.normSite(body.site); if (!site) throw bad('O endereço do site não é válido.'); }
    return { nome, contato_nome: cn || null, contato_cargo: str(body.contato_cargo, 80) || null, email: email || null, telefone: tel, site, cidade: str(body.cidade, 80) || null, categoria: str(body.categoria, 80) || null };
  }

  /* ---------- publico: "Quero ser Empresa Amiga" ---------- */
  route('GET', '/api/public/empresa-amiga/textos', null, async () => ({ email: TXT_EMAIL, whatsapp: TXT_WA }));
  route('GET', '/api/public/empresa-amiga/:codigo', null, async ({ db, params, ip }) => {
    if (await limited(db, 'empc:' + ip, 30, 3600)) throw new HttpError(429, 'Muitas tentativas.');
    const e = (await db.q(`SELECT nome, contato_nome, cidade, categoria, site FROM @empresas WHERE codigo = $1 AND anonimizada = 0 AND origem = 'indicacao'`, [str(params.codigo, 12).toUpperCase()]))[0];
    if (!e) throw new HttpError(404, 'Convite não encontrado.');
    return { empresa: e };
  });
  route('POST', '/api/public/empresa-amiga', null, async ({ db, body, ip }) => {
    if (await limited(db, 'empa:' + ip, 6, 3600)) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.');
    const v = validaCampos(body, { exigeContato: true });
    if (body.consentimento !== true) throw bad('Para continuar, autorize o contato do Instituto por e-mail e telefone.');
    const quer_wa = body.consentimento_whatsapp === true;
    if (quer_wa && !v.telefone) throw bad('Para receber mensagens pelo WhatsApp, informe o telefone com DDD.');
    const t = nowIso();
    let alvo = null;
    if (body.codigo) alvo = (await db.q(`SELECT * FROM @empresas WHERE codigo = $1 AND anonimizada = 0 AND origem = 'indicacao'`, [str(body.codigo, 12).toUpperCase()]))[0] || null;
    if (!alvo) alvo = (await db.q(`SELECT * FROM @empresas WHERE email = $1 AND anonimizada = 0 ORDER BY created_at LIMIT 1`, [v.email]))[0] || null;
    if (alvo) {
      const sets = ['nome = $1', 'contato_nome = $2', 'contato_cargo = $3', 'email = $4', 'telefone = $5', 'site = $6', 'cidade = $7', 'categoria = $8', 'cons_email_at = $9', 'cons_email_texto = $10'];
      const vals = [v.nome, v.contato_nome, v.contato_cargo, v.email, v.telefone, v.site || alvo.site, v.cidade, v.categoria, t, TXT_EMAIL];
      if (quer_wa) { sets.push(`cons_whatsapp_at = $${vals.length + 1}`, `cons_whatsapp_texto = $${vals.length + 2}`, `cons_whatsapp_numero = $${vals.length + 3}`); vals.push(t, TXT_WA, v.telefone); }
      await db.q(`UPDATE @empresas SET ${sets.join(', ')}, updated_at = $${vals.length + 1} WHERE id = $${vals.length + 2}`, [...vals, t, alvo.id]);
      await evento(db, null, 'cadastro_atualizado', alvo.id, { origem: 'formulario', whatsapp: quer_wa });
    } else {
      const r = await criar(db, Object.assign({ origem: 'formulario', cons_email: true, cons_wa: quer_wa, nota: str(body.mensagem, 600) || null }, v));
      await evento(db, null, 'cadastro', r.id, { origem: 'formulario', whatsapp: quer_wa });
    }
    return { ok: true };
  });

  /* ---------- Amigo Mobilizador: indica uma empresa e compartilha o convite ---------- */
  route('GET', '/api/amigo/empresas', amigoOnly, async ({ db, user }) => ({
    empresas: await db.q(`SELECT codigo, nome, cidade, status, cons_email_at, cons_whatsapp_at, created_at FROM @empresas WHERE amigo_id = $1 AND anonimizada = 0 ORDER BY created_at DESC LIMIT 200`, [user.id]),
    base: base()
  }));
  route('POST', '/api/amigo/empresas', amigoOnly, async ({ db, user, body }) => {
    if (user.status !== 'ativo') throw new HttpError(403, 'Seu cadastro de Amigo ainda não foi aprovado.');
    if (await limited(db, 'empi:' + user.id, 20, 86400)) throw new HttpError(429, 'Limite de indicações do dia atingido.');
    const v = validaCampos({ nome: body.nome, contato_nome: body.contato_nome, site: body.site, cidade: body.cidade, categoria: body.categoria }, { exigeContato: false });
    const r = await criar(db, Object.assign({ origem: 'indicacao', amigo_id: user.id, nota: str(body.nota, 400) || null }, v));
    await evento(db, user, 'indicacao', r.id, { amigo: user.id });
    return { codigo: r.codigo, convite: `${base()}/#/empresa-amiga?c=${r.codigo}` };
  });

  /* ---------- painel do Instituto ---------- */
  route('GET', '/api/admin/agente', adminOnly, async ({ db }) => {
    const cont = {}; (await db.q(`SELECT status, COUNT(*) AS c FROM @empresas WHERE anonimizada = 0 GROUP BY status`)).forEach(r => { cont[r.status] = num(r.c); });
    const q = async sql => num((await db.q(sql))[0].c);
    return {
      ia: String(process.env.ANTHROPIC_API_KEY || '').trim().length > 10,
      whatsapp: { configurado: wa.configurado(), template: wa.templateNome(), webhook: base() + '/api/webhook/whatsapp', verify_token: !!String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim(), app_secret: !!String(process.env.WHATSAPP_APP_SECRET || '').trim() },
      template_modelo: ag.textoWhatsApp({ contato_nome: '{{1}}', nome: '{{3}}' }).replace(ag.OBS_NEUTRA, '{{2}}'),
      contagem: cont, precisa_humano: await q(`SELECT COUNT(*) AS c FROM @empresas WHERE precisa_humano = 1 AND anonimizada = 0`),
      rascunhos: await q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE status = 'rascunho'`), suprimidos: await q(`SELECT COUNT(*) AS c FROM @supressao`)
    };
  });
  route('GET', '/api/admin/empresas', adminOnly, async ({ db, query }) => {
    const w = ['anonimizada = 0'], p = [];
    if (STATUS.includes(query.status)) { p.push(query.status); w.push(`status = $${p.length}`); }
    if (query.humano === '1') w.push('precisa_humano = 1');
    if (query.q) { p.push('%' + str(query.q, 60).toLowerCase() + '%'); w.push(`(LOWER(nome) LIKE $${p.length} OR LOWER(COALESCE(email,'')) LIKE $${p.length} OR LOWER(COALESCE(contato_nome,'')) LIKE $${p.length})`); }
    return { empresas: await db.q(`SELECT id, codigo, nome, cidade, categoria, contato_nome, origem, status, afinidade, precisa_humano, cons_email_at, cons_whatsapp_at, created_at FROM @empresas WHERE ${w.join(' AND ')} ORDER BY precisa_humano DESC, COALESCE(afinidade,-1) DESC, created_at DESC LIMIT 200`, p) };
  });
  route('POST', '/api/admin/empresas', adminOnly, async ({ db, user, body }) => {
    const v = validaCampos(body, { exigeContato: false });
    const r = await criar(db, Object.assign({ origem: 'manual', place_id: str(body.place_id, 200) || null, nota: str(body.nota, 600) || null }, v));
    await evento(db, user, 'cadastro_manual', r.id, {});
    return r;
  });
  route('GET', '/api/admin/empresas/:id', adminOnly, async ({ db, params }) => {
    const e = await get(db, params.id);
    const msgs = await db.q(`SELECT id, canal, direcao, texto, assunto, status, autor, aprovado_por, erro, created_at, enviada_em FROM @empresa_msgs WHERE empresa_id = $1 ORDER BY created_at ASC LIMIT 200`, [e.id]);
    const hist = await db.q(`SELECT a.quando, a.acao, a.detalhe, u.nome AS quem FROM @auditoria a LEFT JOIN @users u ON u.id = a.user_id WHERE a.alvo = $1 ORDER BY a.quando DESC LIMIT 60`, [e.id]);
    const amigo = e.amigo_id ? (await db.q(`SELECT nome FROM @users WHERE id = $1`, [e.amigo_id]))[0] : null;
    return { empresa: Object.assign({}, e, { resumo: parseResumo(e), afinidade_detalhe: e.afinidade_detalhe ? JSON.parse(e.afinidade_detalhe) : null, amigo: amigo ? amigo.nome : null }), msgs, historico: hist, janela_whatsapp: await janelaAberta(db, e.id),
      pode: { whatsapp: await podeContatar(db, e, 'whatsapp'), email: await podeContatar(db, e, 'email') }, convite: e.origem === 'indicacao' ? `${base()}/#/empresa-amiga?c=${e.codigo}` : null,
      maps: e.place_id ? 'https://www.google.com/maps/place/?q=place_id:' + encodeURIComponent(e.place_id) : null };
  });
  route('PATCH', '/api/admin/empresas/:id', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id);
    const v = validaCampos(Object.assign({}, e, body, { telefone: body.telefone !== undefined ? body.telefone : e.telefone, site: body.site !== undefined ? body.site : e.site }), { exigeContato: false });
    const sets = [], vals = [], put = (k, x) => { vals.push(x); sets.push(`${k} = $${vals.length}`); };
    ['nome', 'contato_nome', 'contato_cargo', 'email', 'telefone', 'site', 'cidade', 'categoria'].forEach(k => put(k, v[k]));
    if (body.nota !== undefined) put('nota', str(body.nota, 600) || null);
    if (body.place_id !== undefined) put('place_id', str(body.place_id, 200) || null);
    if (body.status) { if (!STATUS.includes(body.status)) throw bad('Status inválido.'); put('status', body.status); }
    if (body.precisa_humano !== undefined) put('precisa_humano', body.precisa_humano ? 1 : 0);
    if (body.observacao !== undefined) { const r = parseResumo(e) || { atividade: '', fonte: '', modo: 'manual' }; r.observacao = str(body.observacao, 220); put('resumo', JSON.stringify(r)); }
    await toca(db, e.id, sets.join(', '), vals);
    await evento(db, user, 'editar', e.id, { campos: Object.keys(body) });
    return { ok: true };
  });
  // a equipe registra uma autorizacao obtida por outro meio (evento, reuniao, formulario externo), com a evidencia
  route('POST', '/api/admin/empresas/:id/consentimento', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id);
    const canal = body.canal === 'whatsapp' ? 'whatsapp' : body.canal === 'email' ? 'email' : null; if (!canal) throw bad('Informe o canal.');
    const ev = str(body.evidencia, 400); if (ev.length < 8) throw bad('Descreva como e quando a empresa autorizou (origem do consentimento).');
    if (canal === 'whatsapp') {
      const tel = wa.normTel(body.telefone || e.telefone); if (!tel) throw bad('Informe o telefone com DDD que autorizou.');
      await toca(db, e.id, 'telefone = $1, cons_whatsapp_at = $2, cons_whatsapp_texto = $3, cons_whatsapp_numero = $4', [tel, nowIso(), 'Registrado pela equipe: ' + ev, tel]);
    } else {
      if (!e.email) throw bad('Cadastre o e-mail da empresa antes.');
      await toca(db, e.id, 'cons_email_at = $1, cons_email_texto = $2', [nowIso(), 'Registrado pela equipe: ' + ev]);
    }
    await evento(db, user, 'consentimento', e.id, { canal, evidencia: ev });
    return { ok: true };
  });
  route('POST', '/api/admin/empresas/:id/suprimir', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id), motivo = str(body.motivo, 200) || 'pedido da equipe';
    if (e.cons_whatsapp_numero) await suprimir(db, 'whatsapp', e.cons_whatsapp_numero, motivo);
    if (e.telefone) await suprimir(db, 'whatsapp', e.telefone, motivo);
    if (e.email) await suprimir(db, 'email', String(e.email).toLowerCase(), motivo);
    await toca(db, e.id, `status = 'suprimida', precisa_humano = 0`, []);
    await evento(db, user, 'suprimir', e.id, { motivo });
    return { ok: true };
  });
  route('POST', '/api/admin/empresas/:id/anonimizar', adminOnly, async ({ db, user, params }) => {
    const e = await get(db, params.id);
    // a lista de saida continua valendo; os demais dados sao apagados
    if (e.cons_whatsapp_numero) await suprimir(db, 'whatsapp', e.cons_whatsapp_numero, 'cadastro anonimizado');
    if (e.email) await suprimir(db, 'email', String(e.email).toLowerCase(), 'cadastro anonimizado');
    await db.q(`DELETE FROM @empresa_msgs WHERE empresa_id = $1`, [e.id]);
    await db.q(`UPDATE @empresas SET nome = 'Empresa removida', site = NULL, cidade = NULL, categoria = NULL, contato_nome = NULL, contato_cargo = NULL, email = NULL, telefone = NULL, place_id = NULL, nota = NULL, resumo = NULL, resumo_fonte = NULL,
      afinidade = NULL, afinidade_detalhe = NULL, cons_email_at = NULL, cons_whatsapp_at = NULL, cons_whatsapp_numero = NULL, status = 'suprimida', precisa_humano = 0, anonimizada = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]);
    await evento(db, user, 'anonimizar', e.id, {});
    return { ok: true };
  });

  /* ---------- pesquisa permitida, resumo factual e afinidade ---------- */
  route('POST', '/api/admin/empresas/:id/enriquecer', adminOnly, async ({ db, user, params }) => {
    const e = await get(db, params.id);
    if (!e.site) throw bad('Cadastre o site oficial da empresa para o agente ler.');
    if (await limited(db, 'enr:' + e.id, 6, 3600)) throw new HttpError(429, 'Aguarde um pouco antes de reanalisar esta empresa.');
    let leitura; try { leitura = await ag.lerSite(e.site); } catch (err) { throw new HttpError(422, err.message || 'Não foi possível ler o site.'); }
    const res = await ag.resumir(e, leitura);
    const sc = ag.pontuar(e, leitura);
    await toca(db, e.id, 'resumo = $1, resumo_fonte = $2, resumo_em = $3, resumo_modo = $4, afinidade = $5, afinidade_detalhe = $6', [JSON.stringify({ atividade: res.atividade, observacao: res.observacao, redes: leitura.redes }), res.fonte, nowIso(), res.modo, sc.total, JSON.stringify(sc.itens)]);
    await evento(db, user, 'enriquecer', e.id, { fonte: res.fonte, modo: res.modo, afinidade: sc.total });
    return { ok: true, modo: res.modo, afinidade: sc.total };
  });

  /* ---------- fila de aprovacao e envio ---------- */
  route('POST', '/api/admin/empresas/:id/rascunho', adminOnly, async ({ db, user, params, body }) => {
    const e = comObs(await get(db, params.id)), canal = body.canal === 'email' ? 'email' : 'whatsapp';
    const p = await podeContatar(db, e, canal); if (!p.ok) throw new HttpError(409, p.motivo);
    await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE empresa_id = $1 AND canal = $2 AND status IN ('rascunho','aprovada') AND direcao = 'saida'`, [e.id, canal]);
    const id = uid(); let texto, assunto = null;
    if (canal === 'whatsapp') texto = ag.textoWhatsApp(e); else { const m = ag.textoEmail(e, base()); texto = m.texto; assunto = m.assunto; }
    await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, assunto, status, autor, created_at) VALUES ($1,$2,$3,'saida',$4,$5,'rascunho','agente',$6)`, [id, e.id, canal, texto, assunto, nowIso()]);
    if (e.status === 'nova') await toca(db, e.id, `status = 'em_analise'`, []);
    await evento(db, user, 'rascunho', e.id, { canal });
    return { id };
  });
  const getMsg = async (db, id) => { const m = (await db.q(`SELECT * FROM @empresa_msgs WHERE id = $1`, [id]))[0]; if (!m) throw new HttpError(404, 'Mensagem não encontrada.'); return m; };
  route('PATCH', '/api/admin/empresa-msgs/:id', adminOnly, async ({ db, user, params, body }) => {
    const m = await getMsg(db, params.id);
    if (m.canal !== 'email' || m.status !== 'rascunho') throw new HttpError(409, 'Só rascunhos de e-mail podem ser editados. O WhatsApp usa o modelo aprovado pela Meta.');
    const texto = str(body.texto, 4000); if (texto.length < 20) throw bad('Texto muito curto.');
    await db.q(`UPDATE @empresa_msgs SET texto = $1, assunto = $2 WHERE id = $3`, [texto, str(body.assunto, 200) || m.assunto, m.id]);
    await evento(db, user, 'editar_msg', m.empresa_id, { msg: m.id });
    return { ok: true };
  });
  route('POST', '/api/admin/empresa-msgs/:id/descartar', adminOnly, async ({ db, user, params }) => {
    const m = await getMsg(db, params.id);
    await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE id = $1 AND status IN ('rascunho','aprovada')`, [m.id]);
    await evento(db, user, 'descartar', m.empresa_id, { msg: m.id });
    return { ok: true };
  });
  async function enviarWhatsApp(db, e0, m, user) {
    const e = comObs(e0);
    const p = await podeContatar(db, e, 'whatsapp'); if (!p.ok) throw new HttpError(409, p.motivo);
    if (!wa.configurado()) throw new HttpError(503, 'WhatsApp Business ainda não está configurado (faltam credenciais da Meta). A mensagem ficou aprovada.');
    if (await limited(db, 'wa1:' + e.id, 2, 86400)) throw new HttpError(429, 'Limite de mensagens iniciais para esta empresa atingido hoje.');
    let r;
    try { r = await wa.enviarTemplate(e.cons_whatsapp_numero, ag.parametrosWhatsApp(e)); }
    catch (err) { await db.q(`UPDATE @empresa_msgs SET status = 'falhou', erro = $1 WHERE id = $2`, [String(err.message).slice(0, 300), m.id]); await evento(db, user, 'wa_falha', e.id, { msg: m.id, erro: err.message }); throw new HttpError(502, 'A WhatsApp Business Platform recusou o envio: ' + err.message); }
    await db.q(`UPDATE @empresa_msgs SET status = 'enviada', wa_id = $1, enviada_em = $2 WHERE id = $3`, [r.id || null, nowIso(), m.id]);
    if (['nova', 'em_analise', 'aprovada'].includes(e.status)) await toca(db, e.id, `status = 'contatada'`, []);
    await evento(db, user, 'wa_enviada', e.id, { msg: m.id });
  }
  route('POST', '/api/admin/empresa-msgs/:id/aprovar', adminOnly, async ({ db, user, params, body }) => {
    const m = await getMsg(db, params.id), e = await get(db, m.empresa_id);
    if (m.direcao !== 'saida' || !['rascunho', 'aprovada'].includes(m.status)) throw new HttpError(409, 'Esta mensagem não está na fila.');
    await db.q(`UPDATE @empresa_msgs SET status = 'aprovada', aprovado_por = $1 WHERE id = $2`, [user.id, m.id]);
    await evento(db, user, 'aprovar', e.id, { msg: m.id, canal: m.canal });
    if (m.canal === 'whatsapp' && body.enviar !== false) { await enviarWhatsApp(db, e, m, user); return { ok: true, enviada: true }; }
    return { ok: true, enviada: false };
  });
  route('POST', '/api/admin/empresa-msgs/:id/marcar-enviada', adminOnly, async ({ db, user, params }) => {
    const m = await getMsg(db, params.id), e = await get(db, m.empresa_id);
    if (m.canal !== 'email' || m.status !== 'aprovada') throw new HttpError(409, 'Aprove o e-mail antes de marcá-lo como enviado.');
    const p = await podeContatar(db, e, 'email'); if (!p.ok) throw new HttpError(409, p.motivo);
    await db.q(`UPDATE @empresa_msgs SET status = 'enviada', enviada_em = $1 WHERE id = $2`, [nowIso(), m.id]);
    if (['nova', 'em_analise', 'aprovada'].includes(e.status)) await toca(db, e.id, `status = 'contatada'`, []);
    await evento(db, user, 'email_enviado', e.id, { msg: m.id });
    return { ok: true };
  });
  // resposta humana dentro da janela de 24h aberta pela empresa
  route('POST', '/api/admin/empresas/:id/whatsapp-texto', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id), texto = str(body.texto, 1200);
    if (texto.length < 2) throw bad('Escreva a mensagem.');
    const tel = e.cons_whatsapp_numero || e.telefone; if (!tel) throw bad('A empresa não tem telefone.');
    if (await suprimido(db, 'whatsapp', tel)) throw new HttpError(409, 'Este número está na lista de saída.');
    if (!(await janelaAberta(db, e.id))) throw new HttpError(409, 'A janela de 24 horas está fechada. Só é possível enviar o modelo aprovado, e só com autorização da empresa.');
    if (!wa.configurado()) throw new HttpError(503, 'WhatsApp Business ainda não está configurado.');
    let r; try { r = await wa.enviarTexto(tel, texto); } catch (err) { throw new HttpError(502, 'A WhatsApp Business Platform recusou o envio: ' + err.message); }
    await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, aprovado_por, wa_id, created_at, enviada_em) VALUES ($1,$2,'whatsapp','saida',$3,'enviada','humano',$4,$5,$6,$6)`, [uid(), e.id, texto, user.id, r.id || null, nowIso()]);
    await toca(db, e.id, 'precisa_humano = 0', []);
    await evento(db, user, 'wa_resposta', e.id, {});
    return { ok: true };
  });
}

/* ---------- WhatsApp: webhook (verificacao e eventos) ---------- */
function verificarDesafio(q) {
  const tk = String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  if (tk && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && q['hub.verify_token'].length === tk.length && crypto.timingSafeEqual(Buffer.from(q['hub.verify_token']), Buffer.from(tk))) return String(q['hub.challenge'] || '');
  return null;
}
async function porTelefone(db, tel) {
  return (await db.q(`SELECT * FROM @empresas WHERE anonimizada = 0 AND (cons_whatsapp_numero = $1 OR telefone = $1) ORDER BY created_at LIMIT 1`, [tel]))[0] || null;
}
async function processarEntrada(db, payload, deps = {}) {
  const evt = wa.parseEntrada(payload), out = { mensagens: 0, status: 0 };
  const audit = (acao, alvo, det) => db.q(`INSERT INTO @auditoria (id, quando, user_id, acao, alvo, detalhe) VALUES ($1,$2,NULL,$3,$4,$5)`, [uid(), nowIso(), 'empresa.' + acao, alvo, det ? JSON.stringify(det).slice(0, 1500) : null]).catch(() => {});
  for (const s of evt.status) {
    const mapa = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' }[s.status];
    if (!mapa || !s.id) continue;
    const ordem = { enviada: 1, entregue: 2, lida: 3 }, atual = (await db.q(`SELECT id, status FROM @empresa_msgs WHERE wa_id = $1`, [s.id]))[0];
    if (!atual) continue;
    if (mapa !== 'falhou' && (ordem[atual.status] || 0) >= ordem[mapa]) continue; // status nunca regride
    await db.q(`UPDATE @empresa_msgs SET status = $1, erro = $2 WHERE id = $3`, [mapa, s.erro, atual.id]); out.status++;
  }
  const campanha = await db.q(`SELECT * FROM @campanhas WHERE status IN ('rascunho','autorizada') ORDER BY created_at DESC LIMIT 1`).then(r => r[0] || null).catch(() => null);
  for (const m of evt.mensagens) {
    const tel = wa.normTel(m.de); if (!tel || !m.id) continue;
    if ((await db.q(`SELECT id FROM @empresa_msgs WHERE wa_id = $1`, [m.id]))[0]) continue; // idempotente
    let e = await porTelefone(db, tel);
    if (!e) {
      const id = uid(), t = nowIso();
      for (let i = 0; i < 5; i++) { try { await db.q(`INSERT INTO @empresas (id, codigo, nome, telefone, contato_nome, origem, status, precisa_humano, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,'whatsapp_entrada','nova',0,$6,$6)`, [id, rcode(8), (m.nome ? String(m.nome).slice(0, 100) : 'Empresa via WhatsApp ' + tel.slice(-4)), tel, m.nome ? String(m.nome).slice(0, 100) : null, t]); break; } catch (err) { if (!isUnique(err) || i === 4) throw err; } }
      e = (await db.q(`SELECT * FROM @empresas WHERE id = $1`, [id]))[0]; await audit('cadastro', id, { origem: 'whatsapp_entrada' });
    }
    await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, wa_id, created_at) VALUES ($1,$2,'whatsapp','entrada',$3,'recebida','empresa',$4,$5)`, [uid(), e.id, (m.texto || '[' + (m.tipo || 'mensagem') + ' sem texto]').slice(0, 1500), m.id, nowIso()]);
    out.mensagens++;
    const responder = async (texto, autor) => {
      if (!wa.configurado()) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); return false; }
      try { const r = await wa.enviarTexto(tel, texto); await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, wa_id, created_at, enviada_em) VALUES ($1,$2,'whatsapp','saida',$3,'enviada',$4,$5,$6,$6)`, [uid(), e.id, texto, autor, r.id || null, nowIso()]); return true; }
      catch (err) { await audit('wa_falha', e.id, { erro: err.message }); await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); return false; }
    };
    if (ag.ehSair(m.texto)) {
      await suprimir(db, 'whatsapp', tel, 'respondeu SAIR'); if (e.cons_whatsapp_numero) await suprimir(db, 'whatsapp', e.cons_whatsapp_numero, 'respondeu SAIR');
      await db.q(`UPDATE @empresas SET cons_whatsapp_at = NULL, precisa_humano = 0, status = CASE WHEN cons_email_at IS NULL THEN 'suprimida' ELSE status END, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]);
      await audit('sair', e.id, { canal: 'whatsapp' });
      await responder('Tudo certo. Você não receberá mais mensagens do Instituto Bem Me Care por aqui. Obrigado pela atenção!', 'sistema');
      continue;
    }
    if (await suprimido(db, 'whatsapp', tel)) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); continue; }
    if (!m.texto) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); await audit('midia_recebida', e.id, { tipo: m.tipo }); continue; }
    const recentes = await db.q(`SELECT direcao, texto FROM @empresa_msgs WHERE empresa_id = $1 AND canal = 'whatsapp' AND status <> 'cancelada' ORDER BY created_at DESC LIMIT 8`, [e.id]);
    const hist = []; recentes.reverse().forEach(x => { const role = x.direcao === 'entrada' ? 'user' : 'assistant', tx = String(x.texto).replace(/\s+/g, ' ').slice(0, 600); if (hist.length && hist[hist.length - 1].role === role) hist[hist.length - 1].content += ' ' + tx; else hist.push({ role, content: tx }); });
    while (hist.length && hist[0].role !== 'user') hist.shift();
    const lim = await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE empresa_id = $1 AND autor = 'faq' AND created_at > $2`, [e.id, new Date(Date.now() - 864e5).toISOString()]);
    if (num(lim[0].c) >= 8) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); continue; }
    const f = await (deps.faq || ag.responderFaq)(hist, { campanha, base: mp.baseUrl() });
    let texto = f.texto; if (f.interesse) texto += `\n\nPara doar agora, é por aqui: ${mp.baseUrl()}/#/doar`;
    await responder(texto, 'faq');
    const sets = []; if (f.encaminhar || !f.ia) sets.push('precisa_humano = 1'); if (f.interesse && ['nova', 'em_analise', 'aprovada', 'contatada'].includes(e.status)) sets.push(`status = 'interessada'`);
    if (sets.length) await db.q(`UPDATE @empresas SET ${sets.join(', ')}, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]);
    await audit('faq', e.id, { ia: f.ia, encaminhar: !!f.encaminhar, interesse: !!f.interesse });
  }
  return out;
}
// chamado pela funcao api/whatsapp.js com o corpo CRU (a assinatura da Meta e sobre os bytes originais)
async function webhook(raw, assinatura) {
  const segredo = String(process.env.WHATSAPP_APP_SECRET || '').trim();
  if (!segredo) return { status: 503, corpo: { erro: 'WhatsApp não configurado.' } };
  if (!wa.assinaturaOk(raw, assinatura, segredo)) return { status: 401, corpo: { erro: 'Assinatura inválida.' } };
  let payload; try { payload = JSON.parse(raw.toString('utf8')); } catch (e) { return { status: 400, corpo: { erro: 'JSON inválido.' } }; }
  const db = await getDb(); await migrate(db);
  try { return { status: 200, corpo: Object.assign({ ok: true }, await processarEntrada(db, payload)) }; }
  catch (e) { console.error('wa.webhook', e && e.stack || e); return { status: 500, corpo: { erro: 'Erro ao processar.' } }; }
}
module.exports = { register, webhook, verificarDesafio, processarEntrada, podeContatar, suprimir, TXT_EMAIL, TXT_WA };
