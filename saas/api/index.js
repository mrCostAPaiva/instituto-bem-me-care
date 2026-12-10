'use strict';
const { handle } = require('../lib/app');
module.exports = async (req, res) => {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const url = new URL(req.url, 'http://x');
  const query = Object.fromEntries(url.searchParams.entries());
  // rewrite /api/:p* -> /api/index?__p=:p* preserva o caminho original
  const p = query.__p; delete query.__p;
  const pathname = typeof p === 'string' ? '/api/' + p.replace(/^\/+/, '') : url.pathname;
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || 'x').trim();
  const r = await handle({ method: req.method, path: pathname, query, headers: req.headers, body, ip });
  res.statusCode = r.status;
  Object.entries(r.headers).forEach(([k, v]) => res.setHeader(k, v));
  res.end(r.body);
};
