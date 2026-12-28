'use strict';
/* RADAR DE ESCALA: a IA sugere o plano de varredura (segmentos e bairros) para uma cidade; o plano vira uma campanha
   pela rotina de varredura que ja existe, com o mesmo criterio de qualidade (nota, avaliacoes, telefone, operando).
   A IA so sugere: nada e buscado nem cadastrado sem a campanha ser criada e iniciada pela equipe. */
const chat = require('./chat');
const PL = require('./places');

const SEGMENTOS_BASE = ['restaurante', 'padaria', 'clínica odontológica', 'clínica de fisioterapia', 'supermercado', 'hortifruti', 'pet shop', 'academia', 'salão de beleza', 'lanchonete'];
const SISTEMA_PLANO = 'Voce planeja buscas de empresas em cidades brasileiras para um instituto social. Dada uma cidade, UF e uma regiao opcional, responda SOMENTE com JSON: {"segmentos": [ate 6 tipos de empresa de bairro com mais presenca e boa reputacao, em portugues, minusculas], "bairros": [ate 12 bairros reais dessa cidade e regiao, sem repetir]}. Se nao tiver certeza de um bairro, nao o inclua. Sem explicacoes.';

function lerPlano(txt) {
  const t = String(txt || ''), a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) return { segmentos: [], bairros: [] };
  try {
    const j = JSON.parse(t.slice(a, b + 1));
    const lista = (x, max) => Array.isArray(x) ? [...new Set(x.map(v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(v => v.length >= 2))].slice(0, max) : [];
    return { segmentos: lista(j.segmentos, 6), bairros: lista(j.bairros, 12) };
  } catch (e) { return { segmentos: [], bairros: [] }; }
}

function register(c) {
  const { route, HttpError, bad, str, limited, adminOnly } = c;

  route('POST', '/api/admin/radar/planejar', adminOnly, async ({ db, user, body }) => {
    const cidade = str(body.cidade, 60), estado = PL.ufDe(body.estado), regiao = str(body.regiao, 60);
    if (!cidade) throw bad('Informe a cidade.');
    if (!estado) throw bad('Escolha o estado.');
    if (await limited(db, 'radar:' + (user && user.id || 'adm'), 30, 3600)) throw new HttpError(429, 'Limite de 30 planos por hora.');
    let plano = { segmentos: [], bairros: [] }, aviso = null;
    try {
      const t = await chat.chamar({ system: SISTEMA_PLANO, max_tokens: 700, messages: [{ role: 'user', content: JSON.stringify({ cidade, estado, regiao }) }] });
      plano = lerPlano(t);
    } catch (e) { aviso = e && e.code === 'CHAT_OFF' ? 'A IA não está conectada: use os segmentos sugeridos e digite os bairros.' : 'Não foi possível pedir o plano à IA agora. Use os segmentos sugeridos.'; }
    if (!plano.segmentos.length) plano.segmentos = SEGMENTOS_BASE.slice(0, 6);
    const nome = `Radar ${cidade}${regiao ? ' · ' + regiao : ''}`;
    return { cidade, estado, regiao: regiao || null, nome, segmentos: plano.segmentos, bairros: plano.bairros, aviso, sugestao: { teto_chamadas: 200, amplo: false, contato: true } };
  });

  route('GET', '/api/admin/radar/achados', adminOnly, async ({ db }) => {
    const linhas = await db.q(`SELECT a.place_id, a.nome, a.endereco, a.telefone, a.site, a.avaliacao, a.avaliacoes, v.cidade, v.estado, v.nome AS campanha
      FROM @varredura_achados a JOIN @varreduras v ON v.id = a.varredura_id
      WHERE NOT EXISTS (SELECT 1 FROM @empresas e WHERE e.place_id = a.place_id AND e.anonimizada = 0)
      ORDER BY COALESCE(a.avaliacoes, 0) DESC, a.nome LIMIT 300`);
    const total = Number((await db.q(`SELECT COUNT(*) AS c FROM @varredura_achados a WHERE NOT EXISTS (SELECT 1 FROM @empresas e WHERE e.place_id = a.place_id AND e.anonimizada = 0)`))[0].c) || 0;
    return { total, achados: linhas.map(a => ({ place_id: a.place_id, nome: a.nome, endereco: a.endereco || '', telefone: a.telefone || null, site: a.site || null, avaliacao: a.avaliacao, avaliacoes: Number(a.avaliacoes) || 0, cidade: a.cidade || '', estado: a.estado || '', campanha: a.campanha })) };
  });
  route('GET', '/api/admin/radar/cobertura', adminOnly, async ({ db }) => {
    const linhas = await db.q(`SELECT v.cidade, v.estado, COUNT(DISTINCT v.id) AS campanhas, SUM(CASE WHEN v.status IN ('executando','pausada','pronta') THEN 1 ELSE 0 END) AS ativas, SUM(v.chamadas) AS chamadas
      FROM @varreduras v GROUP BY v.cidade, v.estado ORDER BY SUM(v.chamadas) DESC LIMIT 200`);
    const achados = await db.q(`SELECT v.cidade, v.estado, COUNT(*) AS achados, SUM(CASE WHEN a.telefone IS NOT NULL THEN 1 ELSE 0 END) AS com_telefone,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM @empresas e WHERE e.place_id = a.place_id AND e.anonimizada = 0) THEN 1 ELSE 0 END) AS cadastradas
      FROM @varredura_achados a JOIN @varreduras v ON v.id = a.varredura_id GROUP BY v.cidade, v.estado`);
    const por = Object.fromEntries(achados.map(a => [`${a.cidade}|${a.estado}`, a]));
    const cobertura = linhas.map(l => { const a = por[`${l.cidade}|${l.estado}`] || {}; return { cidade: l.cidade || 'Sem cidade', estado: l.estado || '', campanhas: Number(l.campanhas) || 0, ativas: Number(l.ativas) || 0, chamadas: Number(l.chamadas) || 0, achados: Number(a.achados) || 0, com_telefone: Number(a.com_telefone) || 0, cadastradas: Number(a.cadastradas) || 0 }; });
    const total = cobertura.reduce((t, x) => ({ cadastradas: t.cadastradas + x.cadastradas, achados: t.achados + x.achados, campanhas: t.campanhas + x.campanhas }), { cadastradas: 0, achados: 0, campanhas: 0 });
    return { total, cobertura };
  });
}
module.exports = { register, lerPlano };
