# Contexto permanente do projeto (Instituto Bem Me Care)

Objetivo: quem continuar o trabalho não precisa perguntar de novo o que já foi decidido. Sem segredos neste arquivo.

## Arquitetura
- Site institucional (estático): institutobemmecare.com.br, projeto Vercel `instituto-bem-me-care`. "Quero doar" leva ao SaaS.
- SaaS Amigos Bem Me Care: amigosbemmecare.com.br, projeto Vercel `amigos-bem-me-care`, pasta `saas/`, banco Neon, pagamentos Mercado Pago.
- Time Vercel `cuidaria`. Repositório `mrCostAPaiva/instituto-bem-me-care`, ramo `main`.
- Deploy: criar deployment de produção com o sha completo do commit; leva cerca de 50 s. Variáveis novas exigem novo deploy.

## Regras de nome (obrigatórias)
Instituto Bem Me Care; Amigos Bem Me Care; Rede Nacional de Solidariedade Bem Me Care; Mobilizador Social Bem Me Care; Empresa Amiga Bem Me Care; Gratidão Bem Me Care; Amigo Mobilizador Bem Me Care. Nunca "Bem Me Quer"/"BMQR". Nunca chamar o profissional de "afiliado".
Slogan oficial: "Cuidar com amor. Transformar com coragem. Educar com sabedoria." Chamada de campanha: "O bem começa com você." Convite: "Venha ser um Amigo Bem Me Care!"
DNA completo no código: `saas/lib/dna.js` (fonte única para os assistentes).

## Decisões já tomadas (não perguntar de novo)
- Questões jurídicas: o DPO informa que o jurídico já regularizou; o sistema não opina sobre direito, só descreve regras técnicas das plataformas.
- Nenhuma automação de curtir/comentar em perfis de terceiros: o sistema cria tarefas e a equipe faz no aplicativo.
- Toda mensagem a empresas e toda resposta nas redes passa por aprovação humana (individual ou "Aprovar em lote" com lista visível).
- Trava de consentimento antes do primeiro WhatsApp: desligada por padrão, religável em Ajustes do agente. SAIR sempre vale.
- E-mail a empresas: manual e só com consentimento.
- Segredos: sempre direto na Vercel, nunca no chat.
- Link no primeiro contato por WhatsApp: continua proibido no texto da mensagem (o Juiz barra). Única exceção, decidida pelo dono em 22/12/2026: um botão fixo "Conheça o Instituto" no modelo da Meta, apontando para o site oficial do Instituto. O botão não passa pelo Juiz porque não faz parte do corpo. Detalhes em `docs/MODELOS-META-WHATSAPP.md`.

## Ordem de operação (espelha a tela "Hoje")
1 Preparar → 2 Conectar canais → 3 Rotina do dia (08:30 automática, depois de cima para baixo) → 4 Semana, mês e testes.

## Pendências que só o dono resolve
Chaves (Anthropic com saldo, Meta/WhatsApp, redes sociais), aprovação do modelo `convite_empresa_amiga_v2`, webhooks, testes reais de Pix e assinatura, autorização da campanha Gratidão, plano da Vercel (para aumentar a frequência da rotina).
