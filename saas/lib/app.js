'use strict';
const crypto = require('crypto');
const { getDb, isUnique } = require('./db');
const { migrate } = require('./schema');
const { pixPayload } = require('./pix');
const chat = require('./chat');
const mp = require('./mp');
const { extenso } = require('./recibo');
const docs = require('./doc');
const EMP = require('./empresas');

/* ---------- utilidades ---------- */
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function rcode(n) { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALFA[b[i] % ALFA.length]; return s; }
const num = v => Number(v || 0);
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 160;
const digits = v => String(v || '').replace(/\D/g, '');
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'Amigo';
class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = (m, extra) => new HttpError(400, m, extra);

const ESTAGIOS = ['novo', 'contatado', 'interessado', 'link_enviado', 'doou', 'perdido'];
const BASES = ['solicitou_contato', 'relacao_pessoal'];
const NIVEIS = [
  { id: 'semente', nome: 'Amigo Semente' },
  { id: 'mobilizador', nome: 'Amigo Mobilizador' },
  { id: 'referencia', nome: 'Amigo Referência' },
  { id: 'embaixador', nome: 'Amigo Embaixador' }
];
const DEFAULTS = {
  pix_chave: '', pix_nome: 'INSTITUTO BEM ME CARE', pix_cidade: 'SAO PAULO', valor_minimo_cent: '500',
  comissao_bp_semente: '0', comissao_bp_mobilizador: '0', comissao_bp_referencia: '0', comissao_bp_embaixador: '0', comissao_bens_bp: '0',
  nivel_min_mobilizador: '1', nivel_min_referencia: '10', nivel_min_embaixador: '30', whatsapp_instituto: ''
};
async function getConfig(db) {
  const rows = await db.q(`SELECT chave, valor FROM @config`);
  const c = Object.assign({}, DEFAULTS);
  rows.forEach(r => { if (r.chave in DEFAULTS) c[r.chave] = r.valor; });
  return c;
}
function nivelDe(count, cfg) {
  let i = 0;
  if (count >= num(cfg.nivel_min_mobilizador)) i = 1;
  if (count >= num(cfg.nivel_min_referencia)) i = 2;
  if (count >= num(cfg.nivel_min_embaixador)) i = 3;
  const prox = i < 3 ? { nome: NIVEIS[i + 1].nome, faltam: num(cfg['nivel_min_' + NIVEIS[i + 1].id]) - count } : null;
  return { id: NIVEIS[i].id, nome: NIVEIS[i].nome, proximo: prox };
}
// Semana do ranking: domingo 00:00 a sabado 23:59 (America/Sao_Paulo, UTC-3 fixo).
function inicioSemana(d = new Date()) {
  const loc = new Date(d.getTime() - 3 * 3600e3);
  const dia = loc.getUTCDay();
  const ini = Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth(), loc.getUTCDate() - dia, 0, 0, 0);
  return new Date(ini + 3 * 3600e3).toISOString();
}
async function audit(db, user, acao, alvo, detalhe) {
  try { await db.q(`INSERT INTO @auditoria (id, quando, user_id, acao, alvo, detalhe) VALUES ($1,$2,$3,$4,$5,$6)`,
    [uid(), nowIso(), user ? user.id : null, acao, alvo || null, detalhe ? JSON.stringify(detalhe).slice(0, 1500) : null]); } catch (e) { /* auditoria nunca derruba a acao */ }
}
async function limited(db, key, limit, secs) {
  const since = new Date(Date.now() - secs * 1000).toISOString();
  const r = await db.q(`SELECT COUNT(*) AS c FROM @rate WHERE chave = $1 AND ts > $2`, [key, since]);
  if (num(r[0].c) >= limit) return true;
  await db.q(`INSERT INTO @rate (id, chave, ts) VALUES ($1,$2,$3)`, [uid(), key, nowIso()]);
  if (Math.random() < 0.02) await db.q(`DELETE FROM @rate WHERE ts < $1`, [new Date(Date.now() - 864e5).toISOString()]);
  return false;
}

