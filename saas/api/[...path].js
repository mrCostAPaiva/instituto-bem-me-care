'use strict';
const { handle } = require('../lib/app');
module.exports = async (req, res) => {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const url = new URL(req.url, 'http://x');
  const query = Object.fromEntries(url.searchParams.entries());
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || 'x').trim();
  const r = await handle({ method: req.method, path: url.pathname, query, headers: req.headers, body, ip });
  res.statusCode = r.status;
  Object.entries(r.headers).forEach(([k, v]) => res.setHeader(k, v));
  res.end(r.body);
};
