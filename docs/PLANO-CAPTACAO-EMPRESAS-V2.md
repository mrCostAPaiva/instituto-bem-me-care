# Plano de captação de empresas, versão 2 (25/12/2026)

Status: **reescrita pedida pelo dono; atualizada em 26/12/2026 com a deliberação de DPO, PM e Compliance (Jurídico), declarada pelo dono no chat.** Registra o que o dono declarou no chat em 25/12/2026: DPO, Gerência de Projetos e Jurídico se reuniram e concluíram que seis objeções da avaliação anterior estavam equivocadas. A ata ou o parecer dessa reunião **não está no repositório** [declarado, não verificado]. Este documento não é texto jurídico: o que for conclusão jurídica fica com quem responde por ela.

Nome oficial: **Instituto Bem Me Care**. Número de envio: **11 93423-9559** (decisão do dono, 24/12/2026).

## 0. Deliberação de 26/12/2026 (declarada pelo dono; sem ata no repositório)

1. **Sem disparo automatizado.** O sistema só gera rascunhos para revisão; o envio é manual e ordenado, com aprovação humana, limite diário, janela das 8h às 20h, só pela API oficial, só pelo número 11 93423-9559 e só com o modelo `_sem` aprovado. Sem n8n, Z-API ou outra ferramenta intermediária.
2. **LinkedIn: análise obrigatória, manual e consultiva.** Sem raspagem e sem contorno de plataforma. Isto substitui a linha do ponto 2 da tabela abaixo.
3. **Prontuário.** O que se apurar no LinkedIn é registrado no prontuário do caso ou lead, e as menções são citadas conforme o registro aprovado pela governança.
4. **Retificação da base numérica.** O total de 1.416 empresas, que eu li no painel em 19/12/2026, **foi retificado pelo dono: pertencia a outro contexto e não é a base atual.** **Número vigente, passado pelo dono em 26/12/2026 a partir do painel Empresas (texto colado no chat, não conferi no banco): 14.101 empresas cadastradas; 7.628 mensagens para aprovar (rascunhos); 56 WhatsApps aprovados e prontos para envio; 46 interações nas redes.** O painel mostra ainda um quinto número, "0", sem rótulo no texto colado; não interpretei. A ordenação por Grupos A e B (porte e raio da Mooca) deve usar os campos que existem de fato.

### O que o código já cumpre e o que não cumpre (lido em `saas/lib/empresas.js`, 26/12/2026)

- **Fila hoje (painel, 26/12):** 7.628 rascunhos esperando aprovação e 56 mensagens já aprovadas e prontas para envio. Esse número de rascunhos é muito acima do que a tela de aprovação já aguentou (estourou o tempo da Vercel com 1.377 em 21/12), então a tela deve ser testada com o volume atual antes de uso. As 56 aprovadas só podem sair como a deliberação manda (9559, modelo `_sem`); se o envio estiver em modo "assistido", sairiam pelo WhatsApp da equipe, e não pelo número da API.
- **Cumpre:** o agente só gera rascunho; toda mensagem passa por aprovação humana; o Juiz é consultivo; modo "assistido" (padrão) só prepara e a equipe envia pelo próprio WhatsApp.
- **A decidir antes de ligar o modo "API":** em modo API, **aprovar uma mensagem já a envia** na hora (um clique = um envio), e a aprovação em lote (`/api/admin/lote/aprovar`, até 30 itens) **envia todas de uma vez**. Isso não é disparo sem humano, mas pode não ser o "envio manual e ordenado" da deliberação. Opções para o dono: manter só o envio um a um com a API; ou reduzir/remover o lote para empresas. Não alterei nada.
- **Mensagem automática existente:** ao receber uma doação de empresa, o sistema envia sozinho um agradecimento com o recibo se a janela de 24 h estiver aberta e a empresa tiver consentido (é resposta transacional, não prospecção). **A confirmar se a deliberação a alcança.**
- **Prontuário:** **não existe** campo ou tela com esse nome. Hoje há a auditoria (eventos por empresa), o resumo com evidência e as mensagens. Registrar análise do LinkedIn e menções exige um campo novo (nota interna por empresa, com `SCHEMA_V` novo) ou o uso de um existente; formato das citações depende do registro da governança, que não está no repositório.
- **Grupos A e B:** a ordenação atual é por afinidade (`precisa_humano`, depois `afinidade`, depois data). O cadastro lista `categoria`, `cidade`, `origem`, `campanha`; **não há porte, CEP nem distância**. Sem esses campos, A e B não se calculam.

## 1. Duas frentes

1. **Curto prazo, Empresa Amiga:** empresas da Mooca, Zona Leste e Grande SP, para doação direta, recorrente ou de bens, sem depender de incentivo fiscal.
2. **Médio prazo, incentivo fiscal:** só depois de o registro nos conselhos sair. Até lá o site não afirma dedução (a página de incentivos já diz isso). Esta frente fica em preparação de lista, sem abordagem.

