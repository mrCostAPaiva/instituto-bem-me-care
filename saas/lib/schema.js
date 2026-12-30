const SCHEMA_V = '25';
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
`CREATE TABLE IF NOT EXISTS @varreduras (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, status TEXT NOT NULL, segmentos TEXT NOT NULL, cidade TEXT, estado TEXT, zona TEXT, bairros TEXT,
  amplo INTEGER NOT NULL DEFAULT 0, contato INTEGER NOT NULL DEFAULT 0, teto_chamadas INTEGER NOT NULL, preco_mil_cent INTEGER,
  chamadas INTEGER NOT NULL DEFAULT 0, plano TEXT NOT NULL, consultas_total INTEGER NOT NULL, consultas_feitas INTEGER NOT NULL DEFAULT 0,
  encontradas INTEGER NOT NULL DEFAULT 0, erro TEXT, lock_ate TEXT, criado_por TEXT, created_at TEXT NOT NULL, iniciada_em TEXT, atualizada_em TEXT, concluida_em TEXT)`,
`CREATE TABLE IF NOT EXISTS @varredura_achados (
  id TEXT PRIMARY KEY, varredura_id TEXT NOT NULL, place_id TEXT NOT NULL, nome TEXT, endereco TEXT, tipo TEXT, site TEXT, telefone TEXT, created_at TEXT NOT NULL)`,
`CREATE UNIQUE INDEX IF NOT EXISTS idx_ibmc_vach_u ON @varredura_achados (varredura_id, place_id)`,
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
`CREATE TABLE IF NOT EXISTS @social_msgs (
  id TEXT PRIMARY KEY, plataforma TEXT NOT NULL, tipo TEXT NOT NULL, origem TEXT NOT NULL, ext_id TEXT NOT NULL UNIQUE, post_ext TEXT, parent_ext TEXT,
  autor_id TEXT, autor_nome TEXT, texto TEXT NOT NULL, recebido_em TEXT NOT NULL, status TEXT NOT NULL, motivo TEXT, categoria TEXT, prioridade TEXT, sentimento TEXT,
  sugestao TEXT, resposta TEXT, modo TEXT, precisa_humano INTEGER NOT NULL DEFAULT 0, aprovada_por TEXT, enviada_por TEXT, respondida_em TEXT, resposta_ext TEXT, erro TEXT,
  created_at TEXT NOT NULL, updated_at TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_social_status ON @social_msgs (status, created_at)`,
`CREATE TABLE IF NOT EXISTS @assinaturas (
  id TEXT PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, mp_id TEXT UNIQUE, meses INTEGER NOT NULL, valor_cent INTEGER NOT NULL, status TEXT NOT NULL,
  nome TEXT, email TEXT, whatsapp TEXT, documento TEXT, amigo_id TEXT, empresa_id TEXT, campanha_id TEXT, init_url TEXT, consent_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT, cancelada_em TEXT)`,
`CREATE TABLE IF NOT EXISTS @empresas (
  id TEXT PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, site TEXT, cidade TEXT, categoria TEXT,
  contato_nome TEXT, contato_cargo TEXT, email TEXT, telefone TEXT, origem TEXT NOT NULL, amigo_id TEXT, place_id TEXT, nota TEXT,
  status TEXT NOT NULL, afinidade INTEGER, afinidade_detalhe TEXT, resumo TEXT, resumo_fonte TEXT, resumo_em TEXT, resumo_modo TEXT,
  cons_email_at TEXT, cons_email_texto TEXT, cons_whatsapp_at TEXT, cons_whatsapp_texto TEXT, cons_whatsapp_numero TEXT,
  precisa_humano INTEGER NOT NULL DEFAULT 0, anonimizada INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_emp_status ON @empresas (status)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_emp_amigo ON @empresas (amigo_id)`,
`CREATE TABLE IF NOT EXISTS @empresa_msgs (
  id TEXT PRIMARY KEY, empresa_id TEXT NOT NULL, canal TEXT NOT NULL, direcao TEXT NOT NULL, texto TEXT NOT NULL, assunto TEXT,
  status TEXT NOT NULL, autor TEXT, aprovado_por TEXT, wa_id TEXT, erro TEXT, created_at TEXT NOT NULL, enviada_em TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_emsg_emp ON @empresa_msgs (empresa_id, created_at)`,
