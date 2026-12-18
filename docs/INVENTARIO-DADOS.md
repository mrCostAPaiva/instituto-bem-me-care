# Inventário técnico de dados pessoais (SaaS Amigos Bem Me Care)

Documento factual, lido do código em 17/12/2026, para o jurídico e o DPO escreverem a política de privacidade, os termos e o procedimento de exclusão. **Não é texto jurídico e não opina sobre direito**: descreve o que o sistema guarda, onde, por quanto tempo e para onde envia. Sem segredos. Legenda: [V] confirmado no código, [NC] não confirmado.

## 1. Dados guardados no banco (Neon Postgres)

| Tabela | Dados pessoais | Quem preenche | Apagar ou anonimizar hoje |
|---|---|---|---|
| `users` | e-mail, nome, hash da senha, WhatsApp, cidade, experiência, data do consentimento | Amigo (cadastro) | [NC] não há rota de exclusão do Amigo; só suspensão |
| `leads` | nome, WhatsApp, e-mail, cidade, notas, base legal informada, próxima ação | Amigo | O Amigo apaga o lead e as interações dele (`DELETE /api/amigo/leads/:id`) [V] |
| `interacoes` | texto livre do contato com o lead | Amigo | Apagadas junto com o lead [V] |
| `doacoes` | nome, e-mail, WhatsApp, documento (CPF/CNPJ), valor, forma, código, data do consentimento | Doador | Admin anonimiza (`/api/admin/doacoes/:id/anonimizar`): troca por "Anônimo" e zera e-mail, WhatsApp e documento [V] |
| `pagamentos` | QR do Pix, link do ticket, id do Mercado Pago | Sistema | [NC] sem rotina própria |
| `assinaturas` | nome, e-mail, WhatsApp, documento, valor, id do Mercado Pago | Apoiador | [NC] sem rota de anonimização encontrada |
| `comissoes` | valor e referência ligados ao Amigo e à doação | Sistema | [NC] |
| `bens` | nome, e-mail, telefone, local de retirada, descrição do bem | Doador de bens | Coluna `anonimizado` existe; [NC] não achei rota que a preencha |
| `mensagens` | nome, contato, texto do formulário de contato | Visitante | [NC] sem rotina de exclusão |
| `empresas` | nome, site, CNPJ, cidade, contato (nome, cargo, e-mail, telefone), consentimentos e textos de consentimento | Equipe ou Google Places | Admin anonimiza; retenção por dias (item 3) [V] |
| `empresa_msgs` | texto e assunto das mensagens às empresas, status, id do WhatsApp | Sistema e equipe | Apagadas ao anonimizar a empresa [V] |
| `empresa_interacoes` | rede, URL do alvo, texto de comentário a fazer | Sistema e equipe | [NC] |
| `social_msgs` | ID do remetente, nome de usuário, texto de comentários e mensagens do Instagram e Facebook, resposta, análise da IA | Meta (webhook) e equipe | [NC] **sem exclusão nem retenção**; é onde um pedido de exclusão da Meta teria efeito |
| `supressao` | número de WhatsApp, e-mail ou ID social de quem pediu para sair, com o motivo | Sistema | Mantida de propósito: serve para não contatar de novo [V] |
| `auditoria` | ID do usuário, ação, alvo, detalhe | Sistema | [NC] sem retenção |
| `rate` | chave de limite (inclui IP ou e-mail em `login:`, `doa:`, `chat:`), horário | Sistema | Limpa sozinha após 24 h [V] |
| `config` | tokens (IG cifrado com AES-256-GCM), IDs de conta, resultados, pedidos de exclusão (`exclusao:<código>`) | Sistema | Desconectar apaga o token [V] |

## 2. Cookies e armazenamento no navegador
- Cookie de sessão `ibmc_s` (Amigos e equipe), validade de 7 dias [V].
- `sessionStorage` e `localStorage` guardam o código e o e-mail da doação consultada, para reabrir o recibo [V]. O service worker não guarda `/api` [V].
- [NC] Não verifiquei se há cookie ou script de terceiros nas páginas públicas além dos listados.

## 3. Retenção
- Empresas recusadas ou suprimidas: anonimização por `ag_retencao_dias` (padrão 365; 30 a 3650). Automática só se `ag_retencao_auto = 1` (padrão desligado); a equipe pode rodar manualmente [V].
- Rotinas de retenção para os demais dados: [NC] não encontrei.
- A conversa do atendente virtual não é gravada no banco [V: o fluxo de `/api/public/chat` não faz INSERT]; o texto vai ao provedor de IA a cada pergunta.

## 4. Envio a terceiros (operadores e serviços)
- **Anthropic (IA)**: mensagens do atendente virtual; comentários e mensagens das redes para classificar e sugerir resposta; texto de sites de empresas para resumo [V]. O sistema limpa e limita o texto, mas não remove nome ou ID por completo [NC].
- **Mercado Pago**: e-mail, primeiro nome e documento do pagador, código da doação, valor [V].
- **Meta (WhatsApp Cloud, Instagram, Facebook)**: número e texto das mensagens enviadas; recebe de volta mensagens e comentários [V].
- **Google Places**: consultas de busca de empresas (nome do negócio, zona) [V]; não envia dado de pessoas.
- **Neon** (banco) e **Vercel** (hospedagem, logs de execução): operam o sistema [V]. [NC] Região e prazo de retenção dos logs.

## 5. Fluxo da Meta
- **Deauthorization callback** (`POST /api/social/deauthorize`): valida a assinatura da Meta e, se for a conta conectada, apaga o token.
- **Data deletion request** (`POST /api/social/exclusao`): valida a assinatura, **só registra o pedido** com um código de confirmação e mostra na tela Redes. Não apaga nada sozinho, porque o ID que a Meta envia (ID do app) não é o mesmo dos remetentes guardados em `social_msgs` [NC]. Quem decide o que apagar é a equipe, conforme o DPO.
- Página pública do pedido: `/exclusao-de-dados?codigo=…` (mostra só o status; não mostra o ID da Meta).

## 6. Pontos para o jurídico e o DPO decidirem (o sistema não decide)
1. Texto das três páginas e o canal oficial do DPO.
2. Prazos de retenção por categoria (item 3 mostra onde hoje não há nenhum).
3. O que apagar em `social_msgs` quando chegar um pedido da Meta, e como casar o pedido com os dados (hoje não há como casar sozinho).
4. Rotina de exclusão ou anonimização para Amigos, assinaturas, bens, mensagens e auditoria (hoje inexistente ou manual).
5. Se o envio de texto de pessoas ao provedor de IA exige aviso específico.
