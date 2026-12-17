'use strict';
/* Conexao do Instagram do Instituto em um clique (Business Login for Instagram, API oficial da Meta).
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
const KEYS = ['ig_token_enc', 'ig_user_id', 'ig_username', 'ig_token_exp', 'ig_token_em', 'ig_verify_token', 'ig_assinatura', 'ig_resultado'];

/* estado em memoria (cada instancia serverless recarrega do banco a cada 20 s) */
const cx = { token: '', ig: '', user: '', exp: '', em: '', verify: '', assinatura: '', resultado: '', t: 0, refreshT: 0 };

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
  Object.assign(cx, { token: decifrar(m.ig_token_enc), ig: m.ig_user_id || '', user: m.ig_username || '', exp: m.ig_token_exp || '', em: m.ig_token_em || '', verify: m.ig_verify_token || '', assinatura: m.ig_assinatura || '', resultado: m.ig_resultado || '', t: Date.now() });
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
  if (!cx.token || !cx.exp) return false;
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
function novoState() { const c = Date.now().toString(36) + '.' + crypto.randomBytes(9).toString('base64url'); return c + '.' + assinar(c); }
function stateOk(s) {
  const p = String(s || '').split('.'); if (p.length !== 3 || env('SESSION_SECRET').length < 16) return false;
  const a = Buffer.from(assinar(p[0] + '.' + p[1])), b = Buffer.from(p[2]);
  return a.length === b.length && crypto.timingSafeEqual(a, b) && Date.now() - parseInt(p[0], 36) < 15 * 60e3;
}
function urlConectar() {
  if (!appId() || !appSecret() || env('SESSION_SECRET').length < 16) return '';
  return 'https://www.instagram.com/oauth/authorize?' + q({ client_id: appId(), redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, state: novoState() });
}

async function resultado(db, txt) { cx.resultado = nowIso() + '|' + txt; await grava(db, 'ig_resultado', cx.resultado); }

/* chamado pelo callback da Meta; devolve { ok, msg } e nunca expoe token */
async function concluir(db, { code, state, error }) {
  if (error) { await resultado(db, 'Autorização cancelada no Instagram. Clique em Conectar para tentar de novo.'); return { ok: false }; }
  if (!stateOk(state)) { await resultado(db, 'O link de conexão venceu ou é inválido. Clique em Conectar de novo.'); return { ok: false }; }
  if (!appId() || !appSecret()) { await resultado(db, 'Faltam IG_APP_ID e IG_APP_SECRET na Vercel.'); return { ok: false }; }
  code = String(code || '').replace(/#_$/, '');
  if (!code) { await resultado(db, 'A Meta não devolveu o código de autorização.'); return { ok: false }; }
  const corpo = new URLSearchParams({ client_id: appId(), client_secret: appSecret(), grant_type: 'authorization_code', redirect_uri: redirectUri(), code });
  const a = await pedir('https://api.instagram.com/oauth/access_token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: corpo.toString() });
  const d0 = a.j && Array.isArray(a.j.data) ? a.j.data[0] : a.j;
  if (!a.ok || !d0 || !d0.access_token) { await resultado(db, 'A Meta recusou o código: ' + erroMeta(a)); return { ok: false }; }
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
async function desconectar(db) {
  for (const k of ['ig_token_enc', 'ig_user_id', 'ig_username', 'ig_token_exp', 'ig_token_em', 'ig_assinatura']) await grava(db, k, '');
  Object.assign(cx, { token: '', ig: '', user: '', exp: '', em: '', assinatura: '', t: Date.now() });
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
  const me = await pedir(IGV + 'me?' + q({ fields: 'user_id,username', access_token: cx.token }));
  if (!me.ok) { const c = me.j && me.j.error && me.j.error.code; return { ok: false, msg: c === 190 ? 'O token venceu ou foi revogado. Clique em Reconectar.' : 'A Meta recusou a chamada: ' + erroMeta(me) }; }
  return { ok: true, msg: 'Conexão funcionando' + (me.j.username ? ' (@' + me.j.username + ')' : '') + '.' };
}
async function diagnostico(db, segredos) {
  await carregar(db, true); await garantirVerify(db);
  const dias = cx.exp ? Math.floor((new Date(cx.exp).getTime() - Date.now()) / DIA) : null;
  const temApp = !!(appId() && appSecret()), conectado = !!cx.token, legado = !conectado && env('SOCIAL_TOKEN').length > 20 && !!(env('IG_USER_ID') || env('FB_PAGE_ID'));
  const verify = cx.verify || env('SOCIAL_VERIFY_TOKEN') || env('WHATSAPP_VERIFY_TOKEN');
  const checks = [
    { id: 'app', ok: temApp || conectado || legado, titulo: 'App da Meta cadastrado no sistema', detalhe: temApp ? 'IG_APP_ID e IG_APP_SECRET encontrados.' : (conectado || legado) ? 'Não é necessário: a conexão já existe.' : 'Cadastre na Vercel apenas duas variáveis: IG_APP_ID e IG_APP_SECRET (Meta for Developers → seu app → Instagram → API setup with Instagram login).' },
    { id: 'conta', ok: conectado || legado, titulo: 'Conta do Instagram conectada', detalhe: conectado ? 'Conectada' + (cx.user ? ' como @' + cx.user : '') + '.' : legado ? 'Conectada pelas variáveis antigas da Vercel (SOCIAL_TOKEN).' : temApp ? 'Clique em Conectar Instagram e autorize com a conta do Instituto.' : 'Depende do passo anterior.' },
    { id: 'validade', ok: conectado ? dias > 0 : legado, titulo: 'Token dentro da validade', detalhe: conectado ? (dias > 0 ? `Vale por mais ${dias} dia(s) e se renova sozinho.` : 'Vencido: clique em Reconectar.') : legado ? 'Controle manual: o sistema não renova token colocado na Vercel.' : 'Aparece depois de conectar.' },
    { id: 'webhook_app', ok: segredos > 0, titulo: 'Segredo do app para validar a Meta', detalhe: segredos > 0 ? 'Encontrado.' : 'Cadastre na Vercel META_APP_SECRET (Meta → Configurações do app → Básico). É o que impede mensagens falsas.' },
    { id: 'webhook_assinatura', ok: conectado ? cx.assinatura === 'ok' : legado, titulo: 'Comentários e mensagens assinados', detalhe: conectado ? (cx.assinatura === 'ok' ? 'Assinados na conexão.' : cx.assinatura || 'Pendente: use Testar conexão.') : legado ? 'Feito manualmente no painel da Meta.' : 'Feito automaticamente ao conectar.' },
    { id: 'webhook_url', ok: null, titulo: 'URL do webhook no painel da Meta (uma vez só)', detalhe: 'A Meta só aceita isto pelo painel. Cole a URL e o token abaixo em Webhooks → Instagram e marque comments e messages.' }
  ];
  const pend = checks.find(c => c.ok === false);
  return { conectado, legado, usuario: cx.user, ig_id: cx.ig, expira_em: cx.exp || null, dias, conectar_url: urlConectar(), webhook: mp.baseUrl() + '/api/webhook/social', verify_token: verify, checks, proximo: pend ? pend.detalhe : 'Tudo certo. Falta só colar a URL e o token no painel da Meta, se ainda não fez.', resultado: cx.resultado ? { em: cx.resultado.split('|')[0], msg: cx.resultado.split('|').slice(1).join('|') } : null };
}

module.exports = { cx, resultado, carregar, concluir, desconectar, diagnostico, testar, urlConectar, stateOk, novoState, cifrar, decifrar, garantirVerify, renovarSeprecisa, IGV, SCOPES };
