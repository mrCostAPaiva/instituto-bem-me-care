'use strict';
/* Busca assistida de empresas pela API oficial Google Places (New). Sem raspagem de pagina.
   A busca roda ao vivo, a equipe revisa cada resultado e o sistema so grava automaticamente o place_id.
   Nada e contatado: toda empresa encontrada entra sem consentimento, na fila de permissao. */
const env = k => String(process.env[k] || '').trim();
const configurado = () => env('GOOGLE_PLACES_KEY').length > 20;
const _deps = { fetch: (...a) => fetch(...a) };
const BASICO = ['places.id', 'places.displayName', 'places.formattedAddress', 'places.googleMapsUri', 'places.businessStatus', 'places.primaryTypeDisplayName'];
const CONTATO = ['places.websiteUri', 'places.nationalPhoneNumber'];
async function buscar({ consulta, cidade, contato, limite }) {
  const q = [String(consulta || '').trim(), String(cidade || '').trim()].filter(Boolean).join(' em ');
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000); let r;
  try {
    r = await _deps.fetch('https://places.googleapis.com/v1/places:searchText', { method: 'POST', signal: ac.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GOOGLE_PLACES_KEY'), 'x-goog-fieldmask': BASICO.concat(contato ? CONTATO : []).join(',') },
      body: JSON.stringify({ textQuery: q, languageCode: 'pt-BR', regionCode: 'BR', pageSize: Math.min(Math.max(Number(limite) || 10, 1), 20) }) });
  } catch (e) { const er = new Error('Falha de rede com o Google.'); er.status = 0; throw er; } finally { clearTimeout(t); }
  let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) { const er = new Error((j.error && j.error.message) || 'Erro do Google Places.'); er.status = r.status; er.google = j.error && j.error.status; throw er; }
  return (j.places || []).map(p => ({ place_id: String(p.id || ''), nome: (p.displayName && p.displayName.text) || '', endereco: p.formattedAddress || '', tipo: (p.primaryTypeDisplayName && p.primaryTypeDisplayName.text) || '', site: p.websiteUri || null, telefone: p.nationalPhoneNumber || null, maps: p.googleMapsUri || null, status: p.businessStatus || null })).filter(p => p.place_id);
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
    try { achados = await buscar({ consulta, cidade, contato: body.contato === true, limite: body.limite }); }
    catch (e) {
      console.error('places.erro', e.status, e.google, String(e.message).slice(0, 200));
      await audit(db, user, 'places.erro', null, { status: e.status || 0, google: e.google || null });
      throw new HttpError(502, e.status === 403 || e.status === 400 ? 'O Google recusou a busca. Confira se a Places API (New) está ativada para essa chave e se a cobrança do projeto está ligada.' : 'Não foi possível buscar no Google agora. Tente de novo em instantes.');
    }
    const ids = achados.map(a => a.place_id);
    const ja = ids.length ? await db.q(`SELECT id, place_id, nome FROM @empresas WHERE anonimizada = 0 AND place_id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')})`, ids) : [];
    const mapa = Object.fromEntries(ja.map(x => [x.place_id, x.id]));
    await audit(db, user, 'places.buscar', null, { consulta, cidade, resultados: achados.length, contato: body.contato === true });
    return { resultados: achados.map(a => Object.assign({}, a, { ja_cadastrada: mapa[a.place_id] || null })) };
  });
}
module.exports = { register, buscar, configurado, _deps };
