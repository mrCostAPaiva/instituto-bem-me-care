'use strict';
/* Agente de Empresas Amigas: cadastro, consentimento por canal, lista de saida, resumo, afinidade,
   fila de aprovacao, WhatsApp Business oficial e atendimento com perguntas frequentes. */
const crypto = require('crypto');
const ag = require('./agente');
const wa = require('./wa');
const mp = require('./mp');
const { getDb, isUnique } = require('./db');
const { migrate } = require('./schema');
const docs = require('./doc');
const juiz = require('./juiz');
const opiniao = require('./opiniao');
const regiao = require('./regiao');
const grupos = require('./grupos');
const categorias = require('./categorias');
const resp = require('./respostas');

const STATUS = ['nova', 'em_analise', 'aprovada', 'contatada', 'interessada', 'apoiadora', 'recusada', 'suprimida'];
const TXT_EMAIL = 'Autorizo o Instituto Bem Me Care a entrar em contato com a minha empresa por e-mail e telefone sobre as ações sociais e a rede de Empresas Amigas.';
const TXT_WA = 'Autorizo o Instituto Bem Me Care a me enviar mensagens pelo WhatsApp sobre as ações sociais e a rede de Empresas Amigas. Posso responder SAIR a qualquer momento.';
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rcode = n => { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALFA[b[i] % ALFA.length]; return s; };
const num = v => Number(v || 0);
const hostDe = s => { try { return new URL(s).hostname.replace(/^www\./, ''); } catch (e) { return null; } };
const AG_DEF = { ag_fase: 'piloto', ag_limite_dia: '20', ag_faq_auto: '1', ag_retencao_dias: '365', ag_auto: '1', ag_retencao_auto: '0', ag_exige_permissao: '0', ag_exige_interacao: '0', ag_so_com_base: '0', ag_opiniao_ia: '1', ag_aprende: '1', ag_cadastro_auto: '1', ag_rascunhos_dia: '200', ag_espera_h: '2', ag_recente_h: '12', ag_wa_modo: 'assistido', ag_insta_instituto: '', ag_interacoes_dia: '8', ag_juiz_max_wa: '', ag_resumo_projeto: ag.RESUMO_PADRAO, ag_criterios: '' };
async function cfgAg(db) {
  const c = Object.assign({}, AG_DEF);
  (await db.q(`SELECT chave, valor FROM @config`)).forEach(r => { if (r.chave in AG_DEF) c[r.chave] = r.valor; });
  return c;
}
const _rot = {};
const parseResumo = e => { try { return e.resumo ? JSON.parse(e.resumo) : null; } catch (x) { return null; } };
const modoWa = cg => (cg && cg.ag_wa_modo === 'api' && wa.configurado()) ? 'api' : 'assistido';
const EMAIL_ABERTURA_DIAS = 30;
const aberturaEmail = e => { const a = (parseResumo(e) || {}).email_abertura; return a && a.texto && a.em && Date.now() - Date.parse(a.em) <= EMAIL_ABERTURA_DIAS * 864e5 ? a.texto : ''; };
const comObs = e => Object.assign({}, e, { resumo_obs: (parseResumo(e) || {}).observacao || '', email_abertura: aberturaEmail(e) });
// o que de fato foi feito no Instagram da empresa (atestado pela equipe ao tocar em "Ja fiz") e dados do Instituto
async function ctxWa(db, e) {
  const cg = await cfgAg(db);
  const f = await db.q(`SELECT tipo, publicacao, feita_em FROM @empresa_interacoes WHERE empresa_id = $1 AND rede = 'instagram' AND status = 'feita' ORDER BY feita_em DESC`, [e.id]);
  const curtir = f.find(x => x.tipo === 'curtir'), comentar = f.find(x => x.tipo === 'comentar');
  const interacao = curtir && comentar ? { curtiu: true, comentou: true, publicacao: comentar.publicacao || curtir.publicacao || '', feita_em: new Date(Math.min(Date.parse(curtir.feita_em), Date.parse(comentar.feita_em))).toISOString() } : null;
  return { instaInstituto: cg.ag_insta_instituto || '', recenteH: Number(cg.ag_recente_h) || 12, interacao, personalizacao: (persoVigente(e) || {}).frase || '' };
}
/* personalizacao da abertura (site + ultimas publicacoes), guardada na ficha; vale 30 dias (a fila de aprovacao pode demorar; passado o prazo o Juiz pede outra versao) */
const PERSO_DIAS = 30, PERSO_RETENTA_DIAS = 7;
function persoVigente(e) {
  const p = (parseResumo(e) || {}).personalizacao; if (!p || !p.frase || !p.gerada_em) return null;
  return Date.now() - Date.parse(p.gerada_em) <= PERSO_DIAS * 864e5 ? p : null;
}

/* O Juiz (lib/juiz.js) confere a mensagem pronta contra as evidencias registradas. Reprovada: nao aprova, nao entra na fila de envio, nao entra no lote. */
/* envios de WhatsApp que contam na cota de 24 h: os enviados e os que estao em envio agora (reservados) */
async function usadasHoje(db) {
  return num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE canal = 'whatsapp' AND direcao = 'saida' AND autor = 'agente' AND status IN ('enviada','entregue','lida','enviando') AND enviada_em > $1`, [new Date(Date.now() - 864e5).toISOString()]))[0].c);
}
/* evidencia congelada do rascunho (frase, fatos e data de criacao). Antigos, sem ancora, seguem a regra da ficha. */
function ancoraDe(m) {
  if (!m || !m.ancora) return null;
  let a = null; try { a = JSON.parse(m.ancora); } catch (x) { return null; }
  if (!a || typeof a !== 'object') return null;
  const em = Date.parse(a.em);
  return { frase: String(a.frase || ''), fatos: Array.isArray(a.fatos) ? a.fatos : [], em: a.em, vigente: !!em && Date.now() - em <= PERSO_DIAS * 864e5 };
}
async function julgarMsg(db, e, m) {
  let params = []; try { params = m.params ? JSON.parse(m.params) : []; } catch (x) { params = []; }
  const cg = await cfgAg(db), ctx = await ctxWa(db, e);
  /* o rascunho carrega a propria evidencia (frase e data congeladas na criacao): mudar a ficha depois nao invalida a mensagem, so o prazo de 30 dias contado da criacao */
  const anc = ancoraDe(m);
  if (anc && m.canal === 'whatsapp') ctx.personalizacao = anc.vigente ? anc.frase : '';
  const jaEnviou = num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE empresa_id = $1 AND direcao = 'saida' AND status IN ('enviada','entregue','lida')`, [e.id]))[0].c) > 0;
  return juiz.julgar({ canal: m.canal, texto: m.texto, assunto: m.assunto, variante: m.variante, params }, ctx, { primeiroContato: m.canal === 'email' ? false : !jaEnviou, max: Number(cg.ag_juiz_max_wa) > 0 && m.canal === 'whatsapp' ? Number(cg.ag_juiz_max_wa) : undefined });
}

/* O Juiz e consultivo para a equipe: reprovada, a mensagem so segue se uma pessoa aprovar "mesmo assim" (fica gravado quem, quando e por quais regras).
   Duas regras seguem duras porque a Meta recusa o envio: mensagem vazia e acima do tamanho. */
const JUIZ_DURAS = ['vazia', 'tamanho'];
const juizDuro = jz => (jz.motivos || []).some(x => JUIZ_DURAS.includes(x.codigo));
const juizLibera = (m, jz) => jz.aprovado || (!!m.juiz_ignorado && !juizDuro(jz));

async function suprimido(db, canal, chave) {
  if (!chave) return false;
  return !!(await db.q(`SELECT id FROM @supressao WHERE canal = $1 AND chave = $2`, [canal, chave]))[0];
}
async function suprimir(db, canal, chave, motivo) {
  if (!chave) return;
  try { await db.q(`INSERT INTO @supressao (id, canal, chave, motivo, created_at) VALUES ($1,$2,$3,$4,$5)`, [uid(), canal, chave, motivo || null, nowIso()]); }
  catch (e) { if (!isUnique(e)) throw e; }
}
/* PARAR GLOBAL: o pedido de parar vale para a EMPRESA, em todos os canais e filas, na hora e para sempre.
   A marca 'empresa' na lista de saida e conferida em podeContatar (WhatsApp, e-mail e qualquer envio futuro),
   e nada que a equipe edite depois (status, consentimento, doacao) desfaz a marca. */
const paradaEmpresa = (db, e) => suprimido(db, 'empresa', e.id);
async function pararEmpresa(db, e, motivo, user, origem) {
  const m = String(motivo || 'pedido para parar').slice(0, 200);
  await suprimir(db, 'empresa', e.id, m);
  for (const t of [e.cons_whatsapp_numero, e.telefone ? wa.normTel(e.telefone) : null, e.telefone]) await suprimir(db, 'whatsapp', t, m);
  if (e.email) await suprimir(db, 'email', String(e.email).toLowerCase(), m);
  // Instagram: ids que comentaram ou escreveram com o @ da empresa entram na lista de saida e as respostas na fila sao canceladas
  const arroba = (String(e.instagram || '').toLowerCase().match(/instagram\.com\/([a-z0-9_.]+)/) || [])[1], hh = arroba ? arroba.replace(/\.+$/, '') : '';
  let respostasCanceladas = 0;
  if (hh) {
    const autores = (await db.q(`SELECT DISTINCT autor_id FROM @social_msgs WHERE plataforma = 'instagram' AND lower(autor_nome) = $1 AND autor_id IS NOT NULL AND autor_id <> ''`, [hh])).map(x => x.autor_id);
    for (const a of autores) await suprimir(db, 'social', 'instagram:' + a, m);
    for (const a of autores) respostasCanceladas += (await db.q(`UPDATE @social_msgs SET status = 'ignorada', motivo = 'empresa pediu para parar', updated_at = $1 WHERE plataforma = 'instagram' AND autor_id = $2 AND status IN ('novo','analisada','aprovada') RETURNING id`, [nowIso(), a])).length;
    respostasCanceladas += (await db.q(`UPDATE @social_msgs SET status = 'ignorada', motivo = 'empresa pediu para parar', updated_at = $1 WHERE plataforma = 'instagram' AND lower(autor_nome) = $2 AND status IN ('novo','analisada','aprovada') RETURNING id`, [nowIso(), hh])).length;
  }
  const cancel = await db.q(`SELECT id FROM @empresa_msgs WHERE empresa_id = $1 AND direcao = 'saida' AND status IN ('rascunho','aprovada')`, [e.id]);
  await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE empresa_id = $1 AND direcao = 'saida' AND status IN ('rascunho','aprovada')`, [e.id]);
  const tarefas = await db.q(`SELECT id FROM @empresa_interacoes WHERE empresa_id = $1 AND status = 'pendente'`, [e.id]);
  await db.q(`UPDATE @empresa_interacoes SET status = 'pulada', feita_em = $1 WHERE empresa_id = $2 AND status = 'pendente'`, [nowIso(), e.id]);
  await db.q(`UPDATE @empresas SET cons_whatsapp_at = NULL, cons_email_at = NULL, precisa_humano = 0, status = 'suprimida', updated_at = $1 WHERE id = $2`, [nowIso(), e.id]);
  await db.q(`INSERT INTO @auditoria (id, quando, user_id, acao, alvo, detalhe) VALUES ($1,$2,$3,'empresa.parar_global',$4,$5)`, [uid(), nowIso(), user ? user.id : null, e.id, JSON.stringify({ motivo: m, origem: origem || null, mensagens_canceladas: cancel.length, tarefas_encerradas: tarefas.length, respostas_instagram_canceladas: respostasCanceladas })]).catch(() => {});
  return { mensagens_canceladas: cancel.length, tarefas_encerradas: tarefas.length, respostas_instagram_canceladas: respostasCanceladas };
}
// regra unica antes de QUALQUER envio: consentimento do canal, contato, lista de saida, cadastro ativo
const numeroWa = e => e.cons_whatsapp_numero || (e.telefone ? wa.normTel(e.telefone) : null);
async function exigeInteracao(db) { const r = (await db.q(`SELECT valor FROM @config WHERE chave = 'ag_exige_interacao'`))[0]; return !!r && r.valor === '1'; }
async function exigePermissao(db) { const r = (await db.q(`SELECT valor FROM @config WHERE chave = 'ag_exige_permissao'`))[0]; return !!r && r.valor === '1'; }
// endereco de perfil do Instagram ou Facebook (aceita link ou @usuario); devolve null quando nao for um perfil
function redeUrl(x, tipo) {
  const t = String(x || '').trim(); if (!t) return null;
  const m = t.match(/^(?:https?:\/\/)?(?:www\.|m\.|pt-br\.)?(instagram|facebook)\.com\/([A-Za-z0-9_.\-\/]+)/i);
  if (m) { const r = m[1].toLowerCase(), c = m[2].replace(/[\/.]+$/, ''); if (tipo && r !== tipo) return null; if (/^(sharer|share|plugins|tr|dialog|p|reel|explore)(\/|$)/i.test(c) || c.length < 2) return null; return `https://www.${r}.com/${c}`; }
  if (tipo && /^@?[A-Za-z0-9_.]{2,40}$/.test(t)) return `https://www.${tipo}.com/${t.replace(/^@/, '')}`;
  return null;
}
/* registro de cada tentativa de gerar rascunho (lote e rotina): alimenta o painel de acompanhamento. Nunca derruba quem chama. */
const grupoDe = e => e.site && e.instagram ? 0 : (e.site || e.instagram ? 1 : 2);
async function logRasc(db, origem, e, resultado, x) {
  x = x || {};
  try { await db.q(`INSERT INTO @rascunho_log (id, quando, origem, empresa_id, empresa, grupo, resultado, motivo, juiz_ok, ms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [uid(), nowIso(), origem, e.id, String(e.nome || '').slice(0, 120), grupoDe(e), resultado, x.motivo ? String(x.motivo).slice(0, 240) : null, x.juiz_ok == null ? null : (x.juiz_ok ? 1 : 0), x.ms == null ? null : Math.round(x.ms)]); } catch (er) { /* so registro */ }
}
/* motivos que nao mudam sozinhos: a empresa sai do lote e da rotina (o telefone editado a reabre) */
const motivoPermanenteWa = m => /não tem telefone cadastrado|lista de saída/.test(String(m || ''));
async function marcaSemWa(db, e, motivo) { if (motivoPermanenteWa(motivo) && !e.cons_email_at) await db.q(`UPDATE @empresas SET wa_invalido = 1 WHERE id = $1`, [e.id]); }
async function podeContatar(db, e, canal) {
  if (e.anonimizada) return { ok: false, motivo: 'Cadastro anonimizado.' };
  if (await paradaEmpresa(db, e)) return { ok: false, motivo: 'A empresa pediu para parar. Nenhum canal pode ser usado.' };
  if (canal === 'whatsapp') {
    const numero = numeroWa(e);
    if (!numero || Number(e.wa_invalido) === 1) return { ok: false, motivo: 'A empresa não tem telefone cadastrado.' };
    // regra do fluxo: o WhatsApp so sai depois que a interacao nas redes da empresa foi concluida (ou pulada pela equipe)
    if (await exigeInteracao(db) && num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_interacoes WHERE empresa_id = $1 AND status = 'pendente'`, [e.id]))[0].c) > 0) return { ok: false, motivo: 'Aguardando a interação nas redes desta empresa. O WhatsApp só sai depois (tela Interagir nas redes).' };
    if (!e.cons_whatsapp_at && await exigePermissao(db)) return { ok: false, motivo: 'A empresa ainda não autorizou contato por WhatsApp.' };
    if (await suprimido(db, 'whatsapp', numero)) return { ok: false, motivo: 'Este número está na lista de saída (SAIR).' };
    return { ok: true };
  }
  if (!e.cons_email_at || !e.email) return { ok: false, motivo: 'A empresa ainda não autorizou contato por e-mail.' };
  if (await suprimido(db, 'email', String(e.email).toLowerCase())) return { ok: false, motivo: 'Este e-mail está na lista de saída.' };
  return { ok: true };
}

// em que ponto do fluxo a empresa esta (derivado dos registros, nunca gravado)
async function etapaDe(db, e) {
  if (e.anonimizada || e.status === 'suprimida' || e.status === 'recusada') return 'encerrada';
  if (num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE empresa_id = $1 AND direcao = 'saida' AND autor = 'agente' AND status IN ('enviada','entregue','lida')`, [e.id]))[0].c)) return 'contatada';
  if (e.site && !e.resumo_em) return 'analise';
  if ((e.instagram || e.facebook) && await exigeInteracao(db)) {
    const t = await db.q(`SELECT status, feita_em FROM @empresa_interacoes WHERE empresa_id = $1`, [e.id]);
    if (!t.length) return 'analise';
    if (t.some(x => x.status === 'pendente')) return 'interacao';
    const esp = num((await cfgAg(db)).ag_espera_h), ult = Math.max(...t.map(x => Date.parse(x.feita_em) || 0));
    if (Date.now() - ult < esp * 36e5) return 'espera';
  }
  return numeroWa(e) ? 'pronta' : 'sem_telefone';
}
async function janelaAberta(db, empresaId) {
  const r = (await db.q(`SELECT created_at FROM @empresa_msgs WHERE empresa_id = $1 AND direcao = 'entrada' ORDER BY created_at DESC LIMIT 1`, [empresaId]))[0];
  return !!r && Date.now() - new Date(r.created_at).getTime() < 23.5 * 3600e3;
}

/* ---------- doacao -> empresa ---------- */
async function ligarDoacao(db, doacaoId, codigoEmpresa) {
  if (!codigoEmpresa) return;
  const e = (await db.q(`SELECT id FROM @empresas WHERE codigo = $1 AND anonimizada = 0`, [String(codigoEmpresa).toUpperCase().slice(0, 12)]))[0];
  if (e) await db.q(`UPDATE @doacoes SET empresa_id = $1 WHERE id = $2`, [e.id, doacaoId]);
}
// chamada quando uma doacao e confirmada: a empresa vira apoiadora e recebe a confirmacao pelo canal permitido
async function aoConfirmar(db, d) {
  let e = d.empresa_id ? (await db.q(`SELECT * FROM @empresas WHERE id = $1 AND anonimizada = 0`, [d.empresa_id]))[0] : null;
  if (!e && d.documento && String(d.documento).length === 14) e = (await db.q(`SELECT * FROM @empresas WHERE cnpj = $1 AND anonimizada = 0 LIMIT 1`, [d.documento]))[0] || null;
  if (!e && d.email) e = (await db.q(`SELECT * FROM @empresas WHERE email = $1 AND anonimizada = 0 LIMIT 1`, [String(d.email).toLowerCase()]))[0] || null;
  if (!e) return null;
  await db.q(`UPDATE @doacoes SET empresa_id = $1 WHERE id = $2`, [e.id, d.id]);
  // quem pediu para parar continua parado: a doacao e registrada, mas o status nao volta e nenhuma confirmacao sai
  const parada = await paradaEmpresa(db, e);
  await db.q(`UPDATE @empresas SET status = CASE WHEN $3 = 1 THEN status ELSE 'apoiadora' END, precisa_humano = 0, updated_at = $1 WHERE id = $2`, [nowIso(), e.id, parada ? 1 : 0]);
  const valor = (num(d.valor_cent) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  let canal = null;
  const pw = await podeContatar(db, e, 'whatsapp');
  if (pw.ok && wa.configurado() && (await cfgAg(db)).ag_agradecer_wa_auto === '1' && await janelaAberta(db, e.id)) {
    const texto = `Recebemos a doação de ${valor} da ${e.nome}. Muito obrigado por apoiar o Instituto Bem Me Care! O recibo fica disponível em ${mp.baseUrl()}/#/consulta, com o código ${d.codigo} e o e-mail da doação.`;
    try { const r = await wa.enviarTexto(numeroWa(e), texto); await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, wa_id, created_at, enviada_em) VALUES ($1,$2,'whatsapp','saida',$3,'enviada','sistema',$4,$5,$5)`, [uid(), e.id, texto, r.id || null, nowIso()]); canal = 'whatsapp'; } catch (err) { /* cai para o rascunho de e-mail */ }
  }
  if (!canal && (await podeContatar(db, e, 'email')).ok) {
    const texto = `Olá, ${ag.primeiro(e.contato_nome) || 'tudo bem'}!\n\nRecebemos a doação de ${valor} da ${e.nome} (código ${d.codigo}). Muito obrigado por apoiar o Instituto Bem Me Care!\n\nO recibo de doação está disponível em ${mp.baseUrl()}/#/consulta, com o código da doação e o e-mail informado.\n\nO bem começa com você.\nEquipe Instituto Bem Me Care`;
    await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, assunto, status, autor, created_at) VALUES ($1,$2,'email','saida',$3,$4,'rascunho','agente',$5)`, [uid(), e.id, texto, 'Recebemos a sua doação. Obrigado!', nowIso()]); canal = 'email_rascunho';
  }
  await db.q(`INSERT INTO @auditoria (id, quando, user_id, acao, alvo, detalhe) VALUES ($1,$2,NULL,'empresa.doacao_confirmada',$3,$4)`, [uid(), nowIso(), e.id, JSON.stringify({ doacao: d.codigo, valor_cent: d.valor_cent, confirmacao: canal })]).catch(() => {});
  return { empresa_id: e.id, confirmacao: canal };
}
async function anonimizarEmpresa(db, e, user, evento) {
  // a lista de saida continua valendo; os demais dados sao apagados
  if (e.cons_whatsapp_numero) await suprimir(db, 'whatsapp', e.cons_whatsapp_numero, 'cadastro anonimizado');
  if (e.email) await suprimir(db, 'email', String(e.email).toLowerCase(), 'cadastro anonimizado');
  await db.q(`DELETE FROM @empresa_msgs WHERE empresa_id = $1`, [e.id]);
  await db.q(`UPDATE @empresas SET nome = 'Empresa removida', site = NULL, site_host = NULL, cnpj = NULL, campanha = NULL, cidade = NULL, categoria = NULL, contato_nome = NULL, contato_cargo = NULL, email = NULL, telefone = NULL, place_id = NULL, nota = NULL, resumo = NULL, resumo_fonte = NULL,
    afinidade = NULL, afinidade_detalhe = NULL, cons_email_at = NULL, cons_whatsapp_at = NULL, cons_whatsapp_numero = NULL, permissao_via = NULL, status = 'suprimida', precisa_humano = 0, anonimizada = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]);
  await evento(db, user, 'anonimizar', e.id, {});
}