`CREATE TABLE IF NOT EXISTS @msg_feedback (id TEXT PRIMARY KEY, msg_id TEXT, empresa_id TEXT, canal TEXT, variante TEXT, acao TEXT NOT NULL, motivo TEXT, frase TEXT, antes TEXT, depois TEXT, opiniao_nota TEXT, user_id TEXT, created_at TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_fb_acao ON @msg_feedback (acao, created_at)`,
`CREATE TABLE IF NOT EXISTS @retomadas (id TEXT PRIMARY KEY, empresa_id TEXT NOT NULL, msg_id TEXT, devida_em TEXT NOT NULL, status TEXT NOT NULL, nota TEXT, created_at TEXT NOT NULL, resolvida_em TEXT)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_ret ON @retomadas (status, devida_em)`,
`CREATE TABLE IF NOT EXISTS @rascunho_log (id TEXT PRIMARY KEY, quando TEXT NOT NULL, origem TEXT NOT NULL, empresa_id TEXT, empresa TEXT, grupo INTEGER, resultado TEXT NOT NULL, motivo TEXT, juiz_ok INTEGER, ms INTEGER)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_rlog ON @rascunho_log (quando)`,
`CREATE TABLE IF NOT EXISTS @dup_ignoradas (par TEXT PRIMARY KEY, por TEXT, em TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_emsg_wa ON @empresa_msgs (wa_id)`,
`CREATE TABLE IF NOT EXISTS @supressao (
  id TEXT PRIMARY KEY, canal TEXT NOT NULL, chave TEXT NOT NULL, motivo TEXT, created_at TEXT NOT NULL, UNIQUE (canal, chave))`,
`CREATE TABLE IF NOT EXISTS @empresa_interacoes (
  id TEXT PRIMARY KEY, empresa_id TEXT NOT NULL, rede TEXT NOT NULL, tipo TEXT NOT NULL, alvo_url TEXT, texto TEXT, status TEXT NOT NULL DEFAULT 'pendente',
  feita_por TEXT, feita_em TEXT, created_at TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_empint ON @empresa_interacoes (empresa_id, status)`,
`CREATE TABLE IF NOT EXISTS @rate (id TEXT PRIMARY KEY, chave TEXT NOT NULL, ts TEXT NOT NULL)`,
`CREATE INDEX IF NOT EXISTS idx_ibmc_rate ON @rate (chave, ts)`
];
// indices que dependem de colunas acrescentadas por ALTER: criados depois delas
const IDX = [
  `CREATE INDEX IF NOT EXISTS idx_ibmc_emp_place ON @empresas (place_id)`,
  `CREATE INDEX IF NOT EXISTS idx_ibmc_emp_cnpj ON @empresas (cnpj)`,
  `CREATE INDEX IF NOT EXISTS idx_ibmc_emp_email ON @empresas (email)`,
  `CREATE INDEX IF NOT EXISTS idx_ibmc_emsg_fila ON @empresa_msgs (direcao, status, canal)`,
  `CREATE INDEX IF NOT EXISTS idx_ibmc_social_orig ON @social_msgs (origem, status)`,
  `CREATE INDEX IF NOT EXISTS idx_ibmc_empint_st ON @empresa_interacoes (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_ibmc_doa_emp ON @doacoes (empresa_id)`
];
let ready = null;
/* colunas acrescentadas depois da criacao das tabelas; ignora quando ja existem */
const ALTERS = [`ALTER TABLE @empresas ADD COLUMN campanha TEXT`, `ALTER TABLE @empresas ADD COLUMN site_host TEXT`, `ALTER TABLE @empresas ADD COLUMN cnpj TEXT`,
      `ALTER TABLE @empresas ADD COLUMN permissao_via TEXT`, `ALTER TABLE @empresas ADD COLUMN instagram TEXT`, `ALTER TABLE @empresas ADD COLUMN facebook TEXT`, `ALTER TABLE @empresas ADD COLUMN permissao_em TEXT`, `ALTER TABLE @doacoes ADD COLUMN empresa_id TEXT`, `ALTER TABLE @doacoes ADD COLUMN assinatura_id TEXT`,
      `ALTER TABLE @empresa_interacoes ADD COLUMN publicacao TEXT`, `ALTER TABLE @empresa_interacoes ADD COLUMN post_url TEXT`, `ALTER TABLE @empresa_msgs ADD COLUMN variante TEXT`, `ALTER TABLE @empresa_msgs ADD COLUMN params TEXT`, `ALTER TABLE @empresa_msgs ADD COLUMN opiniao TEXT`, `ALTER TABLE @empresa_msgs ADD COLUMN classe TEXT`, `ALTER TABLE @empresas ADD COLUMN wa_invalido INTEGER DEFAULT 0`, `ALTER TABLE @empresa_msgs ADD COLUMN classe_info TEXT`, `ALTER TABLE @social_msgs ADD COLUMN via TEXT`, `ALTER TABLE @empresa_msgs ADD COLUMN juiz_ignorado TEXT`, `ALTER TABLE @empresas ADD COLUMN uf TEXT`, `ALTER TABLE @empresas ADD COLUMN prior_reg INTEGER`, `ALTER TABLE @empresas ADD COLUMN grande_rede INTEGER`, `ALTER TABLE @empresas ADD COLUMN prop_alta INTEGER`, `ALTER TABLE @varredura_achados ADD COLUMN avaliacao REAL`, `ALTER TABLE @varredura_achados ADD COLUMN avaliacoes INTEGER`, `ALTER TABLE @varredura_achados ADD COLUMN detalhes_em TEXT`, `ALTER TABLE @empresa_msgs ADD COLUMN ancora TEXT`];

