'use strict';
/* Conexao do Instagram do Instituto em um clique, por dois caminhos oficiais da Meta:
   (i) Login do Instagram (Business Login for Instagram) e (f) Login do Facebook (Pagina ligada ao Instagram profissional).
   O modo fica em ig_modo ('instagram' ou 'facebook'); o resto do sistema usa a mesma conexao guardada.
   Fluxo do Instagram:
   Fluxo: botao -> instagram.com/oauth/authorize -> /api/social/callback -> troca o codigo por token curto,
   troca por token longo (60 dias), descobre o ID da conta, assina comments+messages e guarda tudo
   no banco (token criptografado com AES-256-GCM, chave derivada de SESSION_SECRET). Renova sozinho antes de vencer.
   Nada aqui contorna regra da Meta: so automatiza os passos que a propria documentacao descreve. */
const crypto = require('crypto');
const mp = require('./mp');

const env = k => String(process.env[k] || '').trim();
const nowIso = () => new Date().toISOString();
const DIA = 864e5;
const IGV = 'https://graph.instagram.com/v21.0/';
const SCOPES = 'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments';
const CAMPOS = 'comments,messages';
const FBV = 'https://graph.facebook.com/v21.0/';
const FB_SCOPES = 'instagram_basic,instagram_manage_insights,instagram_manage_comments,instagram_manage_messages,pages_show_list,pages_read_engagement,pages_manage_metadata,pages_messaging,pages_manage_engagement';
const FB_CAMPOS = 'feed,messages';
const KEYS = ['ig_token_enc', 'ig_user_id', 'ig_username', 'ig_token_exp', 'ig_token_em', 'ig_verify_token', 'ig_assinatura', 'ig_resultado', 'ig_modo', 'ig_page_id', 'ig_fb_user'];

/* estado em memoria (cada instancia serverless recarrega do banco a cada 20 s) */
const cx = { token: '', ig: '', user: '', exp: '', em: '', verify: '', assinatura: '', resultado: '', modo: '', page: '', fbuser: '', t: 0, refreshT: 0 };

const chave = () => { const s = env('SESSION_SECRET'); return s.length >= 16 ? crypto.createHash('sha256').update('ig-token:' + s).digest() : null; };
function cifrar(txt) {
  const k = chave(); if (!k) throw new Error('SESSION_SECRET ausente ou curta: nao e possivel guardar o token com seguranca.');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv), ct = Buffer.concat([c.update(String(txt), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}
function decifrar(s) {
  const k = chave(), p = String(s || '').split('.'); if (!k || p.length !== 4 || p[0] !== 'v1') return '';
  try { const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(p[1], 'base64url')); d.setAuthTag(Buffer.from(p[2], 'base64url')); return Buffer.concat([d.update(Buffer.from(p[3], 'base64url')), d.final()]).toString('utf8'); }
  catch (e) { return ''; }
}
async function grava(db, k, v) { await db.q(`DELETE FROM @config WHERE chave = $1`, [k]); if (v !== null && v !== undefined && v !== '') await db.q(`INSERT INTO @config (chave, valor) VALUES ($1,$2)`, [k, String(v)]); }

async function ler(db) {
  const m = {}; (await db.q(`SELECT chave, valor FROM @config`)).forEach(r => { if (KEYS.includes(r.chave)) m[r.chave] = r.valor; });
  return m;
}
async function carregar(db, forcar) {
  if (!forcar && Date.now() - cx.t < 20000) return cx;
  const m = await ler(db);
  Object.assign(cx, { token: decifrar(m.ig_token_enc), ig: m.ig_user_id || '', user: m.ig_username || '', exp: m.ig_token_exp || '', em: m.ig_token_em || '', verify: m.ig_verify_token || '', assinatura: m.ig_assinatura || '', resultado: m.ig_resultado || '', modo: m.ig_modo || (decifrar(m.ig_token_enc) ? 'instagram' : ''), page: m.ig_page_id || '', fbuser: m.ig_fb_user || '', t: Date.now() });
  await renovarSeprecisa(db);
  return cx;
}

/* ---------- chamadas a Meta (nunca registram a URL, que carrega o token) ---------- */
async function pedir(url, opts, ms) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 12000);
  try {
    const r = await fetch(url, Object.assign({ signal: ac.signal }, opts || {}));
    let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
    return { ok: r.ok, status: r.status, j };
  } catch (e) { return { ok: false, status: 0, j: {} }; } finally { clearTimeout(t); }
}
const erroMeta = r => { const e = r.j && (r.j.error || r.j); const msg = e && (e.message || e.error_message || e.error_description); return String(msg || (r.status ? 'erro ' + r.status : 'sem resposta da Meta')).slice(0, 180); };
const q = o => Object.keys(o).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');

