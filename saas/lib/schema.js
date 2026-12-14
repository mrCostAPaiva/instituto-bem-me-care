const SCHEMA_V = '7';
const DDL = [
`CREATE TABLE IF NOT EXISTS @config (chave TEXT PRIMARY KEY, valor TEXT)`,
`CREATE TABLE IF NOT EXISTS @users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, senha_hash TEXT NOT NULL,
  role TEXT NOT NULL, status TEXT NOT NULL, codigo TEXT UNIQUE, whatsapp TEXT, cidade TEXT, experiencia TEXT,
  must_change INTEGER NOT NULL DEFAULT 0, consent_at TEXT, created_at TEXT NOT NULL, approved_at TEXT)`,
`CREATE TABLE IF NOT EXISTS @leads (
  id TEXT PRIMARY KEY, amigo_id TEXT NOT NULL, nome TEXT NOT NULL, whatsapp TEXT, email TEXT, cidade TEXT,
  origem TEXT, base_legal TEXT NOT NULL, estagio TEXT NOT NULL, proxima_acao TEXT, proximo_contato TEXT,
  notas TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_leads_amigo ON @leads (amigo_id)`,
`CREATE TABLE IF NOT EXISTS @interacoes (
  id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, amigo_id TEXT NOT NULL, tipo TEXT NOT NULL, texto TEXT, created_at TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_inter_lead ON @interacoes (lead_id)`,
`CREATE TABLE IF NOT EXISTS @campanhas (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, status TEXT NOT NULL, numero_autorizacao TEXT, data_autorizacao TEXT,
  orgao TEXT, data_sorteio TEXT, extracao TEXT, valor_por_numero_cent INTEGER NOT NULL, total_numeros INTEGER NOT NULL,
  digitos INTEGER NOT NULL, regra TEXT, resultado TEXT, numero_vencedor INTEGER, created_at TEXT NOT NULL)`,
`CREATE TABLE IF NOT EXISTS @doacoes (
  id TEXT PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, campanha_id TEXT, amigo_id TEXT, nome TEXT, email TEXT, whatsapp TEXT,
  valor_cent INTEGER NOT NULL, forma TEXT NOT NULL, status TEXT NOT NULL, consent_at TEXT, anonimizado INTEGER NOT NULL DEFAULT 0,
  numeros_devidos INTEGER NOT NULL DEFAULT 0, numeros_emitidos INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
  confirmada_em TEXT, referencia TEXT, documento TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_doa_amigo ON @doacoes (amigo_id)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_doa_status ON @doacoes (status)`,
`CREATE TABLE IF NOT EXISTS @numeros (
  id TEXT PRIMARY KEY, campanha_id TEXT NOT NULL, numero INTEGER NOT NULL, doacao_id TEXT NOT NULL, created_at TEXT NOT NULL,
  UNIQUE (campanha_id, numero))`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_num_doa ON @numeros (doacao_id)`,
`CREATE TABLE IF NOT EXISTS @comissoes (
  id TEXT PRIMARY KEY, amigo_id TEXT NOT NULL, doacao_id TEXT NOT NULL UNIQUE, valor_cent INTEGER NOT NULL, pct_bp INTEGER NOT NULL,
  status TEXT NOT NULL, referencia TEXT, pago_em TEXT, created_at TEXT NOT NULL)`,
`CREATE TABLE IF NOT EXISTS @auditoria (id TEXT PRIMARY KEY, quando TEXT NOT NULL, user_id TEXT, acao TEXT NOT NULL, alvo TEXT, detalhe TEXT)`,
`CREATE TABLE IF NOT EXISTS @mensagens (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, contato TEXT NOT NULL, mensagem TEXT NOT NULL, origem TEXT,
  status TEXT NOT NULL, consent_at TEXT, created_at TEXT NOT NULL, respondida_em TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_msg_status ON @mensagens (status)`,
`CREATE TABLE IF NOT EXISTS @bens (
  id TEXT PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, amigo_id TEXT, nome TEXT, email TEXT, telefone TEXT, local_retirada TEXT,
  categoria TEXT NOT NULL, descricao TEXT NOT NULL, quantidade INTEGER NOT NULL DEFAULT 1, estado TEXT, valor_estimado_cent INTEGER,
  entrega TEXT, observacoes TEXT, status TEXT NOT NULL, motivo TEXT, origem TEXT, consent_at TEXT, anonimizado INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, recebido_em TEXT, preco_outlet_cent INTEGER, vendido_em TEXT, valor_venda_cent INTEGER,
  comissao_bp INTEGER, comissao_cent INTEGER, comissao_status TEXT, comissao_ref TEXT, comissao_pago_em TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_bem_amigo ON @bens (amigo_id)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_bem_status ON @bens (status)`,
`CREATE TABLE IF NOT EXISTS @pagamentos (
  id TEXT PRIMARY KEY, doacao_id TEXT NOT NULL, provider TEXT NOT NULL, ext_id TEXT NOT NULL UNIQUE, status TEXT, qr_code TEXT, qr_base64 TEXT,
  ticket_url TEXT, created_at TEXT NOT NULL, updated_at TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_pg_doa ON @pagamentos (doacao_id)`,
`CREATE TABLE IF NOT EXISTS @rate (id TEXT PRIMARY KEY, chave TEXT NOT NULL, ts TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_rate ON @rate (chave, ts)`
];
let ready = null;
async function migrate(db) {
  if (ready) return ready;
  ready = (async () => {
    let ok = false;
    try { const r = await db.q(`SELECT valor FROM @config WHERE chave = $1`, ['schema_v']); ok = r[0] && r[0].valor === SCHEMA_V; } catch (e) { ok = false; }
    if (ok) return;
    for (const s of DDL) await db.exec(s);
    // bancos criados em versoes anteriores: acrescenta a coluna do CPF/CNPJ do doador
    try { await db.exec(`ALTER TABLE @doacoes ADD COLUMN documento TEXT`); } catch (e) { /* ja existe */ }
    await db.q(`DELETE FROM @config WHERE chave = $1`, ['schema_v']);
    await db.q(`INSERT INTO @config (chave, valor) VALUES ($1, $2)`, ['schema_v', SCHEMA_V]);
  })().catch(e => { ready = null; throw e; });
  return ready;
}
module.exports = { migrate };
