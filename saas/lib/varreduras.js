'use strict';
/* CAMPANHAS DE VARREDURA (Radar de Empresas Amigas).
   Um recorte salvo (segmentos + lugar) vira uma lista de consultas ao Google Places (API oficial, sem raspagem).
   Antes de iniciar, a tela mostra o tamanho do plano e o custo possivel; a equipe define um TETO de chamadas e inicia com um toque.
   A execucao anda em lotes pequenos (a tela chama "avancar" em sequencia) e para sozinha no teto, sem passar dele.
   Nada e contatado: o que a varredura acha fica numa lista para revisao; cadastrar uma empresa segue o fluxo de sempre
   (entra sem consentimento, na fila de permissao). Quem pediu para parar continua barrado pelo "parar global". */
const crypto = require('crypto');
const PL = require('./places');
const { isUnique } = require('./db');
const uid = () => crypto.randomUUID(), nowIso = () => new Date().toISOString();
const num = v => Number(v) || 0;
const TETO_MAX = 20000, SEGMENTOS_MAX = 12, LOCK_MIN = 3;
const MAX_CHAMADAS_POR_CONSULTA = PL.MAX_PAGINAS;
let _passo = null; // o passo de execucao, para a rotina em segundo plano usar o mesmo codigo da tela

/* Estimativa sem chamar o Google. O custo em reais so existe se a equipe informou o preco por mil chamadas (nao ha preco "oficial" gravado aqui:
   confira na tabela de precos do Google Cloud). A estimativa de empresas vem so do historico das varreduras ja feitas aqui. */
function estimar(p, hist) {
  const n = p.consultas.length, max = n * MAX_CHAMADAS_POR_CONSULTA, min = n;
  const preco = num(p.preco_mil_cent) > 0 ? num(p.preco_mil_cent) : null;
  const custo = c => preco ? Math.round(c * preco / 1000) : null;
  const porChamada = hist && hist.chamadas >= 30 ? hist.encontradas / hist.chamadas : null;
  const alcance = Math.min(max, p.teto || max);
  return {
    consultas: n, locais: p.locais, cortado: !!p.cortado,
    chamadas_min: min, chamadas_max: max,
    custo_min_cent: custo(min), custo_max_cent: custo(max), custo_teto_cent: p.teto ? custo(p.teto) : null,
    teto_basta: !p.teto || p.teto >= max,
    empresas_provaveis: porChamada == null ? null : Math.round(porChamada * Math.min(alcance, max) * 0.8) + '–' + Math.round(porChamada * Math.min(alcance, max)),
    base_historico: hist ? { chamadas: hist.chamadas, empresas: hist.encontradas } : null,
    avisos: [
      'Cada consulta devolve no máximo 60 empresas (3 páginas de 20). Áreas grandes pedem cidades ou bairros separados.',
      porChamada == null ? 'Sem histórico suficiente para estimar quantas empresas virão: depois das primeiras varreduras a estimativa aparece aqui.' : 'Estimativa feita só com as varreduras anteriores deste sistema; o resultado real pode variar.',
      preco ? 'O custo em reais usa o preço por mil chamadas que você informou.' : 'Informe o preço por mil chamadas (tabela do Google Cloud) para ver o custo em reais.'
    ]
  };
}
const statusOk = ['pronta', 'executando', 'pausada', 'teto', 'concluida', 'parada', 'erro'];

