'use strict';
/* Busca assistida de empresas pela API oficial Google Places (New). Sem raspagem de pagina.
   A busca roda ao vivo, a equipe revisa cada resultado e o sistema so grava automaticamente o place_id.
   Nada e contatado: toda empresa encontrada entra sem consentimento, na fila de permissao. */
const env = k => String(process.env[k] || '').trim();
const configurado = () => env('GOOGLE_PLACES_KEY').length > 20;
const _deps = { fetch: (...a) => fetch(...a) };
const BASICO = ['places.id', 'places.displayName', 'places.formattedAddress', 'places.googleMapsUri', 'places.businessStatus', 'places.primaryTypeDisplayName'];
const CONTATO = ['places.websiteUri', 'places.nationalPhoneNumber'];
const AVALIACAO = ['places.rating', 'places.userRatingCount'];
const MAX_PAGINAS = 3; /* limite do Google: 20 por pagina, ate 60 por consulta */
/* variacoes para a busca ampla: uma consulta so nunca passa de 60 resultados, entao o sistema repete a busca com termos proximos */
const VARIACOES = [
  [/restaurante/i, ['restaurante', 'pizzaria', 'cantina italiana', 'churrascaria', 'restaurante japonês', 'lanchonete', 'bar e restaurante', 'self service almoço', 'hamburgueria']],
  [/padaria|confeitaria/i, ['padaria', 'confeitaria', 'panificadora', 'doceria']],
  [/cl[ií]nica|consult[oó]rio/i, ['clínica', 'clínica médica', 'clínica odontológica', 'consultório', 'fisioterapia']],
  [/mercado|supermercado/i, ['mercado', 'supermercado', 'mercearia', 'hortifruti', 'empório']],
  [/oficina/i, ['oficina mecânica', 'auto center', 'funilaria', 'autopeças']],
  [/ind[uú]stria|f[aá]brica/i, ['indústria', 'fábrica', 'metalúrgica', 'indústria alimentícia', 'confecção']]
];
function variacoes(consulta, amplo) {
  const base = String(consulta || '').trim();
  if (!amplo) return [base];
  const v = VARIACOES.find(x => x[0].test(base));
  const lista = v ? v[1].slice() : [base, base + ' e similares'];
  if (!lista.some(x => x.toLowerCase() === base.toLowerCase())) lista.unshift(base);
  return lista.slice(0, 9);
}
/* erro da API: mensagem e status do Google, mais o motivo especifico (reason, servico, metrica de cota) vindo de error.details. Nunca a chave. */
function erroGoogle(r, j) {
  const er = new Error((j && j.error && j.error.message) || 'Erro do Google Places.');
  er.status = r.status; er.google = j && j.error && j.error.status;
  const det = (j && j.error && Array.isArray(j.error.details) ? j.error.details : []);
  const info = det.find(d => d && (d.reason || d.metadata)) || {};
  er.google_motivo = String(info.reason || '').slice(0, 80) || null;
  er.google_servico = String((info.metadata && (info.metadata.service || info.metadata.quota_metric)) || '').slice(0, 120) || null;
  return er;
}
/* cota diaria do Google esgotada (nao e o limite por minuto, que passa sozinho) */
const cotaDiaria = e => !!e && e.status === 429 && /per day|perday/i.test(String(e.message) + ' ' + String(e.google_servico || ''));
/* a cota diaria renova a meia-noite do Pacifico: devolve essa hora no relogio de Brasilia (muda com o horario de verao de la) */
function horaRenovacao(agora) {
  const hora = tz => Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(agora || new Date()));
  return (hora('America/Sao_Paulo') - hora('America/Los_Angeles') + 24) % 24;
}
async function pagina(q, fields, pageToken) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000); let r;
  const corpo = { textQuery: q, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 20 }; if (pageToken) corpo.pageToken = pageToken;
  try {
    r = await _deps.fetch('https://places.googleapis.com/v1/places:searchText', { method: 'POST', signal: ac.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GOOGLE_PLACES_KEY'), 'x-goog-fieldmask': fields },
      body: JSON.stringify(corpo) });
  } catch (e) { const er = new Error('Falha de rede com o Google.'); er.status = 0; throw er; } finally { clearTimeout(t); }
  let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) { const er = erroGoogle(r, j); throw er; }
  return j;
}
const mapa = p => ({ place_id: String(p.id || ''), nome: (p.displayName && p.displayName.text) || '', endereco: p.formattedAddress || '', tipo: (p.primaryTypeDisplayName && p.primaryTypeDisplayName.text) || '', site: p.websiteUri || null, telefone: p.nationalPhoneNumber || null, maps: p.googleMapsUri || null, status: p.businessStatus || null, avaliacao: typeof p.rating === 'number' ? p.rating : null, avaliacoes: Number(p.userRatingCount) || 0 });
/* quem tem mais e melhores avaliacoes, site e telefone aparece primeiro. Nao e a nota do Google: e a ordem de quem vale a pena analisar */
const pontuacao = m => (m.avaliacao || 0) * 10 + Math.min(m.avaliacoes, 300) / 300 * 40 + (m.site ? 10 : 0) + (m.telefone ? 10 : 0) + (m.status === 'OPERATIONAL' || !m.status ? 0 : -100);
const ordenar = lista => lista.sort((a, b) => pontuacao(b) - pontuacao(a));
/* uma consulta, todas as paginas (ate 60) */
async function todasPaginas(q, fields) {
  const out = []; let token = null;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const j = await pagina(q, fields, token);
    (j.places || []).forEach(p => out.push(p));
    token = j.nextPageToken || null; if (!token) break;
  }
  return out;
}
const MAX_BAIRROS = 12, MAX_CONSULTAS = 60, LOTE = 12;
/* nome de bairro/zona aceito: texto curto, sem marcacao. Evita lixo e texto estranho dentro da consulta ao Google */
function limpaNome(s) {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 60);
  return t.length >= 2 && !/[<>{}\[\]"\\]/.test(t) ? t : '';
}
function listaBairros(b, max) {
  const vistos = new Set(), out = [];
  (Array.isArray(b) ? b : []).forEach(x => { const n = limpaNome(x), k = n.toLowerCase(); if (n && !vistos.has(k)) { vistos.add(k); out.push(n); } });
  return out.slice(0, max || MAX_BAIRROS);
}
/* onde buscar: cada bairro escolhido vira uma busca propria; sem bairros, usa a zona ou regiao como texto; sem nada, so a cidade */
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
/* sigla do estado (2 letras, maiuscula) ou '' se nao for um estado brasileiro */
const NOME_UF = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
const ufDe = s => { const u = String(s == null ? '' : s).trim().toUpperCase(); return UFS.includes(u) ? u : ''; };
function locais({ cidade, estado, zona, bairros }) {
  const uf = ufDe(estado), nc = limpaNome(cidade) || String(cidade || '').trim().slice(0, 60);
  /* sem cidade, a busca cobre o estado inteiro */
  if (!nc && uf) return ['estado de ' + NOME_UF[uf] + ', Brasil'];
  const cid = [nc, uf].filter(Boolean).join(', '), z = limpaNome(zona), bs = listaBairros(bairros);
  if (bs.length) return bs.map(b => [b, cid].filter(Boolean).join(', '));
  return [[z, cid].filter(Boolean).join(', ')];
}
async function emLotes(itens, fn) { const out = []; for (let i = 0; i < itens.length; i += LOTE) out.push(...await Promise.all(itens.slice(i, i + LOTE).map(fn))); return out; }
async function buscar({ consulta, cidade, estado, zona, bairros, contato, amplo }) {
  const fields = BASICO.concat(contato ? CONTATO.concat(AVALIACAO) : []).concat(['nextPageToken']).join(',');
  const ls = locais({ cidade, estado, zona, bairros }), todas = variacoes(consulta, amplo);
  /* varios locais: o total de consultas fica limitado, entao a busca ampla usa menos termos por local */
  const vs = ls.length > 1 ? todas.slice(0, Math.max(1, Math.floor(MAX_CONSULTAS / ls.length))) : todas;
  const qs = []; ls.forEach(l => vs.forEach(v => qs.push([v, l].filter(Boolean).join(' em '))));
  const vistos = new Map(); let consultas = 0;
  const grupos = await emLotes(qs, q => todasPaginas(q, fields));
  grupos.forEach(g => { consultas += 1; g.forEach(p => { const m = mapa(p); if (m.place_id && !vistos.has(m.place_id)) vistos.set(m.place_id, m); }); });
  return { lista: ordenar(Array.from(vistos.values())), consultas, variacoes: qs.length, locais: ls.length, termos: vs.length };
}
/* ---- campanhas de varredura: o plano (lista de consultas) sai do recorte salvo e a execucao respeita um teto de chamadas ----
   Uma "chamada" e uma requisicao ao Google (uma pagina de ate 20 resultados). Uma consulta custa de 1 a 3 chamadas. */
