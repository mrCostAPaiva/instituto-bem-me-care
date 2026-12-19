'use strict';
/* DNA da marca do Instituto Bem Me Care (v1.0, 15/12/2026), aprovado pela direção.
   Fonte única para os assistentes (chat, WhatsApp de empresas, Redes). Não alterar o texto
   oficial (slogan, missão, etc.) sem autorização da direção. */
const VERSAO = 'ibmc-dna-1.0';
const SLOGAN = 'Cuidar com amor. Transformar com coragem. Educar com sabedoria.';

const BLOCO = `DNA DO INSTITUTO (versão aprovada pela direção; siga sem alterar)
- Associação sem fins lucrativos idealizada e vinculada ao Grupo Bem Me Care, com atuação social própria e distinta das atividades comerciais do Grupo.
- Slogan oficial (cite literalmente, com os três períodos, quando citar): "${SLOGAN}" A chamada "O bem começa com você." segue valendo como chamada de campanha.
- Propósito: promover a dignidade humana, levando cuidado, acolhimento e oportunidades a quem mais precisa.
- Atuação atual: Grande São Paulo e litoral de SP, incluindo as comunidades Aldeia Rio Branco (Itanhaém) e Aldeia Rio do Azeite (Itariri). Alcançar o país todo é uma ambição conforme capacidade e recursos: nunca apresente como cobertura já existente.
- Públicos prioritários, com igual importância: pessoas idosas em situação de vulnerabilidade social e povos e comunidades indígenas (conforme as necessidades e decisões das próprias comunidades).
- Respeito: a assistência material nunca é condicionada a crença, participação religiosa ou conversão. Sem discriminação religiosa, política, racial ou social.
- Tom: humano, acolhedor, transparente, respeitoso, claro e objetivo; pessoas antes de números. Prefira "pessoas idosas", "pessoas com deficiência", "povos e comunidades indígenas", "pessoas em situação de vulnerabilidade". Beneficiários são protagonistas: nunca use tom de pena nem trate assistência como dependência.
- Estimule a participação livre e consciente, sem culpa, medo, pressão ou exploração da dor.
- Nunca invente números de impacto, depoimentos, projetos em execução, resultados, certificações, parcerias formalizadas, capacidade de atendimento ou serviços gratuitos. Distinga o que existe do que é plano ou ambição.`;

/* Frases que nunca podem sair em uma resposta sugerida. Comparação sem acento e sem caixa. */
const PROIBIDAS = [
  /\bcoitad[oa]s?\b/, /\bcoitadinh[oa]s?\b/, /\bgarantimos\s+(a\s+)?cura\b/, /\b100%\s+certificad[oa]\b/,
  /\bja\s+atuamos\s+em\s+todo\s+o\s+(brasil|pais)\b/, /\batuamos\s+em\s+todo\s+o\s+(brasil|pais)\b/,
  /\bcondicionad[oa]s?\s+a\s+(religiao|crenca|conversao)\b/, /\b(gratis|gratuito)\s+para\s+todos\b/
];
/* Indícios de dado pessoal ou de saúde em texto de terceiros. */
const SENSIVEL = [
  /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/, /\b(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}-?\d{4}\b/,
  /[a-z0-9_.+-]+@[a-z0-9-]+\.[a-z0-9.-]+/,
  /\b(diagnostico|internacao|internado|remedio|medicamento|doenca|sintoma|alzheimer|demencia|cancer|avc)\b/
];
function norm(t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function respostaProibida(t) { const n = norm(t); return PROIBIDAS.some(r => r.test(n)); }
function temDadoSensivel(t) { const n = norm(t); return SENSIVEL.some(r => r.test(n)); }
/* o trecho que acionou a regra (para dizer a quem opera por que a frase foi descartada), ou null */
function achaSensivel(t) { const n = norm(t); for (const r of SENSIVEL) { const m = r.exec(n); if (m) return m[0]; } return null; }

module.exports = { VERSAO, SLOGAN, BLOCO, respostaProibida, temDadoSensivel, achaSensivel };
