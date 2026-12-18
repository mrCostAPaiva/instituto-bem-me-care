'use strict';
/* Webhook das redes oficiais do Instituto (Instagram e Facebook, API da Meta). Corpo CRU para conferir X-Hub-Signature-256. */
const { webhook, desautorizar, registrarExclusao, verificarDesafio, preparar } = require('../lib/social');
const ig = require('../lib/ig');
const mp = require('../lib/mp');
const json = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
module.exports = {
  async fetch(request) {
    try {
      if (request.method === 'GET') {
        const u = new URL(request.url), q = Object.fromEntries(u.searchParams.entries());
        if (q.cb === '1') { // retorno do login do Instagram (/api/social/callback): o state assinado prova que o admin iniciou a conexao
          const db = await preparar();
          await ig.concluir(db, { code: q.code, state: q.state, error: q.error || q.error_reason });
          return new Response(null, { status: 302, headers: { location: mp.baseUrl() + '/#/admin/redes', 'cache-control': 'no-store' } });
        }
        await preparar().catch(() => {});
        const ch = verificarDesafio(q);
        return ch === null ? json(403, { erro: 'Verificação recusada.' }) : new Response(ch, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
      if (request.method !== 'POST') return json(405, { erro: 'Método não permitido.' });
      const raw = Buffer.from(await request.arrayBuffer());
      if (new URL(request.url).searchParams.get('exclusao') === '1') { const d = await registrarExclusao(raw); return json(d.status, d.corpo); } // Data deletion request URL da Meta
      if (new URL(request.url).searchParams.get('deauth') === '1') { const d = await desautorizar(raw); return json(d.status, d.corpo); } // Deauthorization callback URL da Meta
      const r = await webhook(raw, request.headers.get('x-hub-signature-256'));
      return json(r.status, r.corpo);
    } catch (e) { console.error('social.fetch', e && e.stack || e); return json(500, { erro: 'Erro interno.' }); }
  }
};
