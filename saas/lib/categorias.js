/* Categoria de negocio por palavras do NOME (o campo `categoria` do cadastro nunca foi preenchido).
   So leitura e relatorio: nao grava nada, nao decide nada, nao muda a ordem da fila.
   `hipotese` e `porque` sao RACIOCINIO DE CAPTACAO, nao dado medido: ate hoje o funil tem 0 respostas
   e 0 autorizacoes, entao nenhuma propensao foi provada ainda. A regra que orienta o ranking:
   quem atende o telefone decide (alta propensao) x quem atende precisa perguntar para alguem (baixa). */
const semAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const tem = (n, padroes) => padroes.some(p => n.includes(' ' + p + ' '));

/* ordem importa: primeiro match vence (ex.: "Barbearia e Estética Automotiva" cai em beleza, nao em automotivo) */
const CATALOGO = [
  { id: 'alimentacao_bairro', rotulo: 'Alimentação de bairro', hipotese: 'alta',
    porque: 'O dono atende e decide na hora; o ticket de uma doação pequena é irrelevante no caixa; forte apelo de vizinhança.',
    padroes: ['padaria', 'panificadora', 'confeitaria', 'doceria', 'sorveteria', 'lanchonete', 'pizzaria', 'pastelaria',
      'hamburgueria', 'restaurante', 'churrascaria', 'cafeteria', 'cafe', 'mercearia', 'acougue', 'hortifruti', 'quitanda', 'rotisserie'] },
  { id: 'beleza_bem_estar', rotulo: 'Beleza e bem-estar', hipotese: 'alta',
    porque: 'Mesmo perfil da alimentação de bairro: decisão rápida, público fiel, usa a doação como selo social local.',
    padroes: ['salao de beleza', 'salao', 'barbearia', 'barber', 'manicure', 'pedicure', 'podologia', 'cabeleireiro',
      'clinica de estetica', 'clinica estetica', 'espaco de beleza', 'studio de beleza'] },
  { id: 'saude_bairro', rotulo: 'Saúde de bairro (consultório pequeno)', hipotese: 'alta-media',
    porque: 'Afinidade temática direta com a causa do idoso; o profissional liberal decide sozinho.',
    padroes: ['consultorio', 'clinica odontologica', 'odontologia', 'dentista', 'fisioterapia', 'psicologia',
      'fonoaudiologia', 'nutricionista', 'dermatologista'] },
  { id: 'pet', rotulo: 'Pet shop e veterinária', hipotese: 'media-alta',
    porque: 'Público fiel de bairro, mesmo padrão de decisão rápida.',
    padroes: ['pet shop', 'petshop', 'veterinaria', 'veterinario', 'banho e tosa'] },
  { id: 'farmacia', rotulo: 'Farmácia e drogaria', hipotese: 'media-alta',
    porque: 'Mesmo padrão de bairro, mas boa parte é rede nacional: cruzar com a lista de redes grandes antes de priorizar.',
    padroes: ['farmacia', 'drogaria'] },
  { id: 'educacao_infantil', rotulo: 'Educação infantil e escolas', hipotese: 'media',
    porque: 'Ligação intergeracional forte com a causa do idoso, mas pode depender de aprovação da mantenedora.',
    padroes: ['escola', 'colegio', 'creche', 'educacao infantil', 'bercario', 'berçario'] },
  { id: 'fitness', rotulo: 'Academia e estúdio', hipotese: 'media',
    porque: 'Mesmo padrão de bairro, ticket pequeno plausível.',
    padroes: ['academia', 'pilates', 'crossfit', 'estudio fitness', 'personal trainer', 'jiu jitsu', 'boxe'] },
  { id: 'industria', rotulo: 'Indústria, mineração, usina', hipotese: 'baixa',
    porque: 'Decisão corporativa, ciclo de aprovação longo; cruzar com a lista de redes grandes.',
    padroes: ['industria', 'industrial', 'metalurgica', 'mineracao', 'mineradora', 'usina'] },
  { id: 'papelaria_otica', rotulo: 'Papelaria, livraria e ótica', hipotese: 'media',
    porque: 'Comércio de bairro clássico, decisão do próprio dono.',
    padroes: ['papelaria', 'livraria', 'otica', 'grafica'] },
  { id: 'automotivo', rotulo: 'Automotivo (oficina, autopeças)', hipotese: 'media-baixa',
    porque: 'Decisão do dono, mas ticket de doação concorre mais com custo operacional do negócio.',
    padroes: ['oficina', 'auto pecas', 'autopecas', 'funilaria', 'borracharia', 'estetica automotiva'] },
  { id: 'servicos_profissionais', rotulo: 'Serviços profissionais locais', hipotese: 'media-baixa',
    porque: 'Mais formal que o comércio de bairro, mas recorrente se convencido.',
    padroes: ['contabilidade', 'contador', 'advocacia', 'advogado', 'corretora de imoveis', 'imobiliaria', 'corretora de seguros'] },
  { id: 'comercio_vestuario', rotulo: 'Moda, vestuário e acessórios', hipotese: 'media',
    porque: 'Comércio de bairro, decisão do dono, mas marca menos ligada à causa do idoso.',
    padroes: ['loja de roupas', 'confeccao', 'confeccoes', 'moda', 'vestuario', 'calcados', 'sapataria', 'bijuteria'] },
  { id: 'construcao', rotulo: 'Construção e materiais', hipotese: 'baixa-media',
    porque: 'Ticket de doação menos natural no fluxo de caixa do setor.',
    padroes: ['material de construcao', 'construtora', 'marcenaria', 'serralheria', 'vidracaria'] },
  { id: 'tecnologia', rotulo: 'Tecnologia e software', hipotese: 'baixa-media',
    porque: 'Pode ter cultura de ESG, mas é minoria do cadastro e o ciclo de decisão varia muito.',
    padroes: ['tecnologia', 'software', 'sistemas', 'aplicativo', 'startup'] },
];
const ORDEM_HIPOTESE = { alta: 0, 'alta-media': 1, 'media-alta': 2, media: 3, 'media-baixa': 4, 'baixa-media': 5, baixa: 6 };

