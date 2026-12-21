'use strict';
/* O JUIZ: revisor automático das mensagens que a equipe vai enviar a empresas.
   Não usa IA: são regras objetivas, conferíveis e sem custo. A segunda opinião da IA (lib/opiniao.js) só sinaliza e nunca reprova. Ele vê só o texto pronto e as evidências registradas
   (interação feita no Instagram, frase de personalização guardada, @ oficial), nunca o raciocínio de quem escreveu.
   Reprova (bloqueia a aprovação e o envio) a mensagem que:
   1. peça dinheiro no primeiro contato;
   2. cite publicação ou alegue curtida/comentário sem interação registrada;
   3. omita o @ oficial do Instituto (WhatsApp);
   4. fuja do DNA (termo proibido, emoji, link, dado pessoal, pressão ou promessa);
   5. passe do tamanho máximo do canal;
   6. use fato sem evidência (frase que não é a guardada na ficha, publicação diferente da interação registrada, número ou preço na frase).
   A equipe não "libera na marra": para corrigir, gera outro rascunho (WhatsApp) ou edita o texto (e-mail). */
const dna = require('./dna');

const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const MAX_PADRAO = { whatsapp: 1024, email: 6000, comentario: 300 }; /* 1024 = limite do corpo de um modelo da Meta; o modelo aprovado de hoje tem ~630 caracteres */
/* "doacao" e "doar" sozinhos podem ser assunto da propria empresa ("projeto de doacao de paes"); so contam quando ha pedido ("faca uma doacao", "pode doar") */
const PEDIDO_RE = /\b(doe|doem|contribua|contribuam|patrocine|patrocinem|pix|boleto|apoio financeiro|r\$)\b|\b(faca|fazer|realize|realizar|envie|enviar|mande|sua|nossa|uma)\s+(\w+\s+)?doac(ao|oes)\b|\b(pode|podem|quer|queira|queiram|poderia|poderiam|vamos)\s+(\w+\s+)?doar\b|\b(envie|mande|doe|empreste|transfira|faca)\s+(\w+\s+)?(dinheiro|valor|quantia|transferencia)\b/;
const ALEGA_RE = /\b(curtimos|curtiu|curtida|curtidas|comentamos|comentei|comentou|seguimos (o|a|voces|vcs|seu|sua|perfil|pagina)|ja seguimos|passamos a seguir|estamos seguindo (o|a|voces|vcs|seu|sua|perfil|pagina)|visitamos (o|a|seu|sua|perfil|pagina))\b/;
const PROIBIDO_RE = /\b(bem me quer|bmqr|afiliad[oa]s?)\b/;
const PRESSAO_RE = /\b(urgente|ultima chance|so hoje|ultimas vagas|garantimos|resultado garantido|retorno garantido|sem voce nao|nao perca|voce precisa doar)\b/;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|net|br)\b)/;
/* so valores em dinheiro e percentuais: numero comum (ano, horario, idade da empresa) ja passou pela conferencia da geracao, que exige o numero no texto lido */
const NUM_RE = /(r\$|%|\breais\b|\bpor cento\b)/i;

const razao = (codigo, titulo, detalhe) => ({ codigo, titulo, detalhe });

/* msg: { canal, texto, assunto, variante, params[] }
   ctx: { instaInstituto, interacao:{curtiu,comentou,publicacao}|null, personalizacao (frase guardada e vigente) }
   op:  { primeiroContato (padrão true no WhatsApp), max } */