/* ---------- renovacao: token longo vale 60 dias e so renova com 24 h ou mais de idade ---------- */
async function renovarSeprecisa(db) {
  if (!cx.token || !cx.exp || cx.modo === 'facebook') return false; // token de Pagina do Login do Facebook nao expira
  const falta = new Date(cx.exp).getTime() - Date.now();
  if (falta <= 0 || falta > 10 * DIA) return false;
  if (cx.em && Date.now() - new Date(cx.em).getTime() < DIA) return false;
  if (Date.now() - cx.refreshT < 3600e3) return false;
  cx.refreshT = Date.now();
  const r = await pedir('https://graph.instagram.com/refresh_access_token?' + q({ grant_type: 'ig_refresh_token', access_token: cx.token }), {}, 8000);
  if (!r.ok || !r.j.access_token) return false;
  await gravarToken(db, r.j.access_token, Number(r.j.expires_in) || 60 * 86400);
  return true;
}
async function gravarToken(db, token, expiresIn) {
  const agora = nowIso(), exp = new Date(Date.now() + expiresIn * 1000).toISOString();
  await grava(db, 'ig_token_enc', cifrar(token)); await grava(db, 'ig_token_exp', exp); await grava(db, 'ig_token_em', agora);
  Object.assign(cx, { token, exp, em: agora, t: Date.now() });
}

/* ---------- inicio e fim do login ---------- */
const appId = () => env('IG_APP_ID'), appSecret = () => env('IG_APP_SECRET');
const redirectUri = () => mp.baseUrl() + '/api/social/callback';
const assinar = corpo => crypto.createHmac('sha256', env('SESSION_SECRET')).update('ig-state:' + corpo).digest('base64url');
function novoState(modo) { const c = Date.now().toString(36) + '.' + (modo === 'f' ? 'f' : 'i') + crypto.randomBytes(9).toString('base64url'); return c + '.' + assinar(c); }
const modoDoState = s => String(s || '').split('.')[1] && String(s).split('.')[1][0] === 'f' ? 'facebook' : 'instagram';
function stateOk(s) {
  const p = String(s || '').split('.'); if (p.length !== 3 || env('SESSION_SECRET').length < 16) return false;
  const a = Buffer.from(assinar(p[0] + '.' + p[1])), b = Buffer.from(p[2]);
  return a.length === b.length && crypto.timingSafeEqual(a, b) && Date.now() - parseInt(p[0], 36) < 15 * 60e3;
}
function urlConectar() {
  if (!appId() || !appSecret() || env('SESSION_SECRET').length < 16) return '';
  return 'https://www.instagram.com/oauth/authorize?' + q({ client_id: appId(), redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, state: novoState() });
}

const fbId = () => env('META_APP_ID'), fbSecret = () => env('META_APP_SECRET');
function urlConectarFb() {
  if (!fbId() || !fbSecret() || env('SESSION_SECRET').length < 16) return '';
  /* App com Login do Facebook para Empresas ("login unificado"): as permissoes vem da configuracao (META_CONFIG_ID) e o dialogo usa
     config_id no lugar de scope. Sem META_CONFIG_ID, formato classico com scope [NC qual dos dois o app aceita]. */
  const base = { client_id: fbId(), redirect_uri: redirectUri(), response_type: 'code', state: novoState('f') };
  return 'https://www.facebook.com/v21.0/dialog/oauth?' + q(env('META_CONFIG_ID') ? Object.assign(base, { config_id: env('META_CONFIG_ID'), override_default_response_type: 'true' }) : Object.assign(base, { scope: FB_SCOPES }));
}

async function resultado(db, txt) { cx.resultado = nowIso() + '|' + txt; await grava(db, 'ig_resultado', cx.resultado); }
/* A Meta chama o retorno duas vezes quando a pagina recarrega ou volta: a 2a chamada diz "codigo ja usado" e apagaria o resultado real
   da 1a. Se o resultado guardado tem menos de 3 min, ele fica. */
const codigoUsado = r => /has been used|already been used|foi usado|j[aá] usado/i.test(erroMeta(r));
async function recusouCodigo(db, r) {
  const ant = String(cx.resultado || ''), i = ant.indexOf('|'), t = i > 0 ? Date.parse(ant.slice(0, i)) : NaN;
  if (codigoUsado(r) && t && Date.now() - t < 180000 && !/recusou o código/.test(ant)) return;
  await resultado(db, 'A Meta recusou o código: ' + erroMeta(r));
}