/* orgaos de classe (conselho regional/federal) nao sao alvo comercial de nenhuma categoria aqui */
function classificar(nome) {
  const n = ' ' + semAc(nome).replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  if (tem(n, ['conselho regional', 'conselho federal'])) return 'outras';
  const achado = CATALOGO.find(c => tem(n, c.padroes));
  return achado ? achado.id : 'outras';
}
/* [{id, nome}] -> relatorio por categoria, ordenado pela hipotese (alta primeiro), com amostra de nomes */
function relatorio(linhas) {
  const porId = new Map();
  (linhas || []).forEach(l => { const id = classificar(l.nome); if (!porId.has(id)) porId.set(id, []); porId.get(id).push(l.nome); });
  const cats = CATALOGO.map(c => ({ id: c.id, rotulo: c.rotulo, hipotese: c.hipotese, porque: c.porque, empresas: (porId.get(c.id) || []).length, exemplos: (porId.get(c.id) || []).slice(0, 3) }));
  const outras = porId.get('outras') || [];
  cats.push({ id: 'outras', rotulo: 'Outras / sem categoria reconhecida', hipotese: 'nao_classificada', porque: 'O nome não bateu com nenhum padrão conhecido; não é dado sobre propensão.', empresas: outras.length, exemplos: outras.slice(0, 3) });
  return cats.sort((a, b) => (ORDEM_HIPOTESE[a.hipotese] ?? 9) - (ORDEM_HIPOTESE[b.hipotese] ?? 9));
}
const ALTA = new Set(['alta', 'alta-media']);
/* usado para ORDENAR a fila (nunca para excluir): true para as categorias que a captacao local costuma decidir
   na hora (quem atende o telefone decide). Hipotese de dominio, nao dado medido. */
function propensaoAlta(nome) {
  const id = classificar(nome), cat = CATALOGO.find(c => c.id === id);
  return !!(cat && ALTA.has(cat.hipotese));
}
module.exports = { classificar, relatorio, propensaoAlta, CATALOGO };
