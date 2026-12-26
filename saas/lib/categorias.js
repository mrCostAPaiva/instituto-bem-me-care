/* Categoria de negocio por palavras do NOME. So LEITURA desta funcao: nao decide nada, nao exclui ninguem,
   so orienta a ORDEM da fila. Desde 26/12/2026 a rotina (empresas.js) grava o id aqui calculado na coluna
   `categoria` do cadastro (antes nunca preenchida) para dar filtro por categoria na tela de Empresas; nenhuma
   tela deixa a pessoa digitar essa coluna, entao nao ha conflito com entrada manual.
   `hipotese` e `porque` sao RACIOCINIO DE CAPTACAO, nao dado medido: ate hoje o funil tem 0 respostas
   e 0 autorizacoes, entao nenhuma propensao foi provada ainda. A regra que orienta o ranking:
   quem atende o telefone decide (alta propensao) x quem atende precisa perguntar para alguem (baixa). */
const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const tem = (n, padroes) => padroes.some(p => n.includes(' ' + p + ' '));

/* orgaos publicos e de classe nao sao alvo comercial de nenhuma categoria aqui (ficam em "outras") */
const NAO_COMERCIAL = ['conselho regional', 'conselho federal', 'prefeitura municipal', 'prefeitura', 'camara municipal',
  'governo do estado', 'ministerio publico', 'policia militar', 'policia civil', 'secretaria municipal', 'secretaria estadual',
  'poder judiciario', 'tribunal de justica', 'receita federal', 'defensoria publica'];