function julgar(msg, ctx, op) {
  op = op || {}; ctx = ctx || {};
  const canal = msg.canal === 'email' ? 'email' : msg.canal === 'comentario' ? 'comentario' : 'whatsapp';
  const texto = String(msg.texto || ''), n = norm(texto), params = Array.isArray(msg.params) ? msg.params : [];
  const oficial = String(ctx.instaInstituto || '').trim();
  const motivos = [], avisos = [];
  /* WhatsApp: primeiro contato por padrao. Comentario publico: sempre (nunca pede nada). E-mail: so quando se julga a abertura (op.primeiroContato = true) */
  const primeiro = canal === 'whatsapp' ? op.primeiroContato !== false : canal === 'comentario' ? true : op.primeiroContato === true;
  /* o @ oficial é permitido no texto; tira antes das conferências de dado pessoal e de link */
  const semOficial0 = oficial ? texto.split(oficial).join(' ') : texto;
  /* o @ ou o nome da empresa (primeiro parametro) pode ter ponto, .com.br ou digitos: nao conta como link nem como dado pessoal */
  const semOficial = params[0] && String(params[0]).length >= 2 ? semOficial0.split(String(params[0])).join(' ') : semOficial0;

  if (!texto.trim()) motivos.push(razao('vazia', 'Mensagem vazia', 'Não há texto para enviar.'));

  /* 1) dinheiro no primeiro contato */
  if (primeiro && PEDIDO_RE.test(n)) motivos.push(razao('pede_dinheiro', 'Pede dinheiro no primeiro contato', 'A primeira mensagem só apresenta o Instituto e convida para conversar. Nada de doação, Pix ou valor.'));

  if (canal === 'whatsapp') {
    /* 2) publicação ou interação sem registro */
    const v = msg.variante, i = ctx.interacao;
    const interacaoOk = !!(i && i.curtiu && i.comentou && String(i.publicacao || '').trim().length >= 8);
    if ((v === 'recente' || v === 'anterior') && !interacaoOk) motivos.push(razao('sem_interacao', 'Cita publicação sem interação registrada', 'O texto diz que o Instituto curtiu e comentou, mas a equipe não marcou "Já fiz" na curtida e no comentário.'));
    if ((v === 'personalizada' || v === 'sem') && ALEGA_RE.test(n)) motivos.push(razao('alega_interacao', 'Alega curtida, comentário ou seguir sem registro', 'Esta versão da mensagem não pode dizer que o Instituto curtiu, comentou ou seguiu a empresa.'));
    /* 3) @ oficial */
    if (!oficial) motivos.push(razao('sem_arroba', 'Falta o @ oficial do Instituto', 'Cadastre o @ do Instagram do Instituto em Ajustes.'));
    else if (!texto.includes(oficial)) motivos.push(razao('sem_arroba', 'Omite o @ oficial do Instituto', 'O texto precisa trazer ' + oficial + ' para a empresa conferir quem escreveu.'));
    /* 6) fato sem evidência */
    if (v === 'personalizada') {
      const frase = String(params[1] || '').trim(), guardada = String(ctx.personalizacao || '').trim();
      if (!frase || !guardada || frase !== guardada) motivos.push(razao('frase_sem_evidencia', 'Frase de abertura sem evidência na ficha', 'A frase do texto não é a que foi gerada e conferida a partir do site ou das publicações (ou já passou da validade). Gere outro rascunho.'));
      if (NUM_RE.test(frase)) motivos.push(razao('fato_numerico', 'Valor em reais ou percentual na abertura', 'A abertura não pode trazer valores em reais nem percentuais: não há como conferi-los.'));
      if (LINK_RE.test(norm(frase)) || /@/.test(frase)) motivos.push(razao('link_na_frase', 'Link ou @ na abertura', 'A abertura não pode trazer link nem @ além do oficial.'));
    }
    if ((v === 'recente' || v === 'anterior') && interacaoOk) {
      const pub = String(params[1] || '').trim(), reg = String(i.publicacao || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').replace(/[.!?\s]+$/, '').trim().slice(0, 120);
      if (!pub || pub !== reg) motivos.push(razao('publicacao_diferente', 'Publicação citada difere da interação registrada', 'O assunto citado no texto não é o da publicação em que a equipe interagiu.'));
    }
  }

  /* 4) DNA e tom */
  if (dna.respostaProibida(texto)) motivos.push(razao('dna_proibido', 'Frase que o DNA proíbe', 'O texto contém uma afirmação vetada pelo DNA do Instituto.'));
  if (PROIBIDO_RE.test(n)) motivos.push(razao('termo_proibido', 'Nome ou termo proibido', 'Não usar "Bem Me Quer", "BMQR" nem "afiliado".'));
  if (EMOJI_RE.test(texto)) motivos.push(razao('emoji', 'Emoji', 'A primeira abordagem às empresas não leva emoji.'));
  if (PRESSAO_RE.test(n)) motivos.push(razao('pressao', 'Pressão, urgência ou promessa', 'O DNA pede participação livre, sem culpa, medo ou pressão, e sem promessa de resultado.'));
  if (canal === 'comentario' && /@/.test(texto)) motivos.push(razao('arroba_comentario', '@ no comentário público', 'O comentário não marca ninguém nem cita @.'));
  if (canal !== 'email') {
    if (LINK_RE.test(norm(semOficial))) motivos.push(razao('link', 'Link no primeiro contato', 'A primeira mensagem não leva link.'));
    const sens = dna.achaSensivel(semOficial.replace(/sair\b/gi, ' '));
    if (sens && !/^\d{1,2}$/.test(sens)) motivos.push(razao('dado_pessoal', 'Dado pessoal ou de saúde no texto', 'Foi encontrado um trecho que parece CPF, telefone, e-mail ou dado de saúde.'));
  }

  /* 5) tamanho */
  const max = Number(op.max) > 0 ? Number(op.max) : MAX_PADRAO[canal];
  if (texto.length > max) motivos.push(razao('tamanho', 'Passa do tamanho máximo', `O texto tem ${texto.length} caracteres e o máximo do canal é ${max}.`));
  else if (texto.length > max * 0.9) avisos.push(`Perto do limite: ${texto.length} de ${max} caracteres.`);

  return { aprovado: motivos.length === 0, motivos, avisos, regras: 6, max, caracteres: texto.length };
}

const resumo = j => j.aprovado ? 'Aprovada pelo Juiz.' : 'Reprovada pelo Juiz: ' + j.motivos.map(m => m.titulo).join('; ') + '.';

module.exports = { julgar, resumo, MAX_PADRAO };
