'use strict';
// Painel de trafego pago. Somente leitura: nenhuma chamada daqui altera a conta de anuncios.
// Sem META_ADS_TOKEN mostra a foto lida a mao no Gerenciador; com o token le a API de Marketing.

const CONTA = '502526521706595';
const DIA = 864e5;
const CAMPANHA = '120253780317660071'; // IBMC - Ninguém Sem Amparo - Tráfego 35-65

// Foto lida no Gerenciador de Anuncios e no Gerenciador de Eventos em 31/12/2026.
const FOTO = {
  lida_em: '2026-12-31',
  campanhas: [{ nome: 'IBMC - Ninguém Sem Amparo - Tráfego 35-65', status: 'ACTIVE', orcamento_total: 390, inicio: '2026-12-31', fim: '2027-01-07' }],
  anuncios: [{ campanha: 'IBMC - Ninguém Sem Amparo - Tráfego 35-65', nome: 'Novo anúncio de Tráfego', gasto: 21.47, impressoes: 4831, alcance: 4684, cliques: 155, lpv: 132 }],
  idades: [
    { idade: '35-44', gasto: 1.37, impressoes: 340, cliques: 9, lpv: 9 },
    { idade: '45-54', gasto: 4.81, impressoes: 1100, cliques: 27, lpv: 18 },
    { idade: '55-64', gasto: 15.29, impressoes: 3391, cliques: 119, lpv: 105 }
  ],
  dias: [],
  pixel_pageview_dia: 7
};

const n = v => Number(v) || 0;
const div = (a, b) => (b > 0 ? a / b : null);
const diaBR = iso => new Date(new Date(iso).getTime() - 3 * 36e5).toISOString().slice(0, 10); // America/Sao_Paulo
const menos = (dia, q) => new Date(Date.parse(dia + 'T12:00:00Z') - q * DIA).toISOString().slice(0, 10);

function taxas(l) {
  return {
    ...l,
    ctr: div(l.cliques * 100, l.impressoes),
    cpc: div(l.gasto, l.cliques),
    cpm: div(l.gasto * 1000, l.impressoes),
    custo_lpv: div(l.gasto, l.lpv),
    chegada: div(l.lpv * 100, l.cliques),
    frequencia: l.alcance ? div(l.impressoes, l.alcance) : null
  };
}
function somar(linhas) {
  const s = { gasto: 0, impressoes: 0, alcance: 0, cliques: 0, lpv: 0 };
  linhas.forEach(l => Object.keys(s).forEach(k => { s[k] += n(l[k]); }));
  s.gasto = Math.round(s.gasto * 100) / 100;
  return taxas(s);
}

const linhaApi = r => ({
  campanha: r.campaign_name, nome: r.ad_name, gasto: n(r.spend), impressoes: n(r.impressions), alcance: n(r.reach),
  cliques: n(r.inline_link_clicks), lpv: n(((r.actions || []).find(a => a.action_type === 'landing_page_view') || {}).value)
});

async function graph(token, caminho, params) {
  const versao = (process.env.META_ADS_API_VERSION || 'v27.0').trim(); // a Meta recusa versoes antigas da API de anuncios
  let url = 'https://graph.facebook.com/' + versao + '/' + caminho + '?' + new URLSearchParams(params);
  const dados = [];
  for (let i = 0; url && i < 10; i++) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ac.signal, headers: { authorization: 'Bearer ' + token } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(((j.error && j.error.message) || ('HTTP ' + r.status)).slice(0, 200));
      dados.push(...(j.data || []));
      url = j.paging && j.paging.next;
    } finally { clearTimeout(t); }
  }
  return dados;
}

async function aoVivo(token, conta, de, ate, deAnt, ateAnt) {
  const act = 'act_' + conta + '/';
  const filtro = JSON.stringify([{ field: 'campaign.id', operator: 'IN', value: [CAMPANHA] }]);
  const ins = (since, until, extra) => graph(token, act + 'insights', { time_range: JSON.stringify({ since, until }), filtering: filtro, limit: '500', fields: 'spend,impressions,reach,inline_link_clicks,actions', ...extra });
  const nivelAnuncio = { level: 'ad', fields: 'campaign_name,ad_name,spend,impressions,reach,inline_link_clicks,actions' };
  const [ads, idades, dias, total, anterior, camps] = await Promise.all([
    ins(de, ate, nivelAnuncio), ins(de, ate, { breakdowns: 'age' }), ins(de, ate, { time_increment: '1' }), ins(de, ate), ins(deAnt, ateAnt),
    graph(token, act + 'campaigns', { fields: 'name,effective_status,lifetime_budget,daily_budget,start_time,stop_time', limit: '200' })
  ]);
  return {
    lida_em: null,
    campanhas: camps.filter(c => c.id === CAMPANHA).map(c => ({ nome: c.name, status: c.effective_status, orcamento_total: c.lifetime_budget ? n(c.lifetime_budget) / 100 : null, orcamento_dia: c.daily_budget ? n(c.daily_budget) / 100 : null, inicio: c.start_time ? diaBR(c.start_time) : null, fim: c.stop_time ? diaBR(c.stop_time) : null })),
    anuncios: ads.map(linhaApi),
    idades: idades.map(r => ({ idade: r.age, ...linhaApi(r) })),
    dias: dias.map(r => ({ dia: r.date_start, ...linhaApi(r) })),
    total: total[0] ? linhaApi(total[0]) : null, // alcance do periodo vem da Meta: somar anuncios contaria a mesma pessoa duas vezes
    anterior: anterior[0] ? linhaApi(anterior[0]) : null
  };
}

async function doacoesNoPeriodo(db, de, ate) {
  const linhas = await db.q(`SELECT valor_cent, confirmada_em FROM @doacoes WHERE status = 'confirmada' AND confirmada_em >= $1`, [de + 'T03:00:00.000Z']);
  const no = linhas.filter(l => diaBR(l.confirmada_em) <= ate);
  return { qtd: no.length, valor: no.reduce((s, l) => s + n(l.valor_cent), 0) / 100 };
}

async function painel(db, query) {
  const periodo = [1, 7, 30, 90].includes(Number(query.dias)) ? Number(query.dias) : 30;
  const ate = diaBR(new Date().toISOString()), de = menos(ate, periodo - 1);
  const token = (process.env.META_ADS_TOKEN || '').trim();
  const conta = (process.env.META_ADS_ACCOUNT_ID || CONTA).replace(/\D/g, '');
  let d = null, erro = null;
  if (token) {
    try { d = await aoVivo(token, conta, de, ate, menos(de, periodo), menos(de, 1)); } catch (e) { erro = e.message; }
  }
  const fonte = d ? 'api' : 'foto';
  if (!d) d = FOTO;
  const deReal = fonte === 'api' ? de : FOTO.lida_em, ateReal = fonte === 'api' ? ate : FOTO.lida_em;
  return {
    fonte, erro, conta, configurado: !!token, periodo: { dias: periodo, de: deReal, ate: ateReal }, lida_em: d.lida_em,
    total: d.total ? taxas(d.total) : somar(d.anuncios),
    anterior: d.anterior ? taxas(d.anterior) : null,
    campanhas: d.campanhas,
    anuncios: d.anuncios.map(taxas),
    idades: d.idades.map(taxas),
    dias: d.dias.map(taxas),
    dias_com_entrega: fonte === 'api' ? d.dias.filter(x => x.impressoes > 0).length : 1,
    pixel_pageview_dia: d.pixel_pageview_dia == null ? null : d.pixel_pageview_dia,
    doacoes: await doacoesNoPeriodo(db, deReal, ateReal)
  };
}

module.exports = { painel };
