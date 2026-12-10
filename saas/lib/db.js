// Camada de banco: Neon (Postgres) em producao; node:sqlite apenas nos testes locais.
// Todo SQL usa @nome para tabelas (vira ibmc_nome), assim nao colide com outros apps no mesmo banco.
let impl = null;
function fix(text) { return text.replace(/@(\w+)/g, 'ibmc_$1'); }
function norm(p) { return p.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v)); }

async function getDb() {
  if (impl) return impl;
  if (process.env.DB_DRIVER === 'sqlite') {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.env.SQLITE_PATH || ':memory:');
    impl = {
      kind: 'sqlite',
      async q(text, params = []) {
        const sql = fix(text).replace(/\$(\d+)/g, '?$1');
        const st = db.prepare(sql);
        if (/^\s*(insert|update|delete)/i.test(sql) && !/returning/i.test(sql)) { st.run(...norm(params)); return []; }
        return st.all(...norm(params));
      },
      async exec(text) { db.exec(fix(text)); }
    };
    return impl;
  }
  if (!process.env.DATABASE_URL) { const e = new Error('DATABASE_URL ausente'); e.code = 'DB_NOT_CONFIGURED'; throw e; }
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  impl = {
    kind: 'pg',
    async q(text, params = []) { return await sql.query(fix(text), norm(params)); },
    async exec(text) { await sql.query(fix(text), []); }
  };
  return impl;
}
function isUnique(e) { return /unique|duplicate/i.test(String((e && e.message) || e)); }
module.exports = { getDb, isUnique };
