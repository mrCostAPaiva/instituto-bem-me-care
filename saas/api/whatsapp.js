'use strict';
/* Webhook da WhatsApp Business Platform. Usa o formato Web Fetch para receber o corpo CRU,
   necessario para conferir a assinatura X-Hub-Signature-256 da Meta. */
const { webhook, verificarDesafio } = require('../lib/empresas');
const json = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
module.exports = {
  async fetch(request) {
    try {
      if (request.method === 'GET') {
        const u = new URL(request.url), q = Object.fromEntries(u.searchParams.entries());
        const ch = verificarDesafio(q);
        return ch === null ? json(403, { erro: 'Verificação recusada.' }) : new Response(ch, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
      if (request.method !== 'POST') return json(405, { erro: 'Método não permitido.' });
      const raw = Buffer.from(await request.arrayBuffer());
      const r = await webhook(raw, request.headers.get('x-hub-signature-256'));
      return json(r.status, r.corpo);
    } catch (e) { console.error('wa.fetch', e && e.stack || e); return json(500, { erro: 'Erro interno.' }); }
  }
};