function register(c) {
  const { route, HttpError, bad, str, audit, adminOnly } = c;
  const hist = async db => { const r = (await db.q(`SELECT COALESCE(SUM(chamadas),0) AS c, COALESCE(SUM(encontradas),0) AS e FROM @varreduras WHERE chamadas > 0`))[0]; return { chamadas: num(r.c), encontradas: num(r.e) }; };
  const getV = async (db, id) => { const v = (await db.q(`SELECT * FROM @varreduras WHERE id = $1`, [id]))[0]; if (!v) throw new HttpError(404, 'Campanha não encontrada.'); return v; };
  const json = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };
  const pub = v => ({
    id: v.id, nome: v.nome, status: v.status, segmentos: json(v.segmentos, []), cidade: v.cidade, estado: v.estado, zona: v.zona, bairros: json(v.bairros, []),
    amplo: !!num(v.amplo), contato: !!num(v.contato), teto_chamadas: num(v.teto_chamadas), preco_mil_cent: v.preco_mil_cent == null ? null : num(v.preco_mil_cent),
    chamadas: num(v.chamadas), consultas_total: num(v.consultas_total), consultas_feitas: num(v.consultas_feitas), encontradas: num(v.encontradas),
    custo_cent: v.preco_mil_cent ? Math.round(num(v.chamadas) * num(v.preco_mil_cent) / 1000) : null,
    erro: v.erro || null, created_at: v.created_at, iniciada_em: v.iniciada_em, concluida_em: v.concluida_em
  });
  /* le e valida o recorte; o mesmo codigo serve a estimativa e a criacao */
  function recorte(body) {
    const segmentos = (Array.isArray(body.segmentos) ? body.segmentos : []).map(x => str(x, 80)).filter(x => x.length >= 3);
    const dedup = Array.from(new Set(segmentos.map(x => x.toLowerCase()))).map(k => segmentos.find(x => x.toLowerCase() === k)).slice(0, SEGMENTOS_MAX);
    if (!dedup.length) throw bad('Informe ao menos um segmento, por exemplo "padaria" ou "clínica de fisioterapia".');
    const cidade = str(body.cidade, 60), estado = PL.ufDe(body.estado), zona = str(body.zona, 60), bairros = PL.listaBairros(body.bairros), brasil = body.brasil === true;
    if (body.estado && !estado) throw bad('Estado inválido.');
    if (!estado && !cidade && !brasil) throw bad('Escolha o estado ou a cidade. Para o Brasil inteiro, marque a opção "Brasil inteiro".');
    if (cidade && !estado) throw bad('Escolha o estado da cidade: cidades de mesmo nome existem em estados diferentes.');
    const preco = body.preco_mil_cent === undefined || body.preco_mil_cent === null || body.preco_mil_cent === '' ? null : Number(body.preco_mil_cent);
    if (preco !== null && (!Number.isInteger(preco) || preco < 1 || preco > 100000)) throw bad('O preço por mil chamadas deve ser um valor em centavos de real, entre 1 e 100000.');
    const p = PL.plano({ segmentos: dedup, cidade, estado, zona, bairros, amplo: body.amplo === true, brasil });
    if (!p.consultas.length) throw bad('Com este recorte não há nenhuma consulta para fazer.');
    return { segmentos: dedup, cidade, estado, zona, bairros, amplo: body.amplo === true, contato: body.contato === true, brasil, preco, plano: p };
  }
  const tetoDe = body => { const t = Number(body.teto_chamadas); if (!Number.isInteger(t) || t < 1 || t > TETO_MAX) throw bad(`Defina o teto de chamadas ao Google, de 1 a ${TETO_MAX}. A campanha para sozinha quando chegar nele.`); return t; };

  route('GET', '/api/admin/varreduras', adminOnly, async ({ db }) => {
    const rows = await db.q(`SELECT * FROM @varreduras ORDER BY created_at DESC LIMIT 100`);
    return { configurado: PL.configurado(), teto_max: TETO_MAX, segmentos_max: SEGMENTOS_MAX, campanhas: rows.map(pub), historico: await hist(db) };
  });
  route('POST', '/api/admin/varreduras/estimar', adminOnly, async ({ db, body }) => {
    const r = recorte(body), teto = body.teto_chamadas ? tetoDe(body) : null;
    return estimar({ consultas: r.plano.consultas, locais: r.plano.locais, cortado: r.plano.cortado, teto, preco_mil_cent: r.preco }, await hist(db));
  });
  route('POST', '/api/admin/varreduras', adminOnly, async ({ db, user, body }) => {
    const nome = str(body.nome, 80); if (nome.length < 3) throw bad('Dê um nome à campanha, por exemplo "Padarias da Zona Leste".');
    const r = recorte(body), teto = tetoDe(body), id = uid();
    await db.q(`INSERT INTO @varreduras (id, nome, status, segmentos, cidade, estado, zona, bairros, amplo, contato, teto_chamadas, preco_mil_cent, plano, consultas_total, criado_por, created_at) VALUES ($1,$2,'pronta',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [id, nome, JSON.stringify(r.segmentos), r.cidade || null, r.estado || null, r.zona || null, JSON.stringify(r.bairros), r.amplo ? 1 : 0, r.contato ? 1 : 0, teto, r.preco, JSON.stringify(r.plano.consultas), r.plano.consultas.length, user && user.id || null, nowIso()]);
    await audit(db, user, 'varredura.criar', id, { nome, consultas: r.plano.consultas.length, teto });
    return { id, estimativa: estimar({ consultas: r.plano.consultas, locais: r.plano.locais, cortado: r.plano.cortado, teto, preco_mil_cent: r.preco }, await hist(db)) };
  });
  route('GET', '/api/admin/varreduras/:id', adminOnly, async ({ db, params }) => {
    const v = await getV(db, params.id);
    const ach = await db.q(`SELECT a.place_id, a.nome, a.endereco, a.tipo, a.site, a.telefone, (SELECT e.id FROM @empresas e WHERE e.place_id = a.place_id AND e.anonimizada = 0 LIMIT 1) AS ja_cadastrada FROM @varredura_achados a WHERE a.varredura_id = $1 ORDER BY a.created_at, a.nome LIMIT 500`, [v.id]);
    const p = estimar({ consultas: json(v.plano, []), locais: 0, teto: num(v.teto_chamadas), preco_mil_cent: v.preco_mil_cent }, await hist(db));
    return { campanha: pub(v), estimativa: p, achados: ach.map(a => ({ ...a, ja_cadastrada: a.ja_cadastrada || null })), novas: ach.filter(a => !a.ja_cadastrada).length };
  });
  route('PATCH', '/api/admin/varreduras/:id', adminOnly, async ({ db, user, params, body }) => {
    const v = await getV(db, params.id);
    if (body.teto_chamadas !== undefined) {
      const t = tetoDe(body);
      if (t < num(v.chamadas)) throw bad(`O teto não pode ficar abaixo das ${v.chamadas} chamadas já feitas.`);
      await db.q(`UPDATE @varreduras SET teto_chamadas = $1 WHERE id = $2`, [t, v.id]);
      if (v.status === 'teto' && t > num(v.chamadas)) await db.q(`UPDATE @varreduras SET status = 'pausada' WHERE id = $1`, [v.id]);
      await audit(db, user, 'varredura.teto', v.id, { de: num(v.teto_chamadas), para: t });
    }
    if (body.preco_mil_cent !== undefined) {
      const pr = body.preco_mil_cent === null || body.preco_mil_cent === '' ? null : Number(body.preco_mil_cent);
      if (pr !== null && (!Number.isInteger(pr) || pr < 1 || pr > 100000)) throw bad('Preço inválido.');
      await db.q(`UPDATE @varreduras SET preco_mil_cent = $1 WHERE id = $2`, [pr, v.id]);
    }
    return { ok: true };
  });
  route('POST', '/api/admin/varreduras/:id/iniciar', adminOnly, async ({ db, user, params }) => {
    if (!PL.configurado()) throw bad('A busca no Google ainda não está conectada (falta a chave GOOGLE_PLACES_KEY na Vercel).');
    const v = await getV(db, params.id);
    if (!['pronta', 'pausada', 'parada'].includes(v.status)) throw new HttpError(409, v.status === 'teto' ? 'O teto de chamadas acabou. Aumente o teto para continuar.' : 'Esta campanha não pode ser iniciada agora (' + v.status + ').');
    if (num(v.chamadas) >= num(v.teto_chamadas)) throw new HttpError(409, 'O teto de chamadas acabou. Aumente o teto para continuar.');
    const outra = (await db.q(`SELECT id, nome FROM @varreduras WHERE status = 'executando' AND id <> $1 AND atualizada_em > $2 LIMIT 1`, [v.id, new Date(Date.now() - 10 * 60000).toISOString()]))[0];
    if (outra) throw new HttpError(409, 'Já há uma campanha em andamento: ' + outra.nome + '. Termine ou pare essa antes.');
    await db.q(`UPDATE @varreduras SET status = 'executando', erro = NULL, iniciada_em = COALESCE(iniciada_em, $1), atualizada_em = $1 WHERE id = $2`, [nowIso(), v.id]);
    await audit(db, user, 'varredura.iniciar', v.id, { teto: num(v.teto_chamadas) });
    return { ok: true };
  });
  route('POST', '/api/admin/varreduras/:id/parar', adminOnly, async ({ db, user, params }) => {
    const v = await getV(db, params.id);
    if (!['executando', 'pausada'].includes(v.status)) throw new HttpError(409, 'Esta campanha não está em andamento.');
    await db.q(`UPDATE @varreduras SET status = 'parada', atualizada_em = $1 WHERE id = $2`, [nowIso(), v.id]);
    await audit(db, user, 'varredura.parar', v.id, { chamadas: num(v.chamadas) });
    return { ok: true };
  });
  /* um passo: ate LOTE consultas. A tela chama de novo enquanto o status for "executando" */
  const passo = async (db, user, id) => {
    const v0 = await getV(db, id);
    if (v0.status !== 'executando') return { campanha: pub(v0), feito: false };
    if (!PL.configurado()) throw bad('A busca no Google ainda não está conectada (falta a chave GOOGLE_PLACES_KEY na Vercel).');
    /* trava simples: um passo por vez (a janela de corrida e de milissegundos e o pior caso e repetir chamadas, nunca passar do teto gravado) */
    if (v0.lock_ate && v0.lock_ate > nowIso()) return { campanha: pub(v0), feito: false, ocupada: true };
    await db.q(`UPDATE @varreduras SET lock_ate = $1 WHERE id = $2`, [new Date(Date.now() + LOCK_MIN * 60000).toISOString(), v0.id]);
    const v = v0;
    const plano = json(v.plano, []), ini = num(v.consultas_feitas), lote = plano.slice(ini, ini + PL.LOTE);
    const orc = { usadas: num(v.chamadas), teto: num(v.teto_chamadas), estourou: false };
    let erro = null, feitas = 0, novos = 0, achadas = 0, prefixo = true;
    try {
      const fields = PL.camposVarredura();
      const res = await PL.emLotes(lote, async q => { try { return { q, r: await PL.consultaOrcada(q, fields, orc) }; } catch (e) { return { q, e }; } });
      for (const x of res) {
        if (x.e) { erro = x.e; prefixo = false; continue; }
        for (const p of x.r.places) {
          const m = PL.mapa(p); if (!m.place_id || !PL.qualificaBase(m)) continue; achadas++;
          try { await db.q(`INSERT INTO @varredura_achados (id, varredura_id, place_id, nome, endereco, tipo, site, telefone, avaliacao, avaliacoes, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [uid(), v.id, m.place_id, str(m.nome, 200), str(m.endereco, 300), str(m.tipo, 120), m.site ? str(m.site, 300) : null, m.telefone ? str(m.telefone, 40) : null, m.avaliacao, m.avaliacoes, nowIso()]); novos++; }
          catch (e) { if (!isUnique(e)) throw e; }
        }
        if (x.r.completa && prefixo) feitas++; else prefixo = false;
      }
    } catch (e) { erro = e; }
    /* consultas foram em ordem; so conta as completas do inicio do lote (a que parou pelo teto fica para depois) */
    const proxima = ini + feitas;
    let status = 'executando', msg = null;
    if (erro) {
      const f = erro.status === 403 || erro.status === 400;
      status = f ? 'erro' : 'pausada';
      msg = f ? 'O Google recusou a busca. Confira se a Places API (New) está ativada para a chave e se a cobrança do projeto está ligada.' : 'Falha de comunicação com o Google. Use "Continuar" para tentar de novo.';
      console.error('varredura.erro', erro.status, erro.google, String(erro.message).slice(0, 200));
    } else if (orc.estourou && orc.usadas >= orc.teto) status = proxima >= plano.length ? 'concluida' : 'teto';
    else if (proxima >= plano.length) status = 'concluida';
    await db.q(`UPDATE @varreduras SET status = $1, chamadas = $2, consultas_feitas = $3, encontradas = encontradas + $4, erro = $5, lock_ate = NULL, atualizada_em = $6, concluida_em = $7 WHERE id = $8`,
      [status, orc.usadas, proxima, novos, msg, nowIso(), status === 'concluida' ? nowIso() : null, v.id]);
    if (status !== 'executando') await audit(db, user, 'varredura.' + status, v.id, { chamadas: orc.usadas, consultas: proxima, de: plano.length, novas: novos });
    return { campanha: pub(await getV(db, v.id)), feito: true, novos, achadas };
  };
  _passo = passo;
  route('POST', '/api/admin/varreduras/:id/avancar', adminOnly, async ({ db, user, params }) => passo(db, user, params.id));
  route('DELETE', '/api/admin/varreduras/:id', adminOnly, async ({ db, user, params }) => {
    const v = await getV(db, params.id);
    if (v.status === 'executando') throw new HttpError(409, 'Pare a campanha antes de apagar.');
    await db.q(`DELETE FROM @varredura_achados WHERE varredura_id = $1`, [v.id]); await db.q(`DELETE FROM @varreduras WHERE id = $1`, [v.id]);
    await audit(db, user, 'varredura.apagar', v.id, { nome: v.nome });
    return { ok: true };
  });
}
/* ROTINA EM SEGUNDO PLANO: avanca a campanha que o dono iniciou (status "executando") ate o prazo, sem tela aberta.
   Nunca passa do teto gravado (o proprio passo confere) e para no primeiro erro do Google. */