/* ordem importa: primeiro match vence (ex.: "Barbearia e Estética Automotiva" cai em beleza, nao em automotivo) */
const CATALOGO = [
  { id: 'alimentacao_bairro', rotulo: 'Alimentação de bairro', hipotese: 'alta',
    porque: 'O dono atende e decide na hora; o ticket de uma doação pequena é irrelevante no caixa; forte apelo de vizinhança.',
    padroes: ['padaria', 'panificadora', 'confeitaria', 'doceria', 'sorveteria', 'lanchonete', 'pizzaria', 'pastelaria',
      'hamburgueria', 'restaurante', 'churrascaria', 'cafeteria', 'cafe', 'mercearia', 'acougue', 'hortifruti', 'quitanda',
      'rotisserie', 'supermercado', 'mercadinho', 'emporio', 'sacolao', 'feira livre'] },
  { id: 'bar_eventos', rotulo: 'Bar, choperia e buffet de eventos', hipotese: 'alta',
    porque: 'Decisão do dono no balcão, mesmo padrão de bairro do comércio de alimentação, mas público mais ligado a lazer que à causa do idoso.',
    padroes: ['boteco', 'choperia', 'cervejaria', 'buffet', 'casa de festas', 'salao de festas', 'espaco de eventos'] },
  { id: 'beleza_bem_estar', rotulo: 'Beleza e bem-estar', hipotese: 'alta',
    porque: 'Mesmo perfil da alimentação de bairro: decisão rápida, público fiel, usa a doação como selo social local.',
    padroes: ['salao de beleza', 'barbearia', 'barber', 'manicure', 'pedicure', 'podologia', 'cabeleireiro', 'depilacao',
      'clinica de estetica', 'clinica estetica', 'estetica facial', 'espaco de beleza', 'studio de beleza'] },
  { id: 'moveis_decoracao', rotulo: 'Móveis, decoração e presentes', hipotese: 'alta',
    porque: 'Comércio de bairro clássico, decisão do próprio dono, ticket de doação pequeno plausível no caixa.',
    padroes: ['moveis', 'decoracao', 'loja de presentes', 'artesanato'] },
  { id: 'servicos_domesticos', rotulo: 'Serviços domésticos e reformas', hipotese: 'alta',
    porque: 'Profissional autônomo decide sozinho, mas atende por chamado, não num balcão fixo de bairro.',
    padroes: ['eletricista', 'encanador', 'chaveiro', 'jardinagem', 'dedetizadora', 'pintura residencial', 'desentupidora'] },
  { id: 'saude_bairro', rotulo: 'Saúde de bairro (consultório pequeno)', hipotese: 'alta-media',
    porque: 'Afinidade temática direta com a causa do idoso; o profissional liberal decide sozinho.',
    padroes: ['consultorio', 'clinica odontologica', 'odontologia', 'dentista', 'fisioterapia', 'psicologia',
      'fonoaudiologia', 'nutricionista', 'dermatologista'] },
  { id: 'pet', rotulo: 'Pet shop e veterinária', hipotese: 'media-alta',
    porque: 'Público fiel de bairro, mesmo padrão de decisão rápida.',
    padroes: ['pet shop', 'petshop', 'veterinaria', 'veterinario', 'banho e tosa'] },
  { id: 'saude_diagnostico', rotulo: 'Saúde diagnóstica e hospitalar', hipotese: 'alta-media',
    porque: 'Afinidade com a causa do idoso, mas unidades maiores (hospital, laboratório) podem exigir aprovação de gerência.',
    padroes: ['laboratorio', 'exames', 'diagnostico', 'radiologia', 'hospital', 'policlinica', 'hemocentro',
      'pronto socorro', 'tomografia', 'ressonancia'] },
  { id: 'farmacia', rotulo: 'Farmácia e drogaria', hipotese: 'media-alta',
    porque: 'Mesmo padrão de bairro, mas boa parte é rede nacional: cruzar com a lista de redes grandes antes de priorizar.',
    padroes: ['farmacia', 'drogaria'] },
  { id: 'hospedagem_turismo', rotulo: 'Hospedagem e turismo local', hipotese: 'media',
    porque: 'Público de passagem, vínculo de bairro mais fraco que o comércio local típico.',
    padroes: ['pousada', 'hostel', 'motel', 'agencia de viagens', 'hotel'] },
  { id: 'educacao_infantil', rotulo: 'Educação infantil e escolas', hipotese: 'media',
    porque: 'Ligação intergeracional forte com a causa do idoso, mas pode depender de aprovação da mantenedora.',
    padroes: ['escola', 'colegio', 'creche', 'educacao infantil', 'bercario', 'berçario', 'faculdade', 'universidade'] },
  { id: 'fitness', rotulo: 'Academia e estúdio', hipotese: 'media',
    porque: 'Mesmo padrão de bairro, ticket pequeno plausível.',
    padroes: ['academia', 'pilates', 'crossfit', 'estudio fitness', 'personal trainer', 'jiu jitsu', 'boxe',
      'muay thai', 'capoeira', 'yoga', 'danca'] },
  { id: 'industria', rotulo: 'Indústria, mineração, usina', hipotese: 'baixa',
    porque: 'Decisão corporativa, ciclo de aprovação longo; cruzar com a lista de redes grandes.',
    padroes: ['industria', 'industrial', 'metalurgica', 'mineracao', 'mineradora', 'usina'] },
  { id: 'papelaria_otica', rotulo: 'Papelaria, livraria e ótica', hipotese: 'media',
    porque: 'Comércio de bairro clássico, decisão do próprio dono.',
    padroes: ['papelaria', 'livraria', 'otica', 'grafica'] },
  { id: 'comercio_vestuario', rotulo: 'Moda, vestuário e acessórios', hipotese: 'media',
    porque: 'Comércio de bairro, decisão do dono, mas marca menos ligada à causa do idoso.',
    padroes: ['loja de roupas', 'confeccao', 'confeccoes', 'moda', 'vestuario', 'calcados', 'sapataria', 'bijuteria',
      'joalheria', 'relojoaria'] },
  { id: 'informatica_assistencia', rotulo: 'Informática e assistência técnica', hipotese: 'media',
    porque: 'Comércio de bairro, mas o ticket de doação compete com o valor maior do conserto/produto.',
    padroes: ['assistencia tecnica', 'informatica', 'conserto de celular', 'eletronica'] },
  { id: 'automotivo', rotulo: 'Automotivo (oficina, autopeças)', hipotese: 'media-baixa',
    porque: 'Decisão do dono, mas ticket de doação concorre mais com custo operacional do negócio.',
    padroes: ['oficina', 'auto pecas', 'autopecas', 'funilaria', 'borracharia', 'estetica automotiva'] },
  { id: 'posto_combustivel', rotulo: 'Posto de combustível e conveniência', hipotese: 'media-baixa',
    porque: 'Geralmente opera sob bandeira de rede grande; quem atende raramente decide sozinho.',
    padroes: ['posto de combustivel', 'posto de gasolina', 'auto posto'] },
  { id: 'servicos_profissionais', rotulo: 'Serviços profissionais locais', hipotese: 'media-baixa',
    porque: 'Mais formal que o comércio de bairro, mas recorrente se convencido.',
    padroes: ['contabilidade', 'contador', 'advocacia', 'advogado', 'corretora de imoveis', 'imobiliaria', 'corretora de seguros'] },
  { id: 'condominio_administradora', rotulo: 'Condomínio e administradora predial', hipotese: 'baixa-media',
    porque: 'Decisão de síndico ou administradora, não do atendente; ciclo mais lento.',
    padroes: ['condominio', 'administradora de condominios'] },
  { id: 'construcao', rotulo: 'Construção e materiais', hipotese: 'baixa-media',
    porque: 'Ticket de doação menos natural no fluxo de caixa do setor.',
    padroes: ['material de construcao', 'construtora', 'marcenaria', 'serralheria', 'vidracaria'] },
  { id: 'tecnologia', rotulo: 'Tecnologia e software', hipotese: 'baixa-media',
    porque: 'Pode ter cultura de ESG, mas é minoria do cadastro e o ciclo de decisão varia muito.',
    padroes: ['tecnologia', 'software', 'sistemas', 'aplicativo', 'startup'] },
  { id: 'agropecuaria', rotulo: 'Agropecuária e agronegócio', hipotese: 'baixa-media',
    porque: 'Decisão de proprietário rural, mas ciclo e sazonalidade do negócio tornam o momento mais incerto.',
    padroes: ['agropecuaria', 'pecuaria', 'agricola', 'cooperativa agricola', 'fazenda'] },
  { id: 'transporte_logistica', rotulo: 'Transporte e logística', hipotese: 'baixa',
    porque: 'Decisão corporativa de frota, pouca relação direta com atendimento de bairro.',
    padroes: ['transportadora', 'transporte rodoviario', 'logistica', 'caminhoes', 'mudancas'] },
  { id: 'financeiro', rotulo: 'Banco, financeira e crédito', hipotese: 'baixa',
    porque: 'Decisão institucional de agência ou matriz; raramente o atendente autoriza qualquer doação.',
    padroes: ['banco', 'financeira', 'cooperativa de credito', 'loterica', 'factoring'] },
  { id: 'institucional_religioso', rotulo: 'Igreja, templo e entidade social', hipotese: 'baixa',
    porque: 'Decisão colegiada ou de liderança institucional, não é uma compra comercial comum.',
    padroes: ['igreja', 'paroquia', 'templo', 'associacao beneficente', 'entidade social'] },
  /* catch-all: nenhum padrao especifico bateu, mas o nome nao e de orgao publico (isso fica em NAO_COMERCIAL/"outras").
     padroes vazio nunca compara igual (ver `tem`), entao so e alcancada pelo "else" de classificar() - garante que toda
     empresa comercial sai com uma categoria (hipotese neutra, nem alta nem baixa) em vez de ficar sem dado nenhum. */
  { id: 'comercio_servico_geral', rotulo: 'Comércio ou serviço local (sem palavra de ramo no nome)', hipotese: 'media',
    porque: 'O nome não trouxe uma palavra de ramo reconhecida (muitas vezes é uma marca própria, sem substantivo do setor). Tratamos como comércio/serviço comum até ter mais dado: mesmo critério de decisão rápida do pequeno comércio, mas sem evidência direta do nicho.',
    padroes: [] },
];
const ORDEM_HIPOTESE = { alta: 0, 'alta-media': 1, 'media-alta': 2, media: 3, 'media-baixa': 4, 'baixa-media': 5, baixa: 6 };