function register(c) {
  const { route, HttpError, bad, str, emailOk, digits, limited, audit, campanhaVigente, adminOnly, amigoOnly } = c;
  const base = () => mp.baseUrl();
  const evento = (db, user, acao, id, det) => audit(db, user, 'empresa.' + acao, id, det);
  const barraJuiz = j => new HttpError(422, juiz.resumo(j) + ' ' + j.motivos.map(x => x.detalhe).join(' '), { codigo: 'juiz', juiz: j });
  const get = async (db, id) => { const e = (await db.q(`SELECT * FROM @empresas WHERE id = $1`, [id]))[0]; if (!e) throw new HttpError(404, 'Empresa não encontrada.'); return e; };
  const toca = (db, id, sets, vals) => db.q(`UPDATE @empresas SET ${sets}, updated_at = $${vals.length + 1} WHERE id = $${vals.length + 2}`, [...vals, nowIso(), id]);

  async function novoCodigo(db, fn) { for (let i = 0; i < 5; i++) { try { return await fn(rcode(8)); } catch (e) { if (!isUnique(e) || i === 4) throw e; } } }
  async function criar(db, d) {
    const id = uid(), t = nowIso();
    const codigo = await novoCodigo(db, async cod => { await db.q(`INSERT INTO @empresas (id, codigo, nome, site, cidade, categoria, contato_nome, contato_cargo, email, telefone, origem, amigo_id, place_id, nota, status, cons_email_at, cons_email_texto, cons_whatsapp_at, cons_whatsapp_texto, cons_whatsapp_numero, precisa_humano, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'nova',$15,$16,$17,$18,$19,$20,$21,$21)`,
      [id, cod, d.nome, d.site || null, d.cidade || null, d.categoria || null, d.contato_nome || null, d.contato_cargo || null, d.email || null, d.telefone || null, d.origem, d.amigo_id || null, d.place_id || null, d.nota || null,
        d.cons_email ? t : null, d.cons_email ? TXT_EMAIL : null, d.cons_wa ? t : null, d.cons_wa ? TXT_WA : null, d.cons_wa ? d.telefone : null, d.precisa_humano ? 1 : 0, t]); return cod; });
    const rg = regiao.classificar({ cidade: d.cidade, uf: d.uf, endereco: d.endereco });
    const k = grupos.chave(d.nome);
    // compara a CHAVE inteira (nao so a primeira palavra): so a primeira palavra deu falso positivo em nomes
    // comuns ("Padaria", "Banco") e falso negativo com acento (a chave e sem acento, o nome gravado nao e)
    let gr = false;
    if (k) { const nomes = await db.q(`SELECT nome FROM @empresas WHERE anonimizada = 0 LIMIT 20000`); gr = nomes.filter(x => grupos.chave(x.nome) === k).length >= grupos.LIMIAR; }
    const pa = categorias.propensaoAlta(d.nome);
    /* so classifica pelo nome se ninguem informou uma categoria manual na criacao (hoje nenhuma tela faz isso, mas a API aceita) */
    const catId = d.categoria || categorias.classificar(d.nome);
    await db.q(`UPDATE @empresas SET campanha = $1, site_host = $2, cnpj = $3, uf = $4, prior_reg = $5, grande_rede = $6, prop_alta = $7, categoria = $8 WHERE id = $9`, [d.campanha || null, d.site ? hostDe(d.site) : null, d.cnpj || null, rg.uf || null, rg.prioritaria, gr ? 1 : 0, pa ? 1 : 0, catId, id]);
    return { id, codigo };
  }
  // deduplicacao: telefone, e-mail e dominio do site normalizados
  async function achaDuplicada(db, v, ignoreId) {
    const conds = [], p = [];
    if (v.email) { p.push(v.email); conds.push(`email = $${p.length}`); }
    if (v.telefone) { p.push(v.telefone); conds.push(`telefone = $${p.length}`); }
    if (v.site) { const h = hostDe(v.site); if (h) { p.push(h); conds.push(`site_host = $${p.length}`); } }
    if (v.cnpj) { p.push(v.cnpj); conds.push(`cnpj = $${p.length}`); }
    if (!conds.length) return null;
    let sql = `SELECT * FROM @empresas WHERE anonimizada = 0 AND (${conds.join(' OR ')})`;
    if (ignoreId) { p.push(ignoreId); sql += ` AND id <> $${p.length}`; }
    return (await db.q(sql + ' ORDER BY created_at LIMIT 1', p))[0] || null;
  }
  function validaCampos(body, { exigeContato }) {
    const nome = str(body.nome, 140), cn = str(body.contato_nome, 120), email = str(body.email, 160).toLowerCase();
    const tel = body.telefone ? wa.normTel(body.telefone) : null;
    if (nome.length < 2) throw bad('Informe o nome da empresa.');
    if (exigeContato) {
      if (cn.length < 3) throw bad('Informe o nome do responsável pelo contato.');
      if (!emailOk(email)) throw bad('Informe um e-mail válido.');
    } else if (email && !emailOk(email)) throw bad('E-mail inválido.');
    if (body.telefone && !tel) throw bad('Informe um celular com DDD (fixo não recebe WhatsApp).');
    let site = null; if (body.site) { site = ag.normSite(body.site); if (!site) throw bad('O endereço do site não é válido.'); }
    let cnpj = null; if (body.cnpj) { const d = docs.parse(body.cnpj); if (!d || d.tipo !== 'CNPJ') throw bad('O CNPJ informado não é válido.'); cnpj = d.numero; }
    return { nome, contato_nome: cn || null, contato_cargo: str(body.contato_cargo, 80) || null, email: email || null, telefone: tel, site, cidade: str(body.cidade, 80) || null, categoria: str(body.categoria, 80) || null, cnpj, campanha: str(body.campanha, 80) || null };
  }

  /* ---------- publico: "Quero ser Empresa Amiga" ---------- */
  route('GET', '/api/public/empresa-amiga/textos', null, async () => ({ email: TXT_EMAIL, whatsapp: TXT_WA }));
  route('GET', '/api/public/empresa-amiga/:codigo', null, async ({ db, params, ip }) => {
    if (await limited(db, 'empc:' + ip, 30, 3600)) throw new HttpError(429, 'Muitas tentativas.');
    const e = (await db.q(`SELECT nome, contato_nome, cidade, categoria, site FROM @empresas WHERE codigo = $1 AND anonimizada = 0 AND origem IN ('indicacao','manual','google_places')`, [str(params.codigo, 12).toUpperCase()]))[0];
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
    if (body.codigo) alvo = (await db.q(`SELECT * FROM @empresas WHERE codigo = $1 AND anonimizada = 0 AND origem IN ('indicacao','manual','google_places')`, [str(body.codigo, 12).toUpperCase()]))[0] || null;
    if (!alvo) alvo = await achaDuplicada(db, v, null);
    if (alvo) {
      const sets = ['nome = $1', 'contato_nome = $2', 'contato_cargo = $3', 'email = $4', 'telefone = $5', 'site = $6', 'site_host = $7', 'cidade = $8', 'categoria = $9', 'cnpj = $10', 'cons_email_at = $11', 'cons_email_texto = $12'];
      const vals = [v.nome, v.contato_nome, v.contato_cargo, v.email, v.telefone || alvo.telefone, v.site || alvo.site, hostDe(v.site || alvo.site || ''), v.cidade || alvo.cidade, v.categoria || alvo.categoria, v.cnpj || alvo.cnpj, t, TXT_EMAIL];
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
    if (await achaDuplicada(db, v, null)) throw new HttpError(409, 'Esta empresa já está no cadastro do Instituto. Obrigado por indicar!');
    const r = await criar(db, Object.assign({ origem: 'indicacao', amigo_id: user.id, nota: str(body.nota, 400) || null }, v));
    await evento(db, user, 'indicacao', r.id, { amigo: user.id });
    return { codigo: r.codigo, convite: `${base()}/#/empresa-amiga?c=${r.codigo}` };
  });

  /* ---------- painel do Instituto ---------- */
  route('GET', '/api/admin/agente', adminOnly, async ({ db }) => {
    const cont = {}; (await db.q(`SELECT status, COUNT(*) AS c FROM @empresas WHERE anonimizada = 0 GROUP BY status`)).forEach(r => { cont[r.status] = num(r.c); });
    const q = async sql => num((await db.q(sql))[0].c);
    const cgA = await cfgAg(db);
    return {
      fase: cgA.ag_fase, limite_dia: num(cgA.ag_limite_dia), exige_permissao: cgA.ag_exige_permissao === '1', exige_interacao: cgA.ag_exige_interacao === '1', cadastro_auto: cgA.ag_cadastro_auto !== '0', so_com_base: cgA.ag_so_com_base === '1', opiniao_ia: cgA.ag_opiniao_ia !== '0', aprende: cgA.ag_aprende !== '0', rascunhos_dia: num(cgA.ag_rascunhos_dia), interacoes_pendentes: await q(`SELECT COUNT(*) AS c FROM @empresa_interacoes WHERE status = 'pendente'`),
      ia: String(process.env.ANTHROPIC_API_KEY || '').trim().length > 10,
      whatsapp: { modo: modoWa(cgA), configurado: wa.configurado(), template: wa.templateNome('sem'), webhook: base() + '/api/webhook/whatsapp', verify_token: !!String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim(), app_secret: !!String(process.env.WHATSAPP_APP_SECRET || '').trim() },
      templates: wa.VARIANTES.map(v => ({ variante: v, nome: wa.templateNome(v), texto: ag.TEXTO_WA[v] })),
      contagem: cont, precisa_humano: await q(`SELECT COUNT(*) AS c FROM @empresas WHERE precisa_humano = 1 AND anonimizada = 0`),
      rascunhos: await q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE status = 'rascunho'`), suprimidos: await q(`SELECT COUNT(*) AS c FROM @supressao`)
    };
  });
  // Relatorio: marcas com muitas filiais na base (heuristica pelo nome). Nao envia nada, nao muda nada:
  // e a leitura humana que decide se a marca vira abordagem de matriz (Frente 2) ou fica fora por ora.
  // Relatorio: categoria por nome (o cadastro nao grava categoria) e a hipotese de propensao a pequena
  // doacao em volume. Hipotese de captacao, nao dado medido (o funil ainda nao tem resposta real).
  /* Publico da Meta com a base de empresas: lista de clientes (e-mail e telefone). Fica de fora quem pediu para sair,
     recusou, foi suprimido ou anonimizado. Uma linha por e-mail/telefone. Telefone com 55. */
  route('GET', '/api/admin/export/publico-meta-empresas', adminOnly, async ({ db, user }) => {
    const rows = await db.q(`SELECT id, contato_nome, cidade, email, telefone, cons_whatsapp_numero FROM @empresas WHERE anonimizada = 0 AND status NOT IN ('suprimida','recusada')`);
    const fora = { empresa: new Set(), email: new Set(), whatsapp: new Set() };
    for (const s of await db.q(`SELECT canal, chave FROM @supressao`)) if (fora[s.canal]) fora[s.canal].add(String(s.chave).toLowerCase());
    const com55 = v => { let t = String(v || '').replace(/\D/g, '').replace(/^0+/, ''); if (t.length === 10 || t.length === 11) t = '55' + t; return t.length === 12 || t.length === 13 ? t : ''; };
    const saiuFone = new Set([...fora.whatsapp].map(com55).filter(Boolean));
    const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const linhas = ['email,phone,fn,ln,ct,country'], vistos = new Set();
    for (const e of rows) {
      if (fora.empresa.has(String(e.id).toLowerCase())) continue;
      let email = String(e.email || '').trim().toLowerCase(), phone = com55(e.telefone);
      if (fora.email.has(email) || saiuFone.has(phone) || saiuFone.has(com55(e.cons_whatsapp_numero))) continue;
      if (!email.includes('@')) email = '';
      if (!email && !phone) continue;
      if (vistos.has(email || phone) || (phone && vistos.has(phone))) continue;
      if (email) vistos.add(email);
      if (phone) vistos.add(phone);
      const n = String(e.contato_nome || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      linhas.push([email, phone, n[0] || '', n.length > 1 ? n[n.length - 1] : '', String(e.cidade || '').trim().toLowerCase(), 'br'].map(cell).join(','));
    }
    await audit(db, user, 'publico.meta.empresas.exportar', null, { linhas: linhas.length - 1 });
    return { __raw: linhas.join('\n'), __type: 'text/csv; charset=utf-8', __headers: { 'Content-Disposition': 'attachment; filename="publico-meta-empresas.csv"' } };
  });

  route('GET', '/api/admin/empresas/categorias', adminOnly, async ({ db }) => {
    const linhas = await db.q(`SELECT nome FROM @empresas WHERE anonimizada = 0 LIMIT 20000`);
    return { categorias: categorias.relatorio(linhas), considerado: linhas.length };
  });
  route('GET', '/api/admin/empresas/redes-grandes', adminOnly, async ({ db }) => {
    const linhas = await db.q(`SELECT id, nome, cidade FROM @empresas WHERE anonimizada = 0 LIMIT 20000`);
    return { redes: grupos.agrupar(linhas), limiar: grupos.LIMIAR, considerado: linhas.length };
  });
  route('GET', '/api/admin/empresas', adminOnly, async ({ db, query }) => {
    const w = ['anonimizada = 0'], p = [];
    if (STATUS.includes(query.status)) { p.push(query.status); w.push(`status = $${p.length}`); }
    if (query.humano === '1') w.push('precisa_humano = 1');
    if (query.regiao === 'prioritaria') w.push('COALESCE(prior_reg,0) = 1'); /* so um recorte de tela: sem o filtro, o Brasil inteiro aparece */
    if (query.rede === 'grande') w.push('COALESCE(grande_rede,0) = 1');
    if (query.rede === 'independente') w.push('COALESCE(grande_rede,0) = 0');
    if (categorias.CATALOGO.some(c => c.id === query.categoria)) { p.push(query.categoria); w.push(`categoria = $${p.length}`); }
    if (query.permissao === '1') w.push(`cons_email_at IS NULL AND cons_whatsapp_at IS NULL AND status <> 'suprimida' AND origem <> 'whatsapp_entrada'`);
    if (query.rascunho === '1') w.push(`id IN (SELECT empresa_id FROM @empresa_msgs WHERE direcao = 'saida' AND status = 'rascunho')`);
    if (query.fila === '1') w.push(`id IN (SELECT empresa_id FROM @empresa_msgs WHERE direcao = 'saida' AND status = 'aprovada')`);
    if (query.falhas === '1') { p.push(new Date(Date.now() - 14 * 864e5).toISOString()); w.push(`id IN (SELECT empresa_id FROM @empresa_msgs WHERE status = 'falhou' AND created_at > $${p.length})`); }
    if (query.campanha) { p.push(str(query.campanha, 80)); w.push(`campanha = $${p.length}`); }
    if (query.q) { p.push('%' + str(query.q, 60).toLowerCase() + '%'); w.push(`(LOWER(nome) LIKE $${p.length} OR LOWER(COALESCE(email,'')) LIKE $${p.length} OR LOWER(COALESCE(contato_nome,'')) LIKE $${p.length})`); }
    return { empresas: await db.q(`SELECT id, codigo, nome, cidade, uf, COALESCE(prior_reg,0) AS prior_reg, COALESCE(grande_rede,0) AS grande_rede, COALESCE(prop_alta,0) AS prop_alta, categoria, contato_nome, campanha, origem, status, afinidade, precisa_humano, cons_email_at, cons_whatsapp_at, permissao_via, instagram, facebook, created_at FROM @empresas WHERE ${w.join(' AND ')} ORDER BY precisa_humano DESC, COALESCE(prior_reg,0) DESC, COALESCE(grande_rede,0) ASC, COALESCE(prop_alta,0) DESC, COALESCE(afinidade,-1) DESC, created_at DESC LIMIT 200 OFFSET ${Math.max(0, Math.floor(Number(query.offset) || 0))}`, p),
      campanhas: (await db.q(`SELECT DISTINCT campanha FROM @empresas WHERE campanha IS NOT NULL AND anonimizada = 0 ORDER BY campanha LIMIT 50`)).map(r => r.campanha) };
  });
  const cadastrarEmpresa = async (db, user, body) => {
    const pid = str(body.place_id, 200), doGoogle = body.origem === 'google_places' && !!pid;
    /* vindo do Google, a identidade e o place_id: telefone ou site fora do padrao nao barram o cadastro (so deixam de ser gravados) */
    const bruto = Object.assign({}, body), descartados = [];
    if (doGoogle) {
      if (bruto.telefone && !wa.normTel(bruto.telefone)) { descartados.push('telefone'); bruto.telefone = ''; }
      if (bruto.site && !ag.normSite(bruto.site)) { descartados.push('site'); bruto.site = ''; }
    }
    const v = validaCampos(bruto, { exigeContato: false });
    const dupP = pid ? (await db.q(`SELECT id, nome FROM @empresas WHERE anonimizada = 0 AND place_id = $1`, [pid]))[0] : null;
    /* unidades de uma mesma rede compartilham site e telefone: com place_id proprio nao contam como duplicadas */
    const dup = dupP || (doGoogle ? null : await achaDuplicada(db, v, null)); if (dup) throw new HttpError(409, 'Já existe cadastro desta empresa: ' + dup.nome, { id: dup.id });
    const rIg = redeUrl(body.instagram, 'instagram') || redeUrl(v.site, 'instagram'), rFb = redeUrl(body.facebook, 'facebook') || redeUrl(v.site, 'facebook');
    if (v.site && (redeUrl(v.site, 'instagram') || redeUrl(v.site, 'facebook'))) { v.site = null; }
    const r = await criar(db, Object.assign({ origem: body.origem === 'google_places' && body.place_id ? 'google_places' : 'manual', place_id: str(body.place_id, 200) || null, nota: str(body.nota, 600) || null, endereco: str(body.endereco, 300) || null, uf: body.uf }, v));
    if (rIg || rFb) await toca(db, r.id, 'instagram = $1, facebook = $2', [rIg, rFb]);
    await evento(db, user, 'cadastro_manual', r.id, descartados.length ? { descartados } : {});
    return Object.assign({}, r, descartados.length ? { aviso: 'Cadastrada sem ' + descartados.join(' e ') + ' (o dado do Google não tinha formato válido).' } : {});
  };
  _rot.cadastrar = cadastrarEmpresa;
  route('POST', '/api/admin/empresas', adminOnly, async ({ db, user, body }) => cadastrarEmpresa(db, user, body));
  route('GET', '/api/admin/empresas/:id', adminOnly, async ({ db, params }) => {
    const e = await get(db, params.id);
    const msgs = await db.q(`SELECT id, canal, direcao, texto, assunto, status, autor, aprovado_por, erro, created_at, enviada_em, variante, classe, classe_info FROM @empresa_msgs WHERE empresa_id = $1 ORDER BY created_at ASC LIMIT 200`, [e.id]);
    for (const x of msgs) { if (x.classe) { let i = {}; try { i = JSON.parse(x.classe_info || '{}'); } catch (er) { i = {}; } x.classe_rotulo = resp.CLASSES[x.classe] || x.classe; x.classe_resumo = i.resumo || ''; x.retomar_dias = i.retomar_dias || 0; } delete x.classe_info; }
    const hist = await db.q(`SELECT a.quando, a.acao, a.detalhe, u.nome AS quem FROM @auditoria a LEFT JOIN @users u ON u.id = a.user_id WHERE a.alvo = $1 ORDER BY a.quando DESC LIMIT 60`, [e.id]);
    const amigo = e.amigo_id ? (await db.q(`SELECT nome FROM @users WHERE id = $1`, [e.amigo_id]))[0] : null;
    for (const x of msgs) if (x.direcao === 'saida' && ['rascunho', 'aprovada'].includes(x.status) && x.autor !== 'faq') { const full = (await db.q(`SELECT * FROM @empresa_msgs WHERE id = $1`, [x.id]))[0]; x.juiz = await julgarMsg(db, e, full); }
    const etapa = await etapaDe(db, e), interacoes = await db.q(`SELECT id, rede, tipo, alvo_url, texto, status, feita_em FROM @empresa_interacoes WHERE empresa_id = $1 ORDER BY created_at`, [e.id]);
    return { etapa, interacoes, exige_permissao: await exigePermissao(db), empresa: Object.assign({}, e, { resumo: parseResumo(e), afinidade_detalhe: e.afinidade_detalhe ? JSON.parse(e.afinidade_detalhe) : null, amigo: amigo ? amigo.nome : null }), msgs, historico: hist, janela_whatsapp: await janelaAberta(db, e.id),
      pode: { whatsapp: await podeContatar(db, e, 'whatsapp'), email: await podeContatar(db, e, 'email') }, convite: ['indicacao', 'manual', 'google_places'].includes(e.origem) ? `${base()}/#/empresa-amiga?c=${e.codigo}` : null,
      apoio: await (async () => { const r = (await db.q(`SELECT COUNT(*) AS n, COALESCE(SUM(valor_cent),0) AS total FROM @doacoes WHERE empresa_id = $1 AND status = 'confirmada'`, [e.id]))[0]; return { doacoes: num(r.n), total_cent: num(r.total) }; })(),
      maps: e.place_id ? 'https://www.google.com/maps/place/?q=place_id:' + encodeURIComponent(e.place_id) : null };
  });
  route('PATCH', '/api/admin/empresas/:id', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id);
    const v = validaCampos(Object.assign({}, e, body, { telefone: body.telefone !== undefined ? body.telefone : e.telefone, site: body.site !== undefined ? body.site : e.site, cnpj: body.cnpj !== undefined ? body.cnpj : e.cnpj, campanha: body.campanha !== undefined ? body.campanha : e.campanha }), { exigeContato: false });
    /* so confere duplicidade se a edicao mexe nos dados que identificam a empresa: ajustar rede, nota ou status de uma unidade que divide site ou telefone com outra nao pode ser barrado */
    const mexeuId = ['email', 'telefone', 'site', 'cnpj'].some(k => body[k] !== undefined && String(body[k] || '') !== String(e[k] || ''));
    const dup = mexeuId ? await achaDuplicada(db, v, e.id) : null; if (dup) throw new HttpError(409, 'Outro cadastro já usa estes dados: ' + dup.nome, { id: dup.id });
    const sets = [], vals = [], put = (k, x) => { vals.push(x); sets.push(`${k} = $${vals.length}`); };
    ['nome', 'contato_nome', 'contato_cargo', 'email', 'telefone', 'site', 'cidade', 'categoria', 'cnpj', 'campanha'].forEach(k => put(k, v[k]));
    if (body.telefone !== undefined && String(body.telefone || '') !== String(e.telefone || '')) sets.push('wa_invalido = 0');
    if (body.instagram !== undefined) { const u = body.instagram ? redeUrl(body.instagram, 'instagram') : null; if (body.instagram && !u) throw bad('Perfil do Instagram inválido.'); put('instagram', u); }
    if (body.facebook !== undefined) { const u = body.facebook ? redeUrl(body.facebook, 'facebook') : null; if (body.facebook && !u) throw bad('Página do Facebook inválida.'); put('facebook', u); }
    put('site_host', v.site ? hostDe(v.site) : null);
    if (body.nota !== undefined) put('nota', str(body.nota, 600) || null);
    if (body.place_id !== undefined) put('place_id', str(body.place_id, 200) || null);
    if (body.status) { if (!STATUS.includes(body.status)) throw bad('Status inválido.'); if (body.status !== 'suprimida' && await paradaEmpresa(db, e)) throw new HttpError(409, 'Esta empresa pediu para parar. O status não pode ser reaberto.'); put('status', body.status); }
    if (body.precisa_humano !== undefined) put('precisa_humano', body.precisa_humano ? 1 : 0);
    if (body.observacao !== undefined) { const r = parseResumo(e) || { atividade: '', fonte: '', modo: 'manual' }; r.observacao = str(body.observacao, 220); put('resumo', JSON.stringify(r)); }
    await toca(db, e.id, sets.join(', '), vals);
    if (body.telefone !== undefined && !v.telefone) await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE empresa_id = $1 AND canal = 'whatsapp' AND direcao = 'saida' AND status = 'rascunho'`, [e.id]);
    await evento(db, user, 'editar', e.id, { campos: Object.keys(body) });
    return { ok: true };
  });
  // a equipe registra uma autorizacao obtida por outro meio (evento, reuniao, formulario externo), com a evidencia
  route('POST', '/api/admin/empresas/:id/consentimento', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id);
    const canal = body.canal === 'whatsapp' ? 'whatsapp' : body.canal === 'email' ? 'email' : null; if (!canal) throw bad('Informe o canal.');
    if (await paradaEmpresa(db, e)) throw new HttpError(409, 'Esta empresa pediu para parar. Nenhum consentimento novo pode ser registrado.');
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
    const r = await pararEmpresa(db, e, motivo, user, 'equipe');
    await evento(db, user, 'suprimir', e.id, { motivo });
    return { ok: true, ...r };
  });
  route('POST', '/api/admin/empresas/:id/anonimizar', adminOnly, async ({ db, user, params }) => {
    await anonimizarEmpresa(db, await get(db, params.id), user, evento);
    return { ok: true };
  });

  /* ---------- fila de permissao, ajustes, metricas e retencao ---------- */
  const VIAS = ['apresentacao_amigo', 'evento', 'pagina_campanha', 'formulario', 'parceiro', 'ligacao_humana'];
  route('POST', '/api/admin/empresas/:id/permissao', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id); if (!VIAS.includes(body.via)) throw bad('Escolha por onde o convite foi entregue.');
    await toca(db, e.id, 'permissao_via = $1, permissao_em = $2', [body.via, nowIso()]);
    await evento(db, user, 'convite_entregue', e.id, { via: body.via });
    return { ok: true };
  });
  route('GET', '/api/admin/agente/config', adminOnly, async ({ db }) => { const c = await cfgAg(db); return { config: c, criterios: ag.criterios(c.ag_criterios), criterios_padrao: ag.CRITERIOS_PADRAO }; });
  route('PUT', '/api/admin/agente/config', adminOnly, async ({ db, user, body }) => {
    const out = {};
    if (body.fase !== undefined) { if (!['piloto', 'gradual', 'expansao'].includes(body.fase)) throw bad('Fase inválida.'); out.ag_fase = body.fase; }
    if (body.limite_dia !== undefined) { const n = Number(body.limite_dia); if (!Number.isInteger(n) || n < 1 || n > 3000) throw bad('O limite diário deve estar entre 1 e 3000.'); out.ag_limite_dia = String(n); }
    if (body.faq_auto !== undefined) out.ag_faq_auto = body.faq_auto ? '1' : '0';
    if (body.retencao_dias !== undefined) { const n = Number(body.retencao_dias); if (!Number.isInteger(n) || n < 30 || n > 3650) throw bad('A retenção deve estar entre 30 e 3650 dias.'); out.ag_retencao_dias = String(n); }
    if (body.auto !== undefined) out.ag_auto = body.auto ? '1' : '0';
    if (body.exige_permissao !== undefined) out.ag_exige_permissao = body.exige_permissao ? '1' : '0';
    if (body.exige_interacao !== undefined) out.ag_exige_interacao = body.exige_interacao ? '1' : '0';
    if (body.cadastro_auto !== undefined) out.ag_cadastro_auto = body.cadastro_auto ? '1' : '0';
    if (body.aprende !== undefined) out.ag_aprende = body.aprende ? '1' : '0';
    if (body.opiniao_ia !== undefined) out.ag_opiniao_ia = body.opiniao_ia ? '1' : '0';
    if (body.so_com_base !== undefined) out.ag_so_com_base = body.so_com_base ? '1' : '0';
    if (body.rascunhos_dia !== undefined) { const n = Number(body.rascunhos_dia); if (!Number.isInteger(n) || n < 0 || n > 5000) throw bad('O teto diário de rascunhos deve estar entre 0 e 5000.'); out.ag_rascunhos_dia = String(n); }
    if (body.espera_h !== undefined) { const n = Number(body.espera_h); if (!Number.isInteger(n) || n < 0 || n > 720) throw bad('A espera deve estar entre 0 e 720 horas.'); out.ag_espera_h = String(n); }
    if (body.wa_modo !== undefined) { if (!['assistido', 'api'].includes(body.wa_modo)) throw bad('Modo inválido.'); out.ag_wa_modo = body.wa_modo; }
    if (body.juiz_max_wa !== undefined) { const n = Number(body.juiz_max_wa); if (!Number.isInteger(n) || n < 200 || n > 1024) throw bad('O tamanho máximo deve estar entre 200 e 1024 caracteres.'); out.ag_juiz_max_wa = String(n); }
    if (body.recente_h !== undefined) { const n = Number(body.recente_h); if (!Number.isInteger(n) || n < 1 || n > 168) throw bad('"Recente" deve estar entre 1 e 168 horas.'); out.ag_recente_h = String(n); }
    if (body.insta_instituto !== undefined) { const h = ag.handleInsta(body.insta_instituto); if (body.insta_instituto && !h) throw bad('Informe o @ do Instagram oficial do Instituto (letras, números, ponto e sublinhado).'); out.ag_insta_instituto = h || ''; }
    if (body.interacoes_dia !== undefined) { const n = Number(body.interacoes_dia); if (!Number.isInteger(n) || n < 1 || n > 100) throw bad('O limite de empresas novas por dia deve estar entre 1 e 100.'); out.ag_interacoes_dia = String(n); }
    if (body.retencao_auto !== undefined) out.ag_retencao_auto = body.retencao_auto ? '1' : '0';
    if (body.resumo_projeto !== undefined) { const t = str(body.resumo_projeto, 240).replace(/[\r\n]+/g, ' '); if (t.length < 20) throw bad('Descreva o projeto em uma frase (mínimo 20 caracteres).'); out.ag_resumo_projeto = t; }
    if (body.criterios !== undefined) { const cr = ag.criterios(JSON.stringify(body.criterios || {})); out.ag_criterios = JSON.stringify(cr); }
    for (const [k, v] of Object.entries(out)) { await db.q(`DELETE FROM @config WHERE chave = $1`, [k]); await db.q(`INSERT INTO @config (chave, valor) VALUES ($1,$2)`, [k, v]); }
    await evento(db, user, 'config', null, Object.keys(out));
    return { ok: true };
  });
  /* Funil e Kanban: a etapa de cada empresa e DERIVADA dos registros (analise, interacoes, mensagens, doacoes, assinaturas), nunca arrastada
     a mao; por isso o quadro e so de leitura. "Alcancaram" conta quem chegou a etapa ou alem, mesmo que depois tenha parado. */
  route('GET', '/api/admin/funil', adminOnly, async ({ db, query }) => {
    const lim = Math.min(100, Math.max(5, parseInt(query.limite, 10) || 30)), dias = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
    const [emps, ints, saidas, entradas, doas, paradas] = await Promise.all([
      db.q(`SELECT id, nome, cidade, status, site, resumo_em, created_at, updated_at, amigo_id, afinidade, instagram, facebook FROM @empresas WHERE anonimizada = 0`),
      db.q(`SELECT empresa_id, MIN(feita_em) AS p FROM @empresa_interacoes WHERE status = 'feita' GROUP BY empresa_id`),
      db.q(`SELECT empresa_id, MIN(COALESCE(enviada_em, created_at)) AS p FROM @empresa_msgs WHERE direcao = 'saida' AND autor = 'agente' AND status IN ('enviada','entregue','lida') GROUP BY empresa_id`),
      db.q(`SELECT empresa_id, MIN(created_at) AS p FROM @empresa_msgs WHERE direcao = 'entrada' GROUP BY empresa_id`),
      db.q(`SELECT empresa_id, MIN(confirmada_em) AS p, COALESCE(SUM(valor_cent), 0) AS v FROM @doacoes WHERE empresa_id IS NOT NULL AND status = 'confirmada' GROUP BY empresa_id`),
      db.q(`SELECT chave FROM @supressao WHERE canal = 'empresa'`)
    ]);
    const mapa = r => new Map(r.map(x => [x.empresa_id, x])), I = mapa(ints), S = mapa(saidas), R = mapa(entradas), D = mapa(doas), P = new Set(paradas.map(x => x.chave));
    const ETAPAS = [['descoberta', 'Descoberta'], ['analisada', 'Analisada'], ['aproximacao', 'Aproximação'], ['contato', 'Contato enviado'], ['conversa', 'Conversa'], ['amiga', 'Empresa Amiga']];
    const ids = [...new Set(emps.map(e => e.amigo_id).filter(Boolean))], nomes = new Map();
    for (let i = 0; i < ids.length; i += 200) { const lote = ids.slice(i, i + 200); for (const u of await db.q(`SELECT id, nome FROM @users WHERE id IN (${lote.map((_, k) => '$' + (k + 1)).join(',')})`, lote)) nomes.set(u.id, String(u.nome || '').split(' ')[0] || null); }
    const col = ETAPAS.map(([id, nome]) => ({ id, nome, total: 0, alcancaram: 0, cards: [], _t: [] }));
    const enc = { suprimidas: 0, recusadas: 0, paradas: 0 }, t = { a: [], b: [], c: [], d: [], e: [] };
    let apoio = 0;
    for (const e of emps) {
      const i1 = I.get(e.id), s1 = S.get(e.id), r1 = R.get(e.id), d1 = D.get(e.id);
      const idx = (e.status === 'apoiadora' || d1) ? 5 : (r1 || e.status === 'interessada') ? 4 : s1 ? 3 : i1 ? 2 : e.resumo_em ? 1 : 0;
      for (let k = 0; k <= idx; k++) col[k].alcancaram++;
      if (d1) apoio += num(d1.v);
      const ts = [e.created_at, e.resumo_em, i1 && i1.p, s1 && s1.p, r1 && r1.p, d1 && d1.p];
      for (let k = 0; k < 5; k++) if (ts[k] && ts[k + 1] && dias(ts[k], ts[k + 1]) >= 0) col[k + 1]._t.push(dias(ts[k], ts[k + 1]));
      const fechada = P.has(e.id) || e.status === 'suprimida' || e.status === 'recusada';
      if (fechada) { if (P.has(e.id)) enc.paradas++; else if (e.status === 'suprimida') enc.suprimidas++; else enc.recusadas++; continue; }
      col[idx].total++;
      col[idx].cards.push({ id: e.id, nome: e.nome, cidade: e.cidade || '', afinidade: e.afinidade == null ? null : num(e.afinidade), mobilizador: e.amigo_id ? (nomes.get(e.amigo_id) || null) : null, redes: !!(e.instagram || e.facebook), sem_site: !e.site, parado_dias: Math.max(0, Math.floor(dias(e.updated_at || e.created_at, new Date().toISOString()))), _u: e.updated_at || e.created_at });
    }
    const etapas = col.map((c, k) => {
      const med = c._t.length ? Math.round(10 * c._t.reduce((x, y) => x + y, 0) / c._t.length) / 10 : null;
      const ant = k ? col[k - 1].alcancaram : null;
      c.cards.sort((x, y) => (y.afinidade || 0) - (x.afinidade || 0) || String(y._u).localeCompare(String(x._u)));
      return { id: c.id, nome: c.nome, total: c.total, alcancaram: c.alcancaram, conversao_pct: k && ant ? Math.round(1000 * c.alcancaram / ant) / 10 : null, dias_medios: k ? med : null, amostra_tempo: k ? c._t.length : 0, cards: c.cards.slice(0, lim).map(({ _u, ...r }) => r) };
    });
    return { etapas, encerradas: enc, empresas: emps.length, apoio_total_cent: apoio, custo_ia_por_empresa: null,
      avisos: ['A etapa é calculada pelos registros; não dá para arrastar um cartão sem fazer a ação real.', 'Empresa Amiga = empresa com doação confirmada ou status apoiadora; o sistema não tem um passo separado de credenciamento.', 'Custo de IA por empresa ainda não é registrado.'] };
  });
  route('GET', '/api/admin/agente/metricas', adminOnly, async ({ db }) => {
    const n = (sql, p) => db.q(sql, p || []).then(r => num(r[0].c)), d30 = new Date(Date.now() - 30 * 864e5).toISOString();
    const base0 = `FROM @empresas WHERE anonimizada = 0`;
    const m = {
      cadastradas: n(`SELECT COUNT(*) AS c ${base0}`),
      autorizaram: n(`SELECT COUNT(*) AS c ${base0} AND (cons_email_at IS NOT NULL OR cons_whatsapp_at IS NOT NULL)`),
      autorizaram_whatsapp: n(`SELECT COUNT(*) AS c ${base0} AND cons_whatsapp_at IS NOT NULL`),
      aguardando_permissao: n(`SELECT COUNT(*) AS c ${base0} AND cons_email_at IS NULL AND cons_whatsapp_at IS NULL AND status <> 'suprimida' AND origem <> 'whatsapp_entrada'`),
      contatadas: n(`SELECT COUNT(DISTINCT empresa_id) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND autor = 'agente' AND status IN ('enviada','entregue','lida')`),
      responderam: n(`SELECT COUNT(DISTINCT empresa_id) AS c FROM @empresa_msgs WHERE direcao = 'entrada'`),
      interessadas: n(`SELECT COUNT(*) AS c ${base0} AND status IN ('interessada','apoiadora')`),
      apoiadoras: n(`SELECT COUNT(*) AS c ${base0} AND status = 'apoiadora'`),
      apoio_total_cent: n(`SELECT COALESCE(SUM(valor_cent),0) AS c FROM @doacoes WHERE empresa_id IS NOT NULL AND status = 'confirmada'`),
      pediram_para_sair: n(`SELECT COUNT(*) AS c FROM @supressao WHERE motivo IN ('respondeu SAIR','pediu para parar')`),
      entregues: n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND canal = 'whatsapp' AND status IN ('entregue','lida') AND created_at > $1`, [d30]),
      lidas: n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND canal = 'whatsapp' AND status = 'lida' AND created_at > $1`, [d30]),
      falhas_30d: n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE status = 'falhou' AND created_at > $1`, [d30]),
      primeiras_24h: n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE canal = 'whatsapp' AND direcao = 'saida' AND autor = 'agente' AND status IN ('enviada','entregue','lida') AND enviada_em > $1`, [new Date(Date.now() - 864e5).toISOString()])
    };
    { const ks = Object.keys(m), vs = await Promise.all(ks.map(k => m[k])); ks.forEach((k, i) => { m[k] = vs[i]; }); } // consultas independentes: rodam juntas
    m.taxa_saida = m.contatadas ? Math.round(1000 * m.pediram_para_sair / m.contatadas) / 10 : null;
    m.taxa_resposta = m.contatadas ? Math.round(1000 * m.responderam / m.contatadas) / 10 : null;
    return { metricas: m };
  });
  route('GET', '/api/admin/agente/retencao', adminOnly, async ({ db }) => {
    const dias = num((await cfgAg(db)).ag_retencao_dias), corte = new Date(Date.now() - dias * 864e5).toISOString();
    const n = num((await db.q(`SELECT COUNT(*) AS c FROM @empresas WHERE anonimizada = 0 AND status IN ('suprimida','recusada') AND updated_at < $1`, [corte]))[0].c);
    return { dias, elegiveis: n };
  });
  route('POST', '/api/admin/agente/retencao', adminOnly, async ({ db, user }) => {
    const dias = num((await cfgAg(db)).ag_retencao_dias), corte = new Date(Date.now() - dias * 864e5).toISOString();
    const lista = await db.q(`SELECT * FROM @empresas WHERE anonimizada = 0 AND status IN ('suprimida','recusada') AND updated_at < $1 LIMIT 200`, [corte]);
    for (const e of lista) await anonimizarEmpresa(db, e, user, evento);
    await evento(db, user, 'retencao', null, { dias, anonimizadas: lista.length });
    return { ok: true, anonimizadas: lista.length };
  });

  /* ---------- pesquisa permitida, resumo factual e afinidade ---------- */
  async function enriquecerEmpresa(db, e, user) {
    const leitura = await ag.lerSite(e.site);
    const res = await ag.resumir(e, leitura);
    const sc = ag.pontuar(e, leitura, ag.criterios((await cfgAg(db)).ag_criterios));
    await toca(db, e.id, 'resumo = $1, resumo_fonte = $2, resumo_em = $3, resumo_modo = $4, afinidade = $5, afinidade_detalhe = $6', [JSON.stringify({ atividade: res.atividade, observacao: res.observacao, evidencia: res.evidencia || '', redes: leitura.redes, hub: leitura.hub || null, personalizacao: (parseResumo(e) || {}).personalizacao || undefined }), res.fonte, nowIso(), res.modo, sc.total, JSON.stringify(sc.itens)]);
    const ig = redeUrl(ag.escolherPerfil(leitura.redes, e, 'instagram'), 'instagram'), fb = redeUrl(ag.escolherPerfil(leitura.redes, e, 'facebook'), 'facebook');
    if (ig || fb) await toca(db, e.id, 'instagram = COALESCE(instagram, $1), facebook = COALESCE(facebook, $2)', [ig || null, fb || null]);
    await evento(db, user, 'enriquecer', e.id, { fonte: res.fonte, modo: res.modo, afinidade: sc.total });
    return { modo: res.modo, afinidade: sc.total };
  }
  route('POST', '/api/admin/empresas/:id/enriquecer', adminOnly, async ({ db, user, params }) => {
    const e = await get(db, params.id);
    if (!e.site) throw bad('Cadastre o site oficial da empresa para o agente ler.');
    if (await limited(db, 'enr:' + e.id, 6, 3600)) throw new HttpError(429, 'Aguarde um pouco antes de reanalisar esta empresa.');
    let r; try { r = await enriquecerEmpresa(db, e, user); } catch (err) { throw new HttpError(422, err.message || 'Não foi possível ler o site.'); }
    return { ok: true, modo: r.modo, afinidade: r.afinidade };
  });

  /* ---------- fila de aprovacao e envio ---------- */
  /* le o site e as 3 ultimas publicacoes do Instagram (API oficial) e grava a frase de abertura; devolve { ok, frase, base, fonte } ou { ok:false, motivo } */
  /* ---- aprendizado com a equipe: cada decisao na fila vira um registro; a rotina so usa o que a equipe aprovou ou apontou ---- */
  const MOTIVOS_DESC = { tom: 'soar como quem vigia a empresa, bajula ou finge intimidade', generica: 'frases genéricas, que serviriam para qualquer empresa', fato_errado: 'afirmar sobre a empresa algo que o texto lido não diz', portugues: 'erro de concordância e frase quebrada', outro: null };
  const fraseDe = m => { if (m.variante !== 'personalizada') return null; try { const p = JSON.parse(m.params || '[]'); return String(p[1] || '').slice(0, 400) || null; } catch (x) { return null; } };
  async function registrarFb(db, user, m, acao, x) {
    if (!m || m.autor !== 'agente' || m.direcao !== 'saida') return;
    x = x || {}; let nota = null; try { const o = m.opiniao ? JSON.parse(m.opiniao) : null; if (o && o.hash === opiniao.hashTexto(m.texto)) nota = o.nota; } catch (e) { /* sem opiniao */ }
    try { await db.q(`INSERT INTO @msg_feedback (id, msg_id, empresa_id, canal, variante, acao, motivo, frase, antes, depois, opiniao_nota, user_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [uid(), m.id, m.empresa_id, m.canal, m.variante || null, acao, x.motivo || null, fraseDe(m), x.antes || null, x.depois || null, nota, user ? user.id : null, nowIso()]); } catch (e) { /* o registro nunca derruba a acao da equipe */ }
  }
  /* o que a rotina aprende: frases que a equipe aprovou (sem aviso da IA) como regua de tom, e os motivos de descarte que se repetem. Nunca copia fato de outra empresa. */
  async function guiaEquipe(db) {
    if ((await cfgAg(db)).ag_aprende === '0') return null;
    const ap = await db.q(`SELECT frase, opiniao_nota FROM @msg_feedback WHERE acao = 'aprovou' AND frase IS NOT NULL ORDER BY created_at DESC LIMIT 40`);
    if (ap.length < 5) return null;
    const bons = [...new Set(ap.filter(x => x.opiniao_nota !== 'atencao').map(x => x.frase))].slice(0, 3);
    const desde = new Date(Date.now() - 60 * 864e5).toISOString(), cont = {};
    for (const r of await db.q(`SELECT motivo FROM @msg_feedback WHERE acao = 'descartou' AND motivo IS NOT NULL AND created_at >= $1`, [desde])) cont[r.motivo] = (cont[r.motivo] || 0) + 1;
    const evitar = Object.keys(cont).filter(k => MOTIVOS_DESC[k] && cont[k] >= 2).sort((a, b) => cont[b] - cont[a]).map(k => MOTIVOS_DESC[k]);
    return bons.length || evitar.length ? { bons, evitar } : null;
  }
  async function gerarPersonalizacao(db, e, user, forcar) {
    const r0 = parseResumo(e) || { atividade: '', observacao: '' };
    const f0 = r0.personalizacao_falha;
    if (!forcar && f0 && Date.now() - Date.parse(f0.em) < PERSO_RETENTA_DIAS * 864e5) return { ok: false, motivo: f0.motivo, repetida: true };
    const cg = await cfgAg(db); let site = null, posts = [];
    if (e.site) { try { site = await ag.lerSite(e.site); } catch (er) { /* sem site legivel: segue so com o Instagram */ } }
    const h = ag.handleInsta(e.instagram); let igMsg = h ? '' : 'sem Instagram cadastrado';
    if (h) { const m = await require('./social').midiaRecente(h, db); if (m.ok) posts = m.posts; else igMsg = m.msg; }
    const p = await ag.personalizar(e, { site, posts, atividade: r0.atividade, projeto: cg.ag_resumo_projeto, aprendizado: await guiaEquipe(db) });
    if (!p.ok) {
      const motivo = p.motivo + (igMsg ? ' (Instagram: ' + igMsg + ')' : '');
      r0.personalizacao_falha = { em: nowIso(), motivo: motivo.slice(0, 900) }; await toca(db, e.id, 'resumo = $1', [JSON.stringify(r0)]);
      await evento(db, user, 'personalizar_falhou', e.id, { motivo: p.motivo }); return { ok: false, motivo };
    }
    r0.personalizacao = { frase: p.frase, base: p.base, fonte: p.fonte, posts: posts.map(x => ({ permalink: x.permalink, quando: x.quando })), gerada_em: nowIso() }; delete r0.personalizacao_falha;
    await toca(db, e.id, 'resumo = $1', [JSON.stringify(r0)]);
    await evento(db, user, 'personalizar', e.id, { fonte: p.fonte });
    return p;
  }
  /* ---------- tres estilos por canal: Calorosa, Direta e Institucional, com fatos conferidos e o veredito do Juiz ---------- */
  const CANAIS_ESTILO = ['whatsapp', 'comentario', 'email'];
  async function julgarAlternativa(db, e, canal, a) {
    if (canal === 'whatsapp') {
      const ctx = Object.assign(await ctxWa(db, e), { interacao: null, personalizacao: a.frase }), w = ag.parametrosWhatsApp(e, ctx), cg = await cfgAg(db);
      const texto = ag.preencher(w.variante, w.params);
      return { texto, juiz: juiz.julgar({ canal: 'whatsapp', texto, variante: w.variante, params: w.params }, ctx, { primeiroContato: true, max: Number(cg.ag_juiz_max_wa) > 0 ? Number(cg.ag_juiz_max_wa) : undefined }) };
    }
    if (canal === 'comentario') { const texto = ag.comentarioFinal(a.frase); return { texto, juiz: juiz.julgar({ canal: 'comentario', texto }, {}, {}) }; }
    return { texto: a.frase, juiz: juiz.julgar({ canal: 'email', texto: a.frase }, {}, { primeiroContato: true }) };
  }
  route('POST', '/api/admin/empresas/:id/estilos', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id), canal = str(body.canal, 20);
    if (!CANAIS_ESTILO.includes(canal)) throw bad('Escolha o canal: whatsapp, comentario ou email.');
    if (await paradaEmpresa(db, e)) throw new HttpError(409, 'A empresa pediu para parar. Nenhum texto novo para ela.');
    if (await limited(db, 'est:' + e.id + canal, 4, 3600)) throw new HttpError(429, 'Aguarde um pouco antes de gerar os estilos de novo para esta empresa.');
    const cg = await cfgAg(db), r0 = parseResumo(e) || { atividade: '', observacao: '' }; let site = null, posts = [];
    if (e.site) { try { site = await ag.lerSite(e.site); } catch (er) { /* sem site legivel: segue so com o Instagram */ } }
    const h = ag.handleInsta(e.instagram); let igMsg = h ? '' : 'sem Instagram cadastrado';
    if (h) { const m = await require('./social').midiaRecente(h, db); if (m.ok) posts = m.posts; else igMsg = m.msg; }
    const alts = await ag.alternativas(e, { site, posts, atividade: r0.atividade, projeto: cg.ag_resumo_projeto, canal });
    const itens = [];
    for (const a of alts) {
      if (!a.ok) { itens.push({ estilo: a.estilo, nome: a.nome, ok: false, motivo: a.motivo + (igMsg && /Instagram|publica/.test(a.motivo) ? ' (Instagram: ' + igMsg + ')' : '') }); continue; }
      const j = await julgarAlternativa(db, e, canal, a);
      itens.push({ estilo: a.estilo, nome: a.nome, ok: true, frase: a.frase, texto: j.texto, fatos: a.fatos, fonte: a.fonte, juiz: j.juiz });
    }
    r0.estilos = Object.assign({}, r0.estilos, { [canal]: { gerada_em: nowIso(), itens } });
    await toca(db, e.id, 'resumo = $1', [JSON.stringify(r0)]);
    await evento(db, user, 'estilos_gerados', e.id, { canal, ok: itens.filter(x => x.ok).length, aprovadas_juiz: itens.filter(x => x.ok && x.juiz.aprovado).length });
    return { canal, itens };
  });
  route('POST', '/api/admin/empresas/:id/estilos/escolher', adminOnly, async ({ db, user, params, body }) => {
    const e = await get(db, params.id), canal = str(body.canal, 20), estilo = str(body.estilo, 20);
    if (!CANAIS_ESTILO.includes(canal) || !ag.ESTILOS[estilo]) throw bad('Canal ou estilo inválido.');
    if (await paradaEmpresa(db, e)) throw new HttpError(409, 'A empresa pediu para parar.');
    const r0 = parseResumo(e) || {}, grupo = r0.estilos && r0.estilos[canal], a = grupo && grupo.itens.find(x => x.estilo === estilo && x.ok);
    if (!a) throw new HttpError(409, 'Gere os três estilos primeiro, e escolha um que tenha saído.');
    /* o Juiz confere de novo na hora de escolher: reprovada nao pode ser usada */
    const j = (await julgarAlternativa(db, e, canal, a)).juiz;
    if (!j.aprovado) throw new HttpError(422, juiz.resumo(j) + ' ' + j.motivos.map(x => x.detalhe).join(' '), { codigo: 'juiz', juiz: j });
    let aviso = null;
    if (canal === 'whatsapp') {
      r0.personalizacao = { frase: a.frase, base: [], fonte: a.fonte, posts: [], estilo, fatos: a.fatos, gerada_em: nowIso() }; delete r0.personalizacao_falha;
      const ja = num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE empresa_id = $1 AND canal = 'whatsapp' AND direcao = 'saida' AND status IN ('rascunho','aprovada')`, [e.id]))[0].c);
      if (ja) aviso = 'Já existe uma mensagem de WhatsApp na fila com a abertura antiga. Descarte e gere outro rascunho para usar esta.';
    } else if (canal === 'comentario') {
      const up = await db.q(`SELECT id FROM @empresa_interacoes WHERE empresa_id = $1 AND rede = 'instagram' AND tipo = 'comentar' AND status = 'pendente'`, [e.id]);
      if (!up.length) throw new HttpError(409, 'Não há comentário pendente para esta empresa. O texto só pode ser trocado antes de a equipe comentar.');
      await db.q(`UPDATE @empresa_interacoes SET texto = $1 WHERE empresa_id = $2 AND rede = 'instagram' AND tipo = 'comentar' AND status = 'pendente'`, [ag.comentarioFinal(a.frase), e.id]);
    } else { r0.email_abertura = { texto: a.frase, estilo, em: nowIso() }; }
    r0.estilos[canal].escolhido = { estilo, em: nowIso(), por: user && user.id || null };
    await toca(db, e.id, 'resumo = $1', [JSON.stringify(r0)]);
    await evento(db, user, 'estilo_escolhido', e.id, { canal, estilo });
    return { ok: true, aviso };
  });
  route('POST', '/api/admin/empresas/:id/personalizar', adminOnly, async ({ db, user, params }) => {
    const e = await get(db, params.id);
    if (await limited(db, 'pers:' + e.id, 6, 3600)) throw new HttpError(429, 'Aguarde um pouco antes de refazer a personalização desta empresa.');
    const r = await gerarPersonalizacao(db, e, user, true);
    if (!r.ok) throw new HttpError(422, r.motivo);
    return { ok: true, frase: r.frase, base: r.base, fonte: r.fonte };
  });
  async function criarRascunho(db, e0, canal, user, opts) {
    const e = comObs(e0);
    const p = await podeContatar(db, e, canal); if (!p.ok) throw new HttpError(409, p.motivo);
    for (const velho of await db.q(`SELECT * FROM @empresa_msgs WHERE empresa_id = $1 AND canal = $2 AND status = 'rascunho' AND direcao = 'saida'`, [e.id, canal])) await registrarFb(db, user, velho, 'outra_versao');
    await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE empresa_id = $1 AND canal = $2 AND status IN ('rascunho','aprovada') AND direcao = 'saida'`, [e.id, canal]);
    const id = uid(); let texto, assunto = null;
    const resumoProj = (await cfgAg(db)).ag_resumo_projeto;
    let variante = null, params = null, generico = false, motivoGen = null;
    if (canal === 'whatsapp') {
      const ctx = await ctxWa(db, e);
      /* a primeira mensagem tem de ser personalizada: ou a equipe fez a interacao real na publicacao, ou ha frase conferida no site/Instagram */
      if (ag.variante(ctx) === 'sem' && !ctx.personalizacao && process.env.AG_PERSONALIZACAO_OFF !== '1') {
        const g = await gerarPersonalizacao(db, e, user, false);
        if (!g.ok && !(opts && opts.generico)) throw new HttpError(409, 'Sem base para personalizar a mensagem: ' + g.motivo, { codigo: 'sem_personalizacao' });
        if (g.ok) ctx.personalizacao = g.frase; else { generico = true; motivoGen = g.motivo; }
      }
      if (!ctx.instaInstituto) throw new HttpError(409, 'Cadastre o @ oficial do Instagram do Instituto em Ajustes (menu 11): a mensagem de abordagem o cita.', { codigo: 'sem_insta' });
      const w = ag.parametrosWhatsApp(e, ctx); variante = w.variante; params = JSON.stringify(w.params); texto = ag.preencher(variante, w.params);
    } else { const m = ag.textoEmail(e, base(), resumoProj); texto = m.texto; assunto = m.assunto; }
    /* congela a evidencia da abertura no proprio rascunho: frase, fatos e data da leitura (a ficha pode ser refeita depois sem tirar a mensagem da fila) */
    let ancora = null;
    if (canal === 'whatsapp' && variante === 'personalizada') {
      const pz = (parseResumo(await get(db, e.id)) || {}).personalizacao || {};
      ancora = JSON.stringify({ frase: String(params && JSON.parse(params)[1] || ''), fatos: (pz.fatos || []).map(x => x && x.texto ? x.texto : x).slice(0, 3), em: pz.gerada_em || nowIso() });
    }
    await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, assunto, status, autor, created_at, variante, params, ancora) VALUES ($1,$2,$3,'saida',$4,$5,'rascunho','agente',$6,$7,$8,$9)`, [id, e.id, canal, texto, assunto, nowIso(), variante, params, ancora]);
    if (e.status === 'nova') await toca(db, e.id, `status = 'em_analise'`, []);
    await evento(db, user, 'rascunho', e.id, { canal });
    const jz = await julgarMsg(db, await get(db, e.id), { canal, texto, assunto, variante, params }); /* ficha recarregada: a frase gerada agora ha pouco so esta no banco, nao em `e` */
    if (!jz.aprovado) await evento(db, user, 'juiz_reprovou', e.id, { msg: id, motivos: jz.motivos.map(x => x.codigo) });
    return { id, juiz: jz, generico, motivo_generico: motivoGen };
  }
  route('POST', '/api/admin/empresas/:id/rascunho', adminOnly, async ({ db, user, params, body }) => criarRascunho(db, await get(db, params.id), body.canal === 'email' ? 'email' : 'whatsapp', user));
  const getMsg = async (db, id) => { const m = (await db.q(`SELECT * FROM @empresa_msgs WHERE id = $1`, [id]))[0]; if (!m) throw new HttpError(404, 'Mensagem não encontrada.'); return m; };
  route('PATCH', '/api/admin/empresa-msgs/:id', adminOnly, async ({ db, user, params, body }) => {
    const m = await getMsg(db, params.id);
    if (m.canal !== 'email' || m.status !== 'rascunho') throw new HttpError(409, 'Só rascunhos de e-mail podem ser editados. O WhatsApp usa o modelo aprovado pela Meta.');
    const texto = str(body.texto, 4000); if (texto.length < 20) throw bad('Texto muito curto.');
    if (texto !== m.texto) await registrarFb(db, user, m, 'editou', { antes: m.texto.slice(0, 4000), depois: texto });
    await db.q(`UPDATE @empresa_msgs SET texto = $1, assunto = $2 WHERE id = $3`, [texto, str(body.assunto, 200) || m.assunto, m.id]);
    await evento(db, user, 'editar_msg', m.empresa_id, { msg: m.id });
    return { ok: true, juiz: await julgarMsg(db, await get(db, m.empresa_id), { ...m, texto, assunto: str(body.assunto, 200) || m.assunto }) };
  });
  /* cancela rascunhos de WhatsApp que nao podem sair (sem telefone de celular, fixo, lista de saida, pediu para parar). Nada e enviado. Roda em lotes ate o prazo. */
  route('POST', '/api/admin/rascunhos/limpar-sem-whatsapp', adminOnly, async ({ db, user }) => {
    const ate = Date.now() + 40000, rows = await db.q(`SELECT m.id, m.empresa_id, e.telefone, e.cons_whatsapp_numero, COALESCE(e.wa_invalido, 0) AS wa_invalido FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.canal = 'whatsapp' AND m.direcao = 'saida' AND m.status = 'rascunho' ORDER BY m.created_at LIMIT 5000`);
    const semNumero = rows.filter(r => !(r.cons_whatsapp_numero || (r.telefone && wa.normTel(r.telefone))) || Number(r.wa_invalido) === 1).map(r => r.id);
    let canceladas = 0;
    for (let i = 0; i < semNumero.length; i += 500) {
      const lote = semNumero.slice(i, i + 500);
      await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE status = 'rascunho' AND id IN (${lote.map((_, k) => '$' + (k + 1)).join(',')})`, lote);
      canceladas += lote.length;
    }
    const restantes = rows.filter(r => !semNumero.includes(r.id));
    for (const r of restantes) {
      if (Date.now() > ate) break;
      const e = await get(db, r.empresa_id);
      if (!(await podeContatar(db, e, 'whatsapp')).ok) { await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE id = $1 AND status = 'rascunho'`, [r.id]); canceladas++; }
    }
    const restam = num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE canal = 'whatsapp' AND direcao = 'saida' AND status = 'rascunho'`))[0].c);
    await evento(db, user, 'rascunhos_limpeza_whatsapp', null, { canceladas, restam });
    return { canceladas, restam };
  });
  route('POST', '/api/admin/empresa-msgs/:id/descartar', adminOnly, async ({ db, user, params, body }) => {
    const m = await getMsg(db, params.id);
    if (['rascunho', 'aprovada'].includes(m.status)) await registrarFb(db, user, m, 'descartou', { motivo: body && Object.prototype.hasOwnProperty.call(MOTIVOS_DESC, body.motivo) ? body.motivo : null });
    await db.q(`UPDATE @empresa_msgs SET status = 'cancelada' WHERE id = $1 AND status IN ('rascunho','aprovada')`, [m.id]);
    await evento(db, user, 'descartar', m.empresa_id, { msg: m.id });
    return { ok: true };
  });
  async function enviarWhatsApp(db, e0, m, user) {
    const e = comObs(e0);
    const p = await podeContatar(db, e, 'whatsapp'); if (!p.ok) throw new HttpError(409, p.motivo);
    if (!wa.configurado()) throw new HttpError(503, 'WhatsApp Business ainda não está configurado (faltam credenciais da Meta). A mensagem ficou aprovada.');
    if (await limited(db, 'wa1:' + e.id, 2, 86400)) throw new HttpError(429, 'Limite de mensagens iniciais para esta empresa atingido hoje.');
    const cg = await cfgAg(db), hoje = await usadasHoje(db);
    if (hoje >= num(cg.ag_limite_dia)) throw new HttpError(429, `Limite diário de ${cg.ag_limite_dia} primeiras mensagens atingido (fase ${cg.ag_fase}). A mensagem continua na fila, sem envio.`);
    let r;
    if (!m.variante || !m.params) throw new HttpError(409, 'Este rascunho é de um modelo antigo. Gere um novo rascunho.');
    /* o texto aprovado e o texto enviado sao o mesmo: nada e reescrito aqui. Se a situacao da empresa mudou, o rascunho nao sai: gera-se outro */
    let variante = m.variante, params; try { params = JSON.parse(m.params); } catch (er) { params = []; }
    if (variante === 'recente' && ag.variante(await ctxWa(db, e)) !== 'recente') throw new HttpError(409, 'A situação da empresa mudou desde o rascunho: a abertura não é mais "recente". Gere um novo rascunho.');
    if (!params.every(x => String(x || '').trim())) throw new HttpError(409, 'Faltam dados da mensagem (perfil, publicação ou @ do Instituto). Gere um novo rascunho.');
    /* reserva antes da chamada a Meta: a mensagem sai de rascunho/aprovada para "enviando" e conta na cota; dois envios ao mesmo tempo nao passam */
    const reserva = await db.q(`UPDATE @empresa_msgs SET status = 'enviando', enviada_em = $1 WHERE id = $2 AND status IN ('rascunho','aprovada') RETURNING id`, [nowIso(), m.id]);
    if (!reserva.length) throw new HttpError(409, 'Esta mensagem já foi enviada ou está sendo enviada.');
    try { r = await wa.enviarTemplate(numeroWa(e), params, variante); }
    catch (err) { await db.q(`UPDATE @empresa_msgs SET status = 'falhou', erro = $1 WHERE id = $2`, [String(err.message).slice(0, 300), m.id]); await evento(db, user, 'wa_falha', e.id, { msg: m.id, erro: err.message }); throw new HttpError(502, 'A WhatsApp Business Platform recusou o envio: ' + err.message); }
    await db.q(`UPDATE @empresa_msgs SET status = 'enviada', wa_id = $1, enviada_em = $2 WHERE id = $3`, [r.id || null, nowIso(), m.id]);
    if (['nova', 'em_analise', 'aprovada'].includes(e.status)) await toca(db, e.id, `status = 'contatada'`, []);
    await evento(db, user, 'wa_enviada', e.id, { msg: m.id });
  }
  /* ---------- envio assistido: o sistema prepara, a equipe envia pelo proprio WhatsApp do Instituto ---------- */
  const horaSP = () => Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
  const enviadasHoje = usadasHoje;
  /* so para consultas que apenas leem: a mesma pergunta (ex.: configuracao) vai ao banco uma vez por requisicao */
  const soLeitura = db => { const feitas = new Map(); return Object.assign({}, db, { q: (t, p = []) => { const k = t + JSON.stringify(p); if (!feitas.has(k)) feitas.set(k, db.q(t, p)); return feitas.get(k); } }); };
  const FILA_JUNTAS = 10;
  route('GET', '/api/admin/envio/fila', adminOnly, async ({ db: banco }) => {
    const db = soLeitura(banco);
    const cg = await cfgAg(db), limite = num(cg.ag_limite_dia), usadas = await enviadasHoje(db), restante = Math.max(0, limite - usadas);
    const rows = await db.q(`SELECT m.* FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.canal = 'whatsapp' AND m.direcao = 'saida' AND m.status = 'aprovada' AND m.autor = 'agente' AND e.anonimizada = 0 ORDER BY m.created_at LIMIT 100`);
    /* confere varias ao mesmo tempo: uma a uma, 100 mensagens passavam dos 60 s da funcao. A ordem da fila e mantida */
    const conferir = async m => {
      const e = await get(db, m.empresa_id), numero = numeroWa(e), p = await podeContatar(db, e, 'whatsapp');
      const base = { id: m.id, empresa_id: e.id, empresa: e.nome, telefone: numero ? '+' + numero : '' };
      if (!p.ok) return { ...base, ok: false, motivo: p.motivo };
      if (!m.variante || !m.params) return { ...base, ok: false, motivo: 'Rascunho de modelo antigo. Descarte e gere outro.' };
      let params; try { params = JSON.parse(m.params); } catch (er) { params = []; }
      if (!params.every(x => String(x || '').trim())) return { ...base, ok: false, motivo: 'Faltam dados da mensagem (perfil, publicação ou @ do Instituto). Descarte e gere outro.' };
      /* a fila mostra exatamente o texto aprovado; nada e reescrito. Situacao mudou: nao sai, gera-se outro rascunho */
      if (m.variante === 'recente' && ag.variante(await ctxWa(db, e)) !== 'recente') return { ...base, ok: false, motivo: 'A situação da empresa mudou: a abertura não é mais "recente". Descarte e gere outro rascunho.' };
      /* o template enviado sai dos parametros: o Juiz confere o texto que de fato sairia, e ele precisa ser o aprovado */
      const texto = ag.preencher(m.variante, params);
      const jzF = await julgarMsg(db, e, { ...m, texto });
      if (!juizLibera(m, jzF)) return { ...base, ok: false, motivo: juiz.resumo(jzF), juiz: jzF };
      if (texto !== m.texto) return { ...base, ok: false, motivo: 'O texto que sairia não é o aprovado. Descarte e gere outro rascunho.' };
      return { ...base, ok: true, texto, link: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` };
    };
    const itens = [];
    for (let k = 0; k < rows.length; k += FILA_JUNTAS) itens.push(...await Promise.all(rows.slice(k, k + FILA_JUNTAS).map(conferir)));
    let livres = 0; for (const x of itens) if (x.ok) x.liberado = livres++ < restante;
    return { modo: modoWa(cg), itens, enviadas_hoje: usadas, limite, restante, horario_ok: horaSP() >= 8 && horaSP() < 20 };
  });
  /* ---------- divulgacao: mensagem unica com imagem para quem ja recebeu a primeira mensagem pela API ----------
     So sai por toque da equipe, em lotes; nada aqui e chamado pela rotina diaria. */
  const DIV = { variante: 'divulgacao_residencial', modelo: 'apoio_residencial_amparo_v1', imagem: '/midia/apoio-residencial.jpg', juntas: 10,
    texto: 'Quem sabe cuidar decidiu cuidar de mais gente.\n\nOlá! O Bem Me Care Residencial Sênior agora apoia o Ninguém Sem Amparo, programa do Instituto Bem Me Care para acolher idosos em situação de abandono.\n\nVocê pode ajudar doando ou compartilhando: https://institutobemmecare.com.br\n\nPara não receber mais mensagens, responda SAIR.' };
  /* uma linha por numero; fica de fora quem ja recebeu esta divulgacao (envio que a Meta recusou so volta depois de 24 h) */
  async function publicoDivulgacao(db) {
    const rows = await db.q(`SELECT e.id, MIN(m.enviada_em) AS primeira FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.canal = 'whatsapp' AND m.direcao = 'saida' AND m.status IN ('enviada','entregue','lida') AND m.wa_id IS NOT NULL AND COALESCE(m.variante, '') <> $1 AND e.anonimizada = 0 AND e.status NOT IN ('suprimida','recusada')
      AND NOT EXISTS (SELECT 1 FROM @empresa_msgs d WHERE d.empresa_id = e.id AND d.variante = $1 AND (d.status <> 'falhou' OR d.created_at > $2)) GROUP BY e.id ORDER BY primeira`, [DIV.variante, new Date(Date.now() - 864e5).toISOString()]);
    return rows.map(r => r.id);
  }
  route('GET', '/api/admin/divulgacao', adminOnly, async ({ db }) => {
    const cg = await cfgAg(db), usadas = await usadasHoje(db);
    return { modelo: DIV.modelo, imagem: DIV.imagem, texto: DIV.texto, pendentes: (await publicoDivulgacao(db)).length, restante: Math.max(0, num(cg.ag_limite_dia) - usadas), modo: modoWa(cg), horario_ok: horaSP() >= 8 && horaSP() < 20 };
  });
  route('POST', '/api/admin/divulgacao/enviar', adminOnly, async ({ db, user, body }) => {
    if (!body || body.confirmar !== true) throw bad('Confirme o envio.');
    const cg = await cfgAg(db);
    if (modoWa(cg) !== 'api') throw new HttpError(409, 'O envio pela API do WhatsApp não está ligado.');
    const restante = Math.max(0, num(cg.ag_limite_dia) - (await usadasHoje(db)));
    if (!restante) throw new HttpError(429, 'Limite diário de mensagens atingido.');
    const ate = Date.now() + 35000, maximo = Math.min(restante, Math.max(1, Math.floor(num(body.maximo)) || restante));
    let enviadas = 0, falhas = 0, puladas = 0, erro = null, parou = false;
    const um = async eid => {
      const e = await get(db, eid), numero = numeroWa(e);
      if (!numero || !(await podeContatar(db, e, 'whatsapp')).ok) { puladas++; return null; }
      /* o identificador sai do numero: o mesmo telefone nunca recebe duas vezes, mesmo com duas fichas ou duas telas abertas */
      const id = 'divulg:' + numero;
      try { await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, aprovado_por, created_at, enviada_em, variante) VALUES ($1,$2,'whatsapp','saida',$3,'enviando','agente',$4,$5,$5,$6)`, [id, e.id, DIV.texto, user.id, nowIso(), DIV.variante]); }
      catch (x) {
        if (!isUnique(x)) throw x;
        const volta = await db.q(`UPDATE @empresa_msgs SET status = 'enviando', erro = NULL, created_at = $1, enviada_em = $1 WHERE id = $2 AND status = 'falhou' RETURNING id`, [nowIso(), id]);
        if (!volta.length) { puladas++; return null; }
      }
      try {
        const r = await wa.enviarTemplateImagem(numero, DIV.modelo, base() + DIV.imagem);
        await db.q(`UPDATE @empresa_msgs SET status = 'enviada', wa_id = $1 WHERE id = $2`, [r.id || null, id]);
        await evento(db, user, 'wa_enviada', e.id, { msg: id, divulgacao: true });
        enviadas++; return true;
      } catch (err) {
        /* sem resposta da Meta nao se sabe se saiu: fica "enviando" e nao e reenviada */
        if (err.status !== 0) await db.q(`UPDATE @empresa_msgs SET status = 'falhou', erro = $1 WHERE id = $2`, [String(err.message).slice(0, 300), id]);
        await evento(db, user, 'wa_falha', e.id, { msg: id, erro: err.message });
        falhas++; erro = err.message; if (err.status === 429) parou = true;
        return false;
      }
    };
    const fila = await publicoDivulgacao(db);
    for (let k = 0; k < fila.length && !parou && enviadas < maximo && Date.now() < ate;) {
      const grupo = fila.slice(k, k + Math.min(DIV.juntas, maximo - enviadas)); k += grupo.length;
      const r = (await Promise.all(grupo.map(um))).filter(x => x !== null);
      /* um numero com problema nao para o lote; um grupo inteiro recusado (modelo, credencial, cobranca) para */
      if (r.length && !r.some(Boolean)) parou = true;
    }
    return { enviadas, falhas, puladas, erro, parou, pendentes: (await publicoDivulgacao(db)).length };
  });
  route('POST', '/api/admin/envio/:id/enviei', adminOnly, async ({ db, user, params }) => {
    const m = await getMsg(db, params.id);
    if (m.canal !== 'whatsapp' || m.direcao !== 'saida' || m.status !== 'aprovada') throw new HttpError(409, 'Esta mensagem não está na fila de envio.');
    const e = await get(db, m.empresa_id), p = await podeContatar(db, e, 'whatsapp'); if (!p.ok) throw new HttpError(409, p.motivo);
    await db.q(`UPDATE @empresa_msgs SET status = 'enviada', enviada_em = $1, erro = NULL WHERE id = $2 AND status = 'aprovada'`, [nowIso(), m.id]);
    if (['nova', 'em_analise', 'aprovada'].includes(e.status)) await toca(db, e.id, `status = 'contatada'`, []);
    await evento(db, user, 'wa_enviada_assistida', e.id, { msg: m.id });
    return { ok: true };
  });
  route('POST', '/api/admin/envio/:id/parar', adminOnly, async ({ db, user, params }) => {
    const m = await getMsg(db, params.id), e = await get(db, m.empresa_id), numero = numeroWa(e);
    await suprimir(db, 'whatsapp', numero, 'respondeu SAIR');
    await pararEmpresa(db, e, 'respondeu SAIR', user, 'equipe (resposta colada)');
    await evento(db, user, 'sair_registrado', e.id, { canal: 'whatsapp' });
    return { ok: true };
  });
  route('POST', '/api/admin/empresa-msgs/:id/aprovar', adminOnly, async ({ db, user, params, body }) => {
    const m = await getMsg(db, params.id), e = await get(db, m.empresa_id);
    if (m.direcao !== 'saida' || !['rascunho', 'aprovada'].includes(m.status)) throw new HttpError(409, 'Esta mensagem não está na fila.');
    if (m.autor === 'agente') {
      const jz = await julgarMsg(db, e, m);
      if (!jz.aprovado) {
        if (body && body.mesmo_assim === true && !juizDuro(jz)) {
          const cods = jz.motivos.map(x => x.codigo);
          await db.q(`UPDATE @empresa_msgs SET juiz_ignorado = $1 WHERE id = $2`, [JSON.stringify({ por: user.id, em: nowIso(), motivos: cods }), m.id]);
          m.juiz_ignorado = '1';
          await evento(db, user, 'juiz_ignorado', e.id, { msg: m.id, motivos: cods });
        } else { await evento(db, user, 'juiz_barrou', e.id, { msg: m.id, motivos: jz.motivos.map(x => x.codigo) }); throw barraJuiz(jz); }
      }
    }
    /* sem cota de hoje, nada muda: a mensagem fica como rascunho, e nao aprovada-sem-envio */
    if (m.canal === 'whatsapp' && body.enviar !== false && modoWa(await cfgAg(db)) === 'api') {
      const pcA = await podeContatar(db, e, 'whatsapp'); if (!pcA.ok) throw new HttpError(409, pcA.motivo);
      const cgA = await cfgAg(db);
      if ((await usadasHoje(db)) >= num(cgA.ag_limite_dia)) throw new HttpError(429, `Limite diário de ${cgA.ag_limite_dia} primeiras mensagens atingido. Nada foi aprovado: a mensagem segue como rascunho.`);
    }
    if (m.status === 'rascunho') await registrarFb(db, user, m, 'aprovou');
    await db.q(`UPDATE @empresa_msgs SET status = 'aprovada', aprovado_por = $1 WHERE id = $2`, [user.id, m.id]);
    await evento(db, user, 'aprovar', e.id, { msg: m.id, canal: m.canal });
    if (m.canal === 'whatsapp' && body.enviar !== false) {
      if (modoWa(await cfgAg(db)) === 'assistido') {
        const p = await podeContatar(db, e, 'whatsapp');
        if (!p.ok) { await db.q(`UPDATE @empresa_msgs SET status = 'rascunho', aprovado_por = NULL WHERE id = $1`, [m.id]); throw new HttpError(409, p.motivo); }
        return { ok: true, enviada: false, assistido: true };
      }
      await enviarWhatsApp(db, e, m, user); return { ok: true, enviada: true };
    }
    return { ok: true, enviada: false };
  });
  /* ---- aprovar em lote: a equipe vê exatamente o que será enviado e confirma com um toque ---- */
  const dnaL = require('./dna'), socL = require('./social');
  async function elegiveisLote(db) {
    const itens = [];
    const em = await db.q(`SELECT m.id, m.texto, e.id AS eid, e.nome FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.direcao = 'saida' AND m.status = 'rascunho' AND m.canal = 'whatsapp' AND m.autor = 'agente' AND e.anonimizada = 0 AND e.precisa_humano = 0 ORDER BY COALESCE(e.prior_reg,0) DESC, COALESCE(e.grande_rede,0) ASC, COALESCE(e.prop_alta,0) DESC, m.created_at LIMIT 15`);
    for (const m of em) { const e = await get(db, m.eid); const p = await podeContatar(db, e, 'whatsapp'); const jzL = p.ok ? await julgarMsg(db, e, (await db.q(`SELECT * FROM @empresa_msgs WHERE id = $1`, [m.id]))[0]) : null; if (p.ok && jzL.aprovado) itens.push({ tipo: 'empresa', id: m.id, titulo: m.nome, texto: m.texto, canal: 'WhatsApp para empresa' }); }
    const sm = await db.q(`SELECT id, autor_nome, plataforma, tipo, texto, resposta, categoria, prioridade FROM @social_msgs WHERE status = 'analisada' AND origem = 'meta' AND precisa_humano = 0 ORDER BY created_at LIMIT 40`);
    for (const m of sm) {
      const r = String(m.resposta || '').trim();
      if (!r || m.prioridade === 'alta' || ['spam', 'critica_suporte'].includes(m.categoria) || dnaL.respostaProibida(r) || dnaL.temDadoSensivel(m.texto) || socL.urlsForaDoSite(r).length) continue;
      itens.push({ tipo: 'social', id: m.id, titulo: (m.autor_nome || 'Pessoa') + ' · ' + m.plataforma + (m.tipo === 'dm' ? ' (mensagem)' : ' (comentário)'), texto: r, original: m.texto, canal: 'Resposta nas redes' });
      if (itens.filter(x => x.tipo === 'social').length >= 15) break;
    }
    return itens;
  }
  /* segunda opiniao da IA: so sinaliza. Guardada na mensagem; vale enquanto o texto for o mesmo */
  const opiniaoGuardada = m => { try { const o = m.opiniao ? JSON.parse(m.opiniao) : null; return o && o.hash === opiniao.hashTexto(m.texto) ? { nota: o.nota, pontos: o.pontos || [], em: o.em } : null; } catch (x) { return null; } };
  route('POST', '/api/admin/empresa-msgs/:id/opiniao', adminOnly, async ({ db, user, params, body }) => {
    const m = await getMsg(db, params.id);
    if (m.direcao !== 'saida' || !['rascunho', 'aprovada'].includes(m.status)) throw new HttpError(409, 'Só mensagens a enviar têm segunda opinião.');
    if ((await cfgAg(db)).ag_opiniao_ia === '0') return { desligada: true, opiniao: null };
    const guardada = opiniaoGuardada(m); if (guardada && !(body && body.refazer)) return { opiniao: guardada, guardada: true };
    const e = await get(db, m.empresa_id), r0 = parseResumo(e) || {}, pers = r0.personalizacao || {};
    const o = await opiniao.opinar({ canal: m.canal, texto: m.texto }, { frase: m.variante === 'personalizada' ? pers.frase : '', atividade: r0.atividade, fatos: (pers.fatos || []).map(x => x && x.texto ? x.texto : x) });
    if (!o.ok) return { opiniao: null, indisponivel: true, motivo: o.motivo };
    const reg = { nota: o.nota, pontos: o.pontos, hash: o.hash, em: nowIso() };
    await db.q(`UPDATE @empresa_msgs SET opiniao = $1 WHERE id = $2`, [JSON.stringify(reg), m.id]);
    await evento(db, user, 'opiniao_ia', e.id, { msg: m.id, nota: o.nota, pontos: o.pontos.map(x => x.tipo) });
    return { opiniao: { nota: o.nota, pontos: o.pontos, em: reg.em } };
  });
  /* ---- lembrete de retomada: quem disse "agora nao" volta para a equipe na data combinada; so lembra, nunca envia ---- */
  const RET_COND = "r.status = 'aberta' AND r.devida_em <= $1 AND e.anonimizada = 0 AND e.status NOT IN ('suprimida','recusada','apoiadora') AND NOT EXISTS (SELECT 1 FROM @supressao s WHERE s.canal = 'empresa' AND s.chave = e.id) AND NOT EXISTS (SELECT 1 FROM @empresa_msgs m WHERE m.empresa_id = e.id AND m.direcao = 'entrada' AND m.created_at > r.created_at)";
  route('GET', '/api/admin/retomadas', adminOnly, async ({ db }) => {
    const agora = nowIso();
    const rows = await db.q(`SELECT r.id AS rid, r.empresa_id, r.msg_id, r.devida_em, r.created_at AS pedida_em FROM @retomadas r JOIN @empresas e ON e.id = r.empresa_id WHERE ${RET_COND} ORDER BY r.devida_em LIMIT 60`, [agora]);
    const itens = [];
    for (const r of rows) {
      const e = await get(db, r.empresa_id); if (await paradaEmpresa(db, e)) continue;
      const m = r.msg_id ? (await db.q(`SELECT texto, classe_info FROM @empresa_msgs WHERE id = $1`, [r.msg_id]))[0] : null; let info = {}; try { info = JSON.parse((m && m.classe_info) || '{}'); } catch (x) { info = {}; }
      itens.push({ id: r.rid, empresa_id: e.id, empresa: e.nome, cidade: e.cidade || null, telefone: e.telefone || null, contato: e.contato_nome || null, devida_em: r.devida_em, dias_atraso: Math.max(0, Math.floor((Date.now() - Date.parse(r.devida_em)) / 864e5)), pedida_em: r.pedida_em, resposta: m ? String(m.texto).slice(0, 300) : '', resumo: info.resumo || '' });
    }
    const prox = await db.q(`SELECT MIN(r.devida_em) AS d, COUNT(*) AS c FROM @retomadas r JOIN @empresas e ON e.id = r.empresa_id WHERE r.status = 'aberta' AND r.devida_em > $1 AND e.anonimizada = 0`, [agora]);
    return { itens, total: itens.length, aguardando_data: num(prox[0].c), proxima_em: prox[0].d || null };
  });
  const fechaRetomada = (acao) => async ({ db, user, params, body }) => {
    const r = (await db.q(`SELECT * FROM @retomadas WHERE id = $1`, [params.id]))[0];
    if (!r) throw new HttpError(404, 'Lembrete não encontrado.'); if (r.status !== 'aberta') throw new HttpError(409, 'Este lembrete já foi resolvido.');
    if (acao === 'adiar') {
      const dias = Math.max(7, Math.min(365, Number(body && body.dias) || 30));
      await db.q(`UPDATE @retomadas SET devida_em = $1 WHERE id = $2`, [new Date(Date.now() + dias * 864e5).toISOString(), r.id]);
      await evento(db, user, 'retomada_adiada', r.empresa_id, { retomada: r.id, dias }); return { ok: true, dias };
    }
    await db.q(`UPDATE @retomadas SET status = $1, resolvida_em = $2, nota = $3 WHERE id = $4`, [acao === 'feita' ? 'feita' : 'encerrada', nowIso(), str(body && body.nota, 300) || null, r.id]);
    await evento(db, user, acao === 'feita' ? 'retomada_feita' : 'retomada_encerrada', r.empresa_id, { retomada: r.id }); return { ok: true };
  };
  route('POST', '/api/admin/retomadas/:id/feita', adminOnly, fechaRetomada('feita'));
  route('POST', '/api/admin/retomadas/:id/adiar', adminOnly, fechaRetomada('adiar'));
  route('POST', '/api/admin/retomadas/:id/encerrar', adminOnly, fechaRetomada('encerrar'));
  route('GET', '/api/admin/aprendizado', adminOnly, async ({ db }) => {
    const desde = new Date(Date.now() - 30 * 864e5).toISOString();
    const rows = await db.q(`SELECT acao, canal, motivo, opiniao_nota FROM @msg_feedback WHERE created_at >= $1`, [desde]);
    const c = a => rows.filter(r => r.acao === a).length, aprov = c('aprovou'), desc = c('descartou'), outra = c('outra_versao'), edit = c('editou');
    const motivos = {}; for (const r of rows) if (r.acao === 'descartou' && r.motivo) motivos[r.motivo] = (motivos[r.motivo] || 0) + 1;
    const dec = aprov + desc + outra;
    /* reprovacoes do Juiz medidas na auditoria: quantas, por que regra, e em relacao aos rascunhos feitos */
    const au = await db.q(`SELECT acao, detalhe FROM @auditoria WHERE acao IN ('empresa.juiz_reprovou','empresa.rascunho') AND quando >= $1`, [desde]);
    const rep = {}; let nRep = 0, nRasc = 0;
    for (const r of au) { if (r.acao === 'empresa.rascunho') { nRasc++; continue; } nRep++; try { for (const c of (JSON.parse(r.detalhe).motivos || [])) rep[c] = (rep[c] || 0) + 1; } catch (x) { /* sem detalhe */ } }
    const rc = {}; for (const r of await db.q(`SELECT classe FROM @empresa_msgs WHERE direcao = 'entrada' AND classe IS NOT NULL AND created_at >= $1`, [desde])) rc[r.classe] = (rc[r.classe] || 0) + 1;
    const respostas = Object.keys(rc).map(k => ({ classe: k, rotulo: resp.CLASSES[k] || k, total: rc[k] })).sort((a, b) => b.total - a.total);
    const g = await guiaEquipe(db), cg = await cfgAg(db);
    return { dias: 30, aprovadas: aprov, descartadas: desc, outra_versao: outra, editadas: edit, taxa_aprovacao_pct: dec ? Math.round(aprov * 100 / dec) : null,
      aprovadas_com_aviso_ia: rows.filter(r => r.acao === 'aprovou' && r.opiniao_nota === 'atencao').length, descartadas_apos_ia_ok: rows.filter(r => r.acao === 'descartou' && r.opiniao_nota === 'ok').length,
      motivos: Object.keys(motivos).map(k => ({ motivo: k, rotulo: MOTIVOS_DESC[k] || 'outro motivo', total: motivos[k] })).sort((a, b) => b.total - a.total),
      juiz: { rascunhos: nRasc, reprovados: nRep, taxa_reprovacao_pct: nRasc ? Math.round(nRep * 100 / nRasc) : null, por_regra: Object.keys(rep).map(k => ({ regra: k, total: rep[k] })).sort((x, y) => y.total - x.total) },
      respostas,
      ligado: cg.ag_aprende !== '0', usando: g ? { frases_de_referencia: g.bons.length, cuidados: g.evitar } : null, minimo_para_usar: 5 };
  });
  /* ---- fila de aprovacao rapida: um rascunho por vez, ja com o veredito do Juiz e a evidencia; aprovar e descartar usam as rotas de sempre ---- */
  route('GET', '/api/admin/aprovacao', adminOnly, async ({ db }) => {
    const rows = await db.q(`SELECT m.id FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.direcao = 'saida' AND m.status = 'rascunho' AND m.autor = 'agente' AND e.anonimizada = 0 AND e.precisa_humano = 0 ORDER BY COALESCE(e.prior_reg,0) DESC, COALESCE(e.grande_rede,0) ASC, COALESCE(e.prop_alta,0) DESC, ${PRIO}, COALESCE(e.afinidade,-1) DESC, m.created_at LIMIT 20`);
    const total = num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.direcao = 'saida' AND m.status = 'rascunho' AND m.autor = 'agente' AND e.anonimizada = 0 AND e.precisa_humano = 0`))[0].c);
    const um = async r => {
      const m = (await db.q(`SELECT * FROM @empresa_msgs WHERE id = $1`, [r.id]))[0], e = await get(db, m.empresa_id);
      const jz = await julgarMsg(db, e, m), p = await podeContatar(db, e, m.canal), r0 = parseResumo(e) || {}, pers = r0.personalizacao || null;
      return {
        id: m.id, empresa_id: e.id, empresa: e.nome, cidade: e.cidade || null, categoria: e.categoria || null, canal: m.canal, variante: m.variante || null,
        texto: m.texto, assunto: m.assunto || null, afinidade: e.afinidade == null ? null : num(e.afinidade),
        base: { site: !!e.site, instagram: !!e.instagram, grupo: e.site && e.instagram ? 0 : (e.site || e.instagram ? 1 : 2) },
        evidencia: pers ? { frase: pers.frase || null, fonte: pers.fonte || null, fatos: (pers.fatos || []).map(x => x && x.texto ? x.texto : x).slice(0, 3), posts: (pers.posts || []).length } : null,
        juiz: { aprovado: !!jz.aprovado, motivos: (jz.motivos || []).map(x => ({ codigo: x.codigo, titulo: x.titulo, detalhe: x.detalhe })) },
        opiniao: opiniaoGuardada(m), pode: p.ok ? null : p.motivo, aprovavel: !!jz.aprovado && p.ok, mesmo_assim: !jz.aprovado && p.ok && !juizDuro(jz)
      };
    };
    const itens = [];
    for (let k = 0; k < rows.length; k += 5) itens.push(...await Promise.all(rows.slice(k, k + 5).map(um)));
    /* quem pode ser aprovado vem primeiro; dentro disso, site e Instagram antes (a ordem da consulta e mantida) */
    itens.sort((x, y) => (y.aprovavel ? 1 : 0) - (x.aprovavel ? 1 : 0) || x.base.grupo - y.base.grupo);
    /* a tela avisa quando o botao Aprovar ja envia (WhatsApp no modo API) */
    return { total, prontas: itens.filter(x => x.aprovavel).length, envia_ao_aprovar: modoWa(await cfgAg(db)) === 'api', itens };
  });
  route('GET', '/api/admin/lote', adminOnly, async ({ db }) => ({ itens: await elegiveisLote(db) }));
  route('POST', '/api/admin/lote/aprovar', adminOnly, async ({ db, user, body }) => {
    const pedidos = Array.isArray(body.itens) ? body.itens.slice(0, 30) : [];
    const ok = new Set((await elegiveisLote(db)).map(x => x.tipo + ':' + x.id));
    const out = []; let paraEmpresas = true;
    for (const it of pedidos) {
      const chave = String(it.tipo) + ':' + String(it.id);
      if (!ok.has(chave)) { out.push({ ...it, ok: false, erro: 'Já mudou desde que você abriu a lista. Reabra o lote.' }); continue; }
      try {
        if (it.tipo === 'empresa') {
          if (!paraEmpresas) { out.push({ ...it, ok: false, erro: 'Parou: limite diário atingido. Continua amanhã.' }); continue; }
          const m = await getMsg(db, it.id), e = await get(db, m.empresa_id);
          if (m.status === 'rascunho') await registrarFb(db, user, m, 'aprovou');
          await db.q(`UPDATE @empresa_msgs SET status = 'aprovada', aprovado_por = $1 WHERE id = $2`, [user.id, m.id]);
          await evento(db, user, 'aprovar', e.id, { msg: m.id, canal: m.canal, lote: true });
          /* so aprova: o envio e feito pela equipe, uma a uma (sem disparo automatizado) */
        } else {
          await db.q(`UPDATE @social_msgs SET status = 'aprovada', aprovada_por = $1, updated_at = $2 WHERE id = $3 AND status = 'analisada'`, [user && user.email || null, nowIso(), it.id]);
          await audit(db, user, 'social.aprovar', it.id, { lote: true });
          await socL.enviar(db, it.id, user && user.email || 'equipe');
        }
        out.push({ ...it, ok: true });
      } catch (err) { if (err && err.status === 429) paraEmpresas = false; out.push({ ...it, ok: false, erro: String(err && err.message || err).slice(0, 200) }); }
    }
    await audit(db, user, 'lote.aprovar', String(pedidos.length), { enviadas: out.filter(x => x.ok).length });
    return { assistido: modoWa(await cfgAg(db)) === 'assistido', resultado: out.map(x => ({ tipo: x.tipo, id: x.id, ok: x.ok, erro: x.erro || null })) };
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
  /* ---------- interacao assistida nas redes da empresa: a equipe faz no proprio aplicativo; o sistema escolhe, sugere e registra ---------- */
  route('GET', '/api/admin/interacoes', adminOnly, async ({ db, query }) => {
    const st = ['pendente', 'feita', 'pulada'].includes(query.status) ? query.status : 'pendente';
    return { interacoes: await db.q(`SELECT i.id, i.empresa_id, i.rede, i.tipo, i.alvo_url, i.texto, i.publicacao, i.post_url, i.status, i.feita_em, i.created_at, e.nome AS empresa, e.cidade FROM @empresa_interacoes i JOIN @empresas e ON e.id = i.empresa_id WHERE i.status = $1 AND e.anonimizada = 0 ORDER BY i.created_at LIMIT 100`, [st]) };
  });
  const fechaInteracao = (status) => async ({ db, user, params, body }) => {
    const i = (await db.q(`SELECT * FROM @empresa_interacoes WHERE id = $1`, [params.id]))[0]; if (!i) throw new HttpError(404, 'Tarefa não encontrada.');
    if (i.status !== 'pendente') throw new HttpError(409, 'Esta tarefa já foi encerrada.');
    if (await paradaEmpresa(db, { id: i.empresa_id })) throw new HttpError(409, 'Esta empresa pediu para parar.');
    const texto = status === 'feita' && i.tipo === 'comentar' ? (str(body.texto, 400) || i.texto) : i.texto;
    const pub = status === 'feita' ? (ag.limpaTrecho(body.publicacao) || i.publicacao || '') : i.publicacao;
    if (status === 'feita' && i.rede === 'instagram' && i.tipo === 'comentar' && pub.length < 8) throw new HttpError(400, 'Diga em poucas palavras sobre o que era a publicação (um detalhe real). A mensagem de WhatsApp cita isso.');
    await db.q(`UPDATE @empresa_interacoes SET status = $1, feita_por = $2, feita_em = $3, texto = $4, publicacao = $5 WHERE id = $6 AND status = 'pendente'`, [status, user.id, nowIso(), texto, pub, i.id]);
    await evento(db, user, 'interacao_' + status, i.empresa_id, { rede: i.rede, tipo: i.tipo });
    return { ok: true };
  };
  route('POST', '/api/admin/interacoes/:id/publicacao', adminOnly, async ({ db, user, params }) => {
    const i = (await db.q(`SELECT * FROM @empresa_interacoes WHERE id = $1`, [params.id]))[0]; if (!i) throw new HttpError(404, 'Tarefa não encontrada.');
    if (i.status !== 'pendente' || i.rede !== 'instagram') throw new HttpError(409, 'Só vale para tarefas pendentes do Instagram.');
    const h = ag.handleInsta(i.alvo_url); if (!h) throw new HttpError(409, 'Não consegui identificar o @ da empresa.');
    const r = await require('./social').ultimaPublicacao(h, db);
    if (!r.ok) throw new HttpError(409, r.msg);
    const e = await get(db, i.empresa_id), detalhe = ag.limpaTrecho(r.legenda.replace(/#\S+|@\S+|https?:\/\/\S+/g, ' '));
    await db.q(`UPDATE @empresa_interacoes SET post_url = $1, publicacao = $2 WHERE empresa_id = $3 AND rede = 'instagram' AND status = 'pendente'`, [r.permalink, detalhe, i.empresa_id]);
    await db.q(`UPDATE @empresa_interacoes SET texto = $1 WHERE empresa_id = $2 AND rede = 'instagram' AND tipo = 'comentar' AND status = 'pendente'`, [ag.comentarioSugerido(e, detalhe), i.empresa_id]);
    await evento(db, user, 'publicacao_lida', i.empresa_id, {});
    return { post_url: r.permalink, publicacao: detalhe };
  });
  /* ---------- Interagir nas redes: uma empresa por vez, um toque por empresa ---------- */
  route('GET', '/api/admin/interagir/fila', adminOnly, async ({ db }) => {
    const rows = await db.q(`SELECT i.id, i.empresa_id, i.rede, i.tipo, i.alvo_url, i.texto, i.publicacao, i.post_url, e.nome AS empresa, e.cidade, e.afinidade FROM @empresa_interacoes i JOIN @empresas e ON e.id = i.empresa_id WHERE i.status = 'pendente' AND e.anonimizada = 0 ORDER BY i.created_at LIMIT 200`);
    const mapa = new Map();
    for (const r of rows) {
      const k = r.empresa_id + '|' + r.rede;
      if (!mapa.has(k)) mapa.set(k, { empresa_id: r.empresa_id, rede: r.rede, empresa: r.empresa, cidade: r.cidade, afinidade: r.afinidade == null ? null : Number(r.afinidade), alvo_url: r.alvo_url, post_url: r.post_url || '', publicacao: r.publicacao || '', comentario: '', task_id: r.id, tipos: [] });
      const g = mapa.get(k); g.tipos.push(r.tipo); if (r.tipo === 'comentar') g.comentario = r.texto || ''; if (!g.post_url && r.post_url) g.post_url = r.post_url; if (!g.publicacao && r.publicacao) g.publicacao = r.publicacao;
    }
    const jaFeitas = num((await db.q(`SELECT COUNT(DISTINCT empresa_id) AS c FROM @empresa_interacoes WHERE status = 'feita' AND feita_em > $1`, [new Date(Date.now() - 864e5).toISOString()]))[0].c);
    /* ordem inteligente: com publicacao real primeiro (o comentario fica mais verdadeiro), depois maior afinidade, depois Instagram, depois a mais antiga */
    const pts = g => (g.post_url ? 1000 : 0) + (g.afinidade == null ? 0 : g.afinidade) + (g.rede === 'instagram' ? 50 : 0);
    return { itens: [...mapa.values()].sort((a, b) => pts(b) - pts(a)), feitas_24h: jaFeitas };
  });
  const encerraGrupo = async (db, user, empresaId, rede, status, body) => {
    if (await paradaEmpresa(db, { id: empresaId })) throw new HttpError(409, 'Esta empresa pediu para parar.');
    const ts = await db.q(`SELECT * FROM @empresa_interacoes WHERE empresa_id = $1 AND rede = $2 AND status = 'pendente'`, [empresaId, rede]);
    if (!ts.length) throw new HttpError(409, 'Esta empresa não tem interação pendente nesta rede.');
    const pub = ag.limpaTrecho(body.publicacao) || (ts.find(t => t.publicacao) || {}).publicacao || '';
    if (status === 'feita' && rede === 'instagram' && ts.some(t => t.tipo === 'comentar') && pub.length < 8) throw new HttpError(400, 'Diga em poucas palavras sobre o que era a publicação (um detalhe real). A mensagem de WhatsApp cita isso.');
    for (const t of ts) {
      const texto = status === 'feita' && t.tipo === 'comentar' ? (str(body.texto, 400) || t.texto) : t.texto;
      await db.q(`UPDATE @empresa_interacoes SET status = $1, feita_por = $2, feita_em = $3, texto = $4, publicacao = $5 WHERE id = $6 AND status = 'pendente'`, [status, user.id, nowIso(), texto, pub, t.id]);
      await evento(db, user, 'interacao_' + status, empresaId, { rede, tipo: t.tipo, grupo: true });
    }
    return { ok: true };
  };
  /* ---------- rascunhos de WhatsApp em lote: as mesmas regras da rotina (passo 3), sem o teto de 10 por rodada ----------
     So gera RASCUNHO (nada e enviado; a equipe aprova cada mensagem). Respeita o fluxo: empresa com redes so entra depois das interacoes feitas e da espera. */
  function filtroLote(ignorar, corte, exige, soBase) {
    const p = [corte], ig = (ignorar || []).slice(0, 500).filter(x => typeof x === 'string' && /^[\w-]{1,64}$/.test(x));
    ig.forEach(x => p.push(x));
    const nots = ig.length ? ` AND e.id NOT IN (${ig.map((_, i) => '$' + (i + 2)).join(',')})` : '';
    const redes = exige ? ` AND ((instagram IS NULL AND facebook IS NULL) OR (EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id) AND NOT EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id AND (i.status = 'pendente' OR i.feita_em >= $1))))` : ` AND $1 <> ''`;
    return { p, w: `FROM @empresas e WHERE anonimizada = 0 AND status IN ('nova','em_analise','aprovada') AND telefone IS NOT NULL AND COALESCE(wa_invalido, 0) = 0 AND NOT EXISTS (SELECT 1 FROM @supressao s WHERE s.canal = 'empresa' AND s.chave = e.id) AND NOT EXISTS (SELECT 1 FROM @empresa_msgs m WHERE m.empresa_id = e.id AND m.direcao = 'saida' AND m.autor = 'agente')${redes}${soBase ? ' AND (site IS NOT NULL OR instagram IS NOT NULL)' : ''}${nots}` };
  }
  const PRIO = `(CASE WHEN site IS NOT NULL AND instagram IS NOT NULL THEN 0 WHEN site IS NOT NULL OR instagram IS NOT NULL THEN 1 ELSE 2 END)`;
  const corteLote = cg => new Date(Date.now() - num(cg.ag_espera_h) * 36e5).toISOString();
  /* ---------- qualidade dos dados: completude, problemas e possiveis duplicadas (so detecta e revisa; nada e apagado nem mesclado) ---------- */
  const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const nomeChave = e => { const n = semAc(e.nome).replace(/\b(ltda|me|epp|eireli|sa|s\/a|cia|-me)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(), c = semAc(e.cidade).replace(/[^a-z0-9]+/g, ' ').trim(); return n.length >= 4 && c ? n + '|' + c : null; };
  const handleDe = u => { const m = String(u || '').toLowerCase().match(/\.com\/([a-z0-9_.\-]+)/); return m && m[1].length >= 2 ? m[1] : null; };
  const FORTE = ['cnpj', 'place_id', 'whatsapp', 'email'];
  const ROTULO_DUP = { cnpj: 'mesmo CNPJ', place_id: 'mesmo local no Google', whatsapp: 'mesmo WhatsApp', email: 'mesmo e-mail', site: 'mesmo site', instagram: 'mesmo Instagram', facebook: 'mesma página do Facebook', nome: 'mesmo nome e cidade' };
  const parDe = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  route('GET', '/api/admin/qualidade', adminOnly, async ({ db }) => {
    const rows = await db.q(`SELECT id, nome, cidade, status, telefone, cons_whatsapp_numero, email, site, site_host, instagram, facebook, cnpj, place_id, created_at, COALESCE(wa_invalido, 0) AS wa_invalido FROM @empresas WHERE anonimizada = 0 ORDER BY created_at`);
    const ign = new Set((await db.q(`SELECT par FROM @dup_ignoradas`)).map(x => x.par));
    const total = rows.length, pct = n => total ? Math.round(1000 * n / total) / 10 : 0;
    const telOk = e => !!numeroWa(e);
    const cont = fn => rows.filter(fn).length;
    const completude = [['telefone', 'Telefone válido para WhatsApp', cont(telOk)], ['site', 'Site', cont(e => !!e.site)], ['instagram', 'Instagram', cont(e => !!e.instagram)], ['email', 'E-mail', cont(e => !!e.email)], ['cnpj', 'CNPJ', cont(e => !!e.cnpj)], ['cidade', 'Cidade', cont(e => !!String(e.cidade || '').trim())]].map(x => ({ campo: x[0], rotulo: x[1], n: x[2], pct: pct(x[2]) }));
    const problemas = [
      ['sem_contato', 'Sem telefone, e-mail, site nem Instagram (não há como contatar)', cont(e => !telOk(e) && !e.email && !e.site && !e.instagram)],
      ['tel_invalido', 'Telefone preenchido que não funciona no WhatsApp', cont(e => e.telefone && !telOk(e))],
      ['fora_da_fila', 'Fora da fila de rascunhos por número inválido ou na lista de saída', cont(e => num(e.wa_invalido) === 1)],
      ['sem_nome_util', 'Nome muito curto ou genérico', cont(e => semAc(e.nome).replace(/[^a-z0-9]/g, '').length < 4)]
    ].map(x => ({ id: x[0], rotulo: x[1], n: x[2] }));
    // chaves de comparacao
    const chaves = {}, grandes = {}, add = (tipo, valor, id) => { if (!valor) return; const k = tipo + '\u0001' + valor; (chaves[k] = chaves[k] || []).push(id); };
    for (const e of rows) {
      add('cnpj', e.cnpj, e.id); add('place_id', e.place_id, e.id); add('whatsapp', numeroWa(e), e.id); add('email', e.email && String(e.email).toLowerCase(), e.id);
      add('site', e.site_host, e.id); add('instagram', handleDe(e.instagram), e.id); add('facebook', handleDe(e.facebook), e.id); add('nome', nomeChave(e), e.id);
    }
    const pai = {}, ach = x => { while (pai[x] !== x) { pai[x] = pai[pai[x]]; x = pai[x]; } return x; };
    rows.forEach(e => { pai[e.id] = e.id; });
    const motivos = {}; let compartilhadas = 0;
    for (const k of Object.keys(chaves)) {
      const ids = chaves[k]; if (ids.length < 2) continue;
      if (ids.length > 30) { compartilhadas++; continue; } /* chave usada por muitos cadastros (central de atendimento, rede grande): nao e prova de duplicidade */
      const [tipo, valor] = k.split('\u0001'); let ligou = false;
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (!ign.has(parDe(ids[i], ids[j]))) { const a = ach(ids[i]), b = ach(ids[j]); if (a !== b) pai[a] = b; ligou = true; }
      if (ligou) ids.forEach(id => { (motivos[id] = motivos[id] || []).push({ tipo, valor }); });
    }
    const gr = {}; for (const e of rows) { if (!motivos[e.id]) continue; (gr[ach(e.id)] = gr[ach(e.id)] || []).push(e); }
    const msgs = {}; for (const r of await db.q(`SELECT empresa_id, COUNT(*) AS c FROM @empresa_msgs GROUP BY empresa_id`)) msgs[r.empresa_id] = num(r.c);
    const grupos = Object.keys(gr).filter(k => gr[k].length >= 2).map(k => {
      const lista = gr[k], tipos = {}; lista.forEach(e => (motivos[e.id] || []).forEach(m => { const t = m.tipo + '\u0001' + m.valor; tipos[t] = (tipos[t] || 0) + 1; }));
      const razoes = Object.keys(tipos).filter(t => tipos[t] >= 2).map(t => { const [tipo, valor] = t.split('\u0001'); return { tipo, rotulo: ROTULO_DUP[tipo], valor: tipo === 'nome' ? valor.split('|')[0] : valor }; });
      return { id: lista.map(e => e.id).sort()[0], forca: razoes.some(r => FORTE.includes(r.tipo)) ? 'forte' : 'media', razoes, empresas: lista.map(e => ({ id: e.id, nome: e.nome, cidade: e.cidade || null, status: e.status, telefone: e.telefone || null, email: e.email || null, site: e.site || null, instagram: e.instagram || null, mensagens: msgs[e.id] || 0, criada_em: e.created_at })) };
    }).sort((a, b) => (a.forca === b.forca ? 0 : a.forca === 'forte' ? -1 : 1) || b.empresas.length - a.empresas.length);
    return { total, completude, problemas, grupos: grupos.slice(0, 60), total_grupos: grupos.length, forte: grupos.filter(g => g.forca === 'forte').length, empresas_em_grupos: grupos.reduce((a, g) => a + g.empresas.length, 0), chaves_compartilhadas: compartilhadas };
  });
  route('POST', '/api/admin/qualidade/ignorar', adminOnly, async ({ db, user, body }) => {
    const ids = (Array.isArray(body && body.ids) ? body.ids : []).filter(x => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)).slice(0, 30);
    if (ids.length < 2) throw bad('Informe as empresas do grupo.');
    const ex = new Set((await db.q(`SELECT id FROM @empresas WHERE id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')})`, ids)).map(x => x.id)); if (ex.size !== ids.length) throw new HttpError(404, 'Empresa não encontrada.');
    let n = 0;
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const par = parDe(ids[i], ids[j]); if ((await db.q(`SELECT par FROM @dup_ignoradas WHERE par = $1`, [par]))[0]) continue; await db.q(`INSERT INTO @dup_ignoradas (par, por, em) VALUES ($1,$2,$3)`, [par, user.id, nowIso()]); n++; }
    await evento(db, user, 'duplicada_ignorada', ids[0], { empresas: ids.length, pares: n });
    return { ok: true, pares: n };
  });
  /* ---------- mesclar duplicadas: SEMPRE com previa e confirmacao; irreversivel ----------
     A ficha mantida recebe as mensagens, interacoes, doacoes, assinaturas e lembretes das outras; campos vazios sao preenchidos;
     em conflito vale o da ficha mantida; o status mais restritivo (parou, recusou) prevalece. A mesclada vira "Empresa mesclada" (anonimizada).
     A lista de saida NUNCA e desfeita. O token da previa amarra a confirmacao ao que a pessoa viu: se algo mudou, a previa e refeita. */
  const CAMPOS_MESCLA = ['site', 'site_host', 'cidade', 'categoria', 'contato_nome', 'contato_cargo', 'email', 'telefone', 'instagram', 'facebook', 'cnpj', 'place_id', 'campanha', 'nota', 'resumo', 'resumo_fonte', 'resumo_em', 'resumo_modo', 'afinidade', 'afinidade_detalhe', 'amigo_id'];
  const CONSENT_MESCLA = ['cons_email_at', 'cons_email_texto', 'cons_whatsapp_at', 'cons_whatsapp_texto', 'cons_whatsapp_numero', 'permissao_via', 'permissao_em'];
  const SEM_CONFLITO = ['resumo', 'resumo_fonte', 'resumo_em', 'resumo_modo', 'afinidade', 'afinidade_detalhe', 'nota', 'campanha'];
  const RANK_ST = { nova: 0, analisada: 1, contatada: 2, interessada: 3, apoiadora: 4 };
  const TABELAS_MESCLA = [['empresa_msgs', 'mensagens'], ['empresa_interacoes', 'interacoes_nas_redes'], ['doacoes', 'doacoes'], ['assinaturas', 'assinaturas'], ['retomadas', 'lembretes_de_retomada'], ['msg_feedback', 'avaliacoes_de_mensagens'], ['rascunho_log', 'registros_de_rascunho']];
  const vazio = v => v == null || String(v).trim() === '';
  async function planoMescla(db, manterId, removerIds) {
    const ids = [manterId].concat(Array.isArray(removerIds) ? removerIds : []);
    if (!Array.isArray(removerIds) || removerIds.length < 1 || removerIds.length > 5 || ids.some(x => typeof x !== 'string' || !/^[\w-]{1,64}$/.test(x)) || new Set(ids).size !== ids.length) throw bad('Escolha a ficha que fica e de 1 a 5 fichas para mesclar nela.');
    const rows = await db.q(`SELECT * FROM @empresas WHERE id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')})`, ids);
    if (rows.length !== ids.length) throw new HttpError(404, 'Empresa não encontrada.');
    if (rows.some(r => num(r.anonimizada) === 1)) throw new HttpError(409, 'Uma das fichas já foi anonimizada ou mesclada.');
    const m = rows.find(r => r.id === manterId), outras = ids.slice(1).map(i => rows.find(r => r.id === i));
    const preenche = [], conflitos = [], avisos = [], bloqueios = [];
    const efetivo = Object.assign({}, m);
    for (const o of outras) {
      for (const k of CAMPOS_MESCLA) {
        if (vazio(efetivo[k]) && !vazio(o[k])) { efetivo[k] = o[k]; preenche.push({ campo: k, de: o.id, valor: SEM_CONFLITO.includes(k) ? null : String(o[k]).slice(0, 120) }); }
        else if (!vazio(efetivo[k]) && !vazio(o[k]) && String(efetivo[k]).trim().toLowerCase() !== String(o[k]).trim().toLowerCase() && !SEM_CONFLITO.includes(k)) conflitos.push({ campo: k, mantida: String(efetivo[k]).slice(0, 120), descartada: String(o[k]).slice(0, 120), de: o.id });
      }
      if (vazio(efetivo.cons_whatsapp_at) && !vazio(o.cons_whatsapp_at)) for (const k of ['cons_whatsapp_at', 'cons_whatsapp_texto', 'cons_whatsapp_numero']) efetivo[k] = o[k];
      if (vazio(efetivo.cons_email_at) && !vazio(o.cons_email_at)) for (const k of ['cons_email_at', 'cons_email_texto']) efetivo[k] = o[k];
      if (vazio(efetivo.permissao_via) && !vazio(o.permissao_via)) for (const k of ['permissao_via', 'permissao_em']) efetivo[k] = o[k];
      if (!vazio(m.amigo_id) && !vazio(o.amigo_id) && m.amigo_id !== o.amigo_id) bloqueios.push('As fichas estão ligadas a Amigos diferentes. Resolva isso à mão antes de mesclar.');
    }
    // status: o mais restritivo prevalece (parou, recusou); senao o mais avancado
    const parou = [];
    for (const r of rows) if (await paradaEmpresa(db, r)) parou.push(r.id);
    let status;
    if (parou.length || rows.some(r => r.status === 'suprimida')) status = 'suprimida';
    else if (rows.some(r => r.status === 'recusada')) status = 'recusada';
    else status = rows.map(r => r.status).filter(x => x in RANK_ST).sort((a, b) => RANK_ST[b] - RANK_ST[a])[0] || m.status;
    if (parou.length) avisos.push('Uma das fichas pediu para parar: a ficha mantida também fica em "parar", para sempre.');
    else if (rows.some(r => r.status === 'suprimida')) avisos.push('Uma das fichas está na lista de saída: a ficha mantida passa a ficar na lista de saída.');
    const tel = x => (x.cons_whatsapp_numero || (x.telefone ? wa.normTel(x.telefone) : null));
    for (const o of outras) if (tel(o) && tel(m) && tel(o) !== tel(m)) avisos.push(`A ficha "${o.nome}" tem outro número de WhatsApp: respostas futuras desse número deixam de ser ligadas a uma empresa. Anote o número, se precisar.`);
    const mover = {};
    for (const [t, rot] of TABELAS_MESCLA) { let n = 0; for (const o of outras) n += num((await db.q(`SELECT COUNT(*) AS c FROM @${t} WHERE empresa_id = $1`, [o.id]))[0].c); mover[rot] = n; }
    const plano = { mantida: { id: m.id, nome: m.nome, status_atual: m.status }, removidas: outras.map(o => ({ id: o.id, nome: o.nome, status: o.status })), status_final: status, parou: parou.length > 0, preenche, conflitos, avisos, bloqueios, mover, efetivo, precisa_humano: Math.max(...rows.map(r => num(r.precisa_humano))), wa_invalido: tel(efetivo) ? num(m.wa_invalido) : num(outras[0].wa_invalido) };
    const token = crypto.createHash('sha256').update(JSON.stringify({ a: plano.mantida, r: plano.removidas, s: status, p: preenche.map(x => x.campo + x.de), c: conflitos.map(x => x.campo + x.de), m: mover, u: rows.map(r => r.updated_at) })).digest('hex').slice(0, 24);
    return Object.assign({ token }, plano);
  }
  route('POST', '/api/admin/qualidade/mesclar/previa', adminOnly, async ({ db, body }) => {
    const pl = await planoMescla(db, body && body.manter, body && body.remover);
    delete pl.efetivo; return pl;
  });
  route('POST', '/api/admin/qualidade/mesclar', adminOnly, async ({ db, user, body }) => {
    if (!body || body.confirmo !== true) throw bad('Confirme a mesclagem: ela não pode ser desfeita.');
    const pl = await planoMescla(db, body.manter, body.remover);
    if (pl.bloqueios.length) throw new HttpError(409, pl.bloqueios[0]);
    if (body.token !== pl.token) throw new HttpError(409, 'Os cadastros mudaram desde a prévia. Veja a prévia de novo antes de confirmar.');
    const ef = pl.efetivo, id = pl.mantida.id, agora = nowIso(), rem = pl.removidas.map(r => r.id);
    // 1) ficha mantida: campos preenchidos, consentimentos, status; se alguma parou, a mantida para tambem
    const cols = CAMPOS_MESCLA.concat(CONSENT_MESCLA), n = cols.length;
    await db.q(`UPDATE @empresas SET ${cols.map((k, i) => k + ' = $' + (i + 1)).join(', ')}, status = $${n + 1}, precisa_humano = $${n + 2}, wa_invalido = $${n + 3}, updated_at = $${n + 4} WHERE id = $${n + 5}`,
      cols.map(k => (vazio(ef[k]) ? null : ef[k])).concat([pl.status_final, pl.precisa_humano, pl.wa_invalido, agora, id]));
    if (pl.parou) await suprimir(db, 'empresa', id, 'mesclada com ficha que pediu para parar');
    // 2) o que era das outras passa para a mantida (nenhuma linha e apagada)
    for (const r of rem) for (const t of TABELAS_MESCLA) await db.q(`UPDATE @${t[0]} SET empresa_id = $1 WHERE empresa_id = $2`, [id, r]);
    // 3) as mescladas viram "Empresa mesclada" (sem dados; a lista de saida e preservada; os numeros NAO entram na lista de saida porque agora pertencem a mantida)
    for (const r of rem) await db.q(`UPDATE @empresas SET nome = 'Empresa mesclada', site = NULL, site_host = NULL, cnpj = NULL, campanha = NULL, cidade = NULL, categoria = NULL, contato_nome = NULL, contato_cargo = NULL, email = NULL, telefone = NULL, instagram = NULL, facebook = NULL, place_id = NULL, nota = $1, resumo = NULL, resumo_fonte = NULL, afinidade = NULL, afinidade_detalhe = NULL, cons_email_at = NULL, cons_email_texto = NULL, cons_whatsapp_at = NULL, cons_whatsapp_texto = NULL, cons_whatsapp_numero = NULL, permissao_via = NULL, permissao_em = NULL, amigo_id = NULL, status = 'suprimida', precisa_humano = 0, anonimizada = 1, updated_at = $2 WHERE id = $3`, ['mesclada em ' + id, agora, r]);
    await evento(db, user, 'mesclar', id, { removidas: rem, movidas: pl.mover, campos_preenchidos: pl.preenche.map(x => x.campo), campos_em_conflito: pl.conflitos.map(x => x.campo), status_final: pl.status_final });
    return { ok: true, mantida: id, mescladas: rem.length, movidas: pl.mover, status_final: pl.status_final };
  });
  /* ---------- tela do DPO: so le e organiza o que o sistema guarda; nao decide nada e nao traz texto juridico ---------- */
  const mascEmail = e => { const x = String(e || ''), i = x.indexOf('@'); return i > 0 ? x[0] + '***' + x.slice(i) : (x ? '***' : null); };
  const mascTel = t => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 4 ? '***' + d.slice(-4) : (d ? '***' : null); };
  const soDig = col => `REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${col},' ',''),'-',''),'(',''),')',''),'+','')`;
  route('GET', '/api/admin/dpo', adminOnly, async ({ db }) => {
    const cont = async (sql, par) => num((await db.q(sql, par || []))[0].c);
    const cg = await cfgAg(db), dias = num(cg.ag_retencao_dias), corte = new Date(Date.now() - dias * 864e5).toISOString();
    const exc = []; for (const r of await db.q(`SELECT chave, valor FROM @config WHERE chave LIKE $1`, ['exclusao:%'])) { try { const v = JSON.parse(r.valor); exc.push({ codigo: r.chave.slice(9), em: v.em, status: v.status, atendida_em: v.atendida_em || null, origem: v.origem || null, dias_em_aberto: v.status === 'atendida' ? null : Math.max(0, Math.floor((Date.now() - Date.parse(v.em)) / 864e5)) }); } catch (e) { /* ignora linha invalida */ } }
    exc.sort((a, b) => String(b.em).localeCompare(String(a.em)));
    const saida = {}; for (const r of await db.q(`SELECT canal, COUNT(*) AS c FROM @supressao GROUP BY canal`)) saida[r.canal] = num(r.c);
    const elegiveis = await cont(`SELECT COUNT(*) AS c FROM @empresas WHERE anonimizada = 0 AND status IN ('suprimida','recusada') AND updated_at < $1`, [corte]);
    const ret = cg.ag_retencao_auto === '1' ? `Anonimiza sozinho cadastros que recusaram ou pediram para sair há mais de ${dias} dias.` : `Sem limpeza automática (ligue em Ajustes do agente). Cadastros que recusaram ou pediram para sair há mais de ${dias} dias aguardam anonimização manual.`;
    const inv = [
      ['Empresas: cadastro e contato (nome, telefone, e-mail, site, Instagram, CNPJ, nome e cargo do contato)', 'Empresas', await cont(`SELECT COUNT(*) AS c FROM @empresas WHERE anonimizada = 0`), ret],
      ['Empresas anonimizadas ou mescladas (sem dados pessoais)', 'Empresas', await cont(`SELECT COUNT(*) AS c FROM @empresas WHERE anonimizada = 1`), 'Já sem dados; a marca de "parar" continua valendo.'],
      ['Conversas com empresas (WhatsApp e e-mail)', 'Empresas > ficha', await cont(`SELECT COUNT(*) AS c FROM @empresa_msgs`), 'Apagadas junto com a anonimização da empresa.'],
      ['Achados das varreduras (nome, endereço e telefone do estabelecimento)', 'Campanhas', await cont(`SELECT COUNT(*) AS c FROM @varredura_achados`), 'Sem regra automática. Prazo a definir pelo DPO.'],
      ['Amigos (nome, e-mail, WhatsApp, cidade)', 'Amigos', await cont(`SELECT COUNT(*) AS c FROM @users`), 'Sem regra automática. Prazo a definir pelo DPO.'],
      ['Indicações dos Amigos (nome, WhatsApp, e-mail de quem foi indicado e a base legal registrada)', 'Amigos', await cont(`SELECT COUNT(*) AS c FROM @leads`), 'Sem regra automática. Prazo a definir pelo DPO.'],
      ['Doações (nome, e-mail, WhatsApp, CPF ou CNPJ)', 'Doações', await cont(`SELECT COUNT(*) AS c FROM @doacoes WHERE anonimizado = 0`), 'Sem regra automática. Prazo a definir pelo DPO.'],
      ['Mensagens recebidas nas redes sociais (nome do autor e texto)', 'Redes sociais', await cont(`SELECT COUNT(*) AS c FROM @social_msgs`), 'Sem regra automática. Prazo a definir pelo DPO.'],
      ['Lista de saída (telefones, e-mails e marcas de quem pediu para parar)', 'Sistema', await cont(`SELECT COUNT(*) AS c FROM @supressao`), 'Guardada de propósito: é o que impede novo contato. Nunca é apagada pelo sistema.']
    ].map(x => ({ dado: x[0], onde: x[1], registros: x[2], retencao: x[3] }));
    const ev = ['empresa.anonimizar', 'empresa.retencao', 'empresa.mesclar', 'empresa.parar_global', 'exclusao.atendida', 'empresa.dpo_busca'];
    const atividade = await db.q(`SELECT a.quando, a.acao, a.alvo, u.nome FROM @auditoria a LEFT JOIN @users u ON u.id = a.user_id WHERE a.acao IN (${ev.map((_, i) => '$' + (i + 1)).join(',')}) ORDER BY a.quando DESC LIMIT 30`, ev);
    const bases = await db.q(`SELECT base_legal AS base, COUNT(*) AS c FROM @leads GROUP BY base_legal ORDER BY c DESC`);
    return {
      exclusoes: { pendentes: exc.filter(x => x.status !== 'atendida').length, total: exc.length, itens: exc.slice(0, 20) },
      lista_de_saida: { total: Object.keys(saida).reduce((a, k) => a + saida[k], 0), por_canal: saida },
      retencao: { dias, automatica: cg.ag_retencao_auto === '1', elegiveis },
      inventario: inv, indicacoes_por_base_legal: bases.map(b => ({ base: b.base, total: num(b.c) })),
      sem_registro_de_consentimento: { doacoes: await cont(`SELECT COUNT(*) AS c FROM @doacoes WHERE anonimizado = 0 AND consent_at IS NULL`), amigos: await cont(`SELECT COUNT(*) AS c FROM @users WHERE consent_at IS NULL`) },
      doacoes_com_documento: await cont(`SELECT COUNT(*) AS c FROM @doacoes WHERE anonimizado = 0 AND documento IS NOT NULL AND documento <> ''`),
      atividade
    };
  });
  /* busca de titular: onde aparece uma pessoa ou empresa (e-mail, telefone, CNPJ/CPF ou nome). Devolve dados mascarados; a consulta nao e gravada, so o fato de ter sido feita */
  route('GET', '/api/admin/dpo/buscar', adminOnly, async ({ db, user, query }) => {
    const q = String((query && query.q) || '').trim().slice(0, 120);
    if (q.length < 4) throw bad('Digite ao menos 4 caracteres: e-mail, telefone, CNPJ/CPF ou nome.');
    const low = q.toLowerCase().replace(/[%_\\]/g, ''), dig = q.replace(/\D/g, ''), nome = '%' + low + '%', ehMail = low.includes('@'), tel = dig.length >= 8 ? '%' + dig.slice(-10) : null, doc = dig.length === 11 || dig.length === 14 ? dig : null;
    const out = { empresas: [], amigos: [], indicacoes: [], doacoes: [], redes: [], lista_de_saida: [] };
    const par = [nome, ehMail ? low : '@@nenhum@@', tel || '@@nenhum@@', doc || '@@nenhum@@'];
    for (const e of await db.q(`SELECT id, nome, status, cidade, email, telefone, cnpj, site_host, instagram FROM @empresas WHERE anonimizada = 0 AND (lower(nome) LIKE $1 OR lower(COALESCE(email,'')) = $2 OR ${soDig("COALESCE(telefone,'')")} LIKE $3 OR COALESCE(cnpj,'') = $4 OR lower(COALESCE(site_host,'')) LIKE $1 OR lower(COALESCE(instagram,'')) LIKE $1) LIMIT 20`, par)) {
      const q_ = (await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE empresa_id = $1`, [e.id]))[0];
      out.empresas.push({ id: e.id, nome: e.nome, cidade: e.cidade || null, status: e.status, email: mascEmail(e.email), telefone: mascTel(e.telefone), mensagens: num(q_.c) });
    }
    for (const u of await db.q(`SELECT id, nome, email, whatsapp, status, role FROM @users WHERE lower(nome) LIKE $1 OR lower(email) = $2 OR ${soDig("COALESCE(whatsapp,'')")} LIKE $3 LIMIT 20`, par.slice(0, 3))) out.amigos.push({ id: u.id, nome: u.nome, tipo: u.role, status: u.status, email: mascEmail(u.email), whatsapp: mascTel(u.whatsapp) });
    for (const l of await db.q(`SELECT id, amigo_id, nome, email, whatsapp, base_legal, estagio FROM @leads WHERE lower(nome) LIKE $1 OR lower(COALESCE(email,'')) = $2 OR ${soDig("COALESCE(whatsapp,'')")} LIKE $3 LIMIT 20`, par.slice(0, 3))) out.indicacoes.push({ id: l.id, nome: l.nome, base_legal: l.base_legal, estagio: l.estagio, email: mascEmail(l.email), whatsapp: mascTel(l.whatsapp) });
    for (const d of await db.q(`SELECT id, codigo, nome, email, whatsapp, valor_cent, status, created_at FROM @doacoes WHERE anonimizado = 0 AND (lower(COALESCE(nome,'')) LIKE $1 OR lower(COALESCE(email,'')) = $2 OR ${soDig("COALESCE(whatsapp,'')")} LIKE $3 OR COALESCE(documento,'') = $4) LIMIT 20`, par)) out.doacoes.push({ codigo: d.codigo, nome: d.nome, valor_cent: d.valor_cent, status: d.status, email: mascEmail(d.email), whatsapp: mascTel(d.whatsapp), em: d.created_at });
    for (const m of await db.q(`SELECT id, plataforma, autor_nome, status, recebido_em FROM @social_msgs WHERE lower(COALESCE(autor_nome,'')) LIKE $1 LIMIT 20`, [nome])) out.redes.push({ id: m.id, plataforma: m.plataforma, autor: m.autor_nome, status: m.status, em: m.recebido_em });
    const chaves = [ehMail ? low : null, dig.length >= 8 ? dig : null].filter(Boolean);
    for (const k of chaves) for (const r of await db.q(`SELECT canal, motivo, created_at FROM @supressao WHERE chave = $1 OR chave LIKE $2 LIMIT 10`, [k, '%' + k.slice(-10)])) out.lista_de_saida.push({ canal: r.canal, motivo: r.motivo || null, em: r.created_at });
    const total = Object.keys(out).reduce((a, k) => a + out[k].length, 0);
    await evento(db, user, 'dpo_busca', null, { tamanho_da_consulta: q.length, encontrados: total });
    return Object.assign({ total }, out);
  });
  /* ---------- painel de acompanhamento da geracao de rascunhos (tempo real: a tela consulta de poucos em poucos segundos) ---------- */
  route('GET', '/api/admin/rascunhos/painel', adminOnly, async ({ db }) => {
    const cg = await cfgAg(db), agora = Date.now(), iso = ms => new Date(ms).toISOString();
    const f = filtroLote([], corteLote(cg), cg.ag_exige_interacao === '1', cg.ag_so_com_base === '1');
    const el = [0, 0, 0]; for (const r of await db.q(`SELECT ${PRIO} AS t, COUNT(*) AS c ${f.w} GROUP BY 1`, f.p)) el[num(r.t)] = num(r.c);
    const soBase = cg.ag_so_com_base === '1', pendentes = el[0] + el[1] + (soBase ? 0 : el[2]);
    const d24 = iso(agora - 864e5), d10 = iso(agora - 600000), d60 = iso(agora - 3600000);
    const log = await db.q(`SELECT quando, origem, empresa_id, empresa, grupo, resultado, motivo, juiz_ok, ms FROM @rascunho_log WHERE quando >= $1 ORDER BY quando DESC LIMIT 2000`, [d24]);
    const cont = (rows, fn) => rows.filter(fn).length;
    const ok = r => r.resultado === 'criado' || r.resultado === 'generico';
    const porGrupo = [0, 1, 2].map(g => ({ grupo: g, elegiveis: el[g], criados: cont(log, r => r.grupo === g && r.resultado === 'criado'), genericos: cont(log, r => r.grupo === g && r.resultado === 'generico'), falhas: cont(log, r => r.grupo === g && r.resultado === 'falhou') }));
    const soma = (rows, campo) => { const o = {}; for (const r of rows) { const k = r[campo] || 'Sem descrição'; o[k] = (o[k] || 0) + 1; } return Object.keys(o).map(k => ({ motivo: k, total: o[k] })).sort((a, b) => b.total - a.total).slice(0, 8); };
    const serie = []; for (let h = 23; h >= 0; h--) { const ini = agora - (h + 1) * 36e5, fim = agora - h * 36e5; const nr = log.filter(r => Date.parse(r.quando) >= ini && Date.parse(r.quando) < fim); serie.push({ ate: iso(fim), criados: nr.filter(ok).length, falhas: nr.filter(r => r.resultado === 'falhou').length }); }
    const v10 = cont(log, r => ok(r) && r.quando >= d10) / 10, v60 = cont(log, r => ok(r) && r.quando >= d60) / 60, vel = v10 > 0 ? v10 : v60;
    const hoje = num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND autor = 'agente' AND created_at > $1`, [d24]))[0].c);
    const q = async sql => num((await db.q(sql, [d24]))[0].c);
    const trava = (await db.q(`SELECT valor FROM @config WHERE chave = 'rot_trava'`))[0], ult = await require('./rotina').ultima(db);
    const resumo = ult.resultado || {}, rem = (resumo.empresas && resumo.empresas.restam) || {};
    const ultimoRegistro = log[0] ? log[0].quando : null, ativo = !!ultimoRegistro && agora - Date.parse(ultimoRegistro) < 120000;
    return {
      agora: iso(agora), atualizado_em: iso(agora),
      estado: { rotina_rodando: !!(trava && trava.valor > iso(agora)), gerando_agora: ativo, ultimo_registro: ultimoRegistro, ultima_rotina: ult.quando || null, origem_ultima: resumo.origem || null, ms_ultima: resumo.ms || null, cadeia: resumo.cadeia || 0, restam_rotina: rem },
      prontidao: { ia: !!String(process.env.ANTHROPIC_API_KEY || '').trim(), insta_instituto: !!String(cg.ag_insta_instituto || '').trim(), rotina_automatica: cg.ag_auto !== '0', agendador: String(process.env.CRON_SECRET || '').trim().length >= 16, so_com_base: soBase },
      elegiveis: { total: pendentes, por_grupo: el },
      ultimas_24h: { tentativas: log.length, criados: cont(log, r => r.resultado === 'criado'), genericos: cont(log, r => r.resultado === 'generico'), falhas: cont(log, r => r.resultado === 'falhou'), pulados: cont(log, r => r.resultado === 'pulado'), reprovados_juiz: cont(log, r => ok(r) && r.juiz_ok === 0), ms_medio: log.filter(r => r.ms != null).length ? Math.round(log.filter(r => r.ms != null).reduce((a, r) => a + r.ms, 0) / log.filter(r => r.ms != null).length) : null },
      teto: { por_dia: num(cg.ag_rascunhos_dia), usados_24h: hoje, restante: Math.max(0, num(cg.ag_rascunhos_dia) - hoje) },
      velocidade: { por_minuto: Math.round(vel * 10) / 10, eta_horas: vel > 0 ? Math.round(pendentes / vel / 60 * 10) / 10 : null },
      por_grupo: porGrupo, serie_24h: serie,
      falhas_por_motivo: soma(log.filter(r => r.resultado === 'falhou' || r.resultado === 'pulado'), 'motivo'), genericos_motivos: soma(log.filter(r => r.resultado === 'generico' && r.grupo < 2), 'motivo'),
      funil_24h: { gerados: await q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND autor = 'agente' AND created_at > $1`), aguardando_aprovacao: num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND autor = 'agente' AND status = 'rascunho'`))[0].c), aprovados_24h: await q(`SELECT COUNT(*) AS c FROM @msg_feedback WHERE acao = 'aprovou' AND created_at > $1`), descartados_24h: await q(`SELECT COUNT(*) AS c FROM @msg_feedback WHERE acao IN ('descartou','outra_versao') AND created_at > $1`), enviados_24h: await q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND canal = 'whatsapp' AND status IN ('enviada','entregue','lida') AND enviada_em > $1`) },
      feed: log.slice(0, 40)
    };
  });
  route('GET', '/api/admin/rascunhos-lote', adminOnly, async ({ db }) => {
    const cg = await cfgAg(db), f = filtroLote([], corteLote(cg), cg.ag_exige_interacao === '1', cg.ag_so_com_base === '1');
    const t = { 0: 0, 1: 0, 2: 0 }; for (const r of await db.q(`SELECT ${PRIO} AS t, COUNT(*) AS c ${f.w} GROUP BY 1`, f.p)) t[num(r.t)] = num(r.c);
    const so = cg.ag_so_com_base === '1', total = t[0] + t[1] + (so ? 0 : t[2]);
    return { elegiveis: total, site_e_instagram: t[0], um_dos_dois: t[1], sem_base: t[2], so_com_base: so, instagram_instituto: !!String(cg.ag_insta_instituto || '').trim(), exige_interacao: cg.ag_exige_interacao === '1' };
  });
  /* O lote e autonomo: le o site da empresa quando falta, personaliza com site e Instagram (API oficial) e, sem base nenhuma para personalizar,
     usa o modelo generico aprovado (sem inventar fato). Nada e enviado: so RASCUNHO, que passa pelo Juiz e pela aprovacao humana. */
  route('POST', '/api/admin/rascunhos-lote', adminOnly, async ({ db, user, body }) => {
    const cg = await cfgAg(db);
    if (!String(cg.ag_insta_instituto || '').trim()) throw new HttpError(409, 'Cadastre o @ oficial do Instagram do Instituto em Ajustes: a mensagem de abordagem o cita.', { codigo: 'sem_insta' });
    const lim = Math.max(1, Math.min(25, Number(body && body.limite) || 25)), ignorar = Array.isArray(body && body.ignorar) ? body.ignorar : [], exige = cg.ag_exige_interacao === '1', soBase = cg.ag_so_com_base === '1';
    const f = filtroLote(ignorar, corteLote(cg), exige, soBase);
    const cand = await db.q(`SELECT * ${f.w} ORDER BY COALESCE(prior_reg,0) DESC, COALESCE(grande_rede,0) ASC, COALESCE(prop_alta,0) DESC, ${PRIO}, COALESCE(afinidade,-1) DESC, created_at LIMIT ${lim}`, f.p);
    const out = { criados: 0, genericos: 0, sites_lidos: 0, reprovados_juiz: 0, falhas: [], falhas_detalhe: [], por_motivo: [], por_grupo: [{ criados: 0, genericos: 0 }, { criados: 0, genericos: 0 }, { criados: 0, genericos: 0 }], genericos_com_base: [], parar: false, tentadas: cand.length }, t0 = Date.now(), motivos = {};
    const falhou = (e, motivo) => { out.falhas.push(e.id); const m = String(motivo || 'Erro sem descrição').slice(0, 200); motivos[m] = (motivos[m] || 0) + 1; if (out.falhas_detalhe.length < 20) out.falhas_detalhe.push({ id: e.id, nome: e.nome, motivo: m }); };
    const processa = async (e) => {
      const ti = Date.now();
      try {
        /* confere o que e barato ANTES de ler o site: sem numero utilizavel nao ha o que gerar (e a empresa sai da fila) */
        const pc = await podeContatar(db, e, 'whatsapp');
        if (!pc.ok) { await marcaSemWa(db, e, pc.motivo); falhou(e, pc.motivo); await logRasc(db, 'lote', e, 'falhou', { motivo: pc.motivo, ms: Date.now() - ti }); return; }
        if (e.site && !e.resumo_em) {
          const nl = ag.siteNaoLegivel(e.site);
          if (nl) await toca(db, e.id, `resumo_em = $1, resumo_modo = 'ignorado', resumo_fonte = $2`, [nowIso(), nl.slice(0, 160)]);
          else { try { await enriquecerEmpresa(db, e, user); out.sites_lidos++; } catch (er) { await toca(db, e.id, `resumo_em = $1, resumo_modo = 'falhou', resumo_fonte = $2`, [nowIso(), String(er.message || 'falha').slice(0, 160)]); } }
          e = (await db.q(`SELECT * FROM @empresas WHERE id = $1`, [e.id]))[0];
        }
        const r = await criarRascunho(db, e, 'whatsapp', user, {});
        out.criados++; if (r.generico) out.genericos++; if (!r.juiz.aprovado) out.reprovados_juiz++;
        /* a ordem da fila e por grupo; aqui se mostra a que grupo cada rascunho pertence e, se saiu generico mesmo com site ou Instagram, por que nao deu para ler */
        const gr = grupoDe(e); out.por_grupo[gr].criados++;
        await logRasc(db, 'lote', e, r.generico ? 'generico' : 'criado', { motivo: r.motivo_generico, juiz_ok: r.juiz.aprovado, ms: Date.now() - ti });
        if (r.generico) { out.por_grupo[gr].genericos++; if (gr < 2 && out.genericos_com_base.length < 10) out.genericos_com_base.push({ id: e.id, nome: e.nome, motivo: String(r.motivo_generico || 'sem texto legível').slice(0, 240) }); }
      } catch (err) {
        if (err.extra && err.extra.codigo === 'sem_insta') { out.parar = true; falhou(e, err.message); await logRasc(db, 'lote', e, 'falhou', { motivo: err.message, ms: Date.now() - ti }); return; }
        falhou(e, err.message); await logRasc(db, 'lote', e, 'falhou', { motivo: err.message, ms: Date.now() - ti });
      }
    };
    /* quatro empresas ao mesmo tempo (ler site e consultar a IA e que demora); nenhuma nova comeca depois de 30 s para caber no limite da funcao */
    const fila = cand.slice();
    const trabalhador = async () => { while (fila.length && !out.parar && Date.now() - t0 < 30000) await processa(fila.shift()); };
    await Promise.all([trabalhador(), trabalhador(), trabalhador(), trabalhador()]);
    out.por_motivo = Object.keys(motivos).map(m => ({ motivo: m, total: motivos[m] })).sort((a, b) => b.total - a.total);
    out.segundos = Math.round((Date.now() - t0) / 100) / 10;
    const f2 = filtroLote(ignorar.concat(out.falhas), corteLote(cg), exige, soBase);
    out.restantes = num((await db.q(`SELECT COUNT(*) AS c ${f2.w}`, f2.p))[0].c);
    await audit(db, user, 'rascunhos.lote', String(out.criados), { genericos: out.genericos, falhas: out.falhas.length, motivos: out.por_motivo.slice(0, 5) });
    return out;
  });
  route('POST', '/api/admin/interagir/:empresa/:rede/concluir', adminOnly, async ({ db, user, params, body }) => encerraGrupo(db, user, params.empresa, params.rede, 'feita', body || {}));
  route('POST', '/api/admin/interagir/:empresa/:rede/pular', adminOnly, async ({ db, user, params, body }) => encerraGrupo(db, user, params.empresa, params.rede, 'pulada', body || {}));
  route('POST', '/api/admin/interacoes/:id/feita', adminOnly, fechaInteracao('feita'));
  route('POST', '/api/admin/interacoes/:id/pular', adminOnly, fechaInteracao('pulada'));

  /* ---------- rotina automatica: prepara o trabalho; a decisao de contato continua humana ---------- */
  _rot.empresas = async function (db, opts) {
    const ate = (opts && opts.ate) || Date.now() + 40000;
    const cg = await cfgAg(db), out = { ativa: cg.ag_auto !== '0', lidas: 0, rascunhos: 0, enviadas: 0, anonimizadas: 0, erros: 0 };
    if (!out.ativa) return out;
    const setentaDias = new Date(Date.now() - 7 * 864e5).toISOString();
    // 1) le o site oficial das empresas ainda nao analisadas (nova tentativa so apos 7 dias se falhou)
    const sqlPend = `FROM @empresas WHERE anonimizada = 0 AND site IS NOT NULL AND status NOT IN ('suprimida','recusada') AND (resumo_em IS NULL OR (resumo_modo = 'falhou' AND resumo_em < $1))`;
    // -1) prioridade regional das empresas ja cadastradas (so ordena; nada e excluido): classifica por cidade distinta, em fatias
    out.regiao = 0;
    try {
      await db.q(`UPDATE @empresas SET prior_reg = 0 WHERE prior_reg IS NULL AND (cidade IS NULL OR cidade = '')`);
      const cids = await db.q(`SELECT DISTINCT cidade FROM @empresas WHERE prior_reg IS NULL AND cidade IS NOT NULL AND cidade <> '' LIMIT 300`);
      for (const c of cids) { if (Date.now() > ate - 25000) break; const rg = regiao.classificar({ cidade: c.cidade }); await db.q(`UPDATE @empresas SET prior_reg = $1, uf = COALESCE(uf, $2) WHERE prior_reg IS NULL AND cidade = $3`, [rg.prioritaria, rg.uf || null, c.cidade]); out.regiao++; }
    } catch (err) { console.error('rotina.regiao', err && err.stack || err); }
    // -0.5) rede grande e propensao alta (categoria pelo nome): so ordenam, nunca excluem. Relatorios em /api/admin/empresas/redes-grandes e /categorias
    out.redes_grandes = 0;
    try {
      const todas = await db.q(`SELECT id, nome, grande_rede, prop_alta, categoria FROM @empresas WHERE anonimizada = 0 LIMIT 20000`);
      const marcado = grupos.classificar(todas);
      const divergem = todas.filter(e => Number(e.grande_rede || 0) !== marcado.get(e.id) || Number(e.prop_alta || 0) !== (categorias.propensaoAlta(e.nome) ? 1 : 0) || (e.categoria || '') !== categorias.classificar(e.nome));
      for (let i = 0; i < divergem.length && Date.now() < ate - 20000; i += 200) {
        const fatia = divergem.slice(i, i + 200);
        for (const e of fatia) await db.q(`UPDATE @empresas SET grande_rede = $1, prop_alta = $2, categoria = $3 WHERE id = $4`, [marcado.get(e.id), categorias.propensaoAlta(e.nome) ? 1 : 0, categorias.classificar(e.nome), e.id]);
        out.redes_grandes += fatia.length;
      }
    } catch (err) { console.error('rotina.redes_grandes', err && err.stack || err); }
    // 0) cadastro automatico dos achados das campanhas de varredura que o dono iniciou (cadastrar nao e contatar: o contato segue as mesmas travas)
    out.cadastradas = 0;
    if (cg.ag_cadastro_auto !== '0') {
      const ach = await db.q(`SELECT a.place_id, a.nome, a.site, a.telefone, a.endereco, v.cidade, v.estado, v.nome AS camp FROM @varredura_achados a JOIN @varreduras v ON v.id = a.varredura_id WHERE v.iniciada_em IS NOT NULL AND a.telefone IS NOT NULL AND NOT EXISTS (SELECT 1 FROM @empresas e WHERE e.place_id = a.place_id) ORDER BY a.created_at LIMIT 1000`);
      for (const a of ach) { if (Date.now() > ate - 20000) break; try { await cadastrarEmpresa(db, null, { nome: a.nome, cidade: a.cidade || '', origem: 'google_places', place_id: a.place_id, endereco: a.endereco || '', uf: a.estado || '', site: a.site || '', telefone: a.telefone || '', nota: 'Campanha: ' + a.camp }); out.cadastradas++; } catch (err) { if (!(err && err.status === 409)) out.erros++; } }
    }
    // 1) le o site oficial das empresas ainda nao analisadas, em rodadas ate o prazo (nova tentativa so apos 7 dias se falhou)
    for (let rod = 0; rod < 30 && Date.now() < ate - 15000; rod++) {
    const pend = await db.q(`SELECT * ${sqlPend} ORDER BY created_at LIMIT 5`, [setentaDias]); if (!pend.length) break;
    for (const e of pend) {
      // link de delivery ou encurtador: nao e lido (nem conta como erro); fica marcado como ignorado e a empresa segue o fluxo
      const nl = ag.siteNaoLegivel(e.site);
      if (nl) { await toca(db, e.id, `resumo_em = $1, resumo_modo = 'ignorado', resumo_fonte = $2`, [nowIso(), nl.slice(0, 160)]); out.sites_ignorados = (out.sites_ignorados || 0) + 1; continue; }
      try { await enriquecerEmpresa(db, e, null); out.lidas++; }
      catch (err) { out.erros++; await toca(db, e.id, `resumo_em = $1, resumo_modo = 'falhou', resumo_fonte = $2`, [nowIso(), String(err.message || 'falha').slice(0, 160)]); }
    }
    }
    // 2) empresas com Instagram ou Facebook: cria as tarefas de interacao (curtir e comentar) para a equipe fazer no aplicativo, em ritmo diario limitado
    const ontem = new Date(Date.now() - 864e5).toISOString();
    const jaHoje = num((await db.q(`SELECT COUNT(DISTINCT empresa_id) AS c FROM @empresa_interacoes WHERE created_at > $1`, [ontem]))[0].c), cap = Math.max(0, num(cg.ag_interacoes_dia) - jaHoje);
    out.tarefas = 0;
    if (cap > 0 && cg.ag_exige_interacao === '1') {
      const novas = await db.q(`SELECT * FROM @empresas e WHERE anonimizada = 0 AND (instagram IS NOT NULL OR facebook IS NOT NULL) AND status NOT IN ('suprimida','recusada') AND NOT EXISTS (SELECT 1 FROM @supressao s WHERE s.canal = 'empresa' AND s.chave = e.id) AND (resumo_em IS NOT NULL OR site IS NULL) AND NOT EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id) ORDER BY afinidade DESC, created_at LIMIT $1`, [cap]);
      for (const e of novas) {
        for (const [rede, url] of [['instagram', e.instagram], ['facebook', e.facebook]]) {
          if (!url) continue;
          for (const tipo of ['curtir', 'comentar']) { await db.q(`INSERT INTO @empresa_interacoes (id, empresa_id, rede, tipo, alvo_url, texto, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,'pendente',$7)`, [uid(), e.id, rede, tipo, url, tipo === 'comentar' ? ag.comentarioSugerido(e) : null, nowIso()]); out.tarefas++; }
        }
        if (e.instagram) {
          const h = ag.handleInsta(e.instagram), r = h ? await require('./social').ultimaPublicacao(h, db) : { ok: false };
          if (r.ok) { const d = ag.limpaTrecho(r.legenda.replace(/#\S+|@\S+|https?:\/\/\S+/g, ' ')); await db.q(`UPDATE @empresa_interacoes SET post_url = $1, publicacao = $2 WHERE empresa_id = $3 AND rede = 'instagram'`, [r.permalink, d, e.id]); if (d.length >= 8) await db.q(`UPDATE @empresa_interacoes SET texto = $1 WHERE empresa_id = $2 AND rede = 'instagram' AND tipo = 'comentar'`, [ag.comentarioSugerido(e, d), e.id]); out.publicacoes_lidas = (out.publicacoes_lidas || 0) + 1; }
        }
        await evento(db, null, 'interacao_planejada', e.id, {});
      }
    }
    // 3) prepara o rascunho de WhatsApp quando o fluxo chegou ao fim: sem redes, apos a analise do site; com redes, apos as interacoes feitas e a espera
    //    (sem telefone nao ha WhatsApp; rascunho descartado nao volta; a equipe ainda aprova cada mensagem)
    const corte = new Date(Date.now() - num(cg.ag_espera_h) * 36e5).toISOString();
    const exI = cg.ag_exige_interacao === '1';
    const soB = cg.ag_so_com_base === '1' ? ' AND (site IS NOT NULL OR instagram IS NOT NULL)' : '';
    const cand = await db.q(`SELECT * FROM @empresas e WHERE anonimizada = 0 AND status IN ('nova','em_analise','aprovada') AND NOT EXISTS (SELECT 1 FROM @supressao s WHERE s.canal = 'empresa' AND s.chave = e.id) AND (resumo_em IS NOT NULL OR site IS NULL) AND ((telefone IS NOT NULL AND COALESCE(wa_invalido, 0) = 0) OR cons_email_at IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM @empresa_msgs m WHERE m.empresa_id = e.id AND m.direcao = 'saida' AND m.autor = 'agente') AND ($2 = 0 OR (instagram IS NULL AND facebook IS NULL) OR (EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id) AND NOT EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id AND (i.status = 'pendente' OR i.feita_em >= $1)))) ${soB} ORDER BY COALESCE(prior_reg,0) DESC, COALESCE(grande_rede,0) ASC, COALESCE(prop_alta,0) DESC, ${PRIO}, afinidade DESC, created_at LIMIT 50`, [corte, exI ? 1 : 0]);
    const hoje = num((await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND autor = 'agente' AND created_at > $1`, [new Date(Date.now() - 864e5).toISOString()]))[0].c), capDia = Math.max(0, num(cg.ag_rascunhos_dia) - hoje);
    out.rascunhos_hoje = hoje; out.teto_rascunhos_dia = num(cg.ag_rascunhos_dia);
    const tR = Date.now();
    for (const e of cand) {
      if (Date.now() > ate - 5000 || out.rascunhos >= capDia) break;
      for (const canal of ['whatsapp', 'email']) {
        { const pc = await podeContatar(db, e, canal); if (!pc.ok) { if (canal === 'whatsapp') { await marcaSemWa(db, e, pc.motivo); await logRasc(db, 'rotina', e, 'pulado', { motivo: pc.motivo }); } continue; } }
        const ti = Date.now();
        try { const rr = await criarRascunho(db, e, canal, null, {}); out.rascunhos++; await logRasc(db, 'rotina', e, rr.generico ? 'generico' : 'criado', { motivo: rr.motivo_generico, juiz_ok: rr.juiz.aprovado, ms: Date.now() - ti }); break; } catch (err) { await logRasc(db, 'rotina', e, 'falhou', { motivo: err.message, ms: Date.now() - ti }); if (err.extra && err.extra.codigo === 'sem_insta') { out.sem_insta_instituto = (out.sem_insta_instituto || 0) + 1; break; } if (err.extra && err.extra.codigo === 'sem_personalizacao') { out.sem_base = (out.sem_base || 0) + 1; continue; } out.erros++; }
      }
    }
    // o que ainda resta (a rotina se encadeia enquanto houver trabalho e prazo)
    out.restam = { sites: num((await db.q(`SELECT COUNT(*) AS c ${sqlPend}`, [setentaDias]))[0].c), rascunhos: capDia - out.rascunhos > 0 ? num((await db.q(`SELECT COUNT(*) AS c FROM @empresas e WHERE anonimizada = 0 AND status IN ('nova','em_analise','aprovada') AND NOT EXISTS (SELECT 1 FROM @supressao s WHERE s.canal = 'empresa' AND s.chave = e.id) AND (resumo_em IS NOT NULL OR site IS NULL) AND ((telefone IS NOT NULL AND COALESCE(wa_invalido, 0) = 0) OR cons_email_at IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM @empresa_msgs m WHERE m.empresa_id = e.id AND m.direcao = 'saida' AND m.autor = 'agente') AND ($2 = 0 OR (instagram IS NULL AND facebook IS NULL) OR (EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id) AND NOT EXISTS (SELECT 1 FROM @empresa_interacoes i WHERE i.empresa_id = e.id AND (i.status = 'pendente' OR i.feita_em >= $1)))) ${soB}`, [corte, exI ? 1 : 0]))[0].c) : 0, achados: cg.ag_cadastro_auto !== '0' ? num((await db.q(`SELECT COUNT(*) AS c FROM @varredura_achados a JOIN @varreduras v ON v.id = a.varredura_id WHERE v.iniciada_em IS NOT NULL AND NOT EXISTS (SELECT 1 FROM @empresas e WHERE e.place_id = a.place_id)`))[0].c) : 0 };
    // 4) (removido) A rotina NUNCA envia. Mensagem aprovada espera a equipe enviar, uma a uma (decisao do dono, 26/12/2026: sem disparo automatizado).
    // 5) retencao: so se a equipe ligou a limpeza automatica
    if (cg.ag_retencao_auto === '1') {
      const corte = new Date(Date.now() - num(cg.ag_retencao_dias) * 864e5).toISOString();
      const lista = await db.q(`SELECT * FROM @empresas WHERE anonimizada = 0 AND status IN ('suprimida','recusada') AND updated_at < $1 LIMIT 100`, [corte]);
      for (const e of lista) { await anonimizarEmpresa(db, e, null, evento); out.anonimizadas++; }
    }
    return out;
  };
}