/* ---------- senha e sessao ---------- */
function hashPw(pw) { const salt = crypto.randomBytes(16); return 's1$' + salt.toString('hex') + '$' + crypto.scryptSync(pw, salt, 32).toString('hex'); }
function checkPw(pw, stored) {
  const p = String(stored).split('$'); if (p[0] !== 's1' || p.length !== 3) return false;
  const h = crypto.scryptSync(pw, Buffer.from(p[1], 'hex'), 32), b = Buffer.from(p[2], 'hex');
  return b.length === h.length && crypto.timingSafeEqual(h, b);
}
function secret() { const s = process.env.SESSION_SECRET; if (!s || s.length < 16) { const e = new Error('SESSION_SECRET ausente'); e.code = 'CFG'; throw e; } return s; }
const b64 = b => Buffer.from(b).toString('base64url');
function sign(payload) { const body = b64(JSON.stringify(payload)); return body + '.' + crypto.createHmac('sha256', secret()).update(body).digest('base64url'); }
function verify(tok) {
  if (!tok || tok.indexOf('.') < 0) return null;
  const [body, mac] = tok.split('.');
  const exp = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(mac), c = Buffer.from(exp);
  if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.e > Date.now() ? p : null; } catch (e) { return null; }
}
function cookies(h) { const o = {}; String(h || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
const SECURE = () => (process.env.COOKIE_INSECURE === '1' ? '' : '; Secure');
const sessionCookie = tok => `ibmc_s=${tok}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 86400}${SECURE()}`;
const clearCookie = () => `ibmc_s=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${SECURE()}`;
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* ---------- regras de negocio ---------- */
async function campanhaVigente(db) {
  const r = await db.q(`SELECT * FROM @campanhas WHERE status IN ('rascunho','autorizada') ORDER BY created_at DESC LIMIT 1`);
  return r[0] || null;
}
// Gate legal: numeros so sao emitidos com autorizacao registrada e ate a data do sorteio.
function podeEmitir(c) {
  if (!c) return { ok: false, motivo: 'Nenhuma campanha vigente.' };
  if (c.status !== 'autorizada') return { ok: false, motivo: 'Campanha ainda não está marcada como autorizada.' };
  if (!str(c.numero_autorizacao, 80) || !c.data_autorizacao) return { ok: false, motivo: 'Faltam número e data da autorização.' };
  if (!c.data_sorteio || !c.extracao) return { ok: false, motivo: 'Faltam data do sorteio e extração da Loteria Federal.' };
  if (new Date(c.data_sorteio + 'T23:59:59-03:00').getTime() < Date.now()) return { ok: false, motivo: 'A data do sorteio já passou.' };
  return { ok: true };
}
async function emitirNumeros(db, doacao, camp) {
  const falta = num(doacao.numeros_devidos) - num(doacao.numeros_emitidos);
  if (falta <= 0) return 0;
  let emitidos = 0;
  for (let tentativa = 0; tentativa < 6 && emitidos < falta; tentativa++) {
    const usados = new Set((await db.q(`SELECT numero FROM @numeros WHERE campanha_id = $1`, [camp.id])).map(r => num(r.numero)));
    const livres = []; for (let n = 0; n < camp.total_numeros; n++) if (!usados.has(n)) livres.push(n);
    const quer = Math.min(falta - emitidos, livres.length);
    if (quer <= 0) break;
    for (let i = livres.length - 1; i > livres.length - 1 - quer; i--) { const j = crypto.randomInt(0, i + 1); [livres[i], livres[j]] = [livres[j], livres[i]]; }
    const pick = livres.slice(livres.length - quer);
    const ph = [], pr = [];
    pick.forEach((n, k) => { ph.push(`($${k * 5 + 1},$${k * 5 + 2},$${k * 5 + 3},$${k * 5 + 4},$${k * 5 + 5})`); pr.push(uid(), camp.id, n, doacao.id, nowIso()); });
    try { await db.q(`INSERT INTO @numeros (id, campanha_id, numero, doacao_id, created_at) VALUES ${ph.join(',')}`, pr); emitidos += quer; }
    catch (e) { if (!isUnique(e)) throw e; /* concorrencia: tenta de novo com a lista atualizada */ }
  }
  if (emitidos) await db.q(`UPDATE @doacoes SET numeros_emitidos = numeros_emitidos + $1 WHERE id = $2`, [emitidos, doacao.id]);
  return emitidos;
}
async function confirmarDoacao(db, id, referencia, actor) {
  const r = await db.q(`UPDATE @doacoes SET status = 'confirmada', confirmada_em = $1, referencia = $2 WHERE id = $3 AND status = 'aguardando' RETURNING *`, [nowIso(), str(referencia, 120) || null, id]);
  if (!r[0]) throw new HttpError(409, 'Doação não está aguardando confirmação.');
  const d = r[0];
  const cfg = await getConfig(db);
  let comissao = null;
  if (d.amigo_id) {
    const am = (await db.q(`SELECT id, status FROM @users WHERE id = $1`, [d.amigo_id]))[0];
    if (am && am.status === 'ativo') {
      const cnt = num((await db.q(`SELECT COUNT(*) AS c FROM @doacoes WHERE amigo_id = $1 AND status = 'confirmada' AND id <> $2`, [d.amigo_id, d.id]))[0].c);
      const nv = nivelDe(cnt, cfg), bp = num(cfg['comissao_bp_' + nv.id]);
      if (bp > 0) {
        const valor = Math.floor(num(d.valor_cent) * bp / 10000);
        try { await db.q(`INSERT INTO @comissoes (id, amigo_id, doacao_id, valor_cent, pct_bp, status, created_at) VALUES ($1,$2,$3,$4,$5,'a_pagar',$6)`, [uid(), d.amigo_id, d.id, valor, bp, nowIso()]); comissao = valor; } catch (e) { if (!isUnique(e)) throw e; }
      }
    }
    // marca contato correspondente como "doou"
    const w = digits(d.whatsapp), em = (d.email || '').toLowerCase();
    const ls = await db.q(`SELECT id, whatsapp, email FROM @leads WHERE amigo_id = $1`, [d.amigo_id]);
    for (const l of ls) if ((w && digits(l.whatsapp) === w) || (em && (l.email || '').toLowerCase() === em))
      await db.q(`UPDATE @leads SET estagio = 'doou', updated_at = $1 WHERE id = $2`, [nowIso(), l.id]);
  }
  let emitidos = 0;
  if (d.campanha_id && num(d.numeros_devidos) > 0) {
    const camp = (await db.q(`SELECT * FROM @campanhas WHERE id = $1`, [d.campanha_id]))[0];
    if (podeEmitir(camp).ok) emitidos = await emitirNumeros(db, d, camp);
  }
  await audit(db, actor, 'doacao.confirmar', d.id, { valor_cent: d.valor_cent, emitidos, comissao });
  let empresa = null; try { empresa = await EMP.aoConfirmar(db, d); } catch (e) { console.error('empresa.confirmar', e && e.message); }
  return { doacao_id: d.id, numeros_emitidos: emitidos, comissao_cent: comissao };
}
function maskNome(n) { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : p[0] || ''; }

/* ---------- rotas ---------- */
const R = [];
const route = (method, path, auth, fn) => R.push({ method, re: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '/?$'), auth, fn });
const need = (v, msg) => { if (!v) throw bad(msg); return v; };

// ----- setup e sessao
route('POST', '/api/setup', null, async ({ db, body, ip }) => {
  if (await limited(db, 'setup:' + ip, 10, 3600)) throw new HttpError(429, 'Muitas tentativas.');
  if (num((await db.q(`SELECT COUNT(*) AS c FROM @users WHERE role = 'admin'`))[0].c) > 0) throw new HttpError(409, 'O administrador já foi criado.');
  const tk = process.env.SETUP_TOKEN || '';
  if (tk.length < 16 || !safeEq(body.token || '', tk)) throw new HttpError(403, 'Código de instalação inválido.');
  const email = str(body.email, 160).toLowerCase(), nome = str(body.nome, 120), senha = String(body.senha || '');
  if (!emailOk(email) || nome.length < 2) throw bad('Informe nome e e-mail válidos.');
  if (senha.length < 10) throw bad('A senha deve ter ao menos 10 caracteres.');
  const id = uid();
  await db.q(`INSERT INTO @users (id,email,nome,senha_hash,role,status,must_change,created_at,approved_at) VALUES ($1,$2,$3,$4,'admin','ativo',0,$5,$5)`, [id, email, nome, hashPw(senha), nowIso()]);
  await audit(db, { id }, 'setup.admin', id, null);
  return { ok: true };
});
route('POST', '/api/auth/login', null, async ({ db, body, ip }) => {
  const email = str(body.email, 160).toLowerCase(), senha = String(body.senha || '');
  if (await limited(db, 'login:' + ip, 30, 900) || await limited(db, 'loginE:' + email, 8, 900)) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos.');
  const u = (await db.q(`SELECT * FROM @users WHERE email = $1`, [email]))[0];
  const ok = u ? checkPw(senha, u.senha_hash) : (checkPw(senha, 's1$' + '00'.repeat(16) + '$' + '00'.repeat(32)), false);
  if (!ok) throw new HttpError(401, 'E-mail ou senha incorretos.');
  if (u.status === 'suspenso') throw new HttpError(403, 'Acesso suspenso. Fale com o Instituto.');
  await audit(db, u, 'login', u.id, null);
  return { __cookie: sessionCookie(sign({ u: u.id, e: Date.now() + 7 * 864e5 })), user: pubUser(u) };
});
route('POST', '/api/auth/logout', null, async () => ({ __cookie: clearCookie(), ok: true }));
const pubUser = u => ({ id: u.id, nome: u.nome, email: u.email, role: u.role, status: u.status, codigo: u.codigo, must_change: !!num(u.must_change) });
route('GET', '/api/me', 'any', async ({ user }) => ({ user: pubUser(user) }));
route('POST', '/api/auth/senha', 'any', async ({ db, user, body }) => {
  const nova = String(body.nova || '');
  if (!checkPw(String(body.atual || ''), user.senha_hash)) throw new HttpError(403, 'Senha atual incorreta.');
  if (nova.length < 10) throw bad('A nova senha deve ter ao menos 10 caracteres.');
  await db.q(`UPDATE @users SET senha_hash = $1, must_change = 0 WHERE id = $2`, [hashPw(nova), user.id]);
  await audit(db, user, 'senha.alterar', user.id, null);
  return { ok: true };
});

// ----- publico
route('GET', '/api/public/config', null, async ({ db }) => {
  const cfg = await getConfig(db), c = await campanhaVigente(db);
  const adm = num((await db.q(`SELECT COUNT(*) AS c FROM @users WHERE role = 'admin'`))[0].c);
  return {
    instituto: 'Instituto Bem Me Care', setup_necessario: adm === 0, pix_configurado: !!cfg.pix_chave, mp: mp.configurado(), cartao: mp.configurado(), assinatura: mp.configurado(),
    minimo_cent: num(cfg.valor_minimo_cent), whatsapp_instituto: cfg.whatsapp_instituto,
    campanha: c ? { nome: c.nome, status: c.status, valor_por_numero_cent: c.valor_por_numero_cent, data_sorteio: c.data_sorteio, extracao: c.extracao,
      autorizacao: c.status === 'autorizada' ? { numero: c.numero_autorizacao, orgao: c.orgao, data: c.data_autorizacao } : null, regra: c.regra, emissao_liberada: podeEmitir(c).ok } : null
  };
});
route('GET', '/api/public/amigo/:code', null, async ({ db, params }) => {
  const u = (await db.q(`SELECT nome, cidade, status FROM @users WHERE codigo = $1 AND role = 'amigo'`, [str(params.code, 12).toUpperCase()]))[0];
  if (!u || u.status !== 'ativo') throw new HttpError(404, 'Link não encontrado.');
  return { nome: firstName(u.nome), cidade: u.cidade || '' };
});
route('POST', '/api/public/doacao', null, async ({ db, body, ip }) => {
  if (await limited(db, 'doa:' + ip, 12, 3600)) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.');
  const cfg = await getConfig(db);
  const nome = str(body.nome, 120), email = str(body.email, 160).toLowerCase(), wpp = digits(body.whatsapp).slice(0, 13);
  const valor = Math.round(Number(body.valor) * 100), forma = body.forma === 'cartao' ? 'cartao' : 'pix';
  if (nome.length < 2) throw bad('Informe seu nome.');
  const documento = docs.parse(body.documento);
  if (!documento) throw bad('Informe um CPF ou CNPJ válido do doador. Ele é obrigatório para o recibo de doação.');
  if (!emailOk(email)) throw bad('Informe um e-mail válido.');
  if (wpp.length < 10 || wpp.length > 13) throw bad('Informe seu WhatsApp com DDD. Ele é usado para enviar o recibo e comunicados oficiais.');
  if (!Number.isFinite(valor) || valor < num(cfg.valor_minimo_cent)) throw bad(`O valor mínimo é R$ ${(num(cfg.valor_minimo_cent) / 100).toFixed(2).replace('.', ',')}.`);
  if (valor > 5000000) throw bad('Para valores acima de R$ 50.000, fale com o Instituto.');
  if (body.consentimento !== true) throw bad('É necessário autorizar o uso dos dados.');
  let amigo = null;
  if (body.amigo) { const u = (await db.q(`SELECT id, status FROM @users WHERE codigo = $1 AND role = 'amigo'`, [str(body.amigo, 12).toUpperCase()]))[0]; if (u && u.status === 'ativo') amigo = u.id; }
  const camp = await campanhaVigente(db);
  const devidos = camp ? Math.floor(valor / camp.valor_por_numero_cent) : 0;
  let codigo = '', id = uid();
  for (let i = 0; i < 5; i++) {
    codigo = 'BMC-' + rcode(6);
    try { await db.q(`INSERT INTO @doacoes (id,codigo,campanha_id,amigo_id,nome,email,whatsapp,valor_cent,forma,status,consent_at,numeros_devidos,created_at,documento) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$11,'aguardando',$9,$10,$9,$12)`,
      [id, codigo, camp ? camp.id : null, amigo, nome, email, wpp || null, valor, nowIso(), devidos, forma, documento.numero]); break; }
    catch (e) { if (!isUnique(e) || i === 4) throw e; }
  }
  try { await EMP.ligarDoacao(db, id, body.empresa); } catch (e) { console.error('empresa.ligar', e && e.message); }
  if (forma === 'cartao') {
    if (!mp.configurado()) throw bad('O pagamento com cartão não está disponível agora. Use o Pix.');
    try {
      const g = await mp.criarPreferencia({ codigo, valor_cent: valor, email, nome, documento });
      await db.q(`INSERT INTO @pagamentos (id, doacao_id, provider, ext_id, status, ticket_url, created_at, updated_at) VALUES ($1,$2,'mp_checkout',$3,'pending',$4,$5,$5)`, [uid(), id, 'pref:' + g.id, g.url, nowIso()]);
      return { codigo, valor_cent: valor, forma, cartao: { url: g.url }, pix: null, numeros_previstos: devidos, numeros_liberados: camp ? podeEmitir(camp).ok : false };
    } catch (e) {
      console.error('mp.erro_cartao', e.code, e.status || '', String(e.detalhe || e.message || '').slice(0, 300));
      await audit(db, null, 'mp.erro_cartao', id, { code: e.code, status: e.status || null, detalhe: String(e.detalhe || '').slice(0, 200) });
      throw new HttpError(502, 'Não foi possível iniciar o pagamento com cartão agora. Tente o Pix ou volte em instantes.');
    }
  }
  let pix = null;
  if (mp.configurado()) {
    try {
      const g = await mp.criarPix({ codigo, valor_cent: valor, email, nome, documento });
      await db.q(`INSERT INTO @pagamentos (id, doacao_id, provider, ext_id, status, qr_code, qr_base64, ticket_url, created_at, updated_at) VALUES ($1,$2,'mercadopago',$3,$4,$5,$6,$7,$8,$8)`, [uid(), id, g.id, g.status, g.qr_code, g.qr_base64, g.ticket_url, nowIso()]);
      pix = { nome: 'Instituto Bem Me Care', copia_cola: g.qr_code, qr_base64: g.qr_base64, ticket_url: g.ticket_url, provider: 'mercadopago', automatico: true };
    } catch (e) { console.error('mp.erro_criar', e.code, e.status || '', String(e.detalhe || e.message || '').slice(0, 300)); await audit(db, null, 'mp.erro_criar', id, { code: e.code, status: e.status || null, detalhe: String(e.detalhe || '').slice(0, 200) }); }
  }
  if (!pix && cfg.pix_chave) pix = { chave: cfg.pix_chave, nome: cfg.pix_nome, copia_cola: pixPayload({ chave: cfg.pix_chave, nome: cfg.pix_nome, cidade: cfg.pix_cidade, valor_cent: valor, txid: codigo.replace('-', '') }) };
  return { codigo, valor_cent: valor, forma, pix, numeros_previstos: devidos, numeros_liberados: camp ? podeEmitir(camp).ok : false };
});
route('POST', '/api/public/consulta', null, async ({ db, body, ip }) => {
  if (await limited(db, 'cons:' + ip, 20, 3600)) throw new HttpError(429, 'Muitas consultas. Tente mais tarde.');
  const d = (await db.q(`SELECT * FROM @doacoes WHERE codigo = $1 AND email = $2 AND anonimizado = 0`, [str(body.codigo, 20).toUpperCase(), str(body.email, 160).toLowerCase()]))[0];
  if (!d) throw new HttpError(404, 'Não encontramos uma doação com esses dados.');
  const nums = await db.q(`SELECT numero, campanha_id FROM @numeros WHERE doacao_id = $1 ORDER BY numero`, [d.id]);
  const camp = d.campanha_id ? (await db.q(`SELECT digitos, nome, data_sorteio, extracao, status, numero_vencedor FROM @campanhas WHERE id = $1`, [d.campanha_id]))[0] : null;
  return { codigo: d.codigo, status: d.status, valor_cent: d.valor_cent, criada_em: d.created_at, numeros_devidos: d.numeros_devidos,
    numeros: nums.map(n => String(num(n.numero)).padStart(camp ? camp.digitos : 5, '0')), campanha: camp ? { nome: camp.nome, data_sorteio: camp.data_sorteio, extracao: camp.extracao, status: camp.status } : null };
});

/* ---------- recibo de doacao ---------- */
async function reciboDe(db, d) {
  if (d.status !== 'confirmada') throw new HttpError(409, d.status === 'estornada' ? 'Doação estornada: não há recibo.' : 'O recibo só fica disponível depois da confirmação do pagamento.');
  const camp = d.campanha_id ? (await db.q(`SELECT * FROM @campanhas WHERE id = $1`, [d.campanha_id]))[0] : null;
  const nums = await db.q(`SELECT numero FROM @numeros WHERE doacao_id = $1 ORDER BY numero`, [d.id]);
  const dig = camp ? num(camp.digitos) : 5;
  return {
    numero: 'REC-' + d.codigo, codigo: d.codigo,
    instituto: { nome: 'Instituto Bem Me Care', cnpj: '01.741.695/0001-25', endereco: 'Rua Maria Luísa de Pinho, 100, Parque da Mooca, São Paulo/SP, CEP 03124-090' },
    doador: d.anonimizado ? null : (d.nome || null),
    doador_documento: d.anonimizado || !d.documento ? null : docs.formatar(d.documento),
    doador_documento_tipo: d.anonimizado || !d.documento ? null : (String(d.documento).replace(/\D/g, '').length === 14 ? 'CNPJ' : 'CPF'),
    valor_cent: num(d.valor_cent), valor_extenso: extenso(d.valor_cent),
    forma: d.forma || 'pix', doacao_em: d.created_at, confirmada_em: d.confirmada_em, referencia: d.referencia || null,
    gratidao: camp && num(d.numeros_devidos) > 0 ? {
      campanha: camp.nome, valor_por_numero_cent: num(camp.valor_por_numero_cent), numeros_devidos: num(d.numeros_devidos),
      numeros: nums.map(n => String(num(n.numero)).padStart(dig, '0')),
      emitidos: nums.length, data_sorteio: camp.data_sorteio || null, extracao: camp.extracao || null,
      autorizacao: (camp.status === 'autorizada' || camp.status === 'apurada') && camp.numero_autorizacao ? { numero: camp.numero_autorizacao, orgao: camp.orgao, data: camp.data_autorizacao } : null
    } : null,
    emitido_em: nowIso()
  };
}
route('POST', '/api/public/recibo', null, async ({ db, body, ip }) => {
  if (await limited(db, 'rec:' + ip, 20, 3600)) throw new HttpError(429, 'Muitas consultas. Tente mais tarde.');
  const d = (await db.q(`SELECT * FROM @doacoes WHERE codigo = $1 AND email = $2 AND anonimizado = 0`, [str(body.codigo, 20).toUpperCase(), str(body.email, 160).toLowerCase()]))[0];
  if (!d) throw new HttpError(404, 'Não encontramos uma doação com esses dados.');
  return { recibo: await reciboDe(db, d) };
});
route('GET', '/api/admin/doacoes/:id/recibo', 'admin', async ({ db, params }) => {
  const d = (await db.q(`SELECT * FROM @doacoes WHERE id = $1`, [params.id]))[0];
  if (!d) throw new HttpError(404, 'Doação não encontrada.');
  return { recibo: await reciboDe(db, d) };
});

/* ---------- doacao de bens (moveis, equipamentos, utensilios) ---------- */
const BEM_CAT = ['movel', 'eletrodomestico', 'equipamento', 'utensilio', 'outros'];
const BEM_EST = ['novo', 'bom', 'regular', 'precisa_reparo'];
const BEM_STATUS = ['oferecido', 'aceito', 'recusado', 'recebido', 'em_outlet', 'vendido', 'cancelado'];
async function criarBem(db, b, { amigoId, origem, exigeConsent }) {
  const nome = str(b.nome, 120), email = str(b.email, 160).toLowerCase(), tel = digits(b.telefone).slice(0, 13);
  const desc = str(b.descricao, 600), local = str(b.local_retirada, 200), cat = BEM_CAT.includes(b.categoria) ? b.categoria : 'outros';
  const estado = BEM_EST.includes(b.estado) ? b.estado : 'bom', qtd = Math.max(1, Math.min(999, Math.round(Number(b.quantidade) || 1)));
  const est = b.valor_estimado === '' || b.valor_estimado == null ? null : Math.round(Number(b.valor_estimado) * 100);
  if (nome.length < 2) throw bad('Informe o nome do doador.');
  if (!emailOk(email)) throw bad('Informe um e-mail válido.');
  if (exigeConsent ? (tel.length < 10 || tel.length > 13) : (tel && (tel.length < 10 || tel.length > 13))) throw bad('Informe seu WhatsApp com DDD. Ele é usado para os contatos oficiais sobre a doação.');
  if (desc.length < 5) throw bad('Descreva o bem (o que é, marca, medidas ou características).');
  if (est != null && (!Number.isFinite(est) || est < 0 || est > 1000000000)) throw bad('Valor estimado inválido.');
  if (exigeConsent && b.consentimento !== true) throw bad('É necessário autorizar o uso dos dados.');
  const entrega = b.entrega === 'retirada' ? 'retirada' : 'doador_entrega';
  let codigo = '', id = uid();
  for (let i = 0; i < 5; i++) {
    codigo = 'BEM-' + rcode(6);
    try { await db.q(`INSERT INTO @bens (id,codigo,amigo_id,nome,email,telefone,local_retirada,categoria,descricao,quantidade,estado,valor_estimado_cent,entrega,observacoes,status,origem,consent_at,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'oferecido',$15,$16,$16)`,
      [id, codigo, amigoId || null, nome, email, tel || null, local || null, cat, desc, qtd, estado, est, entrega, str(b.observacoes, 400) || null, origem, nowIso()]); break; }
    catch (e) { if (!isUnique(e) || i === 4) throw e; }
  }
  return { id, codigo };
}
route('POST', '/api/public/bem', null, async ({ db, body, ip }) => {
  if (await limited(db, 'bem:' + ip, 8, 3600)) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.');
  let amigo = null, amigoNome = null;
  if (body.amigo) { const u = (await db.q(`SELECT id, nome, status FROM @users WHERE codigo = $1 AND role = 'amigo'`, [str(body.amigo, 12).toUpperCase()]))[0]; if (u && u.status === 'ativo') { amigo = u.id; amigoNome = u.nome; } }
  const r = await criarBem(db, body, { amigoId: amigo, origem: 'publico', exigeConsent: true });
  return { codigo: r.codigo, indicado_por: amigoNome ? firstName(amigoNome) : null };
});
route('POST', '/api/public/bem/consulta', null, async ({ db, body, ip }) => {
  if (await limited(db, 'bemc:' + ip, 20, 3600)) throw new HttpError(429, 'Muitas consultas. Tente mais tarde.');
  const b = (await db.q(`SELECT codigo, categoria, descricao, quantidade, status, motivo, created_at, recebido_em FROM @bens WHERE codigo = $1 AND email = $2 AND anonimizado = 0`, [str(body.codigo, 20).toUpperCase(), str(body.email, 160).toLowerCase()]))[0];
  if (!b) throw new HttpError(404, 'Não encontramos uma doação de bens com esses dados.');
  return { bem: b };
});
route('GET', '/api/amigo/bens', 'amigo', async ({ db, user }) => {
  const rows = await db.q(`SELECT codigo, nome, categoria, descricao, quantidade, status, created_at, valor_venda_cent, comissao_cent, comissao_bp, comissao_status FROM @bens WHERE amigo_id = $1 AND anonimizado = 0 ORDER BY created_at DESC LIMIT 200`, [user.id]);
  const tot = rows.reduce((a, r) => { if (r.comissao_status === 'a_pagar') a.a_pagar += num(r.comissao_cent); if (r.comissao_status === 'paga') a.paga += num(r.comissao_cent); if (r.status === 'vendido') a.vendas += num(r.valor_venda_cent); return a; }, { a_pagar: 0, paga: 0, vendas: 0 });
  return { bens: rows.map(r => ({ ...r, nome: firstName(r.nome || '') })), totais: tot };
});
route('GET', '/api/admin/bens', 'admin', async ({ db, query }) => {
  const st = BEM_STATUS.includes(query.status) ? query.status : null, q = '%' + str(query.q, 60).toLowerCase() + '%';
  const rows = await db.q(`SELECT b.*, u.nome AS amigo_nome, u.codigo AS amigo_codigo FROM @bens b LEFT JOIN @users u ON u.id = b.amigo_id WHERE ${st ? 'b.status = $2 AND ' : ''}(LOWER(COALESCE(b.nome,'')) LIKE $1 OR LOWER(b.descricao) LIKE $1 OR LOWER(b.codigo) LIKE $1) ORDER BY b.created_at DESC LIMIT 300`, st ? [q, st] : [q]);
  const cnt = await db.q(`SELECT status, COUNT(*) AS c FROM @bens GROUP BY status`);
  return { bens: rows, contagem: Object.fromEntries(cnt.map(c => [c.status, num(c.c)])) };
});
route('POST', '/api/admin/bens', 'admin', async ({ db, user, body }) => {
  let amigo = null;
  if (body.amigo_codigo) { const u = (await db.q(`SELECT id FROM @users WHERE codigo = $1 AND role = 'amigo'`, [str(body.amigo_codigo, 12).toUpperCase()]))[0]; if (!u) throw bad('Código de Amigo não encontrado.'); amigo = u.id; }
  const r = await criarBem(db, body, { amigoId: amigo, origem: 'admin', exigeConsent: false });
  await audit(db, user, 'bem.cadastrar', r.id, { codigo: r.codigo });
  return r;
});
const bemDe = async (db, id) => { const b = (await db.q(`SELECT * FROM @bens WHERE id = $1`, [id]))[0]; if (!b) throw new HttpError(404, 'Bem não encontrado.'); return b; };
route('POST', '/api/admin/bens/:id/status', 'admin', async ({ db, user, params, body }) => {
  const b = await bemDe(db, params.id), novo = str(body.status, 20);
  const ok = { oferecido: ['aceito', 'recusado', 'cancelado'], aceito: ['recebido', 'recusado', 'cancelado'], recebido: ['em_outlet', 'cancelado'], em_outlet: ['recebido'], recusado: ['oferecido'] };
  if (!(ok[b.status] || []).includes(novo)) throw bad(`Não é possível mudar de "${b.status}" para "${novo}".`);
  const sets = ['status = $1', 'motivo = $2'], vals = [novo, str(body.motivo, 300) || null];
  if (novo === 'recebido' && !b.recebido_em) { sets.push('recebido_em = $3'); vals.push(nowIso()); }
  vals.push(b.id);
  await db.q(`UPDATE @bens SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
  await audit(db, user, 'bem.status', b.id, { de: b.status, para: novo });
  return { ok: true };
});
route('POST', '/api/admin/bens/:id/outlet', 'admin', async ({ db, user, params, body }) => {
  const b = await bemDe(db, params.id);
  if (!['recebido', 'em_outlet'].includes(b.status)) throw bad('Só bens já recebidos podem ir para o outlet.');
  const preco = Math.round(Number(body.preco) * 100);
  if (!Number.isFinite(preco) || preco <= 0 || preco > 1000000000) throw bad('Informe o preço do outlet.');
  await db.q(`UPDATE @bens SET status = 'em_outlet', preco_outlet_cent = $1 WHERE id = $2`, [preco, b.id]);
  await audit(db, user, 'bem.outlet', b.id, { preco_cent: preco });
  return { ok: true };
});
route('POST', '/api/admin/bens/:id/venda', 'admin', async ({ db, user, params, body }) => {
  const b = await bemDe(db, params.id);
  if (b.status !== 'em_outlet') throw bad('Só bens que estão no outlet podem ser vendidos.');
  const valor = Math.round(Number(body.valor) * 100);
  if (!Number.isFinite(valor) || valor <= 0 || valor > 1000000000) throw bad('Informe o valor da venda.');
  const cfg = await getConfig(db), bp = num(cfg.comissao_bens_bp);
  let com = null, st = null;
  if (b.amigo_id) { com = Math.floor(valor * bp / 10000); st = com > 0 ? 'a_pagar' : null; }
  await db.q(`UPDATE @bens SET status = 'vendido', vendido_em = $1, valor_venda_cent = $2, comissao_bp = $3, comissao_cent = $4, comissao_status = $5 WHERE id = $6`, [nowIso(), valor, b.amigo_id ? bp : null, com, st, b.id]);
  await audit(db, user, 'bem.venda', b.id, { valor_cent: valor, comissao_cent: com });
  return { ok: true, comissao_cent: com };
});
route('POST', '/api/admin/bens/:id/venda/desfazer', 'admin', async ({ db, user, params }) => {
  const b = await bemDe(db, params.id);
  if (b.status !== 'vendido') throw bad('Este bem não está vendido.');
  if (b.comissao_status === 'paga') throw bad('A comissão desta venda já foi paga. Resolva o pagamento antes de desfazer.');
  await db.q(`UPDATE @bens SET status = 'em_outlet', vendido_em = NULL, valor_venda_cent = NULL, comissao_bp = NULL, comissao_cent = NULL, comissao_status = NULL WHERE id = $1`, [b.id]);
  await audit(db, user, 'bem.venda_desfeita', b.id, {});
  return { ok: true };
});
route('POST', '/api/admin/bens/:id/comissao/pagar', 'admin', async ({ db, user, params, body }) => {
  const b = await bemDe(db, params.id);
  if (b.comissao_status !== 'a_pagar') throw bad('Não há comissão a pagar neste bem.');
  const ref = str(body.referencia, 80);
  await db.q(`UPDATE @bens SET comissao_status = 'paga', comissao_ref = $1, comissao_pago_em = $2 WHERE id = $3`, [ref || null, nowIso(), b.id]);
  await audit(db, user, 'bem.comissao_paga', b.id, { cent: b.comissao_cent, ref });
  return { ok: true };
});
/* prova social: so doacoes realmente confirmadas. O nome sai sempre mascarado (inicial de nome e sobrenome, com tamanho fixo); nunca e-mail, WhatsApp, documento ou codigo. */
const mascaraNome = (nome, anonimizado) => {
  const p = anonimizado ? [] : String(nome || '').trim().split(/\s+/).filter(x => /^\p{L}/u.test(x));
  if (!p.length) return 'Doador anônimo';
  const ini = x => Array.from(x)[0].toUpperCase() + '•••';
  return p.length > 1 ? ini(p[0]) + ' ' + ini(p[p.length - 1]) : ini(p[0]);
};
route('GET', '/api/public/doacoes-recentes', null, async ({ db }) => {
  const ini = new Date(Date.now() - 30 * 86400000).toISOString();
  const rows = await db.q(`SELECT nome, anonimizado, forma, valor_cent, confirmada_em FROM @doacoes WHERE status = 'confirmada' AND confirmada_em >= $1 ORDER BY confirmada_em DESC LIMIT 8`, [ini]);
  const tot = (await db.q(`SELECT COUNT(*) AS c, COALESCE(SUM(valor_cent),0) AS v FROM @doacoes WHERE status = 'confirmada' AND confirmada_em >= $1`, [ini]))[0];
  return { total: { qtd: Number(tot.c), valor_cent: Number(tot.v) }, doacoes: rows.map(r => ({ doador: mascaraNome(r.nome, Number(r.anonimizado)), forma: r.forma === 'cartao' ? 'Cartão' : 'Pix', valor_cent: Number(r.valor_cent), em: r.confirmada_em })) };
});
route('GET', '/api/public/ranking', null, async ({ db, query }) => {
  const semana = query.periodo !== 'total';
  const ini = semana ? inicioSemana() : '0';
  const rows = await db.q(`SELECT u.id, u.nome, u.cidade, COUNT(d.id) AS qtd FROM @doacoes d JOIN @users u ON u.id = d.amigo_id
    WHERE d.status = 'confirmada' AND d.confirmada_em >= $1 AND u.status = 'ativo' GROUP BY u.id, u.nome, u.cidade ORDER BY COUNT(d.id) DESC, u.nome ASC LIMIT 20`, [ini]);
  const cfg = await getConfig(db);
  const out = [];
  for (const r of rows) {
    const total = semana ? num((await db.q(`SELECT COUNT(*) AS c FROM @doacoes WHERE amigo_id = $1 AND status = 'confirmada'`, [r.id]))[0].c) : num(r.qtd);
    out.push({ nome: firstName(r.nome), cidade: r.cidade || '', qtd: num(r.qtd), nivel: nivelDe(total, cfg).nome });
  }
  return { periodo: semana ? 'semana' : 'total', desde: semana ? ini : null, ranking: out };
});
route('POST', '/api/public/amigo-cadastro', null, async ({ db, body, ip }) => {
  if (await limited(db, 'cad:' + ip, 6, 3600)) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.');
  const nome = str(body.nome, 120), email = str(body.email, 160).toLowerCase(), senha = String(body.senha || '');
  if (nome.length < 3) throw bad('Informe seu nome completo.');
  if (!emailOk(email)) throw bad('Informe um e-mail válido.');
  if (senha.length < 10) throw bad('A senha deve ter ao menos 10 caracteres.');
  const wpp = digits(body.whatsapp).slice(0, 13);
  if (wpp.length < 10) throw bad('Informe um WhatsApp com DDD.');
  if (body.consentimento !== true) throw bad('É necessário autorizar o uso dos dados.');
  try { await db.q(`INSERT INTO @users (id,email,nome,senha_hash,role,status,whatsapp,cidade,experiencia,consent_at,created_at) VALUES ($1,$2,$3,$4,'amigo','pendente',$5,$6,$7,$8,$8)`,
    [uid(), email, nome, hashPw(senha), wpp, str(body.cidade, 80), str(body.experiencia, 400), nowIso()]); }
  catch (e) { if (isUnique(e)) throw new HttpError(409, 'Já existe um cadastro com este e-mail.'); throw e; }
  return { ok: true };
});
// ----- atendente virtual e contato
const ORIGENS = ['site', 'saas', 'painel', 'admin'];
route('POST', '/api/public/chat', null, async ({ db, body, ip, headers }) => {
  const msgs = chat.limpa(body.messages);
  if (!msgs) throw bad('Escreva sua pergunta.');
  if (await limited(db, 'chat:' + ip, 30, 3600)) throw new HttpError(429, 'Conversamos bastante por agora. Tente de novo em alguns minutos ou fale com a equipe.', { encaminhar: true });
  if (await limited(db, 'chat:all', num(process.env.CHAT_DAILY_MAX) || 800, 86400)) throw new HttpError(429, 'O atendimento virtual está com muitas conversas hoje. Deixe sua mensagem para a equipe.', { encaminhar: true });
  const cfg = await getConfig(db);
  const campanha = (await db.q(`SELECT * FROM @campanhas WHERE status <> 'encerrada' ORDER BY created_at DESC`))[0] || null;
  let usuario = null;
  const s = verify(cookies(headers.cookie).ibmc_s);
  if (s) { const u = (await db.q(`SELECT nome, role, status FROM @users WHERE id = $1`, [s.u]))[0]; if (u && u.status !== 'suspenso') usuario = u; }
  try { return await chat.responder(msgs, { cfg, campanha, usuario }); }
  catch (e) {
    if (e && e.code === 'CHAT_OFF') throw new HttpError(503, 'O atendimento virtual ainda não está ativo. Deixe sua mensagem para a equipe.', { encaminhar: true, codigo: 'chat_off' });
    if (e && e.code === 'UPSTREAM') throw new HttpError(502, 'Não consegui responder agora. Deixe sua mensagem para a equipe.', { encaminhar: true });
    throw e;
  }
});
route('POST', '/api/public/contato', null, async ({ db, body, ip }) => {
  if (await limited(db, 'ctt:' + ip, 5, 3600)) throw new HttpError(429, 'Muitas mensagens. Tente mais tarde.');
  const nome = str(body.nome, 120), contato = str(body.contato, 160), mensagem = str(body.mensagem, 1500);
  if (nome.length < 2) throw bad('Informe seu nome.');
  if (!emailOk(contato.toLowerCase()) && digits(contato).length < 10) throw bad('Informe um e-mail ou WhatsApp com DDD.');
  if (mensagem.length < 5) throw bad('Escreva sua mensagem.');
  if (body.consentimento !== true) throw bad('É necessário autorizar o uso dos dados para a equipe responder.');
  const origem = ORIGENS.includes(body.origem) ? body.origem : 'site';
  await db.q(`INSERT INTO @mensagens (id, nome, contato, mensagem, origem, status, consent_at, created_at) VALUES ($1,$2,$3,$4,$5,'nova',$6,$6)`, [uid(), nome, contato, mensagem, origem, nowIso()]);
  return { ok: true };
});

/* ---------- Mercado Pago: webhook, sincronizacao e status ---------- */
async function aplicarPagamentoMP(db, pay) {
  const ref = str(pay.external_reference, 20).toUpperCase(), ext = String(pay.id);
  const d = ref ? (await db.q(`SELECT * FROM @doacoes WHERE codigo = $1`, [ref]))[0] : null;
  if (!d) return { ignorado: 'sem_doacao' };
  let pg = (await db.q(`SELECT * FROM @pagamentos WHERE ext_id = $1`, [ext]))[0];
  if (!pg) {
    // pagamento de cartao (Checkout Pro): o id so existe depois que o doador paga; vincula se a doacao tem preferencia criada por nós.
    const pref = (await db.q(`SELECT id FROM @pagamentos WHERE doacao_id = $1 AND provider = 'mp_checkout'`, [d.id]))[0];
    if (!pref) return { ignorado: 'pagamento_desconhecido' };
    try { await db.q(`INSERT INTO @pagamentos (id, doacao_id, provider, ext_id, status, created_at, updated_at) VALUES ($1,$2,'mercadopago',$3,$4,$5,$5)`, [uid(), d.id, ext, str(pay.status, 30), nowIso()]); } catch (e) { if (!isUnique(e)) throw e; }
    pg = (await db.q(`SELECT * FROM @pagamentos WHERE ext_id = $1`, [ext]))[0];
  }
  if (!pg || pg.doacao_id !== d.id) return { ignorado: 'pagamento_desconhecido' };
  await db.q(`UPDATE @pagamentos SET status = $1, updated_at = $2 WHERE id = $3`, [str(pay.status, 30), nowIso(), pg.id]);
  if (pay.status === 'approved') {
    if (Math.round(Number(pay.transaction_amount) * 100) !== num(d.valor_cent)) { await audit(db, null, 'mp.valor_divergente', d.id, { pago: pay.transaction_amount, esperado_cent: d.valor_cent }); return { ignorado: 'valor_divergente' }; }
    if (d.status === 'aguardando') { try { await confirmarDoacao(db, d.id, 'mercadopago:' + ext, null); } catch (e) { if (e.status !== 409) throw e; } }
    return { status: 'approved', doacao: (await db.q(`SELECT status FROM @doacoes WHERE id = $1`, [d.id]))[0].status };
  }
  if ((pay.status === 'refunded' || pay.status === 'charged_back') && d.status === 'confirmada') await audit(db, null, 'mp.reembolso_detectado', d.id, { status: pay.status });
  return { status: pay.status };
}
/* ---------- apoio recorrente (assinatura Mercado Pago) ---------- */
const ST_ASS = { authorized: 'ativa', paused: 'pausada', cancelled: 'cancelada', pending: 'aguardando' };
route('POST', '/api/public/assinatura', null, async ({ db, body, ip }) => {
  if (await limited(db, 'ass:' + ip, 8, 3600)) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.');
  if (!mp.configurado()) throw bad('O apoio mensal não está disponível agora. Use a doação única.');
  const cfg = await getConfig(db);
  const nome = str(body.nome, 120), email = str(body.email, 160).toLowerCase(), wpp = digits(body.whatsapp).slice(0, 13), valor = Math.round(Number(body.valor) * 100), meses = Number(body.meses);
  if (![1, 3, 12].includes(meses)) throw bad('Escolha a periodicidade: mensal, trimestral ou anual.');
  if (nome.length < 2) throw bad('Informe seu nome.');
  const documento = docs.parse(body.documento);
  if (!documento) throw bad('Informe um CPF ou CNPJ válido. Ele é obrigatório para o recibo.');
  if (!emailOk(email)) throw bad('Informe um e-mail válido.');
  if (wpp.length < 10 || wpp.length > 13) throw bad('Informe seu WhatsApp com DDD. Ele é usado para enviar o recibo e comunicados oficiais.');
  if (!Number.isFinite(valor) || valor < num(cfg.valor_minimo_cent)) throw bad(`O valor mínimo é R$ ${(num(cfg.valor_minimo_cent) / 100).toFixed(2).replace('.', ',')}.`);
  if (valor > 5000000) throw bad('Para valores acima de R$ 50.000, fale com o Instituto.');
  if (body.consentimento !== true) throw bad('É necessário autorizar o uso dos dados.');
  let amigo = null;
  if (body.amigo) { const u = (await db.q(`SELECT id, status FROM @users WHERE codigo = $1 AND role = 'amigo'`, [str(body.amigo, 12).toUpperCase()]))[0]; if (u && u.status === 'ativo') amigo = u.id; }
  let empresa = null;
  if (body.empresa) { const e = (await db.q(`SELECT id FROM @empresas WHERE codigo = $1 AND anonimizada = 0`, [str(body.empresa, 12).toUpperCase()]))[0]; if (e) empresa = e.id; }
  const camp = await campanhaVigente(db); let id = uid(), codigo = '';
  for (let i = 0; i < 5; i++) {
    codigo = 'ASS-' + rcode(6);
    try { await db.q(`INSERT INTO @assinaturas (id, codigo, meses, valor_cent, status, nome, email, whatsapp, documento, amigo_id, empresa_id, campanha_id, consent_at, created_at, updated_at) VALUES ($1,$2,$3,$4,'aguardando',$5,$6,$7,$8,$9,$10,$11,$12,$12,$12)`,
      [id, codigo, meses, valor, nome, email, wpp, documento.numero, amigo, empresa, camp ? camp.id : null, nowIso()]); break; }
    catch (e) { if (!isUnique(e) || i === 4) throw e; }
  }
  try {
    const g = await mp.criarAssinatura({ codigo, valor_cent: valor, meses, email });
    await db.q(`UPDATE @assinaturas SET mp_id = $1, init_url = $2, updated_at = $3 WHERE id = $4`, [g.id, g.url, nowIso(), id]);
    return { codigo, meses, valor_cent: valor, url: g.url };
  } catch (e) {
    console.error('mp.erro_assinatura', e.code, e.status || '', String(e.detalhe || e.message || '').slice(0, 300));
    await audit(db, null, 'mp.erro_assinatura', id, { code: e.code, status: e.status || null, detalhe: String(e.detalhe || '').slice(0, 200) });
    await db.q(`UPDATE @assinaturas SET status = 'falhou', updated_at = $1 WHERE id = $2`, [nowIso(), id]);
    throw new HttpError(502, 'Não foi possível iniciar o apoio recorrente agora. Tente a doação única ou volte em instantes.');
  }
});
async function aplicarAssinaturaMP(db, pre) {
  let a = (await db.q(`SELECT * FROM @assinaturas WHERE mp_id = $1`, [String(pre.id)]))[0];
  if (!a && pre.external_reference) a = (await db.q(`SELECT * FROM @assinaturas WHERE codigo = $1`, [str(pre.external_reference, 20).toUpperCase()]))[0];
  if (!a) return { ignorado: 'sem_assinatura' };
  const st = ST_ASS[pre.status]; if (!st) return { ignorado: 'status_desconhecido' };
  await db.q(`UPDATE @assinaturas SET status = $1, mp_id = COALESCE(mp_id, $2), updated_at = $3 WHERE id = $4`, [st, String(pre.id), nowIso(), a.id]);
  if (st === 'cancelada') await db.q(`UPDATE @assinaturas SET cancelada_em = $1 WHERE id = $2 AND cancelada_em IS NULL`, [nowIso(), a.id]);
  await audit(db, null, 'assinatura.status', a.id, { status: st });
  return { assinatura: st };
}
async function aplicarCobrancaMP(db, ap) {
  const a = ap.preapproval_id ? (await db.q(`SELECT * FROM @assinaturas WHERE mp_id = $1`, [String(ap.preapproval_id)]))[0] : null;
  if (!a) return { ignorado: 'sem_assinatura' };
  const pay = ap.payment || {};
  if (!(ap.status === 'processed' && pay.status === 'approved' && pay.id)) return { status: str(ap.status, 30) };
  const ext = 'sub:' + pay.id;
  if ((await db.q(`SELECT id FROM @pagamentos WHERE ext_id = $1`, [ext]))[0]) return { ignorado: 'cobranca_ja_registrada' };
  if (Math.round(Number(ap.transaction_amount) * 100) !== num(a.valor_cent)) { await audit(db, null, 'mp.valor_divergente', a.id, { pago: ap.transaction_amount, esperado_cent: a.valor_cent }); return { ignorado: 'valor_divergente' }; }
  const camp = await campanhaVigente(db), devidos = camp ? Math.floor(num(a.valor_cent) / camp.valor_por_numero_cent) : 0;
  const id = uid(); let codigo = '';
  for (let i = 0; i < 5; i++) {
    codigo = 'BMC-' + rcode(6);
    try { await db.q(`INSERT INTO @doacoes (id,codigo,campanha_id,amigo_id,nome,email,whatsapp,valor_cent,forma,status,consent_at,numeros_devidos,created_at,documento,empresa_id,assinatura_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'recorrente','aguardando',$9,$10,$9,$11,$12,$13)`,
      [id, codigo, camp ? camp.id : null, a.amigo_id, a.nome, a.email, a.whatsapp, a.valor_cent, a.consent_at || nowIso(), devidos, a.documento, a.empresa_id, a.id]); break; }
    catch (e) { if (!isUnique(e) || i === 4) throw e; }
  }
  try { await db.q(`INSERT INTO @pagamentos (id, doacao_id, provider, ext_id, status, created_at, updated_at) VALUES ($1,$2,'mp_assinatura',$3,'approved',$4,$4)`, [uid(), id, ext, nowIso()]); }
  catch (e) { await db.q(`DELETE FROM @doacoes WHERE id = $1`, [id]); if (isUnique(e)) return { ignorado: 'cobranca_ja_registrada' }; throw e; }
  await db.q(`UPDATE @assinaturas SET status = 'ativa', updated_at = $1 WHERE id = $2 AND status IN ('aguardando','ativa')`, [nowIso(), a.id]);
  await confirmarDoacao(db, id, 'mercadopago:assinatura:' + pay.id, null);
  return { status: 'approved', doacao: codigo };
}
route('GET', '/api/admin/assinaturas', 'admin', async ({ db }) => {
  const rows = await db.q(`SELECT a.id, a.codigo, a.meses, a.valor_cent, a.status, a.nome, a.email, a.created_at, a.cancelada_em, (SELECT COUNT(*) FROM @doacoes d WHERE d.assinatura_id = a.id AND d.status = 'confirmada') AS cobrancas, (SELECT COALESCE(SUM(valor_cent),0) FROM @doacoes d WHERE d.assinatura_id = a.id AND d.status = 'confirmada') AS total_cent FROM @assinaturas a ORDER BY a.created_at DESC LIMIT 300`);
  return { assinaturas: rows.map(r => ({ ...r, cobrancas: num(r.cobrancas), total_cent: num(r.total_cent) })) };
});
route('POST', '/api/admin/assinaturas/:id/cancelar', 'admin', async ({ db, user, params }) => {
  const a = (await db.q(`SELECT * FROM @assinaturas WHERE id = $1`, [params.id]))[0];
  if (!a) throw new HttpError(404, 'Assinatura não encontrada.');
  if (a.status === 'cancelada') throw new HttpError(409, 'Esta assinatura já está cancelada.');
  if (a.mp_id) { try { await mp.cancelarAssinatura(a.mp_id); } catch (e) { throw new HttpError(502, 'Não foi possível cancelar no Mercado Pago agora. Nada foi alterado.'); } }
  await db.q(`UPDATE @assinaturas SET status = 'cancelada', cancelada_em = $1, updated_at = $1 WHERE id = $2`, [nowIso(), a.id]);
  await audit(db, user, 'assinatura.cancelar', a.id, {});
  return { ok: true };
});
route('POST', '/api/webhook/mercadopago', null, async ({ db, body, query, headers }) => {
  if (!mp.configurado()) throw new HttpError(503, 'Mercado Pago não configurado.');
  const b = body || {}, tipo = str(b.type || query.type || query.topic, 40), dataId = str((b.data && b.data.id) || query['data.id'] || query.id, 40);
  const SUB = ['subscription_preapproval', 'subscription_authorized_payment'];
  if (tipo && tipo !== 'payment' && !SUB.includes(tipo)) return { ok: true, ignorado: tipo };
  if (!dataId) return { ok: true, ignorado: 'sem_id' };
  const secret = String(process.env.MP_WEBHOOK_SECRET || '').trim();
  if (secret && !mp.assinaturaOk(headers, query['data.id'] || dataId, secret)) throw new HttpError(401, 'Assinatura inválida.');
  if (SUB.includes(tipo)) {
    let r; try { r = tipo === 'subscription_preapproval' ? await mp.buscarAssinatura(dataId) : await mp.buscarCobranca(dataId); } catch (e) { if (e.status === 404) return { ok: true, ignorado: 'nao_encontrado' }; throw new HttpError(502, 'Não foi possível consultar o Mercado Pago.'); }
    return { ok: true, ...(tipo === 'subscription_preapproval' ? await aplicarAssinaturaMP(db, r) : await aplicarCobrancaMP(db, r)) };
  }
  let pay;
  try { pay = await mp.buscar(dataId); } catch (e) { if (e.status === 404) return { ok: true, ignorado: 'nao_encontrado' }; throw new HttpError(502, 'Não foi possível consultar o Mercado Pago.'); }
  return { ok: true, ...(await aplicarPagamentoMP(db, pay)) };
});
route('POST', '/api/admin/doacoes/:id/mp/sincronizar', 'admin', async ({ db, user, params }) => {
  if (!mp.configurado()) throw bad('Mercado Pago não configurado.');
  const pg = (await db.q(`SELECT * FROM @pagamentos WHERE doacao_id = $1 AND provider = 'mercadopago' ORDER BY created_at DESC`, [params.id]))[0];
  if (!pg) throw bad('Esta doação não tem pagamento no Mercado Pago.');
  let pay; try { pay = await mp.buscar(pg.ext_id); } catch (e) { throw new HttpError(502, 'Não foi possível consultar o Mercado Pago.'); }
  const r = await aplicarPagamentoMP(db, pay);
  await audit(db, user, 'mp.sincronizar', params.id, { status: pay.status });
  return r;
});
route('POST', '/api/public/doacao/status', null, async ({ db, body, ip }) => {
  if (await limited(db, 'dst:' + ip, 600, 3600)) throw new HttpError(429, 'Muitas consultas.');
  const d = (await db.q(`SELECT id, codigo, status FROM @doacoes WHERE codigo = $1 AND email = $2 AND anonimizado = 0`, [str(body.codigo, 20).toUpperCase(), str(body.email, 160).toLowerCase()]))[0];
  if (!d) throw new HttpError(404, 'Doação não encontrada.');
  let status = d.status, pagamento = null;
  if (mp.configurado()) {
    const pgs = await db.q(`SELECT id, status, updated_at FROM @pagamentos WHERE doacao_id = $1 ORDER BY created_at DESC`, [d.id]);
    if (pgs.length && status === 'aguardando') {
      // reconciliacao: se o webhook ainda nao chegou, consulta o Mercado Pago (no maximo a cada ~8 s por doacao)
      const ult = pgs.reduce((m, x) => Math.max(m, Date.parse(x.updated_at) || 0), 0);
      if (Date.now() - ult > 8000) {
        try {
          await db.q(`UPDATE @pagamentos SET updated_at = $1 WHERE id = $2`, [nowIso(), pgs[0].id]);
          for (const pay of await mp.buscarPorReferencia(d.codigo)) await aplicarPagamentoMP(db, pay);
        } catch (e) { /* tenta de novo no proximo ciclo */ }
        status = (await db.q(`SELECT status FROM @doacoes WHERE id = $1`, [d.id]))[0].status;
      }
    }
    const ultimo = (await db.q(`SELECT status FROM @pagamentos WHERE doacao_id = $1 AND provider = 'mercadopago' ORDER BY updated_at DESC LIMIT 1`, [d.id]))[0];
    pagamento = ultimo ? ultimo.status : null;
  }
  return { status, pagamento };
});
route('POST', '/api/webhook/pagamento', null, async ({ db, body, headers }) => {
  const tk = process.env.WEBHOOK_TOKEN || '';
  if (tk.length < 16 || !safeEq(headers['x-webhook-token'] || '', tk)) throw new HttpError(401, 'Token inválido.');
  const d = (await db.q(`SELECT id, valor_cent FROM @doacoes WHERE codigo = $1`, [str(body.codigo, 20).toUpperCase()]))[0];
  if (!d) throw new HttpError(404, 'Doação não encontrada.');
  if (body.valor_cent != null && num(body.valor_cent) !== num(d.valor_cent)) throw new HttpError(409, 'Valor divergente.');
  return await confirmarDoacao(db, d.id, 'webhook:' + str(body.referencia, 80), null);
});

// ----- Amigo
const amigoOnly = 'amigo';
route('GET', '/api/amigo/dashboard', amigoOnly, async ({ db, user }) => {
  const cfg = await getConfig(db);
  const est = await db.q(`SELECT estagio, COUNT(*) AS c FROM @leads WHERE amigo_id = $1 GROUP BY estagio`, [user.id]);
  const funil = {}; ESTAGIOS.forEach(e => funil[e] = 0); est.forEach(r => funil[r.estagio] = num(r.c));
  const d = (await db.q(`SELECT COUNT(*) AS c, COALESCE(SUM(valor_cent),0) AS v FROM @doacoes WHERE amigo_id = $1 AND status = 'confirmada'`, [user.id]))[0];
  const ap = num((await db.q(`SELECT COUNT(*) AS c FROM @doacoes WHERE amigo_id = $1 AND status = 'aguardando'`, [user.id]))[0].c);
  const com = await db.q(`SELECT status, COALESCE(SUM(valor_cent),0) AS v FROM @comissoes WHERE amigo_id = $1 GROUP BY status`, [user.id]);
  const comm = { a_pagar: 0, paga: 0 }; com.forEach(r => { if (r.status in comm) comm[r.status] = num(r.v); });
  const hoje = new Date().toISOString().slice(0, 10);
  const venc = num((await db.q(`SELECT COUNT(*) AS c FROM @leads WHERE amigo_id = $1 AND proximo_contato IS NOT NULL AND proximo_contato <= $2 AND estagio NOT IN ('doou','perdido')`, [user.id, hoje]))[0].c);
  const sem = num((await db.q(`SELECT COUNT(*) AS c FROM @doacoes WHERE amigo_id = $1 AND status = 'confirmada' AND confirmada_em >= $2`, [user.id, inicioSemana()]))[0].c);
  return { codigo: user.codigo, status: user.status, nivel: nivelDe(num(d.c), cfg), funil, doacoes_confirmadas: num(d.c), valor_confirmado_cent: num(d.v), aguardando: ap, comissao: comm, contatos_para_hoje: venc, confirmadas_semana: sem };
});
function leadIn(b, parcial) {
  const o = {};
  if (!parcial || 'nome' in b) { o.nome = str(b.nome, 120); if (o.nome.length < 2) throw bad('Informe o nome do contato.'); }
  if ('whatsapp' in b) { o.whatsapp = digits(b.whatsapp).slice(0, 13) || null; if (o.whatsapp && o.whatsapp.length < 10) throw bad('WhatsApp inválido.'); }
  if ('email' in b) { const e = str(b.email, 160).toLowerCase(); if (e && !emailOk(e)) throw bad('E-mail inválido.'); o.email = e || null; }
  if ('cidade' in b) o.cidade = str(b.cidade, 80) || null;
  if ('origem' in b) o.origem = str(b.origem, 80) || null;
  if ('estagio' in b) { if (!ESTAGIOS.includes(b.estagio)) throw bad('Estágio inválido.'); o.estagio = b.estagio; }
  if ('proxima_acao' in b) o.proxima_acao = str(b.proxima_acao, 160) || null;
  if ('proximo_contato' in b) { const d = str(b.proximo_contato, 10); if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw bad('Data inválida.'); o.proximo_contato = d || null; }
  if ('notas' in b) o.notas = str(b.notas, 2000) || null;
  return o;
}
route('GET', '/api/amigo/leads', amigoOnly, async ({ db, user, query }) => {
  let sql = `SELECT * FROM @leads WHERE amigo_id = $1`; const p = [user.id];
  if (query.estagio && ESTAGIOS.includes(query.estagio)) { p.push(query.estagio); sql += ` AND estagio = $${p.length}`; }
  if (query.q) { p.push('%' + String(query.q).toLowerCase().slice(0, 60) + '%'); sql += ` AND lower(nome) LIKE $${p.length}`; }
  sql += ` ORDER BY updated_at DESC LIMIT 300`;
  return { leads: await db.q(sql, p) };
});
route('POST', '/api/amigo/leads', amigoOnly, async ({ db, user, body }) => {
  if (user.status !== 'ativo') throw new HttpError(403, 'Seu cadastro ainda não foi aprovado.');
  const o = leadIn(body, false);
  if (!BASES.includes(body.base_legal)) throw bad('Informe como esse contato chegou até você.');
  const id = uid(), t = nowIso();
  await db.q(`INSERT INTO @leads (id,amigo_id,nome,whatsapp,email,cidade,origem,base_legal,estagio,proxima_acao,proximo_contato,notas,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)`,
    [id, user.id, o.nome, o.whatsapp || null, o.email || null, o.cidade || null, o.origem || null, body.base_legal, o.estagio || 'novo', o.proxima_acao || null, o.proximo_contato || null, o.notas || null, t]);
  return { id };
});
async function meuLead(db, user, id) { const l = (await db.q(`SELECT * FROM @leads WHERE id = $1 AND amigo_id = $2`, [id, user.id]))[0]; if (!l) throw new HttpError(404, 'Contato não encontrado.'); return l; }
route('GET', '/api/amigo/leads/:id', amigoOnly, async ({ db, user, params }) => {
  const l = await meuLead(db, user, params.id);
  return { lead: l, interacoes: await db.q(`SELECT id, tipo, texto, created_at FROM @interacoes WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 100`, [l.id]) };
});
route('PATCH', '/api/amigo/leads/:id', amigoOnly, async ({ db, user, params, body }) => {
  const l = await meuLead(db, user, params.id), o = leadIn(body, true), ks = Object.keys(o);
  if (!ks.length) return { ok: true };
  const sets = ks.map((k, i) => `${k} = $${i + 1}`); const p = ks.map(k => o[k]);
  p.push(nowIso(), l.id); await db.q(`UPDATE @leads SET ${sets.join(', ')}, updated_at = $${ks.length + 1} WHERE id = $${ks.length + 2}`, p);
  if (o.estagio && o.estagio !== l.estagio) await db.q(`INSERT INTO @interacoes (id,lead_id,amigo_id,tipo,texto,created_at) VALUES ($1,$2,$3,'estagio',$4,$5)`, [uid(), l.id, user.id, `${l.estagio} → ${o.estagio}`, nowIso()]);
  return { ok: true };
});
route('DELETE', '/api/amigo/leads/:id', amigoOnly, async ({ db, user, params }) => {
  const l = await meuLead(db, user, params.id);
  await db.q(`DELETE FROM @interacoes WHERE lead_id = $1`, [l.id]); await db.q(`DELETE FROM @leads WHERE id = $1`, [l.id]);
  return { ok: true };
});
route('POST', '/api/amigo/leads/:id/interacoes', amigoOnly, async ({ db, user, params, body }) => {
  const l = await meuLead(db, user, params.id);
  const tipo = ['ligacao', 'whatsapp', 'nota', 'visita'].includes(body.tipo) ? body.tipo : 'nota', texto = str(body.texto, 1000);
  if (!texto) throw bad('Escreva o registro.');
  await db.q(`INSERT INTO @interacoes (id,lead_id,amigo_id,tipo,texto,created_at) VALUES ($1,$2,$3,$4,$5,$6)`, [uid(), l.id, user.id, tipo, texto, nowIso()]);
  await db.q(`UPDATE @leads SET updated_at = $1, estagio = CASE WHEN estagio = 'novo' THEN 'contatado' ELSE estagio END WHERE id = $2`, [nowIso(), l.id]);
  return { ok: true };
});
route('GET', '/api/amigo/doacoes', amigoOnly, async ({ db, user }) => {
  const r = await db.q(`SELECT codigo, nome, valor_cent, status, created_at, confirmada_em FROM @doacoes WHERE amigo_id = $1 AND anonimizado = 0 ORDER BY created_at DESC LIMIT 200`, [user.id]);
  return { doacoes: r.map(d => ({ codigo: d.codigo, doador: maskNome(d.nome), valor_cent: d.valor_cent, status: d.status, criada_em: d.created_at, confirmada_em: d.confirmada_em })) };
});
route('GET', '/api/amigo/comissoes', amigoOnly, async ({ db, user }) => ({ comissoes: await db.q(`SELECT valor_cent, pct_bp, status, referencia, pago_em, created_at FROM @comissoes WHERE amigo_id = $1 ORDER BY created_at DESC LIMIT 200`, [user.id]) }));

// ----- Admin
const adminOnly = 'admin';
route('GET', '/api/admin/dashboard', adminOnly, async ({ db }) => {
  const am = await db.q(`SELECT status, COUNT(*) AS c FROM @users WHERE role = 'amigo' GROUP BY status`);
  const amigos = { pendente: 0, ativo: 0, suspenso: 0 }; am.forEach(r => amigos[r.status] = num(r.c));
  const dn = await db.q(`SELECT status, COUNT(*) AS c, COALESCE(SUM(valor_cent),0) AS v FROM @doacoes GROUP BY status`);
  const doacoes = {}; dn.forEach(r => doacoes[r.status] = { qtd: num(r.c), valor_cent: num(r.v) });
  const com = await db.q(`SELECT status, COALESCE(SUM(valor_cent),0) AS v FROM @comissoes GROUP BY status`);
  const comissoes = {}; com.forEach(r => comissoes[r.status] = num(r.v));
  const camp = await campanhaVigente(db);
  const emit = camp ? num((await db.q(`SELECT COUNT(*) AS c FROM @numeros WHERE campanha_id = $1`, [camp.id]))[0].c) : 0;
  const pend = camp ? num((await db.q(`SELECT COALESCE(SUM(numeros_devidos - numeros_emitidos),0) AS c FROM @doacoes WHERE campanha_id = $1 AND status = 'confirmada'`, [camp.id]))[0].c) : 0;
  const sem = await db.q(`SELECT COUNT(*) AS c, COALESCE(SUM(valor_cent),0) AS v FROM @doacoes WHERE status = 'confirmada' AND confirmada_em >= $1`, [inicioSemana()]);
  const mn = num((await db.q(`SELECT COUNT(*) AS c FROM @mensagens WHERE status = 'nova'`))[0].c);
  const bn = num((await db.q(`SELECT COUNT(*) AS c FROM @bens WHERE status = 'oferecido'`))[0].c);
  return { bens_novos: bn, mensagens_novas: mn, amigos, doacoes, comissoes, semana: { qtd: num(sem[0].c), valor_cent: num(sem[0].v) },
    campanha: camp ? { id: camp.id, nome: camp.nome, status: camp.status, total: camp.total_numeros, emitidos: emit, pendentes_emissao: pend, pode_emitir: podeEmitir(camp) } : null };
});
route('GET', '/api/admin/amigos', adminOnly, async ({ db, query }) => {
  const p = []; let w = `u.role = 'amigo'`;
  if (['pendente', 'ativo', 'suspenso'].includes(query.status)) { p.push(query.status); w += ` AND u.status = $1`; }
  const rows = await db.q(`SELECT u.id, u.nome, u.email, u.whatsapp, u.cidade, u.experiencia, u.status, u.codigo, u.created_at, u.approved_at,
    (SELECT COUNT(*) FROM @doacoes d WHERE d.amigo_id = u.id AND d.status = 'confirmada') AS confirmadas,
    (SELECT COALESCE(SUM(d.valor_cent),0) FROM @doacoes d WHERE d.amigo_id = u.id AND d.status = 'confirmada') AS valor,
    (SELECT COUNT(*) FROM @leads l WHERE l.amigo_id = u.id) AS contatos
    FROM @users u WHERE ${w} ORDER BY u.created_at DESC LIMIT 500`, p);
  const cfg = await getConfig(db);
  return { amigos: rows.map(r => ({ ...r, confirmadas: num(r.confirmadas), valor: num(r.valor), contatos: num(r.contatos), nivel: nivelDe(num(r.confirmadas), cfg).nome })) };
});
async function mudarAmigo(db, actor, id, status, acao) {
  const u = (await db.q(`SELECT * FROM @users WHERE id = $1 AND role = 'amigo'`, [id]))[0];
  if (!u) throw new HttpError(404, 'Amigo não encontrado.');
  let codigo = u.codigo;
  if (status === 'ativo' && !codigo) {
    for (let i = 0; i < 6; i++) {
      codigo = rcode(6);
      try { await db.q(`UPDATE @users SET codigo = $1 WHERE id = $2`, [codigo, id]); break; } catch (e) { if (!isUnique(e) || i === 5) throw e; }
    }
  }
  await db.q(`UPDATE @users SET status = $1, approved_at = COALESCE(approved_at, $2) WHERE id = $3`, [status, status === 'ativo' ? nowIso() : null, id]);
  await audit(db, actor, acao, id, null);
  return { ok: true, codigo };
}
route('POST', '/api/admin/amigos/:id/aprovar', adminOnly, ({ db, user, params }) => mudarAmigo(db, user, params.id, 'ativo', 'amigo.aprovar'));
route('POST', '/api/admin/amigos/:id/suspender', adminOnly, ({ db, user, params }) => mudarAmigo(db, user, params.id, 'suspenso', 'amigo.suspender'));
route('POST', '/api/admin/amigos/:id/reativar', adminOnly, ({ db, user, params }) => mudarAmigo(db, user, params.id, 'ativo', 'amigo.reativar'));
route('GET', '/api/admin/doacoes', adminOnly, async ({ db, query }) => {
  const p = []; let w = '1=1';
  if (['aguardando', 'confirmada', 'estornada'].includes(query.status)) { p.push(query.status); w += ` AND d.status = $${p.length}`; }
  if (query.q) { p.push('%' + String(query.q).toLowerCase().slice(0, 60) + '%'); w += ` AND (lower(d.nome) LIKE $${p.length} OR lower(d.codigo) LIKE $${p.length} OR lower(d.email) LIKE $${p.length})`; }
  const rows = await db.q(`SELECT d.*, u.nome AS amigo_nome FROM @doacoes d LEFT JOIN @users u ON u.id = d.amigo_id WHERE ${w} ORDER BY d.created_at DESC LIMIT 300`, p);
  return { doacoes: rows };
});
route('POST', '/api/admin/doacoes/:id/confirmar', adminOnly, ({ db, user, params, body }) => confirmarDoacao(db, params.id, body.referencia, user));
route('POST', '/api/admin/doacoes/:id/estornar', adminOnly, async ({ db, user, params }) => {
  const d = (await db.q(`SELECT * FROM @doacoes WHERE id = $1`, [params.id]))[0];
  if (!d) throw new HttpError(404, 'Doação não encontrada.');
  if (d.status !== 'confirmada') throw new HttpError(409, 'Só doações confirmadas podem ser estornadas.');
  if (d.campanha_id) { const c = (await db.q(`SELECT status FROM @campanhas WHERE id = $1`, [d.campanha_id]))[0]; if (c && c.status === 'apurada') throw new HttpError(409, 'A campanha já foi apurada; trate o estorno com o jurídico.'); }
  await db.q(`UPDATE @doacoes SET status = 'estornada', numeros_emitidos = 0 WHERE id = $1`, [d.id]);
  await db.q(`DELETE FROM @numeros WHERE doacao_id = $1`, [d.id]);
  const paga = (await db.q(`SELECT id FROM @comissoes WHERE doacao_id = $1 AND status = 'paga'`, [d.id]))[0];
  await db.q(`UPDATE @comissoes SET status = 'cancelada' WHERE doacao_id = $1 AND status = 'a_pagar'`, [d.id]);
  await audit(db, user, 'doacao.estornar', d.id, { comissao_ja_paga: !!paga });
  return { ok: true, comissao_ja_paga: !!paga };
});
route('POST', '/api/admin/doacoes/:id/anonimizar', adminOnly, async ({ db, user, params }) => {
  const d = (await db.q(`SELECT id FROM @doacoes WHERE id = $1`, [params.id]))[0];
  if (!d) throw new HttpError(404, 'Doação não encontrada.');
  await db.q(`UPDATE @doacoes SET nome = 'Anônimo', email = NULL, whatsapp = NULL, documento = NULL, anonimizado = 1 WHERE id = $1`, [d.id]);
  await audit(db, user, 'doacao.anonimizar', d.id, null);
  return { ok: true };
});
route('POST', '/api/admin/doacoes', adminOnly, async ({ db, user, body }) => {
  const nome = str(body.nome, 120), valor = Math.round(Number(body.valor) * 100), email = str(body.email, 160).toLowerCase();
  if (nome.length < 2 || !Number.isFinite(valor) || valor < 100) throw bad('Informe nome e valor.');
  if (email && !emailOk(email)) throw bad('E-mail inválido.');
  let amigo = null; if (body.amigo) { const u = (await db.q(`SELECT id FROM @users WHERE codigo = $1 AND role = 'amigo'`, [str(body.amigo, 12).toUpperCase()]))[0]; if (!u) throw bad('Código do Amigo não encontrado.'); amigo = u.id; }
  const camp = await campanhaVigente(db), devidos = camp ? Math.floor(valor / camp.valor_por_numero_cent) : 0;
  const id = uid(), codigo = 'BMC-' + rcode(6);
  await db.q(`INSERT INTO @doacoes (id,codigo,campanha_id,amigo_id,nome,email,whatsapp,valor_cent,forma,status,consent_at,numeros_devidos,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'aguardando',$10,$11,$10)`,
    [id, codigo, camp ? camp.id : null, amigo, nome, email || null, digits(body.whatsapp).slice(0, 13) || null, valor, ['pix', 'transferencia', 'dinheiro'].includes(body.forma) ? body.forma : 'pix', nowIso(), devidos]);
  await audit(db, user, 'doacao.lancar', id, { valor_cent: valor });
  return { id, codigo };
});
route('GET', '/api/admin/campanhas', adminOnly, async ({ db }) => ({ campanhas: await db.q(`SELECT * FROM @campanhas ORDER BY created_at DESC`) }));
function campIn(b, atual) {
  const c = Object.assign({}, atual || {});
  if ('nome' in b) { c.nome = str(b.nome, 120); if (c.nome.length < 3) throw bad('Informe o nome da campanha.'); }
  ['numero_autorizacao', 'orgao', 'extracao', 'regra'].forEach(k => { if (k in b) c[k] = str(b[k], k === 'regra' ? 1500 : 120) || null; });
  ['data_autorizacao', 'data_sorteio'].forEach(k => { if (k in b) { const v = str(b[k], 10); if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad('Data inválida.'); c[k] = v || null; } });
  if ('valor_por_numero' in b) { const v = Math.round(Number(b.valor_por_numero) * 100); if (!(v >= 100)) throw bad('Valor por número inválido.'); c.valor_por_numero_cent = v; }
  if ('total_numeros' in b) { const v = parseInt(b.total_numeros, 10); if (!(v >= 10 && v <= 100000)) throw bad('Total de números deve ficar entre 10 e 100.000.'); c.total_numeros = v; c.digitos = String(v - 1).length < 5 ? 5 : String(v - 1).length; }
  return c;
}
route('POST', '/api/admin/campanhas', adminOnly, async ({ db, user, body }) => {
  const c = campIn(body, {});
  if (!c.nome || !c.valor_por_numero_cent || !c.total_numeros) throw bad('Informe nome, valor por número e total de números.');
  const id = uid();
  await db.q(`INSERT INTO @campanhas (id,nome,status,numero_autorizacao,data_autorizacao,orgao,data_sorteio,extracao,valor_por_numero_cent,total_numeros,digitos,regra,created_at) VALUES ($1,$2,'rascunho',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [id, c.nome, c.numero_autorizacao || null, c.data_autorizacao || null, c.orgao || null, c.data_sorteio || null, c.extracao || null, c.valor_por_numero_cent, c.total_numeros, c.digitos, c.regra || null, nowIso()]);
  await audit(db, user, 'campanha.criar', id, { nome: c.nome });
  return { id };
});
route('PATCH', '/api/admin/campanhas/:id', adminOnly, async ({ db, user, params, body }) => {
  const atual = (await db.q(`SELECT * FROM @campanhas WHERE id = $1`, [params.id]))[0];
  if (!atual) throw new HttpError(404, 'Campanha não encontrada.');
  if (atual.status === 'apurada') throw new HttpError(409, 'Campanha apurada não pode ser alterada.');
  const emit = num((await db.q(`SELECT COUNT(*) AS c FROM @numeros WHERE campanha_id = $1`, [atual.id]))[0].c);
  if (emit > 0 && ('total_numeros' in body || 'valor_por_numero' in body)) throw new HttpError(409, 'Já há números emitidos; total e valor por número não podem mudar.');
  const c = campIn(body, atual);
  if ('status' in body) {
    if (!['rascunho', 'autorizada', 'encerrada'].includes(body.status)) throw bad('Status inválido.');
    if (body.status === 'autorizada') { const t = podeEmitir({ ...c, status: 'autorizada' }); if (!t.ok) throw bad('Para marcar como autorizada: ' + t.motivo); }
    c.status = body.status;
  }
  await db.q(`UPDATE @campanhas SET nome=$1, status=$2, numero_autorizacao=$3, data_autorizacao=$4, orgao=$5, data_sorteio=$6, extracao=$7, valor_por_numero_cent=$8, total_numeros=$9, digitos=$10, regra=$11 WHERE id=$12`,
    [c.nome, c.status, c.numero_autorizacao || null, c.data_autorizacao || null, c.orgao || null, c.data_sorteio || null, c.extracao || null, c.valor_por_numero_cent, c.total_numeros, c.digitos, c.regra || null, atual.id]);
  await audit(db, user, 'campanha.editar', atual.id, { status: c.status });
  return { ok: true };
});
route('POST', '/api/admin/campanhas/:id/emitir-pendentes', adminOnly, async ({ db, user, params }) => {
  const camp = (await db.q(`SELECT * FROM @campanhas WHERE id = $1`, [params.id]))[0];
  if (!camp) throw new HttpError(404, 'Campanha não encontrada.');
  const t = podeEmitir(camp); if (!t.ok) throw new HttpError(409, t.motivo);
  const pend = await db.q(`SELECT * FROM @doacoes WHERE campanha_id = $1 AND status = 'confirmada' AND numeros_devidos > numeros_emitidos ORDER BY confirmada_em ASC LIMIT 500`, [camp.id]);
  let total = 0; for (const d of pend) total += await emitirNumeros(db, d, camp);
  await audit(db, user, 'campanha.emitir_pendentes', camp.id, { total });
  return { emitidos: total, doacoes: pend.length };
});
route('POST', '/api/admin/campanhas/:id/apurar', adminOnly, async ({ db, user, params, body }) => {
  const camp = (await db.q(`SELECT * FROM @campanhas WHERE id = $1`, [params.id]))[0];
  if (!camp) throw new HttpError(404, 'Campanha não encontrada.');
  if (camp.status !== 'autorizada') throw new HttpError(409, 'Só campanhas autorizadas podem ser apuradas.');
  if (!camp.data_sorteio || new Date(camp.data_sorteio + 'T00:00:00-03:00').getTime() > Date.now()) throw new HttpError(409, 'A data do sorteio ainda não chegou.');
  const res = digits(body.resultado); if (!res) throw bad('Informe o 1º prêmio da Loteria Federal.');
  const alvo = parseInt(res.slice(-camp.digitos), 10);
  const nums = (await db.q(`SELECT n.numero, n.doacao_id FROM @numeros n JOIN @doacoes d ON d.id = n.doacao_id WHERE n.campanha_id = $1 AND d.status = 'confirmada'`, [camp.id])).map(r => ({ n: num(r.numero), d: r.doacao_id }));
  if (!nums.length) throw new HttpError(409, 'Não há números emitidos.');
  // Regra aplicada: numero exato ou o mais proximo; empate vence o maior. Confira com o plano autorizado.
  nums.sort((a, b) => Math.abs(a.n - alvo) - Math.abs(b.n - alvo) || b.n - a.n);
  const venc = nums[0];
  await db.q(`UPDATE @campanhas SET status = 'apurada', resultado = $1, numero_vencedor = $2 WHERE id = $3`, [res, venc.n, camp.id]);
  const d = (await db.q(`SELECT nome, email, whatsapp, codigo FROM @doacoes WHERE id = $1`, [venc.d]))[0];
  await audit(db, user, 'campanha.apurar', camp.id, { resultado: res, vencedor: venc.n });
  return { numero_vencedor: String(venc.n).padStart(camp.digitos, '0'), exato: venc.n === alvo, ganhador: { nome: d.nome, email: d.email, whatsapp: d.whatsapp, doacao: d.codigo } };
});
route('GET', '/api/admin/campanhas/:id/numeros', adminOnly, async ({ db, params }) => {
  const camp = (await db.q(`SELECT digitos FROM @campanhas WHERE id = $1`, [params.id]))[0];
  if (!camp) throw new HttpError(404, 'Campanha não encontrada.');
  const r = await db.q(`SELECT n.numero, d.codigo, d.nome FROM @numeros n JOIN @doacoes d ON d.id = n.doacao_id WHERE n.campanha_id = $1 ORDER BY n.numero LIMIT 5000`, [params.id]);
  return { numeros: r.map(x => ({ numero: String(num(x.numero)).padStart(camp.digitos, '0'), doacao: x.codigo, nome: x.nome })) };
});
route('GET', '/api/admin/comissoes', adminOnly, async ({ db, query }) => {
  const p = []; let w = '1=1';
  if (['a_pagar', 'paga', 'cancelada'].includes(query.status)) { p.push(query.status); w += ` AND c.status = $1`; }
  const rows = await db.q(`SELECT c.*, u.nome AS amigo_nome, d.codigo AS doacao_codigo FROM @comissoes c JOIN @users u ON u.id = c.amigo_id JOIN @doacoes d ON d.id = c.doacao_id WHERE ${w} ORDER BY c.created_at DESC LIMIT 500`, p);
  return { comissoes: rows };
});
route('POST', '/api/admin/comissoes/pagar', adminOnly, async ({ db, user, body }) => {
  const ids = Array.isArray(body.ids) ? body.ids.filter(i => typeof i === 'string').slice(0, 200) : [];
  const ref = str(body.referencia, 120); if (!ids.length || !ref) throw bad('Selecione comissões e informe a referência do pagamento.');
  let n = 0;
  for (const id of ids) { const r = await db.q(`UPDATE @comissoes SET status = 'paga', referencia = $1, pago_em = $2 WHERE id = $3 AND status = 'a_pagar' RETURNING id`, [ref, nowIso(), id]); n += r.length; }
  await audit(db, user, 'comissao.pagar', null, { n, ref });
  return { pagas: n };
});
route('GET', '/api/admin/config', adminOnly, async ({ db }) => ({ config: await getConfig(db) }));
route('PUT', '/api/admin/config', adminOnly, async ({ db, user, body }) => {
  const out = {};
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in body)) continue;
    let v = str(body[k], 200);
    if (/^(comissao_bp_|comissao_bens_bp|nivel_min_|valor_minimo_cent)/.test(k)) { if (!/^\d+$/.test(v)) throw bad('Valor numérico inválido em ' + k); if ((k.startsWith('comissao_bp_') || k === 'comissao_bens_bp') && num(v) > 5000) throw bad('Comissão acima de 50% não é aceita.'); }
    if (k === 'pix_chave' && v.length > 77) throw bad('Chave Pix inválida.');
    out[k] = v;
  }
  for (const [k, v] of Object.entries(out)) { await db.q(`DELETE FROM @config WHERE chave = $1`, [k]); await db.q(`INSERT INTO @config (chave, valor) VALUES ($1,$2)`, [k, v]); }
  await audit(db, user, 'config.editar', null, Object.keys(out));
  return { ok: true };
});
route('GET', '/api/admin/mensagens', adminOnly, async ({ db, query }) => {
  const st = ['nova', 'respondida'].includes(query.status) ? query.status : 'nova';
  return { mensagens: await db.q(`SELECT * FROM @mensagens WHERE status = $1 ORDER BY created_at DESC LIMIT 200`, [st]) };
});
route('POST', '/api/admin/mensagens/:id/responder', adminOnly, async ({ db, user, params }) => {
  const r = await db.q(`UPDATE @mensagens SET status = 'respondida', respondida_em = $1 WHERE id = $2 AND status = 'nova' RETURNING id`, [nowIso(), params.id]);
  if (!r[0]) throw new HttpError(404, 'Mensagem não encontrada.');
  await audit(db, user, 'mensagem.respondida', params.id);
  return { ok: true };
});
route('GET', '/api/admin/auditoria', adminOnly, async ({ db }) => ({ eventos: await db.q(`SELECT a.quando, a.acao, a.alvo, a.detalhe, u.nome FROM @auditoria a LEFT JOIN @users u ON u.id = a.user_id ORDER BY a.quando DESC LIMIT 200`) }));
route('GET', '/api/admin/export/doacoes', adminOnly, async ({ db }) => {
  const rows = await db.q(`SELECT d.codigo, d.created_at, d.confirmada_em, d.status, d.valor_cent, d.nome, d.email, d.whatsapp, u.nome AS amigo, d.numeros_emitidos FROM @doacoes d LEFT JOIN @users u ON u.id = d.amigo_id ORDER BY d.created_at DESC`);
  const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ['codigo', 'criada_em', 'confirmada_em', 'status', 'valor_reais', 'nome', 'email', 'whatsapp', 'amigo', 'numeros'];
  const csv = [head.join(',')].concat(rows.map(r => [r.codigo, r.created_at, r.confirmada_em, r.status, (num(r.valor_cent) / 100).toFixed(2), r.nome, r.email, r.whatsapp, r.amigo, r.numeros_emitidos].map(cell).join(','))).join('\n');
  return { __raw: csv, __type: 'text/csv; charset=utf-8', __headers: { 'Content-Disposition': 'attachment; filename="doacoes-ibmc.csv"' } };
});

