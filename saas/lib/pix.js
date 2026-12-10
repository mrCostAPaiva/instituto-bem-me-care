// Gerador de "Pix copia e cola" estatico (BR Code EMV). Sem dependencias.
function tlv(id, val) { const v = String(val); return id + String(v.length).padStart(2, '0') + v; }
function crc16(s) {
  let c = 0xFFFF;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) { c = (c & 0x8000) ? ((c << 1) ^ 0x1021) : (c << 1); c &= 0xFFFF; }
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function clean(s, max) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().slice(0, max).trim();
}
function pixPayload({ chave, nome, cidade, valor_cent, txid }) {
  const mai = tlv('00', 'br.gov.bcb.pix') + tlv('01', chave);
  let p = tlv('00', '01') + tlv('01', '12') + tlv('26', mai) + tlv('52', '0000') + tlv('53', '986');
  if (valor_cent > 0) p += tlv('54', (valor_cent / 100).toFixed(2));
  const tx = clean(txid || '', 25).replace(/ /g, '') || '***';
  p += tlv('58', 'BR') + tlv('59', clean(nome, 25) || 'NA') + tlv('60', clean(cidade, 15) || 'SAO PAULO') + tlv('62', tlv('05', tx));
  p += '6304';
  return p + crc16(p);
}
module.exports = { pixPayload, crc16, clean };