const MAX_PLANO = 2000;
function plano({ segmentos, cidade, estado, zona, bairros, amplo, brasil }) {
  let ls = (!ufDe(estado) && !String(cidade || '').trim()) ? (brasil ? ['Brasil'] : []) : locais({ cidade, estado, zona, bairros });
  ls = ls.filter(Boolean);
  const qs = [];
  (Array.isArray(segmentos) ? segmentos : []).forEach(sg => variacoes(sg, amplo).forEach(v => ls.forEach(l => { const q = [v, l].filter(Boolean).join(' em '); if (!qs.includes(q)) qs.push(q); })));
  return { consultas: qs.slice(0, MAX_PLANO), cortado: qs.length > MAX_PLANO, locais: ls.length };
}
/* uma consulta, todas as paginas, parando quando o teto acaba. orc = { usadas, teto, estourou }. A checagem e o incremento sao sincronos: sem corrida entre consultas em paralelo */
async function consultaOrcada(q, fields, orc) {
  const out = []; let token = null;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    if (orc.usadas >= orc.teto) { orc.estourou = true; return { places: out, completa: false }; }
    orc.usadas++;
    const j = await pagina(q, fields, token);
    (j.places || []).forEach(p => out.push(p));
    token = j.nextPageToken || null; if (!token) break;
  }
  return { places: out, completa: true };
}
const camposVarredura = () => BASICO.concat(CONTATO, AVALIACAO, ['nextPageToken']).join(',');
const NOTA_MINIMA = 4, AVALIACOES_MINIMAS = 10;
/* so entra na base quem tem telefone, opera e tem boa avaliacao no Google com volume suficiente */
const qualificaBase = m => (!m.status || m.status === 'OPERATIONAL') && m.avaliacao >= NOTA_MINIMA && m.avaliacoes >= AVALIACOES_MINIMAS;
const qualifica = m => !!m.telefone && qualificaBase(m);
/* telefone que nao veio na busca: uma consulta de detalhe por estabelecimento (so para quem ja passou da nota) */
async function detalhes(placeId) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000); let r;
  try {
    r = await _deps.fetch('https://places.googleapis.com/v1/places/' + encodeURIComponent(placeId), { method: 'GET', signal: ac.signal,
      headers: { 'x-goog-api-key': env('GOOGLE_PLACES_KEY'), 'x-goog-fieldmask': 'nationalPhoneNumber,websiteUri' } });
  } catch (e) { const er = new Error('Falha de rede com o Google.'); er.status = 0; throw er; } finally { clearTimeout(t); }
  let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) { const er = erroGoogle(r, j); throw er; }
  return { telefone: j.nationalPhoneNumber || null, site: j.websiteUri || null };
}
/* sugestao de bairros pela IA: so uma ajuda para quem opera. A pessoa confere e desmarca o que nao for da regiao antes de buscar */
const SISTEMA_BAIRROS = 'Voce ajuda a montar buscas de empresas em cidades brasileiras. O usuario informa uma cidade e uma zona ou regiao dela (por exemplo Zona Leste, Zona Norte, Recife Antigo). Responda SOMENTE com um array JSON de strings, com no maximo 15 nomes de bairros que voce tem certeza que pertencem a essa regiao dessa cidade. Se a regiao nao existir como divisao conhecida da cidade, ou se voce nao tiver certeza, responda []. Nao invente nomes, nao repita, nao escreva explicacoes.';
function lerBairros(txt) {
  const t = String(txt || ''), a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a < 0 || b < a) return [];
  try { return listaBairros(JSON.parse(t.slice(a, b + 1)), 15); } catch (e) { return []; }
}
async function sugerirBairros(cidade, zona, estado) {
  const chat = require('./chat');
  const t = await chat.chamar({ system: SISTEMA_BAIRROS, max_tokens: 500, messages: [{ role: 'user', content: JSON.stringify({ cidade, estado, regiao: zona }) }] });
  return lerBairros(t);
}
function register(c) {
  const { route, HttpError, bad, str, audit, limited, adminOnly } = c;
  route('GET', '/api/admin/places/status', adminOnly, async () => ({ configurado: configurado() }));
  route('POST', '/api/admin/places/bairros', adminOnly, async ({ db, user, body }) => {
    const cidade = str(body.cidade, 60), zona = str(body.zona, 60), estado = ufDe(body.estado);
    if (!cidade) throw bad('Informe a cidade, por exemplo "São Paulo".');
    if (!estado) throw bad('Escolha o estado da cidade.');
    if (!zona) throw bad('Informe a zona ou região, por exemplo "Zona Leste".');
    if (await limited(db, 'places-bairros:' + (user && user.id || 'adm'), 100, 3600)) throw new HttpError(429, 'Limite de 100 sugestões de bairros por hora.');
    let bairros;
    try { bairros = await sugerirBairros(cidade, zona, estado); }
    catch (e) { throw e && e.code === 'CHAT_OFF' ? bad('A IA ainda não está conectada (falta ANTHROPIC_API_KEY na Vercel). Digite a região no campo e busque assim mesmo.') : new HttpError(502, 'Não foi possível pedir a sugestão agora. Tente de novo ou digite a região no campo.'); }
    await audit(db, user, 'places.bairros', null, { cidade, estado, zona, sugeridos: bairros.length });
    return { bairros, max: MAX_BAIRROS, aviso: bairros.length ? 'Sugestão da IA. Confira e desmarque o que não for da região antes de buscar.' : 'A IA não tem certeza dos bairros dessa região. A busca usará o nome da região no texto.' };
  });
  route('POST', '/api/admin/places/buscar', adminOnly, async ({ db, user, body }) => {
    if (!configurado()) throw bad('A busca no Google ainda não está conectada (falta a chave GOOGLE_PLACES_KEY na Vercel).');
    const consulta = str(body.consulta, 80), cidade = str(body.cidade, 60), estado = ufDe(body.estado), zona = str(body.zona, 60), bairros = listaBairros(body.bairros);
    if (consulta.length < 3) throw bad('Descreva o tipo de empresa, por exemplo "padaria" ou "clínica de fisioterapia".');
    if (!estado) throw bad('Escolha o estado: cidades de mesmo nome existem em estados diferentes.');
    if (await limited(db, 'places:' + (user && user.id || 'adm'), 200, 3600)) throw new HttpError(429, 'Limite de 200 buscas por hora.');
    let achados;
    try { achados = await buscar({ consulta, cidade, estado, zona, bairros, contato: body.contato === true, amplo: body.amplo === true }); }
    catch (e) {
      console.error('places.erro', e.status, e.google, e.google_motivo || '', e.google_servico || '', String(e.message).slice(0, 200));
      await audit(db, user, 'places.erro', null, { status: e.status || 0, google: e.google || null, motivo: e.google_motivo || null, servico: e.google_servico || null });
      if (cotaDiaria(e)) throw new HttpError(429, `A cota diária de buscas do Google esgotou. Ela renova às ${horaRenovacao()}h (horário de Brasília). Para buscar mais no mesmo dia, aumente a cota no Google Cloud.`, { codigo: 'cota_diaria' });
      throw new HttpError(502, e.status === 403 || e.status === 400 ? 'O Google recusou a busca. Confira se a Places API (New) está ativada para essa chave e se a cobrança do projeto está ligada.' : 'Não foi possível buscar no Google agora. Tente de novo em instantes.');
    }
    const lista = achados.lista, ids = lista.map(a => a.place_id);
    const ja = ids.length ? await db.q(`SELECT id, place_id, nome FROM @empresas WHERE anonimizada = 0 AND place_id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')})`, ids) : [];
    const cad = Object.fromEntries(ja.map(x => [x.place_id, x.id]));
    await audit(db, user, 'places.buscar', null, { consulta, cidade, estado, zona: zona || null, bairros: bairros.length, consultas: achados.variacoes, resultados: lista.length, amplo: body.amplo === true, contato: body.contato === true });
    return { total: lista.length, variacoes: achados.variacoes, locais: achados.locais, amplo: body.amplo === true, resultados: lista.map(a => Object.assign({}, a, { ja_cadastrada: cad[a.place_id] || null })) };
  });
}
module.exports = { register, horaRenovacao, buscar, plano, consultaOrcada, camposVarredura, qualifica, qualificaBase, detalhes, mapa, emLotes, LOTE, MAX_PAGINAS, ufDe, UFS, NOME_UF, configurado, variacoes, locais, listaBairros, lerBairros, _deps };