/* Publico personalizado da Meta: Amigos ativos e doadores confirmados, so quem registrou consentimento.
   Uma linha por pessoa (junta por e-mail ou telefone). Colunas no padrao de lista de clientes da Meta. */
route('GET', '/api/admin/export/publico-meta', adminOnly, async ({ db, user }) => {
  const amigos = await db.q(`SELECT nome, email, whatsapp, cidade, 0 AS valor_cent FROM @users WHERE role = 'amigo' AND status = 'ativo' AND consent_at IS NOT NULL`);
  const doadores = await db.q(`SELECT nome, email, whatsapp, NULL AS cidade, valor_cent FROM @doacoes WHERE status = 'confirmada' AND consent_at IS NOT NULL AND anonimizado = 0`);
  const pessoas = [], porChave = new Map();
  for (const r of amigos.concat(doadores)) {
    const email = String(r.email || '').trim().toLowerCase();
    let phone = digits(r.whatsapp);
    if (phone.length === 10 || phone.length === 11) phone = '55' + phone;
    if (phone.length < 12) phone = '';
    if (!email && !phone) continue;
    let p = porChave.get(email) || porChave.get(phone);
    if (!p) { p = { email: '', phone: '', nome: '', cidade: '', valor: 0 }; pessoas.push(p); }
    p.email = p.email || email; p.phone = p.phone || phone; p.nome = p.nome || String(r.nome || '').trim(); p.cidade = p.cidade || String(r.cidade || '').trim();
    p.valor += num(r.valor_cent);
    if (email) porChave.set(email, p);
    if (phone) porChave.set(phone, p);
  }
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = ['email,phone,fn,ln,ct,country,value'].concat(pessoas.map(p => {
    const n = p.nome.toLowerCase().split(/\s+/).filter(Boolean);
    return [p.email, p.phone, n[0] || '', n.length > 1 ? n[n.length - 1] : '', p.cidade.toLowerCase(), 'br', p.valor ? (p.valor / 100).toFixed(2) : ''].map(cell).join(',');
  })).join('\n');
  await audit(db, user, 'publico.meta.exportar', null, { pessoas: pessoas.length });
  return { __raw: csv, __type: 'text/csv; charset=utf-8', __headers: { 'Content-Disposition': 'attachment; filename="publico-meta-amigos.csv"' } };
});

