'use strict';
/* PAINEL DE EVIDENCIAS DOS ENVIOS: o que saiu pela API oficial, para quem, quando, quem aprovou e o retorno da Meta.
   Telefone aparece so com os 4 ultimos digitos (minimizacao). Nada e enviado nem alterado aqui. */
const resp = require('./respostas');

const DIA = 864e5;
const dataSP = iso => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const mascara = t => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 4 ? '••••' + d.slice(-4) : ''; };
const numero = v => Number(v) || 0;

function register(c) {
  const { route, str, adminOnly } = c;
  const janela = q => { const dias = Math.min(90, Math.max(1, Math.floor(Number(q.dias) || 7))); return { dias, desde: new Date(Date.now() - dias * DIA).toISOString() }; };
  const ENVIADAS = `FROM @empresa_msgs m JOIN @empresas e ON e.id = m.empresa_id WHERE m.canal = 'whatsapp' AND m.direcao = 'saida' AND m.autor = 'agente' AND m.status IN ('enviada','entregue','lida')`;

  route('GET', '/api/admin/evidencias/resumo', adminOnly, async ({ db, query }) => {
    const { dias, desde } = janela(query), agora = Date.now(), ontem = new Date(agora - DIA).toISOString();
    const env = await db.q(`SELECT m.enviada_em, m.status, e.categoria, e.cidade ${ENVIADAS} AND m.enviada_em >= $1`, [desde]);
    const porDia = {}, porCat = {}, porCid = {};
    for (const r of env) {
      const dia = dataSP(r.enviada_em); porDia[dia] = (porDia[dia] || 0) + 1;
      const cat = r.categoria || 'Sem categoria'; porCat[cat] = (porCat[cat] || 0) + 1;
      const cid = r.cidade || 'Sem cidade'; porCid[cid] = (porCid[cid] || 0) + 1;
    }
    const seriePorDia = Object.keys(porDia).sort().map(d => ({ dia: d, enviadas: porDia[d] }));
    const enviadasHoje = env.filter(r => r.enviada_em >= ontem).length;
    const cfgLim = (await db.q(`SELECT valor FROM @config WHERE chave = 'ag_limite_dia'`))[0], limite = numero(cfgLim && cfgLim.valor) || 1000;
    const falhas = await db.q(`SELECT m.erro, m.created_at FROM @empresa_msgs m WHERE m.canal = 'whatsapp' AND m.direcao = 'saida' AND m.status = 'falhou' AND m.created_at >= $1`, [desde]);
    const motivosFalha = {}; for (const f of falhas) { const k = (f.erro || 'Sem descrição').slice(0, 120); motivosFalha[k] = (motivosFalha[k] || 0) + 1; }
    const respostas = await db.q(`SELECT m.classe, COUNT(*) AS c FROM @empresa_msgs m WHERE m.canal = 'whatsapp' AND m.direcao = 'entrada' AND m.created_at >= $1 AND m.classe IS NOT NULL GROUP BY m.classe`, [desde]);
    const respPorClasse = respostas.map(r => ({ classe: r.classe, rotulo: resp.CLASSES[r.classe] || r.classe, total: numero(r.c) })).sort((a, b) => b.total - a.total);
    const aprov = await db.q(`SELECT m.aprovado_por, COUNT(*) AS c ${ENVIADAS} AND m.enviada_em >= $1 AND m.aprovado_por IS NOT NULL GROUP BY m.aprovado_por`, [desde]);
    const nomes = Object.fromEntries((await db.q(`SELECT id, nome FROM @users`)).map(u => [u.id, u.nome]));
    const porAprovador = aprov.map(a => ({ nome: nomes[a.aprovado_por] || 'Equipe', total: numero(a.c) })).sort((a, b) => b.total - a.total);
    const top = (obj, n) => Object.entries(obj).map(([k, v]) => ({ nome: k, total: v })).sort((a, b) => b.total - a.total).slice(0, n);
    const totalEnv = env.length, totalFalhas = falhas.length, taxaFalha = totalEnv + totalFalhas ? Math.round(1000 * totalFalhas / (totalEnv + totalFalhas)) / 10 : 0;
    const insights = [];
    insights.push(`Hoje (últimas 24 h): ${enviadasHoje} de ${limite} envios do limite diário (${Math.round(100 * enviadasHoje / limite)}%).`);
    if (totalEnv) insights.push(`No período de ${dias} dia(s): ${totalEnv} envios pela API oficial.`);
    if (totalFalhas) insights.push(`Falhas no período: ${totalFalhas} (${taxaFalha}%). Principal motivo: ${top(motivosFalha, 1)[0] ? top(motivosFalha, 1)[0].nome : '—'}.`);
    const cat = top(porCat, 1)[0]; if (cat) insights.push(`Categoria com mais envios: ${cat.nome} (${cat.total}).`);
    const cid = top(porCid, 1)[0]; if (cid) insights.push(`Cidade com mais envios: ${cid.nome} (${cid.total}).`);
    const respostasTotal = respPorClasse.reduce((a, r) => a + r.total, 0);
    if (respostasTotal && totalEnv) insights.push(`Respostas recebidas no período: ${respostasTotal} (${Math.round(1000 * respostasTotal / totalEnv) / 10}% dos envios).`);
    const interesse = respPorClasse.find(r => r.classe === 'interesse');
    if (interesse) insights.push(`Empresas interessadas no período: ${interesse.total}.`);
    return { janela: { dias, desde }, limite_dia: limite, enviadas_24h: enviadasHoje, enviadas_periodo: totalEnv, falhas_periodo: totalFalhas, taxa_falha_pct: taxaFalha,
      por_dia: seriePorDia, por_categoria: top(porCat, 10), por_cidade: top(porCid, 10), motivos_falha: top(motivosFalha, 8), respostas: respPorClasse, por_aprovador: porAprovador, insights, atualizado_em: new Date(agora).toISOString() };
  });

  const filtroEnvios = (q, desde) => {
    const p = [desde], w = [];
    if (q.busca) { p.push('%' + str(q.busca, 60).toLowerCase() + '%'); w.push(`LOWER(e.nome) LIKE $${p.length}`); }
    if (q.categoria) { p.push(str(q.categoria, 80)); w.push(`e.categoria = $${p.length}`); }
    return { p, extra: w.length ? ' AND ' + w.join(' AND ') : '' };
  };

  route('GET', '/api/admin/evidencias/envios', adminOnly, async ({ db, query }) => {
    const { desde } = janela(query), { p, extra } = filtroEnvios(query, desde);
    const limite = Math.min(5000, Math.max(1, Math.floor(Number(query.limite) || 50))), pagina = Math.max(0, Math.floor(Number(query.pagina) || 0));
    const total = numero((await db.q(`SELECT COUNT(*) AS c ${ENVIADAS} AND m.enviada_em >= $1${extra}`, p))[0].c);
    const linhas = await db.q(`SELECT m.id, m.enviada_em, m.status, m.wa_id, m.texto, m.variante, m.aprovado_por, e.nome, e.cidade, e.categoria, e.telefone, e.cons_whatsapp_numero ${ENVIADAS} AND m.enviada_em >= $1${extra} ORDER BY m.enviada_em DESC LIMIT ${limite} OFFSET ${pagina * limite}`, p);
    const nomes = Object.fromEntries((await db.q(`SELECT id, nome FROM @users`)).map(u => [u.id, u.nome]));
    return { total, pagina, limite, envios: linhas.map(r => ({ id: r.id, enviada_em: r.enviada_em, status: r.status, wa_id: r.wa_id || null, empresa: r.nome, cidade: r.cidade || null, categoria: r.categoria || null, telefone_mascarado: mascara(r.cons_whatsapp_numero || r.telefone), mensagem: r.texto, modelo: r.variante || null, aprovado_por: nomes[r.aprovado_por] || 'Equipe' })) };
  });
}
module.exports = { register };
