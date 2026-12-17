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
async function ultima(db) {
  const r = await db.q(`SELECT chave, valor FROM @config WHERE chave IN ('rot_ultima','rot_resultado')`); const o = {}; r.forEach(x => { o[x.chave] = x.valor; });
  let res = null; try { res = o.rot_resultado ? JSON.parse(o.rot_resultado) : null; } catch (e) { res = null; }
  return { quando: o.rot_ultima || null, resultado: res };
}
module.exports = { executar, pendencias, ultima };