require('./empresas').register({ route, HttpError, bad, str, emailOk, digits, limited, audit, campanhaVigente, adminOnly, amigoOnly });
require('./jornada').register({ route, HttpError, bad, str, audit, adminOnly });
require('./social').register({ route, HttpError, bad, str, audit, adminOnly });
const rotina = require('./rotina');
// agendador da Vercel: envia "Authorization: Bearer <CRON_SECRET>"; sem a variavel configurada a rota fica fechada
route('GET', '/api/cron/rotina', null, async ({ db, headers, query }) => {
  const sec = String(process.env.CRON_SECRET || '').trim(), got = String(headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (sec.length < 16 || !safeEq(got, sec)) throw new HttpError(401, 'Não autorizado.');
  return await rotina.executar(db, 'agendada', { cadeia: Math.min(99, Number(query && query.cadeia) || 0) });
});
route('POST', '/api/admin/rotina/executar', 'admin', async ({ db, user }) => { const r = await rotina.executar(db, 'manual'); await audit(db, user, 'rotina.manual', null, {}); return r; });
/* ---------- equipe administradora: so administradores; a senha provisoria aparece uma unica vez, na tela de quem convida ---------- */
route('GET', '/api/admin/equipe', 'admin', async ({ db }) => ({ equipe: await db.q(`SELECT id, nome, email, status, must_change, created_at FROM @users WHERE role = 'admin' ORDER BY created_at`) }));
route('POST', '/api/admin/equipe', 'admin', async ({ db, user, body, ip }) => {
  if (await limited(db, 'eqp:' + user.id, 10, 3600)) throw new HttpError(429, 'Muitas tentativas. Tente mais tarde.');
  const email = str(body.email, 160).toLowerCase(), nome = str(body.nome, 120);
  if (!emailOk(email)) throw bad('Informe um e-mail válido.');
  const ex = (await db.q(`SELECT * FROM @users WHERE email = $1`, [email]))[0];
  if (ex) {
    if (ex.role === 'admin') throw new HttpError(409, ex.status === 'suspenso' ? 'Este administrador está suspenso. Reative-o na lista.' : 'Este e-mail já é administrador.');
    // quem ja tem conta passa a administrador com a mesma senha; o painel de Amigo deixa de ser usado por essa conta
    await db.q(`UPDATE @users SET role = 'admin', status = 'ativo', approved_at = COALESCE(approved_at, $1) WHERE id = $2`, [nowIso(), ex.id]);
    await audit(db, user, 'equipe.promover', ex.id, { email, de: ex.role });
    return { ok: true, id: ex.id, existente: true };
  }
  if (nome.length < 3) throw bad('Informe o nome completo.');
  const ALF = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', rb = crypto.randomBytes(14); let provisoria = ''; for (let i = 0; i < 14; i++) provisoria += ALF[rb[i] % ALF.length];
  const id = uid(); await db.q(`INSERT INTO @users (id,email,nome,senha_hash,role,status,must_change,created_at,approved_at) VALUES ($1,$2,$3,$4,'admin','ativo',1,$5,$5)`, [id, email, nome, hashPw(provisoria), nowIso()]);
  await audit(db, user, 'equipe.criar', id, { email });
  return { ok: true, id, senha_provisoria: provisoria };
});
route('POST', '/api/admin/equipe/:id/status', 'admin', async ({ db, user, params, body }) => {
  const u = (await db.q(`SELECT * FROM @users WHERE id = $1 AND role = 'admin'`, [params.id]))[0]; if (!u) throw new HttpError(404, 'Administrador não encontrado.');
  const novo = body.suspenso ? 'suspenso' : 'ativo';
  if (novo === 'suspenso' && u.id === user.id) throw bad('Você não pode suspender o próprio acesso.');
  await db.q(`UPDATE @users SET status = $1 WHERE id = $2`, [novo, u.id]); await audit(db, user, 'equipe.' + (novo === 'suspenso' ? 'suspender' : 'reativar'), u.id, { email: u.email });
  return { ok: true };
});
route('GET', '/api/admin/redes/painel', 'admin', async ({ db }) => rotina.painel(db));
route('GET', '/api/admin/rotina', 'admin', async ({ db }) => ({ ultima: await rotina.ultima(db), pendencias: await rotina.pendencias(db), agendador: String(process.env.CRON_SECRET || '').trim().length >= 16 }));
require('./places').register({ route, HttpError, bad, str, audit, limited, adminOnly });
require('./varreduras').register({ route, HttpError, bad, str, audit, adminOnly });
require('./evidencias').register({ route, HttpError, bad, str, adminOnly });
require('./radar').register({ route, HttpError, bad, str, limited, adminOnly });

/* ---------- despacho ---------- */
const CORS_ORIGENS = ['https://institutobemmecare.com.br', 'https://www.institutobemmecare.com.br', 'https://institutobemmecare.org.br', 'https://www.institutobemmecare.org.br', 'https://instituto-bem-me-care.vercel.app', 'https://amigosbemmecare.com.br', 'https://amigos-bem-me-care.vercel.app'];
const CORS_ROTAS = ['/api/public/chat', '/api/public/contato', '/api/public/doacoes-recentes'];
function corsHeaders(req, path) {
  const o = req.headers && req.headers.origin;
  if (!o || !CORS_ROTAS.includes(path)) return {};
  const extra = String(process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!CORS_ORIGENS.concat(extra).includes(o)) return {};
  return { 'Access-Control-Allow-Origin': o, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With', 'Access-Control-Max-Age': '86400' };
}
async function handle(req) {
  const cors = corsHeaders(req, (req.path || '').replace(/\/+$/, ''));
  const out = (status, data, headers) => ({ status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers || {}, cors), body: typeof data === 'string' ? data : JSON.stringify(data) });
  try {
    const path = req.path.replace(/\/+$/, '') || '/';
    if (req.method === 'OPTIONS') return { status: 204, headers: Object.assign({ 'Cache-Control': 'no-store' }, cors), body: '' };
    let hit = null, params = {};
    for (const r of R) { if (r.method !== req.method) continue; const m = r.re.exec(path); if (m) { hit = r; params = m.groups || {}; break; } }
    if (!hit) return out(404, { erro: 'Rota não encontrada.' });
    if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'fetch' && !path.startsWith('/api/webhook/')) return out(403, { erro: 'Requisição não permitida.' });
    const db = await getDb(); await migrate(db);
    let user = null;
    if (hit.auth) {
      const s = verify(cookies(req.headers.cookie).ibmc_s);
      if (s) user = (await db.q(`SELECT * FROM @users WHERE id = $1`, [s.u]))[0] || null;
      if (!user || user.status === 'suspenso') return out(401, { erro: 'Faça login para continuar.' });
      if (hit.auth !== 'any' && user.role !== hit.auth) return out(403, { erro: 'Sem permissão.' });
      if (user.must_change && !path.startsWith('/api/auth/') && path !== '/api/me') return out(403, { erro: 'Troque a senha para continuar.', trocar_senha: true });
    }
    const r = await hit.fn({ db, user, params, query: req.query || {}, body: req.body && typeof req.body === 'object' ? req.body : {}, headers: req.headers, ip: req.ip || 'x' });
    if (r && r.__raw !== undefined) return { status: 200, headers: Object.assign({ 'Content-Type': r.__type, 'Cache-Control': 'no-store' }, r.__headers), body: r.__raw };
    const hdr = {}; if (r && r.__cookie) { hdr['Set-Cookie'] = r.__cookie; delete r.__cookie; }
    return out(200, r, hdr);
  } catch (e) {
    if (e instanceof HttpError) return out(e.status, Object.assign({ erro: e.message }, e.extra || {}));
    if (e && e.code === 'DB_NOT_CONFIGURED') return out(503, { erro: 'Banco de dados ainda não configurado.', codigo: 'db' });
    if (e && e.code === 'CFG') return out(503, { erro: 'Servidor sem configuração de segurança.', codigo: 'cfg' });
    console.error('erro', e && e.stack || e);
    return out(500, { erro: 'Erro interno. Tente novamente.' });
  }
}
module.exports = { handle, pixPayload, nivelDe, inicioSemana, podeEmitir };