Todos os links apontam só para `institutobemmecare.com.br` ou `amigosbemmecare.com.br`. A comunicação do Residencial Sênior fica fora, separada.

## 2. Como cada ponto foi tratado

| # | Objeção anterior | Decisão do dono | Efeito neste plano |
|---|---|---|---|
| 1 | Primeiro contato a base fria | Considerada equivocada pela reunião | O primeiro contato é o modelo aprovado pela Meta (`convite_empresa_amiga_v3_sem`), que **pede permissão** para continuar a conversa. Só depois da resposta a janela de 24 h abre e a conversa fica livre. A base legal e o registro do opt-in são os da reunião; **registrar no repositório o fundamento adotado** (campo "como a empresa chegou" já existe em `permissao_via`). |
| 2 | Decisores via LinkedIn | Considerada equivocada pela reunião | Fontes usadas: cadastro público da empresa (CNPJ e QSA), site, Google Places e o perfil de rede social que a empresa publica. **Continua fora: raspagem do LinkedIn e de qualquer rede.** A análise do LinkedIn é obrigatória e **manual** (seção 0), registrada no prontuário. Quem é o decisor vem do site, do cadastro ou da resposta da própria empresa. |
| 3 | Ganchos com afirmações não verificadas | Considerada equivocada pela reunião | Os ganchos usam só o que está verificado: "há 17 anos" (confirmado pelo dono em 21/12), atuação na Mooca, Zona Leste e Grande SP, programa Empresa Amiga. **Dois itens ficam marcados NÃO VERIFICADO até o dono confirmar por escrito:** (a) o projeto-piloto de vagas sociais (CadÚnico/BPC), que não consta no site nem no HANDOFF; (b) a citação "Art. 83, XXII do Estatuto" para doação de bens. Confirmados, entram na hora. "Vimos o trabalho da [Empresa] na área social" só vale quando o resumo da empresa trouxer essa evidência (o agente já guarda a evidência). |
| 4 | Dados da ata como argumento | Considerada equivocada pela reunião | A pendência de registro é tratada como **condição interna** ("registros em curso"). Nomes de terceiros, CPF, endereços e demais dados pessoais da ata continuam fora de página pública, mensagem e repositório por regra de proteção de dados, não por opinião sobre o mérito. |
| 5 | Mistura de metas | Considerada equivocada pela reunião | Três fluxos separados, cada um com sua lista e seu consentimento: (a) Empresa Amiga, (b) base interna de familiares e voluntários, (c) Nota Fiscal Paulista, só depois do cadastro concluído. A mesma estrutura técnica serve aos três; as listas não se misturam. |
| 6 | "15 mil CNPJs" | Considerada equivocada pela reunião | A fonte dos 15 mil não está no repositório. **Retificado pelo dono (26/12): o 1.416 era de outro contexto e não vale.** O total vigente é **14.101** (painel, informado pelo dono em 26/12; não conferi no Neon). A proposta de funil prevê até 10 mil a 20 mil. Se a base de 15 mil existe fora do SaaS, a importação é uma etapa a planejar, não um fato do sistema hoje. |

## 3. Funil (usa o que já existe no SaaS)

Passos já implementados: cadastro, enriquecimento (Places e leitura de site e redes), afinidade que ordena a fila, rascunho, Juiz consultivo, fila de aprovação, lista de saída, anonimização, limite diário e janela de envio das 8h às 20h.

1. **Segmentar:** Grupo A (porte e capacidade, para a frente fiscal, só preparação) e Grupo B (pequenas e médias num raio da Mooca, para Empresa Amiga). A segmentação por porte e raio **não existe hoje**: a ordem atual é por afinidade, e porte e raio dependem de dados do CNPJ que o cadastro não guarda. Trabalho novo, com coluna nova (sobe `SCHEMA_V`).
2. **Primeiro contato:** modelo `_sem` pelo 9559, ritmo em degraus: 20 mensagens revisadas (semana 1), 100 (semana 2), depois por amostra se a taxa de bloqueio e a de resposta forem boas.
3. **Depois da resposta:** conversa livre, IA prepara e a equipe aprova.
4. **Em qualquer ponto:** lista de saída, pedido de parar e limite diário respeitados sem exceção.

## 4. O que continua dependendo do dono

- **Regra "toda mensagem passa por aprovação humana":** a reunião não disse que ela muda. Enquanto não houver decisão escrita (com o percentual da amostra, se for o caso), vale a regra atual. Mudança precisa constar em `docs/CONTEXTO-IBMC.md` e `CLAUDE.md`.
- **Ligar o envio:** `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID=1539175269271310` e `WHATSAPP_TEMPLATE_PREFIXO` direto na Vercel, depois redeploy e teste com poucas mensagens.
- **Nome de exibição do 9559:** continua "Edson Paiva" até a Meta decidir o pedido de troca para Instituto Bem Me Care.
- **Modelos `_personalizada`, `_recente`, `_anterior`:** não criados.
- **Confirmar por escrito** os dois itens do ponto 3 e a fonte dos 15 mil do ponto 6.
