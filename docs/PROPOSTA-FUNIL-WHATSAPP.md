# Proposta: funil em camadas para o primeiro contato com empresas (WhatsApp)

Status: **proposta, aguardando decisão do dono.** Nada aqui está implementado. Não é texto jurídico: o que toca consentimento, opt-in e privacidade é decisão do jurídico e do DPO.
Data: 21/12/2026.

## 1. O problema

- Hoje há cerca de 1.300 rascunhos para empresas, e a base pode chegar a 10.000, 15.000 ou 20.000.
- O primeiro contato pela API do WhatsApp só pode ser um **modelo aprovado pela Meta** (texto fixo, com variáveis). Cada empresa recebe o mesmo modelo com variáveis próprias (nome ou @, frase de abertura, @ do Instituto).
- A regra atual do CLAUDE.md (toda mensagem a empresas passa por aprovação humana, uma a uma) não escala: 20.000 aprovações individuais viram clique automático e tiram o sentido da revisão.
- A personalização por IA (site mais três publicações do Instagram) tem custo e tempo por empresa. A tela de aprovação já estourou o tempo de resposta da Vercel com 1.377 rascunhos.
- O Juiz (regras objetivas) reprova rascunhos que a equipe considera bons, e a equipe não confia na decisão dele (decisão do dono em 21/12/2026: o Juiz virou consultivo, PR #101).

## 2. Proposta: três camadas

Critério de entrada: **afinidade** (já calculada em `agente.js`, ordena a fila e não decide quem recebe) e **base disponível** (site, Instagram).

| Camada | Quem | Mensagem | Revisão humana |
|---|---|---|---|
| 1 | Maior afinidade, com site e Instagram | Modelo `personalizada` (frase de abertura individual) | Amostra (ver 3) mais tudo que o Juiz sinalizar |
| 2 | A maioria: WhatsApp válido, base fraca ou afinidade média | Modelo genérico `sem` (um texto único, sem frase individual) | Só o modelo, uma vez, na Meta e internamente |
| 3 | Sem WhatsApp válido ou afinidade baixa | E-mail, ou nenhum contato por ora | Como hoje, para e-mail |

Depois da resposta da empresa a janela de 24 horas abre. Aí a conversa pode ser livre e personalizada, com a IA preparando a resposta e a equipe aprovando. A personalização profunda rende mais nesse ponto do que no primeiro modelo.

Todas as camadas respeitam sem exceção: lista de saída, empresa anonimizada, pedido de parar, limite diário, horário de envio (8h às 20h, horário de Brasília) e o padrão de `ag_exige_permissao` (não muda).

## 3. Revisão por amostra (a decidir)

Em vez de aprovar uma a uma, na camada 1:
- aprovação em lote por **faixa**: o sistema agrupa rascunhos e a equipe revisa uma amostra (sugestão inicial: 1 em cada 10, mais todos os que o Juiz sinalizou);
- se a amostra tiver taxa de descarte acima de um limite (sugestão: 20%), o lote inteiro volta para revisão;
- cada aprovação em lote fica na auditoria com a amostra revisada e a taxa de descarte.

Isso muda a regra "toda mensagem passa por aprovação humana". **Só o dono pode mudar essa regra**, e a mudança precisa ser registrada em `docs/CONTEXTO-IBMC.md` e no `CLAUDE.md`.

## 4. Modelos na Meta

Quatro modelos previstos (nome base `convite_empresa_amiga_v3`, sufixos `_recente`, `_anterior`, `_personalizada`, `_sem`). **Nenhum existe na Meta hoje.** O envio do `_personalizada` foi recusado em 21/12/2026 por falta de permissão da conta para gerenciar modelos.

Riscos a testar (não verificados):
- a Meta pode recusar ou limitar variável longa ou com quebra de linha;
- a frase da variável 2 ocupa boa parte do texto;
- categoria Marketing, com cobrança por conversa iniciada.

Para esta proposta, a camada 2 só precisa do modelo `_sem`, e a camada 1 do `_personalizada`.

## 5. Limites, custo e escala (a confirmar com a Meta e a Vercel)

- **Limite de contatos por dia:** a Meta limita quantas empresas diferentes a conta pode abordar em 24 horas, em degraus que sobem com a qualidade. Valores atuais: **não verificados**.
- **Preço por mensagem de marketing no Brasil:** **não verificado.** Dimensionar o orçamento só depois de consultar a tabela da Meta.
- **Qualidade da conta:** bloqueios e denúncias derrubam o limite. Por isso começar pequeno e crescer em degraus.
- **Personalização em fila:** gerar frases em lotes noturnos por afinidade, e não ao abrir a tela. Custo de IA por mil chamadas: **não informado**.
- **Ritmo sugerido:** 20 mensagens revisadas uma a uma (semana 1) → 100 (semana 2) → amostragem a partir daí, subindo só se a taxa de resposta positiva e a de bloqueio forem boas. Os números são sugestão, não regra.

## 6. Pontos para o jurídico e o DPO

Não são conclusões, são perguntas a decidir por quem responde pelo jurídico:
- Há base e registro suficientes para o primeiro contato com empresas encontradas em fontes públicas?
- A política do WhatsApp Business pede que o destinatário tenha dado permissão (opt-in) para receber marketing. Como registrar isso?
- Alternativa de desenho: uma **porta de entrada** em que a empresa inicia a conversa (formulário no site, link `wa.me`, QR code em material impresso ou nas redes), o que abre a janela de 24 horas sem modelo.
- Quanto tempo guardar a frase gerada e a evidência (já há prazo de validade da frase na ficha).

## 7. O que muda no sistema se aprovado

1. Aprovação em lote por amostra na tela Aprovar, com auditoria (depende da decisão da seção 3).
2. Geração de rascunhos em fila por afinidade, com limite de custo por dia.
3. Marcar a camada de cada empresa (coluna nova, o que exige subir `SCHEMA_V`).
4. Relatório de qualidade do Juiz por regra (a taxa de reprovação por regra já aparece no Acompanhamento) para calibrar as regras com dados.
5. Painel de saúde do envio: enviadas, entregues, respostas, bloqueios, qualidade da conta (precisa de leitura do status que a Meta devolve).

## 8. Decisões que dependem do dono

- [ ] Aceitar ou não o funil em três camadas.
- [ ] Mudar a regra "aprovação uma a uma" para "amostra", e com qual percentual.
- [ ] Dar a um usuário a permissão "Gerenciar modelos" na conta do WhatsApp e enviar os modelos `_sem` e `_personalizada`.
- [ ] Levar ao jurídico e ao DPO as perguntas da seção 6.
- [ ] Definir o orçamento mensal de Meta e de IA depois de conferir os preços reais.