const FALLBACK_ID = 'comercio_servico_geral';
function classificar(nome) {
  const n = ' ' + semAc(nome).replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  if (tem(n, NAO_COMERCIAL)) return 'outras';
  const achado = CATALOGO.find(c => tem(n, c.padroes));
  return achado ? achado.id : FALLBACK_ID;
}
/* [{id, nome}] -> relatorio por categoria, ordenado pela hipotese (alta primeiro), com amostra de nomes */
function relatorio(linhas) {
  const porId = new Map();
  (linhas || []).forEach(l => { const id = classificar(l.nome); if (!porId.has(id)) porId.set(id, []); porId.get(id).push(l.nome); });
  const cats = CATALOGO.map(c => ({ id: c.id, rotulo: c.rotulo, hipotese: c.hipotese, porque: c.porque, empresas: (porId.get(c.id) || []).length, exemplos: (porId.get(c.id) || []).slice(0, 3) }));
  const outras = porId.get('outras') || [];
  cats.push({ id: 'outras', rotulo: 'Órgão público ou de classe (fora do alcance comercial)', hipotese: 'nao_classificada', porque: 'Prefeitura, conselho de classe, secretaria etc.: não é alvo comercial de doação por este critério.', empresas: outras.length, exemplos: outras.slice(0, 3) });
  return cats.sort((a, b) => (ORDEM_HIPOTESE[a.hipotese] ?? 9) - (ORDEM_HIPOTESE[b.hipotese] ?? 9));
}
const ALTA = new Set(['alta', 'alta-media']);
/* usado para ORDENAR a fila (nunca para excluir): true para as categorias que a captacao local costuma decidir
   na hora (quem atende o telefone decide). Hipotese de dominio, nao dado medido. */
function propensaoAlta(nome) {
  const id = classificar(nome), cat = CATALOGO.find(c => c.id === id);
  return !!(cat && ALTA.has(cat.hipotese));
}
module.exports = { classificar, relatorio, propensaoAlta, CATALOGO, ORDEM_HIPOTESE };
