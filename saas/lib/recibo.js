'use strict';
/* Recibo de doacao: valor por extenso (pt-BR) e montagem dos dados. */
const U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

function ate999(n) {
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100), r = n % 100, p = [];
  if (c) p.push(C[c]);
  if (r) p.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
  return p.join(' e ');
}
function inteiro(n) {
  if (n === 0) return 'zero';
  const mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), r = n % 1000, p = [];
  if (mi) p.push(ate999(mi) + (mi === 1 ? ' milhão' : ' milhões'));
  if (mil) p.push(mil === 1 ? 'mil' : ate999(mil) + ' mil');
  if (r) p.push(ate999(r));
  // "e" antes do ultimo bloco quando ele e < 100 ou centena exata
  if (p.length > 1) { const ult = r || mil; const liga = r ? (r < 100 || r % 100 === 0) : (mil < 100 || mil % 100 === 0); const last = p.pop(); return p.join(', ') + (liga ? ' e ' : ', ') + last; }
  return p[0];
}
function extenso(cent) {
  cent = Math.round(Number(cent) || 0);
  const rs = Math.floor(cent / 100), ct = cent % 100, out = [];
  if (rs) out.push(inteiro(rs) + (rs === 1 ? ' real' : (rs % 1e6 === 0 ? ' de reais' : ' reais')));
  if (ct) out.push(inteiro(ct) + (ct === 1 ? ' centavo' : ' centavos'));
  return out.length ? out.join(' e ') : 'zero real';
}
module.exports = { extenso };
