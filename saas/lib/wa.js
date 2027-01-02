'use strict';
/* WhatsApp Business Platform (API oficial da Meta). Sem credenciais, nada e enviado. */
const crypto = require('crypto');
const env = k => String(process.env[k] || '').trim();
const configurado = () => !!(env('WHATSAPP_TOKEN').length > 20 && env('WHATSAPP_PHONE_ID'));
const PREFIXO = () => env('WHATSAPP_TEMPLATE_PREFIXO') || 'convite_empresa_amiga_v3';
const VARIANTES = ['recente', 'anterior', 'personalizada', 'sem'];
const templateNome = v => PREFIXO() + '_' + (VARIANTES.includes(v) ? v : 'sem');
const limpaParam = s => String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 300);

// telefone brasileiro em digitos com DDI 55, so celular (DDD + 9 + 8 digitos); null se for fixo ou nao parecer valido
function normTel(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length === 13 && d.startsWith('55') && d[4] === '9' ? d : null;
}
async function graph(corpo) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 15000);
  let r;
  try {
    r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(env('WHATSAPP_PHONE_ID'))}/messages`, {
      method: 'POST', signal: ac.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env('WHATSAPP_TOKEN') },
      body: JSON.stringify(Object.assign({ messaging_product: 'whatsapp' }, corpo))
    });
  } catch (e) { const er = new Error('Falha de rede com a WhatsApp Business Platform.'); er.status = 0; throw er; } finally { clearTimeout(t); }
  let j = {}; try { j = await r.json(); } catch (e) { /* sem corpo */ }
  if (!r.ok) { const er = new Error((j.error && j.error.message) || 'Erro da WhatsApp Business Platform.'); er.status = r.status; er.codigo = j.error && j.error.code; throw er; }
  return { id: j.messages && j.messages[0] && j.messages[0].id };
}
// primeira mensagem (fora da janela de 24h): so com modelo aprovado pela Meta
const enviarTemplate = (to, params, variante) => graph({ to, type: 'template', template: { name: templateNome(variante), language: { code: 'pt_BR' }, components: [{ type: 'body', parameters: params.map(p => ({ type: 'text', text: limpaParam(p) || '-' })) }] } });
// modelo aprovado com imagem no topo e texto fixo (sem variaveis)
const enviarTemplateImagem = (to, nome, imagem) => graph({ to, type: 'template', template: { name: nome, language: { code: 'pt_BR' }, components: [{ type: 'header', parameters: [{ type: 'image', image: { link: imagem } }] }] } });
// resposta dentro da janela de 24h aberta pela empresa
const enviarTexto = (to, texto) => graph({ to, type: 'text', text: { body: String(texto).slice(0, 1500), preview_url: false } });

function assinaturaOk(raw, header, secret) {
  if (!raw || !header || !secret) return false;
  const exp = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(String(header)), b = Buffer.from(exp);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// extrai mensagens recebidas e atualizacoes de status do payload da Meta
function parseEntrada(body) {
  const out = { mensagens: [], status: [] };
  for (const e of (body && body.entry) || []) for (const c of (e.changes || [])) {
    const v = c.value || {}; const nomes = {};
    (v.contacts || []).forEach(k => { nomes[k.wa_id] = k.profile && k.profile.name; });
    (v.messages || []).forEach(m => out.mensagens.push({ de: String(m.from || ''), id: String(m.id || ''), tipo: m.type, texto: m.type === 'text' ? String((m.text && m.text.body) || '') : (m.type === 'button' ? String((m.button && m.button.text) || '') : ''), nome: nomes[m.from] || null }));
    (v.statuses || []).forEach(s => out.status.push({ id: String(s.id || ''), status: s.status, erro: s.errors && s.errors[0] && (s.errors[0].title || s.errors[0].message) || null }));
  }
  return out;
}
module.exports = { configurado, templateNome, VARIANTES, normTel, enviarTemplate, enviarTemplateImagem, enviarTexto, assinaturaOk, parseEntrada };