/* chamado pelo callback da Meta; devolve { ok, msg } e nunca expoe token */
async function concluir(db, { code, state, error }) {
  if (error) { await resultado(db, 'Autorização cancelada no Instagram. Clique em Conectar para tentar de novo.'); return { ok: false }; }
  if (!stateOk(state)) { await resultado(db, 'O link de conexão venceu ou é inválido. Clique em Conectar de novo.'); return { ok: false }; }
  if (modoDoState(state) === 'facebook') return concluirFb(db, { code });
  if (!appId() || !appSecret()) { await resultado(db, 'Faltam IG_APP_ID e IG_APP_SECRET na Vercel.'); return { ok: false }; }
  code = String(code || '').replace(/#_$/, '');
  if (!code) { await resultado(db, 'A Meta não devolveu o código de autorização.'); return { ok: false }; }
  const corpo = new URLSearchParams({ client_id: appId(), client_secret: appSecret(), grant_type: 'authorization_code', redirect_uri: redirectUri(), code });
  const a = await pedir('https://api.instagram.com/oauth/access_token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: corpo.toString() });
  const d0 = a.j && Array.isArray(a.j.data) ? a.j.data[0] : a.j;
  if (!a.ok || !d0 || !d0.access_token) { await recusouCodigo(db, a); return { ok: false }; }
  const b = await pedir('https://graph.instagram.com/access_token?' + q({ grant_type: 'ig_exchange_token', client_secret: appSecret(), access_token: d0.access_token }));
  if (!b.ok || !b.j.access_token) { await resultado(db, 'Não consegui trocar pelo token de 60 dias: ' + erroMeta(b)); return { ok: false }; }
  const longo = b.j.access_token;
  const me = await pedir(IGV + 'me?' + q({ fields: 'user_id,username,account_type', access_token: longo }));
  const id = String((me.j && (me.j.user_id || me.j.id)) || d0.user_id || '');
  if (!me.ok || !id) { await resultado(db, 'Conectou, mas não consegui ler a conta: ' + erroMeta(me)); return { ok: false }; }
  const sub = await pedir(IGV + encodeURIComponent(id) + '/subscribed_apps?' + q({ subscribed_fields: CAMPOS, access_token: longo }), { method: 'POST' });
  const subOk = sub.ok && sub.j && sub.j.success === true;
  await gravarToken(db, longo, Number(b.j.expires_in) || 60 * 86400);
  await grava(db, 'ig_user_id', id); await grava(db, 'ig_username', (me.j && me.j.username) || '');
  const ass = subOk ? 'ok' : 'falhou: ' + erroMeta(sub); await grava(db, 'ig_assinatura', ass);
  Object.assign(cx, { ig: id, user: (me.j && me.j.username) || '', assinatura: ass, t: Date.now() });
  await resultado(db, subOk ? 'Instagram conectado' + (cx.user ? ' como @' + cx.user : '') + '.' : 'Instagram conectado, mas a assinatura de comentários e mensagens falhou (' + erroMeta(sub) + '). Use Testar conexão.');
  return { ok: true, assinatura: subOk };
}
/* Login do Facebook: codigo -> token de usuario curto -> longo (60 dias) -> Paginas do usuario -> token da Pagina ligada ao Instagram
   profissional (token de Pagina obtido de token longo nao expira). Se houver mais de uma Pagina com Instagram, exige FB_PAGE_ID. */
async function concluirFb(db, { code }) {
  if (!fbId() || !fbSecret()) { await resultado(db, 'Faltam META_APP_ID e META_APP_SECRET na Vercel.'); return { ok: false }; }
  code = String(code || '').replace(/#_$/, '');
  if (!code) { await resultado(db, 'A Meta não devolveu o código de autorização.'); return { ok: false }; }
  const a = await pedir(FBV + 'oauth/access_token?' + q({ client_id: fbId(), client_secret: fbSecret(), redirect_uri: redirectUri(), code }));
  if (!a.ok || !a.j.access_token) { await recusouCodigo(db, a); return { ok: false }; }
  const b = await pedir(FBV + 'oauth/access_token?' + q({ grant_type: 'fb_exchange_token', client_id: fbId(), client_secret: fbSecret(), fb_exchange_token: a.j.access_token }));
  if (!b.ok || !b.j.access_token) { await resultado(db, 'Não consegui trocar pelo token longo: ' + erroMeta(b)); return { ok: false }; }
  const longo = b.j.access_token;
  const me = await pedir(FBV + 'me?' + q({ fields: 'id', access_token: longo }));
  const pg = await pedir(FBV + 'me/accounts?' + q({ fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100', access_token: longo }));
  if (!pg.ok || !Array.isArray(pg.j.data)) { await resultado(db, 'Não consegui listar as Páginas: ' + erroMeta(pg)); return { ok: false }; }
  const vistas = pg.j.data.filter(Boolean).map(p => String(p.name || '?').slice(0, 40) + ' (ID ' + String(p.id) + (p.instagram_business_account && p.instagram_business_account.id ? ', Instagram' + (p.instagram_business_account.username ? ' @' + p.instagram_business_account.username : '') : ', sem Instagram') + (p.access_token ? '' : ', sem token') + ')');
  const lista = ' A Meta devolveu ' + (vistas.length ? vistas.length + ' Página(s): ' + vistas.join('; ') : 'nenhuma Página') + '.';
  let cand = pg.j.data.filter(p => p && p.access_token && p.instagram_business_account && p.instagram_business_account.id);
  if (env('FB_PAGE_ID')) cand = cand.filter(p => String(p.id) === env('FB_PAGE_ID'));
  if (!cand.length) { await resultado(db, 'Nenhuma Página com Instagram profissional ligado foi autorizada' + (env('FB_PAGE_ID') ? ' (confira FB_PAGE_ID, que está como ' + env('FB_PAGE_ID').slice(0, 30) + ').' : '. Ligue o Instagram à Página e autorize de novo, marcando a Página.') + lista); return { ok: false }; }
  if (cand.length > 1) { await resultado(db, 'Mais de uma Página com Instagram: ' + cand.map(p => p.name).join(', ') + '. Defina FB_PAGE_ID na Vercel com a Página do Instituto e conecte de novo.'); return { ok: false }; }
  const p = cand[0], iga = p.instagram_business_account;
  const sub = await pedir(FBV + encodeURIComponent(p.id) + '/subscribed_apps?' + q({ subscribed_fields: FB_CAMPOS, access_token: p.access_token }), { method: 'POST' });
  const subOk = sub.ok && sub.j && sub.j.success === true, agora = nowIso();
  await grava(db, 'ig_token_enc', cifrar(p.access_token)); await grava(db, 'ig_token_exp', ''); await grava(db, 'ig_token_em', agora);
  await grava(db, 'ig_user_id', iga.id); await grava(db, 'ig_username', iga.username || ''); await grava(db, 'ig_modo', 'facebook'); await grava(db, 'ig_page_id', p.id); await grava(db, 'ig_fb_user', (me.j && me.j.id) || '');
  const ass = subOk ? 'ok' : 'falhou: ' + erroMeta(sub); await grava(db, 'ig_assinatura', ass);
  Object.assign(cx, { token: p.access_token, ig: String(iga.id), user: iga.username || '', exp: '', em: agora, modo: 'facebook', page: String(p.id), fbuser: String((me.j && me.j.id) || ''), assinatura: ass, t: Date.now() });
  await resultado(db, subOk ? 'Instagram conectado pelo Facebook' + (cx.user ? ' como @' + cx.user : '') + '.' : 'Conectado pelo Facebook, mas a assinatura da Página falhou (' + erroMeta(sub) + '). Use Testar conexão.');
  return { ok: true, assinatura: subOk, modo: 'facebook' };
}
async function desconectar(db) {
  for (const k of ['ig_token_enc', 'ig_user_id', 'ig_username', 'ig_token_exp', 'ig_token_em', 'ig_assinatura', 'ig_modo', 'ig_page_id', 'ig_fb_user']) await grava(db, k, '');
  Object.assign(cx, { token: '', ig: '', user: '', exp: '', em: '', assinatura: '', modo: '', page: '', fbuser: '', t: Date.now() });
  await resultado(db, 'Instagram desconectado.');
}

/* ---------- diagnostico: o que falta, em linguagem simples ---------- */
async function garantirVerify(db) {
  if (cx.verify || env('SOCIAL_VERIFY_TOKEN') || env('WHATSAPP_VERIFY_TOKEN')) return cx.verify;
  const v = crypto.randomBytes(18).toString('hex'); await grava(db, 'ig_verify_token', v); cx.verify = v; return v;
}
async function testar(db) {
  await carregar(db, true);
  if (!cx.token) return { ok: false, msg: 'Ainda não há conexão. Clique em Conectar Instagram.' };
  const me = cx.modo === 'facebook' ? await pedir(FBV + encodeURIComponent(cx.ig) + '?' + q({ fields: 'username', access_token: cx.token })) : await pedir(IGV + 'me?' + q({ fields: 'user_id,username', access_token: cx.token }));
  if (!me.ok) { const c = me.j && me.j.error && me.j.error.code; return { ok: false, msg: c === 190 ? 'O token venceu ou foi revogado. Clique em Reconectar.' : 'A Meta recusou a chamada: ' + erroMeta(me) }; }
  return { ok: true, msg: 'Conexão funcionando' + (me.j.username ? ' (@' + me.j.username + ')' : '') + '.' };
}
async function diagnostico(db, segredos) {
  await carregar(db, true); await garantirVerify(db);
  const dias = cx.exp ? Math.floor((new Date(cx.exp).getTime() - Date.now()) / DIA) : null;
  const temApp = !!(appId() && appSecret()), temAppFb = !!(fbId() && fbSecret()), conectado = !!cx.token, legado = !conectado && env('SOCIAL_TOKEN').length > 20 && !!(env('IG_USER_ID') || env('FB_PAGE_ID'));
  const verify = cx.verify || env('SOCIAL_VERIFY_TOKEN') || env('WHATSAPP_VERIFY_TOKEN');
  const checks = [
    { id: 'app', ok: temApp || temAppFb || conectado || legado, titulo: 'App da Meta cadastrado no sistema', detalhe: temApp ? 'IG_APP_ID e IG_APP_SECRET encontrados (Login do Instagram).' : temAppFb ? 'META_APP_ID e META_APP_SECRET encontrados (Login do Facebook).' : (conectado || legado) ? 'Não é necessário: a conexão já existe.' : 'Cadastre na Vercel duas variáveis: IG_APP_ID e IG_APP_SECRET (Meta → seu app → Instagram → API setup with Instagram login) ou, se o app só oferecer o Login do Facebook, META_APP_ID e META_APP_SECRET.' },
    { id: 'conta', ok: conectado || legado, titulo: 'Conta do Instagram conectada', detalhe: conectado ? 'Conectada' + (cx.modo === 'facebook' ? ' pelo Facebook' : '') + (cx.user ? ' como @' + cx.user : '') + '.' : legado ? 'Conectada pelas variáveis antigas da Vercel (SOCIAL_TOKEN).' : temApp || temAppFb ? 'Clique em Conectar e autorize com a conta do Instituto.' : 'Depende do passo anterior.' },
    { id: 'validade', ok: conectado ? (cx.modo === 'facebook' || dias > 0) : legado, titulo: 'Token dentro da validade', detalhe: conectado ? (cx.modo === 'facebook' ? 'Token de Página do Facebook: não expira, mas deixa de valer se a pessoa remover o app ou trocar a senha.' : dias > 0 ? `Vale por mais ${dias} dia(s) e se renova sozinho.` : 'Vencido: clique em Reconectar.') : legado ? 'Controle manual: o sistema não renova token colocado na Vercel.' : 'Aparece depois de conectar.' },
    { id: 'webhook_app', ok: segredos > 0, titulo: 'Segredo do app para validar a Meta', detalhe: segredos > 0 ? 'Encontrado.' : 'Cadastre na Vercel META_APP_SECRET (Meta → Configurações do app → Básico). É o que impede mensagens falsas.' },
    { id: 'webhook_assinatura', ok: conectado ? cx.assinatura === 'ok' : legado, titulo: 'Comentários e mensagens assinados', detalhe: conectado ? (cx.assinatura === 'ok' ? 'Assinados na conexão.' : cx.assinatura || 'Pendente: use Testar conexão.') : legado ? 'Feito manualmente no painel da Meta.' : 'Feito automaticamente ao conectar.' },
    { id: 'webhook_url', ok: null, titulo: 'URL do webhook no painel da Meta (uma vez só)', detalhe: 'A Meta só aceita isto pelo painel. Cole a URL e o token abaixo em Webhooks → Instagram e marque comments e messages.' }
  ];
  const pend = checks.find(c => c.ok === false);
  return { conectado, legado, usuario: cx.user, ig_id: cx.ig, expira_em: cx.exp || null, dias, conectar_url: urlConectar(), conectar_fb_url: urlConectarFb(), modo: cx.modo || null, webhook: mp.baseUrl() + '/api/webhook/social', verify_token: verify, checks, proximo: pend ? pend.detalhe : 'Tudo certo. Falta só colar a URL e o token no painel da Meta, se ainda não fez.', resultado: cx.resultado ? { em: cx.resultado.split('|')[0], msg: cx.resultado.split('|').slice(1).join('|') } : null };
}

module.exports = { cx, resultado, carregar, concluir, desconectar, diagnostico, testar, urlConectar, urlConectarFb, modoDoState, stateOk, novoState, FBV, cifrar, decifrar, garantirVerify, renovarSeprecisa, IGV, SCOPES };