/* achados com boa nota que a busca nao trouxe telefone: uma consulta de detalhe cada, ate o prazo da rotina */
async function enriquecer(db, ate) {
  const out = { consultados: 0, com_telefone: 0 };
  if (!PL.configurado()) return out;
  const rows = await db.q(`SELECT id, place_id FROM @varredura_achados WHERE telefone IS NULL AND detalhes_em IS NULL ORDER BY created_at LIMIT 400`);
  for (const a of rows) {
    if (Date.now() > ate) break;
    let d; try { d = await PL.detalhes(a.place_id); } catch (e) { console.error('varredura.detalhes', e.status, String(e.message).slice(0, 160)); break; }
    await db.q(`UPDATE @varredura_achados SET telefone = $1, site = COALESCE(site, $2), detalhes_em = $3 WHERE id = $4`, [d.telefone ? str(d.telefone, 40) : null, d.site ? str(d.site, 300) : null, nowIso(), a.id]);
    out.consultados++; if (d.telefone) out.com_telefone++;
  }
  return out;
}
async function rotina(db, ate) {
  const out = { passos: 0, achadas: 0, executando: 0 };
  if (!_passo || !PL.configurado()) return out;
  const vs = await db.q(`SELECT id FROM @varreduras WHERE status = 'executando' ORDER BY atualizada_em LIMIT 6`);
  for (const v of vs) {
    for (let k = 0; k < 200 && Date.now() < ate; k++) {
      let r; try { r = await _passo(db, null, v.id); } catch (e) { console.error('rotina.varredura', e && e.message); break; }
      if (!r.feito) break;
      out.passos++; out.achadas += r.achadas || 0;
      if (r.campanha.status !== 'executando') break;
    }
  }
  out.telefones = await enriquecer(db, ate);
  out.executando = num((await db.q(`SELECT COUNT(*) AS c FROM @varreduras WHERE status = 'executando'`))[0].c);
  return out;
}
module.exports = { register, estimar, rotina };