/* ---------- WhatsApp: webhook (verificacao e eventos) ---------- */
function verificarDesafio(q) {
  const tk = String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  if (tk && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && Buffer.byteLength(q['hub.verify_token']) === Buffer.byteLength(tk) && crypto.timingSafeEqual(Buffer.from(q['hub.verify_token']), Buffer.from(tk))) return String(q['hub.challenge'] || '');
  return null;
}
async function porTelefone(db, tel) {
  return (await db.q(`SELECT * FROM @empresas WHERE anonimizada = 0 AND (cons_whatsapp_numero = $1 OR telefone = $1) ORDER BY created_at LIMIT 1`, [tel]))[0] || null;
}
/* efeitos da classificacao (so registra e organiza; nunca envia): grava a classe na mensagem e ajusta a ficha */
async function aplicarClasse(db, e, msgId, cl, audit) {
  const info = JSON.stringify({ resumo: cl.resumo || '', retomar_dias: cl.retomar_dias || 0, fonte: cl.fonte });
  await db.q(`UPDATE @empresa_msgs SET classe = $1, classe_info = $2 WHERE id = $3`, [cl.classe, info, msgId]);
  const sets = [];
  if (resp.PEDE_EQUIPE.includes(cl.classe)) sets.push('precisa_humano = 1');
  if (cl.classe === 'interesse' && ['nova', 'em_analise', 'aprovada', 'contatada'].includes(e.status)) sets.push(`status = 'interessada'`);
  if (cl.classe === 'recusa' && !['apoiadora', 'suprimida', 'recusada'].includes(e.status)) sets.push(`status = 'recusada'`);
  if (sets.length) await db.q(`UPDATE @empresas SET ${sets.join(', ')}, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]);
  /* "agora nao": o sistema lembra a equipe na data (o prazo dito pela empresa; sem prazo, 60 dias). Nao envia nada. */
  if (cl.classe === 'agora_nao') {
    const dias = Math.max(14, Math.min(730, Number(cl.retomar_dias) || 60));
    await db.q(`UPDATE @retomadas SET status = 'substituida', resolvida_em = $1 WHERE empresa_id = $2 AND status = 'aberta'`, [nowIso(), e.id]);
    await db.q(`INSERT INTO @retomadas (id, empresa_id, msg_id, devida_em, status, created_at) VALUES ($1,$2,$3,$4,'aberta',$5)`, [uid(), e.id, msgId, new Date(Date.now() + dias * 864e5).toISOString(), nowIso()]);
  }
  await audit('classificou', e.id, { msg: msgId, classe: cl.classe, fonte: cl.fonte });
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
    const idEntrada = uid();
    await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, wa_id, created_at) VALUES ($1,$2,'whatsapp','entrada',$3,'recebida','empresa',$4,$5)`, [idEntrada, e.id, (m.texto || '[' + (m.tipo || 'mensagem') + ' sem texto]').slice(0, 1500), m.id, nowIso()]);
    out.mensagens++;
    const responder = async (texto, autor) => {
      if (!wa.configurado()) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); return false; }
      try { const r = await wa.enviarTexto(tel, texto); await db.q(`INSERT INTO @empresa_msgs (id, empresa_id, canal, direcao, texto, status, autor, wa_id, created_at, enviada_em) VALUES ($1,$2,'whatsapp','saida',$3,'enviada',$4,$5,$6,$6)`, [uid(), e.id, texto, autor, r.id || null, nowIso()]); return true; }
      catch (err) { await audit('wa_falha', e.id, { erro: err.message }); await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); return false; }
    };
    if (ag.ehPedidoParar(m.texto)) {
      const motivoParar = ag.ehSair(m.texto) ? 'respondeu SAIR' : 'pediu para parar';
      await suprimir(db, 'whatsapp', tel, motivoParar);
      await pararEmpresa(db, e, motivoParar, null, 'whatsapp');
      await audit('sair', e.id, { canal: 'whatsapp' });
      await responder('Tudo certo. Você não receberá mais mensagens do Instituto Bem Me Care por aqui. Obrigado pela atenção!', 'sistema');
      continue;
    }
    if (await suprimido(db, 'whatsapp', tel)) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); continue; }
    if (!m.texto) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); await audit('midia_recebida', e.id, { tipo: m.tipo }); continue; }
    const recentes = await db.q(`SELECT direcao, texto FROM @empresa_msgs WHERE empresa_id = $1 AND canal = 'whatsapp' AND status <> 'cancelada' ORDER BY created_at DESC LIMIT 8`, [e.id]);
    const hist = []; recentes.reverse().forEach(x => { const role = x.direcao === 'entrada' ? 'user' : 'assistant', tx = String(x.texto).replace(/\s+/g, ' ').slice(0, 600); if (hist.length && hist[hist.length - 1].role === role) hist[hist.length - 1].content += ' ' + tx; else hist.push({ role, content: tx }); });
    while (hist.length && hist[0].role !== 'user') hist.shift();
    /* classifica a resposta: a equipe ve o que e; o assistente virtual nao responde sozinho a "obrigado", "nao temos interesse", "agora nao" nem a indicacao de outra pessoa */
    const cl = await (deps.classificar || resp.classificar)(m.texto, hist);
    await aplicarClasse(db, e, idEntrada, cl, audit);
    if (resp.SEM_RESPOSTA_AUTOMATICA.includes(cl.classe)) { await audit('faq_pulado', e.id, { classe: cl.classe }); continue; }
    if ((await cfgAg(db)).ag_faq_auto === '0') { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); continue; }
    const lim = await db.q(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE empresa_id = $1 AND autor = 'faq' AND created_at > $2`, [e.id, new Date(Date.now() - 864e5).toISOString()]);
    if (num(lim[0].c) >= 8) { await db.q(`UPDATE @empresas SET precisa_humano = 1, updated_at = $1 WHERE id = $2`, [nowIso(), e.id]); continue; }
    const f = await (deps.faq || ag.responderFaq)(hist, { campanha, base: mp.baseUrl() });
    let texto = f.texto; if (f.interesse) texto += `\n\nPara doar agora, é por aqui: ${mp.baseUrl()}/#/doar?empresa=${e.codigo}`;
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
module.exports = { rotina: (db, opts) => _rot.empresas(db, opts), register, webhook, verificarDesafio, processarEntrada, podeContatar, suprimir, pararEmpresa, ligarDoacao, aoConfirmar, TXT_EMAIL, TXT_WA };
