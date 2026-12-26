/* Prioridade regional: Grande Sao Paulo (RMSP, 39 municipios) e litoral de SP.
   E so PRIORIDADE de ordem na fila: nada aqui exclui, bloqueia ou esconde empresa. A atuacao e o Brasil inteiro. */
const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* Regiao Metropolitana de Sao Paulo: 39 municipios */
const RMSP = ['Arujá', 'Barueri', 'Biritiba-Mirim', 'Caieiras', 'Cajamar', 'Carapicuíba', 'Cotia', 'Diadema', 'Embu das Artes', 'Embu-Guaçu',
  'Ferraz de Vasconcelos', 'Francisco Morato', 'Franco da Rocha', 'Guararema', 'Guarulhos', 'Itapecerica da Serra', 'Itapevi', 'Itaquaquecetuba',
  'Jandira', 'Juquitiba', 'Mairiporã', 'Mauá', 'Mogi das Cruzes', 'Osasco', 'Pirapora do Bom Jesus', 'Poá', 'Ribeirão Pires', 'Rio Grande da Serra',
  'Salesópolis', 'Santa Isabel', 'Santana de Parnaíba', 'Santo André', 'São Bernardo do Campo', 'São Caetano do Sul', 'São Lourenço da Serra',
  'São Paulo', 'Suzano', 'Taboão da Serra', 'Vargem Grande Paulista'];
/* Litoral de SP: Litoral Norte, Baixada Santista e Litoral Sul (Ubatuba a Cananeia: Litoral Norte, Baixada Santista e Litoral Sul) + Itariri, onde fica a comunidade atendida (DNA) */
const LITORAL = ['Ubatuba', 'Caraguatatuba', 'Ilhabela', 'São Sebastião', 'Bertioga', 'Guarujá', 'Santos', 'Cubatão', 'São Vicente', 'Praia Grande',
  'Mongaguá', 'Itanhaém', 'Peruíbe', 'Iguape', 'Ilha Comprida', 'Cananéia', 'Itariri'];
const PRIORITARIAS = new Set(RMSP.concat(LITORAL).map(semAc));

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const ufValida = u => { const x = String(u || '').trim().toUpperCase(); return UFS.includes(x) ? x : ''; };

/* endereco do Google: "Rua X, 100 - Mooca, Sao Paulo - SP, 03100-000, Brasil". Devolve { cidade, uf } ou null */
function doEndereco(end) {
  const m = String(end || '').match(/,\s*([^,\-]+?)\s*-\s*([A-Z]{2})\s*(?:,|$)/);
  if (!m || !ufValida(m[2])) return null;
  return { cidade: m[1].trim(), uf: m[2] };
}
/* "Santos - SP", "Santos/SP", "Santos, SP": separa a sigla quando vier junto da cidade */
function cidadeComUf(txt) {
  const m = String(txt || '').trim().match(/^(.+?)\s*(?:[-\/,]\s*)([A-Za-z]{2})$/);
  return m && ufValida(m[2]) ? { cidade: m[1].trim(), uf: m[2].toUpperCase() } : null;
}
/* { cidade, uf, endereco } -> { uf, prioritaria 0|1 }. Com UF diferente de SP nunca e prioritaria. Sem UF, vale o nome do municipio (so ordena, nao exclui). */
function classificar(d) {
  d = d || {};
  const e = doEndereco(d.endereco), c = cidadeComUf(d.cidade);
  const cidade = (e && e.cidade) || (c && c.cidade) || String(d.cidade || '').trim();
  const uf = ufValida(d.uf) || (e && e.uf) || (c && c.uf) || '';
  if (!cidade) return { uf, prioritaria: 0 };
  if (uf && uf !== 'SP') return { uf, prioritaria: 0 };
  return { uf: uf || '', prioritaria: PRIORITARIAS.has(semAc(cidade)) ? 1 : 0 };
}
module.exports = { classificar, doEndereco, cidadeComUf, ufValida, RMSP, LITORAL, semAc };
