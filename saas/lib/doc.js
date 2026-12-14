'use strict';
/* CPF/CNPJ: so digitos, validacao dos digitos verificadores e formatacao para exibicao. */
const dig = s => String(s || '').replace(/\D/g, '');
function cpfOk(c) {
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const d = (s * 10) % 11 % 10; if (d !== Number(c[n])) return false; }
  return true;
}
function cnpjOk(c) {
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  for (const n of [12, 13]) { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(c[i]) * p--; if (p < 2) p = 9; } const d = s % 11 < 2 ? 0 : 11 - (s % 11); if (d !== Number(c[n])) return false; }
  return true;
}
/* devolve { tipo:'CPF'|'CNPJ', numero } ou null se invalido */
function parse(v) {
  const c = dig(v);
  if (c.length === 11 && cpfOk(c)) return { tipo: 'CPF', numero: c };
  if (c.length === 14 && cnpjOk(c)) return { tipo: 'CNPJ', numero: c };
  return null;
}
function formatar(v) {
  const c = dig(v);
  if (c.length === 11) return c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (c.length === 14) return c.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return '';
}
module.exports = { parse, formatar };
