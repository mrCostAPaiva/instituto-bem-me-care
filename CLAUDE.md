# Instituto Bem Me Care: instruções para o Claude Code

Leia primeiro `docs/CONTEXTO-IBMC.md` (decisões já tomadas, nomes oficiais) e `docs/HANDOFF-CLAUDE-CODE.md` (estado atual, pendências, o que está verificado e o que não está).

## Projeto
- SaaS em `saas/`: Node.js puro (sem framework), funções serverless na Vercel, banco Neon Postgres (SQLite em memória nos testes), Mercado Pago, WhatsApp Cloud API, Google Places, Meta Graph, API da Anthropic.
- `main` publica em produção sozinho (projeto Vercel `amigos-bem-me-care`). O site institucional é outro projeto Vercel, não ligado a este repositório para deploy.

## Comandos
- Testes: `cd saas && node test/test.js` (101 testes, sem rede, sem segredos). Rode antes de todo commit.
- Fluxo: ramo novo, commit, PR, e merge só com "Sim" explícito do dono. Depois do merge, confirmar o deploy READY e `get_runtime_errors`.
- Mudou `saas/public/app.js` ou arquivos em cache: aumente `VERSION` em `saas/public/sw.js`.

## Regras que não mudam
- Não escrever texto jurídico nem opinar sobre direito. Privacidade, termos e exclusão de dados vêm do jurídico e do DPO.
- Não criar automação que contorne regras de plataformas: nada de bot de curtir ou comentar em perfis de terceiros, raspagem do Google Maps ou WhatsApp não oficial.
- Toda mensagem a empresas e toda resposta nas redes passa por aprovação humana.
- A chave `ag_exige_permissao` é decisão do dono. Não alterar o valor padrão.
- Segredos só direto na Vercel. Nunca em chat, commit, log ou arquivo. Peça apenas o NOME das variáveis e o texto exato de erros, sem tokens.
- Produção só muda com aprovação do dono. Não inferir: o que não foi verificado fica marcado como não verificado.
- Nomes oficiais e proibidos: veja `docs/CONTEXTO-IBMC.md` e `saas/lib/dna.js`.
