'use strict';
/* Rotina automatica do Instituto: roda por agendamento (cron da Vercel) ou pelo botao do painel.
   Prepara o trabalho (le sites, monta rascunhos, reanalisa, drena filas ja aprovadas) e mede o que ainda depende de pessoas.
   Nao aprova nada e nao contorna nenhuma trava de envio: cada envio passa pelas mesmas regras do envio manual. */
const emp = require('./empresas');
const soc = require('./social');

const nowIso = () => new Date().toISOString();
async function grava(db, k, v) { await db.q(`DELETE FROM @config WHERE chave = $1`, [k]); await db.q(`INSERT INTO @config (chave, valor) VALUES ($1,$2)`, [k, String(v)]); }

async function executar(db, origem) {
  const ini = Date.now(), r = { origem, quando: nowIso() };
  for (const [k, fn] of [['empresas', emp.rotina], ['redes', soc.rotina]]) {
    try { r[k] = await fn(db); } catch (e) { console.error('rotina.' + k, e && e.stack || e); r[k] = { erro: String(e && e.message || e).slice(0, 160) }; }
  }
  r.ms = Date.now() - ini;
  await grava(db, 'rot_ultima', r.quando); await grava(db, 'rot_resultado', JSON.stringify(r).slice(0, 1500));
  await db.q(`INSERT INTO @auditoria (id, quando, user_id, acao, alvo, detalhe) VALUES ($1,$2,NULL,'rotina.executar',$3,$4)`, [require('crypto').randomUUID(), nowIso(), origem, JSON.stringify(r).slice(0, 1500)]).catch(() => {});
  return r;
}
async function pendencias(db) {
  const n = async (sql, p) => Number((await db.q(sql, p || []))[0].c || 0);
  const d7 = new Date(Date.now() - 7 * 864e5).toISOString();
  // as consultas sao independentes: rodam juntas (um unico tempo de ida e volta ao banco em vez de onze em fila)
  const d18 = new Date(Date.now() - 18 * 36e5).toISOString(), d24 = new Date(Date.now() - 864e5).toISOString();
  const [humano, aprovar, whats, fila, inter, semTel, redesAprovar, redesHumano, redesFila, falhasRedes, falhasEmp, dmJanela] = await Promise.all([
    n(`SELECT COUNT(*) AS c FROM @empresas WHERE anonimizada = 0 AND precisa_humano = 1`),
    n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND status = 'rascunho'`),
    n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND status = 'aprovada' AND canal = 'whatsapp'`),
    n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE direcao = 'saida' AND status = 'aprovada'`),
    n(`SELECT COUNT(*) AS c FROM @empresa_interacoes i JOIN @empresas e ON e.id = i.empresa_id WHERE i.status = 'pendente' AND e.anonimizada = 0`),
    n(`SELECT COUNT(*) AS c FROM @empresas WHERE anonimizada = 0 AND telefone IS NULL AND cons_whatsapp_numero IS NULL AND status NOT IN ('suprimida','recusada') AND origem <> 'whatsapp_entrada'`),
    n(`SELECT COUNT(*) AS c FROM @social_msgs WHERE status = 'analisada' AND origem = 'meta'`),
    n(`SELECT COUNT(*) AS c FROM @social_msgs WHERE precisa_humano = 1 AND status IN ('analisada','aprovada')`),
    n(`SELECT COUNT(*) AS c FROM @social_msgs WHERE status = 'aprovada'`),
    n(`SELECT COUNT(*) AS c FROM @social_msgs WHERE status = 'falhou' AND updated_at > $1`, [d7]),
    n(`SELECT COUNT(*) AS c FROM @empresa_msgs WHERE status = 'falhou' AND created_at > $1`, [d7]),
    // mensagem direta sem resposta ha 18 h a 24 h: a Meta fecha a janela de resposta em 24 h
    n(`SELECT COUNT(*) AS c FROM @social_msgs WHERE tipo = 'dm' AND origem = 'meta' AND status IN ('analisada','aprovada') AND recebido_em < $1 AND recebido_em >= $2`, [d18, d24])
  ]);
  return {
    empresas_precisam_de_pessoa: humano,
    mensagens_empresas_para_aprovar: aprovar,
    envios_whatsapp: whats,
    mensagens_empresas_aprovadas_na_fila: fila,
    interacoes_pendentes: inter,
    empresas_sem_telefone: semTel,
    redes_para_aprovar: redesAprovar,
    redes_precisam_de_pessoa: redesHumano,
    redes_aprovadas_na_fila: redesFila,
    falhas_7d: falhasRedes + falhasEmp,
    dm_janela_fechando: dmJanela
  };
}

/* ---------- painel da tela Redes: funil, tendencia de 14 dias e o que fazer primeiro ---------- */
const DIAS = 14;
const diaSP = t => new Date(new Date(t).getTime() - 3 * 36e5).toISOString().slice(0, 10); // dia no horario de Brasilia
function serie(carimbos, agora) {
  const base = agora || Date.now(), out = [], idx = {};
  for (let i = DIAS - 1; i >= 0; i--) { const d = diaSP(base - i * 864e5); idx[d] = out.length; out.push({ d, n: 0 }); }
  (carimbos || []).forEach(t => { if (!t) return; const k = idx[diaSP(t)]; if (k !== undefined) out[k].n++; });
  return out;
}
/* o que a equipe deve fazer primeiro: regras simples, em ordem de urgencia, so com dados que o sistema tem */
function prioridades(p, f) {
  p = p || {}; f = f || {}; const l = [];
  const add = (nivel, id, n, titulo, detalhe, href) => l.push({ nivel, id, n, titulo, detalhe, href });
  const pl = (n, a, b) => n === 1 ? a : b;
  if (p.dm_janela_fechando > 0) add('urgente', 'dm_janela', p.dm_janela_fechando, `${p.dm_janela_fechando} ${pl(p.dm_janela_fechando, 'mensagem direta com a janela', 'mensagens diretas com a janela')} de 24 h fechando`, 'Depois de 24 h a Meta não deixa mais responder. Responda agora.', '#/admin/redes');
  if (p.redes_precisam_de_pessoa > 0) add('urgente', 'redes_pessoa', p.redes_precisam_de_pessoa, `${p.redes_precisam_de_pessoa} ${pl(p.redes_precisam_de_pessoa, 'conversa', 'conversas')} nas redes ${pl(p.redes_precisam_de_pessoa, 'exige', 'exigem')} a equipe`, 'Crítica, pedido de ajuda, imprensa ou assunto sensível: a IA não responde sozinha.', '#/admin/redes');
  if (p.falhas_7d > 0) add('urgente', 'falhas', p.falhas_7d, `${p.falhas_7d} ${pl(p.falhas_7d, 'falha', 'falhas')} de envio nos últimos 7 dias`, 'Veja o motivo e reenvie ou descarte.', '#/admin/redes');
  if (p.redes_para_aprovar > 0) add('hoje', 'redes_aprovar', p.redes_para_aprovar, `${p.redes_para_aprovar} ${pl(p.redes_para_aprovar, 'resposta sugerida aguarda', 'respostas sugeridas aguardam')} sua aprovação`, 'A IA já classificou e sugeriu o texto. Revise e aprove.', '#/admin/redes');
  if (p.interacoes_pendentes > 0) add('hoje', 'interacoes', p.interacoes_pendentes, `${p.interacoes_pendentes} ${pl(p.interacoes_pendentes, 'tarefa', 'tarefas')} de curtir ou comentar em empresas`, 'Feitas pela equipe, uma a uma, no próprio Instagram.', '#/admin/interagir');
  if (p.mensagens_empresas_para_aprovar > 0) add('hoje', 'rascunhos', p.mensagens_empresas_para_aprovar, `${p.mensagens_empresas_para_aprovar} ${pl(p.mensagens_empresas_para_aprovar, 'mensagem', 'mensagens')} para empresas ${pl(p.mensagens_empresas_para_aprovar, 'aguarda', 'aguardam')} aprovação`, 'Nada sai sem a sua aprovação.', '#/admin/envio');
  if (p.envios_whatsapp > 0) add('hoje', 'whatsapp', p.envios_whatsapp, `${p.envios_whatsapp} ${pl(p.envios_whatsapp, 'WhatsApp aprovado pronto', 'WhatsApps aprovados prontos')} para enviar`, 'Envio assistido: um toque abre a conversa.', '#/admin/envio');
  const cad = f.cadastradas || 0, rede = f.com_rede || 0;
  if (cad >= 20 && rede / cad < 0.3) add('dica', 'poucas_redes', rede, `Só ${Math.round(100 * rede / cad)}% das empresas têm Instagram ou Facebook cadastrado`, `${rede} de ${cad}. Sem o perfil, a empresa não entra na fila de interação. Ler o site e conferir o cadastro aumenta esse número.`, '#/admin/agente');
  if (cad > 0 && (f.autorizaram || 0) === 0) add('dica', 'sem_permissao', 0, 'Nenhuma empresa autorizou contato ainda', 'A permissão registrada deixa o envio dentro das regras da Meta. O convite de adesão leva a empresa a autorizar.', '#/admin/agente');
  return l.length ? l.slice(0, 5) : [{ nivel: 'ok', id: 'em_dia', n: 0, titulo: 'Tudo em dia', detalhe: 'Não há nada esperando por você agora.', href: null }];
}
async function painel(db) {
  const n = async (sql, p) => Number((await db.q(sql, p || []))[0].c || 0), d14 = new Date(Date.now() - DIAS * 864e5).toISOString(), E = `FROM @empresas WHERE anonimizada = 0`;
  const [cadastradas, comRede, analisadas, interagidas, responderam, autorizaram, apoiadoras, feitas, recebidas, respondidas, pend] = await Promise.all([
    n(`SELECT COUNT(*) AS c ${E}`),
    n(`SELECT COUNT(*) AS c ${E} AND (instagram IS NOT NULL OR facebook IS NOT NULL)`),
    n(`SELECT COUNT(*) AS c ${E} AND afinidade IS NOT NULL`),
    n(`SELECT COUNT(DISTINCT i.empresa_id) AS c FROM @empresa_interacoes i JOIN @empresas e ON e.id = i.empresa_id WHERE i.status = 'feita' AND e.anonimizada = 0`),
    n(`SELECT COUNT(DISTINCT m.empresa_id) AS c FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.direcao = 'entrada' AND e.anonimizada = 0`),
    n(`SELECT COUNT(*) AS c ${E} AND (cons_email_at IS NOT NULL OR cons_whatsapp_at IS NOT NULL)`),
    n(`SELECT COUNT(*) AS c ${E} AND status = 'apoiadora'`),
    db.q(`SELECT feita_em AS t FROM @empresa_interacoes WHERE status = 'feita' AND feita_em > $1 LIMIT 5000`, [d14]),
    db.q(`SELECT created_at AS t FROM @social_msgs WHERE created_at > $1 LIMIT 5000`, [d14]),
    db.q(`SELECT respondida_em AS t FROM @social_msgs WHERE status = 'enviada' AND respondida_em > $1 LIMIT 5000`, [d14]),
    pendencias(db)
  ]);
  const funil = { cadastradas, com_rede: comRede, analisadas, interagidas, responderam, autorizaram, apoiadoras };
  return { funil, series: { interacoes: serie(feitas.map(r => r.t)), recebidas: serie(recebidas.map(r => r.t)), respondidas: serie(respondidas.map(r => r.t)) }, prioridades: prioridades(pend, funil), gerado_em: nowIso() };
}
async function ultima(db) {
  const r = await db.q(`SELECT chave, valor FROM @config WHERE chave IN ('rot_ultima','rot_resultado')`); const o = {}; r.forEach(x => { o[x.chave] = x.valor; });
  let res = null; try { res = o.rot_resultado ? JSON.parse(o.rot_resultado) : null; } catch (e) { res = null; }
  return { quando: o.rot_ultima || null, resultado: res };
}
module.exports = { executar, pendencias, ultima, painel, prioridades, serie };