async function migrate(db) {
  if (ready) return ready;
  ready = (async () => {
    let ok = false; // versao gravada igual ou mais nova: nao refaz (evita vai e volta entre producao e previa no mesmo banco)
    try { const r = await db.q(`SELECT valor FROM @config WHERE chave = $1`, ['schema_v']); ok = !!r[0] && Number(r[0].valor) >= Number(SCHEMA_V); } catch (e) { ok = false; }
    if (ok) return;
    for (const s of DDL) await db.exec(s);
    // bancos criados em versoes anteriores: acrescenta a coluna do CPF/CNPJ do doador
    try { await db.exec(`ALTER TABLE @doacoes ADD COLUMN documento TEXT`); } catch (e) { /* ja existe */ }
    // colunas acrescentadas depois da v8 (agente de empresas); ignora quando ja existem
    for (const alt of ALTERS) { try { await db.exec(alt); } catch (e) { /* ja existe */ } }
    for (const ix of IDX) { try { await db.exec(ix); } catch (e) { /* indice e so otimizacao */ } }
    // rascunhos de WhatsApp no modelo antigo (com oferta de apoio) nao devem sair: sao cancelados e refeitos no modelo novo
    try { await db.exec(`UPDATE @empresa_msgs SET status = 'cancelada', autor = 'agente_antigo' WHERE canal = 'whatsapp' AND direcao = 'saida' AND autor = 'agente' AND status IN ('rascunho','aprovada') AND variante IS NULL`); } catch (e) { /* tabela nova */ }
    /* upsert: duas instancias que migram ao mesmo tempo nao colidem na chave primaria (antes: DELETE + INSERT, e a segunda quebrava com duplicate key) */
    await db.q(`INSERT INTO @config (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, ['schema_v', SCHEMA_V]);
  })().catch(e => { ready = null; throw e; });
  return ready;
}
/* impressao digital do que o banco precisa ter. QUALQUER mudanca em DDL, IDX ou ALTERS exige subir SCHEMA_V: a migracao so roda quando a versao gravada e menor.
   (Esquecer isso deixa producao sem a tabela ou coluna nova e quebra as telas com erro 500.) O teste compara esta impressao com a versao. */
const fingerprint = () => require('crypto').createHash('sha1').update(JSON.stringify([DDL, IDX, ALTERS])).digest('hex').slice(0, 12);
module.exports = { migrate, SCHEMA_V, fingerprint };
