'use strict';
/* Integracao Mercado Pago (Pix). Token em MERCADOPAGO_ACCESS_TOKEN (variavel da Vercel).
   Webhook assinado: MP_WEBHOOK_SECRET (chave secreta do painel de Webhooks do Mercado Pago). */
const crypto = require('crypto');
const API = 'https://api.mercadopago.com';
const tokenMP = () => String(process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim().replace(/^Bearer\s+/i, '');
const configurado = () => tokenMP().length > 10;
const baseUrl = () => (process.env.PUBLIC_BASE_URL || 'https://amigosbemmecare.com.br').replace(/\/+$/, '');

async function chamar(method, path, body, extraHeaders) {
  const token = tokenMP();
  if (token.length <= 10) { const e = new Error('Mercado Pago não configurado'); e.code = 'MP_OFF'; throw e; }
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(API + path, { method, signal: ctl.signal, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(extraHeaders || {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error('Mercado Pago respondeu ' + r.status); e.code = 'MP_HTTP'; e.status = r.status; e.detalhe = j && (j.message || j.error) || ''; throw e; }
    return j;
  } catch (err) { if (err.code) throw err; const e = new Error('Falha ao falar com o Mercado Pago'); e.code = 'MP_NET'; throw e; }
  finally { clearTimeout(tm); }
}

/* Cria um Pix no valor da doacao. external_reference = codigo da doacao. */
async function criarPix({ codigo, valor_cent, email, nome, documento }) {
  const p = await chamar('POST', '/v1/payments', {
    transaction_amount: Math.round(valor_cent) / 100, description: 'Doação ' + codigo + ' · Instituto Bem Me Care', payment_method_id: 'pix',
    payer: Object.assign({ email, first_name: String(nome || '').split(/\s+/)[0] || 'Doador' }, documento ? { identification: { type: documento.tipo, number: documento.numero } } : {}), external_reference: codigo,
    notification_url: baseUrl() + '/api/webhook/mercadopago'
  }, { 'X-Idempotency-Key': 'ibmc-' + codigo });
  const td = (p.point_of_interaction && p.point_of_interaction.transaction_data) || {};
  if (!p.id || !td.qr_code) { const e = new Error('Resposta do Mercado Pago sem QR Code'); e.code = 'MP_BAD'; throw e; }
  return { id: String(p.id), status: p.status || 'pending', qr_code: td.qr_code, qr_base64: td.qr_code_base64 || null, ticket_url: td.ticket_url || null };
}
/* Checkout Pro (cartao de credito): o doador paga na pagina segura do Mercado Pago; nenhum dado de cartao passa por aqui. */
async function criarPreferencia({ codigo, valor_cent, email, nome, parcelas, documento }) {
  const base = baseUrl(), back = base + '/?pago=' + encodeURIComponent(codigo);
  const p = await chamar('POST', '/checkout/preferences', {
    items: [{ id: codigo, title: 'Doação ' + codigo + ' · Instituto Bem Me Care', quantity: 1, currency_id: 'BRL', unit_price: Math.round(valor_cent) / 100 }],
    payer: Object.assign({ email, name: String(nome || '').split(/\s+/)[0] || 'Doador' }, documento ? { identification: { type: documento.tipo, number: documento.numero } } : {}), external_reference: codigo,
    back_urls: { success: back, pending: back, failure: back }, auto_return: 'approved',
    notification_url: base + '/api/webhook/mercadopago', statement_descriptor: 'INSTBEMMECARE',
    payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }, { id: 'bank_transfer' }], installments: Math.max(1, Math.min(12, parcelas || 12)) }
  });
  if (!p.id || !p.init_point) { const e = new Error('Resposta do Mercado Pago sem link de pagamento'); e.code = 'MP_BAD'; throw e; }
  return { id: String(p.id), url: p.init_point };
}
/* Pagamentos de uma doacao (reconciliacao quando o webhook ainda nao chegou). */
async function buscarPorReferencia(codigo) {
  const j = await chamar('GET', '/v1/payments/search?sort=date_created&criteria=desc&limit=10&external_reference=' + encodeURIComponent(codigo));
  return Array.isArray(j.results) ? j.results : [];
}
const buscar = id => chamar('GET', '/v1/payments/' + encodeURIComponent(String(id)));

/* Valida o cabecalho x-signature (ts=...,v1=...) conforme a documentacao do Mercado Pago. */
function assinaturaOk(headers, dataId, secret) {
  const sig = String(headers['x-signature'] || ''), rid = String(headers['x-request-id'] || '');
  const ts = (sig.match(/(?:^|,)\s*ts=([^,]+)/) || [])[1], v1 = (sig.match(/(?:^|,)\s*v1=([^,]+)/) || [])[1];
  if (!ts || !v1 || !secret) return false;
  const id = /^[a-z0-9]+$/i.test(String(dataId)) ? String(dataId).toLowerCase() : String(dataId);
  const esperado = crypto.createHmac('sha256', secret).update(`id:${id};request-id:${rid};ts:${ts};`).digest('hex');
  const a = Buffer.from(esperado), b = Buffer.from(v1.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/* Assinatura (preapproval) sem plano: o apoiador autoriza a cobranca recorrente na pagina segura do Mercado Pago; nenhum dado de cartao passa por aqui. */
async function criarAssinatura({ codigo, valor_cent, meses, email }) {
  const p = await chamar('POST', '/preapproval', {
    reason: 'Apoio recorrente · Instituto Bem Me Care', external_reference: codigo, payer_email: email, status: 'pending',
    auto_recurring: { frequency: meses, frequency_type: 'months', transaction_amount: Math.round(valor_cent) / 100, currency_id: 'BRL' },
    back_url: baseUrl() + '/?assinatura=' + encodeURIComponent(codigo), notification_url: baseUrl() + '/api/webhook/mercadopago'
  });
  if (!p.id || !p.init_point) { const e = new Error('Resposta do Mercado Pago sem link da assinatura'); e.code = 'MP_BAD'; throw e; }
  return { id: String(p.id), url: p.init_point, status: p.status || 'pending' };
}
const buscarAssinatura = id => chamar('GET', '/preapproval/' + encodeURIComponent(String(id)));
const buscarCobranca = id => chamar('GET', '/authorized_payments/' + encodeURIComponent(String(id)));
const cancelarAssinatura = id => chamar('PUT', '/preapproval/' + encodeURIComponent(String(id)), { status: 'cancelled' });
module.exports = { criarAssinatura, buscarAssinatura, buscarCobranca, cancelarAssinatura, configurado, criarPix, criarPreferencia, buscarPorReferencia, buscar, assinaturaOk, baseUrl };
