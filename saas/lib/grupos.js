/* Deteccao heuristica de rede grande (filial de marca nacional, banco, estatal) pelo NOME repetido na base.
   So PRIORIDADE de ordem (igual regiao.js): nada aqui exclui, bloqueia ou esconde empresa.
   Por que importa: numa filial, quem atende o WhatsApp nao decide doacao. Mandar o mesmo modelo para
   cada posto da mesma marca queima limite diario e reputacao do numero por zero conversao esperada.
   O alvo certo para rede grande e a matriz, pela Frente 2 (incentivo fiscal), nao o WhatsApp em massa.
   Heuristica, NAO VERIFICADA empresa a empresa: serve para ORDENAR e para gerar a lista de revisao humana
   (ver relatorioRedes), nunca para decidir sozinha. */
const STOP = new Set(['ltda', 'me', 'epp', 'eireli', 'sa', 'cia', 'srl', 'mei', 'brasil', 'industria', 'comercio',
  'servicos', 'ind', 'com', 'grupo', 'do', 'da', 'de', 'dos', 'das', 'e']);
const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* corta sufixo de unidade/filial/agencia ("- Matriz", "- Ag. 0048 - Belem", "| Coworking", "(SP)") e
   junta as 2-3 primeiras palavras significativas: e a aposta de que isso e o nome da marca */
function chave(nome) {
  let n = semAc(nome).replace(/\(.*?\)/g, ' ');
  n = n.split(/[-|–]/)[0];
  n = n.replace(/\b(unidade|matriz|filial|loja|fabrica|fábrica|agencia|agência|ag\.?|escritorio|escritório|central|regional|sede|km\s*\d+|s\s*\/?\s*n)\b.*$/, '');
  n = n.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const partes = n.split(' ').filter(w => w.length >= 3 && !STOP.has(w));
  const k = partes.slice(0, 3).join(' ');
  return k.length >= 6 ? k : null; // chave curta demais nao e confiavel (muito ambigua)
}
const LIMIAR = 4; // a partir de 4 unidades com a mesma chave, marca como rede grande

/* [{id, nome}] -> Map(id -> 0|1). So agrupa; quem decide o que fazer com a marca grande e a equipe/jornada, nao o codigo. */
function classificar(linhas) {
  const porChave = new Map();
  const ks = (linhas || []).map(l => { const k = chave(l.nome); if (k) { if (!porChave.has(k)) porChave.set(k, []); porChave.get(k).push(l.id); } return k; });
  const out = new Map();
  (linhas || []).forEach((l, i) => { const k = ks[i]; out.set(l.id, k && porChave.get(k).length >= LIMIAR ? 1 : 0); });
  return out;
}

/* para o relatorio de revisao humana: marca, quantas empresas, cidades de amostra */
function agrupar(linhas) {
  const porChave = new Map();
  (linhas || []).forEach(l => { const k = chave(l.nome); if (!k) return; if (!porChave.has(k)) porChave.set(k, []); porChave.get(k).push(l); });
  return [...porChave.entries()].filter(([, v]) => v.length >= LIMIAR)
    .map(([k, v]) => ({ marca: k, empresas: v.length, exemplo: v[0].nome, cidades: [...new Set(v.map(x => x.cidade).filter(Boolean))].slice(0, 8) }))
    .sort((a, b) => b.empresas - a.empresas);
}
module.exports = { chave, classificar, agrupar, LIMIAR };
