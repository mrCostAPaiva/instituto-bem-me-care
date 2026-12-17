'use strict';
/* Busca assistida de empresas pela API oficial Google Places (New). Sem raspagem de pagina.
   A busca roda ao vivo, a equipe revisa cada resultado e o sistema so grava automaticamente o place_id.
   Nada e contatado: toda empresa encontrada entra sem consentimento, na fila de permissao. */
const env = k => String(process.env[k] || '').trim();
const configurado = () => env('GOOGLE_PLACES_KEY').length > 20;
const _deps = { fetch: (...a) => fetch(...a) };
const BASICO = ['places.id', 'places.displayName', 'places.formattedAddress', 'places.googleMapsUri', 'places.businessStatus', 'places.primaryTypeDisplayName'];
const CONTATO = ['places.websiteUri', 'places.nationalPhoneNumber'];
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
async function pagina(q, fields, pageToken) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000); let r;
  const corpo = { textQuery: q, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 20 }; if (pageToken) corpo.pageToken = pageToken;
  try {
    r = await _deps.fetch('https://places.googleapis.com/v1/places:searchText', { method: 'POST', signal: ac.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GOOGLE_PLACES_KEY'), 'x-goog-fieldmask': fields },
      body: JSON.stringify(corpo) });
  } catch (e) { const er = new Error('Falha de rede com o Google.'); er.status = 0; throw er; } finally { clearTimeout(t); }
  let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) { const er = new Error((j.error && j.error.message) || 'Erro do Google Places.'); er.status = r.status; er.google = j.error && j.error.status; throw er; }
  return j;
}
const mapa = p => ({ place_id: String(p.id || ''), nome: (p.displayName && p.displayName.text) || '', endereco: p.formattedAddress || '', tipo: (p.primaryTypeDisplayName && p.primaryTypeDisplayName.text) || '', site: p.websiteUri || null, telefone: p.nationalPhoneNumber || null, maps: p.googleMapsUri || null, status: p.businessStatus || null });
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
async function buscar({ consulta, cidade, contato, amplo }) {
  const fields = BASICO.concat(contato ? CONTATO : []).concat(['nextPageToken']).join(',');
  const cid = String(cidade || '').trim(), qs = variacoes(consulta, amplo).map(v => [v, cid].filter(Boolean).join(' em '));
  const vistos = new Map(); let consultas = 0;
  const grupos = await Promise.all(qs.map(q => todasPaginas(q, fields)));
  grupos.forEach(g => { consultas += 1; g.forEach(p => { const m = mapa(p); if (m.place_id && !vistos.has(m.place_id)) vistos.set(m.place_id, m); }); });
  return { lista: Array.from(vistos.values()), consultas, variacoes: qs.length };
}
function register(c) {
  const { route, HttpError, bad, str, audit, limited, adminOnly } = c;
  route('GET', '/api/admin/places/status', adminOnly, async () => ({ configurado: configurado() }));
  route('POST', '/api/admin/places/buscar', adminOnly, async ({ db, user, body }) => {
    if (!configurado()) throw bad('A busca no Google ainda não está conectada (falta a chave GOOGLE_PLACES_KEY na Vercel).');
    const consulta = str(body.consulta, 80), cidade = str(body.cidade, 60);
    if (consulta.length < 3) throw bad('Descreva o tipo de empresa, por exemplo "padaria" ou "clínica de fisioterapia".');
    if (!cidade) throw bad('Informe a cidade ou o bairro. A busca é sempre local.');
    if (await limited(db, 'places:' + (user && user.id || 'adm'), 30, 3600)) throw new HttpError(429, 'Limite de 30 buscas por hora para controlar o custo da chave.');
    let achados;
    try { achados = await buscar({ consulta, cidade, contato: body.contato === true, amplo: body.amplo === true }); }
    catch (e) {
      console.error('places.erro', e.status, e.google, String(e.message).slice(0, 200));
      await audit(db, user, 'places.erro', null, { status: e.status || 0, google: e.google || null });
      throw new HttpError(502, e.status === 403 || e.status === 400 ? 'O Google recusou a busca. Confira se a Places API (New) está ativada para essa chave e se a cobrança do projeto está ligada.' : 'Não foi possível buscar no Google agora. Tente de novo em instantes.');
    }
    const lista = achados.lista, ids = lista.map(a => a.place_id);
    const ja = ids.length ? await db.q(`SELECT id, place_id, nome FROM @empresas WHERE anonimizada = 0 AND place_id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')})`, ids) : [];
    const cad = Object.fromEntries(ja.map(x => [x.place_id, x.id]));
    await audit(db, user, 'places.buscar', null, { consulta, cidade, resultados: lista.length, amplo: body.amplo === true, contato: body.contato === true });
    return { total: lista.length, variacoes: achados.variacoes, amplo: body.amplo === true, resultados: lista.map(a => Object.assign({}, a, { ja_cadastrada: cad[a.place_id] || null })) };
  });
}
module.exports = { register, buscar, configurado, variacoes, _deps };
