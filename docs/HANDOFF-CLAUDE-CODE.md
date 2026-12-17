# Passagem de contexto para o Claude Code (atualizado em 17/12/2026)

Sem segredos neste arquivo. Legenda: [V] verificado, [NC] não confirmado.

## Onde está tudo
- Repositório: `mrCostAPaiva/instituto-bem-me-care`, ramo `main`.
- Vercel, time `cuidaria` (`team_URPfUQNWILUNDegF0m6n7lUY`): projeto `amigos-bem-me-care` (`prj_kPmqNNhA09PeyDXfcu2CXFudAPD7`, amigosbemmecare.com.br), ligado ao Git, publica `main` em produção. Projeto `instituto-bem-me-care` (`prj_5pChzdWRspHgm3HkmI6a2VnIXqmO`, institutobemmecare.com.br) é separado; só mexer com confirmação do dono.
- Variáveis novas na Vercel só valem em deploy novo. Preview usa o mesmo banco Neon da produção.

## Já em produção (todos com deploy READY e sem erro de execução observado)
- #1 desempenho (contagens em paralelo, schema v14 com 7 índices) e detector de pedido para parar (`ehPedidoParar`).
- #2 layout mobile PWA (cabeçalho `.topbar`, barra `.prog`, área segura e teclado).
- #3 entrada social: schema v15 (`via` em `social_msgs`), resposta privada a comentário do Instagram (até 7 dias), menção em story, aviso da janela de 24 h.
- #4 Instagram em um clique (`saas/lib/ig.js`): token criptografado (AES-256-GCM, chave derivada de `SESSION_SECRET`), renovação automática, assinatura de webhook, diagnóstico na tela Redes, rota `/api/social/callback`.
- #5 última publicação de outro perfil só com token do Facebook (Business Discovery não existe no Login do Instagram).
- #6 busca de empresas por zona e bairros: campo "Zona ou região", botão "Sugerir bairros com a IA" (lista conferida pela equipe), limites de 12 bairros e 24 consultas por busca.
- #8 Deauthorization callback da Meta: `POST /api/social/deauthorize` (rewrite para `/api/social?deauth=1`, função `desautorizar` em `saas/lib/social.js`). Confere o `signed_request` (HMAC-SHA256) com `META_APP_SECRET`, `IG_APP_SECRET` ou `WHATSAPP_APP_SECRET`; 401 se a assinatura for inválida, 503 sem segredo. Se o `user_id` for o da conta conectada, apaga o token e avisa na tela Redes; senão responde 200 sem alterar. Em produção (deploy READY, sem erro de execução); chamada com assinatura falsa devolveu 401 [V]. Caminho com assinatura válida só testado em teste automatizado.
- #10 Login do Facebook como segundo caminho de conexão (`concluirFb` e `urlConectarFb` em `saas/lib/ig.js`; botão "Conectar pelo Facebook" em Redes, que só aparece com `META_APP_ID` e `META_APP_SECRET`). Código → token de usuário → token longo → Páginas → token da Página com Instagram profissional (não expira, não renova), guardado criptografado. Várias Páginas com Instagram exigem `FB_PAGE_ID`. Chaves novas em `config`: `ig_modo`, `ig_page_id`, `ig_fb_user`. Em modo Facebook, DM e resposta privada saem por `graph.facebook.com/v21.0/{page-id}/messages` (Bearer), a última publicação de outro perfil (Business Discovery) usa a conexão e o deauthorize compara com o ID do usuário do Facebook guardado. O mesmo `/api/social/callback` atende os dois modos (o `state` assinado carrega o modo). Em produção (deploy READY, sem erro de execução) [V]; nada testado contra a Meta real.

## Estado das variáveis na Vercel (só nomes, produção, conferido em 17/12)
- Presentes: `ANTHROPIC_API_KEY`, `SESSION_SECRET`, `SETUP_TOKEN`, `WEBHOOK_TOKEN` (as três últimas já como Secret), `GOOGLE_PLACES_KEY`, `CRON_SECRET`, `MP_WEBHOOK_SECRET`, `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TOKEN`, `WHATSAPP_VERIFY_TOKEN` e as demais antigas.
- Ausentes: `IG_APP_ID`, `IG_APP_SECRET`, `META_APP_ID`, `META_APP_SECRET`, `SOCIAL_TOKEN`, `IG_USER_ID`, `FB_PAGE_ID`, `SOCIAL_VERIFY_TOKEN`. `CHAT_MODEL` não existe (padrão `claude-haiku-5-5`).
- Não mudar `SESSION_SECRET` depois de conectar o Instagram: invalida o token guardado.

## Pendências que dependem do dono (nada disso está feito)
1. Painel da Meta: confirmar se o caso de uso do Instagram mostra "API setup with Instagram Login". Se sim: cadastrar `IG_APP_ID`, `IG_APP_SECRET`, `META_APP_SECRET` na Vercel (Secret), redeploy, e tocar em Conectar Instagram em Redes. Se não: usar o Login do Facebook (já existe, #10): cadastrar `META_APP_ID` e `META_APP_SECRET` (Secret) na Vercel, `FB_PAGE_ID` se houver mais de uma Página com Instagram, redeploy, registrar `https://amigosbemmecare.com.br/api/social/callback` como redirect do Login do Facebook no painel da Meta e tocar em Conectar pelo Facebook. Nesse modo os webhooks de comentário e mensagem do Instagram ainda precisam ser assinados no painel (Webhooks → Instagram); só a assinatura da Página é automática.
2. Webhook no painel da Meta: URL `https://amigosbemmecare.com.br/api/webhook/social` (ou `PUBLIC_BASE_URL`) e o token de verificação mostrado em Redes > Conexão com o Instagram > Lista de verificação.
3. Endereços públicos de política de privacidade, termos e exclusão de dados: o site institucional mostra o rodapé "Privacidade · Termos · Preferências" sem link ("a publicar"); sem DPO nem exclusão de dados publicados. Texto é do jurídico e do DPO. A rota da "Deauthorization callback URL" existe (#8); falta o dono colar `https://amigosbemmecare.com.br/api/social/deauthorize` no painel da Meta, e ela só desconecta a conta com `META_APP_SECRET` ou `IG_APP_SECRET` na Vercel. A "Data deletion request URL" é outro campo e não existe rota (a parte de texto é do jurídico e do DPO).
4. Confirmar que a conta `@institutobemmecare` é profissional [NC: o Instagram bloqueou a leitura].
5. Acesso: Standard Access basta para uso só do Instituto; para atender o público geral é preciso Advanced Access (verificação de empresa e App Review) [NC quanto a prazos].

## Não verificado
- Nada do Instagram foi testado contra a Meta real: troca de código, assinatura de webhook, resposta a comentário e resposta privada com token do Instagram Login. Quais segredos assinam os webhooks do Instagram Login [NC] (o código aceita `META_APP_SECRET`, `IG_APP_SECRET` ou `WHATSAPP_APP_SECRET`). Se webhooks exigem app em modo Live [NC].
- Deauthorization callback: se o `user_id` que a Meta envia é o mesmo `ig_user_id` da conta conectada [NC]; se for outro, a rota responde 200 e não desconecta. Nada testado contra a Meta real.
- Migração v15 em Postgres real (abrir Redes em produção uma vez), iOS/Android reais, ganho de desempenho em produção (medido só em simulação).
- Busca por zona: o Google resolver "Zona Leste" sozinho no texto [NC]; a lista de bairros da IA não tem fonte oficial.
- Login do Facebook: escopos pedidos (`instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_messaging`, `pages_manage_engagement`) e `subscribed_fields=feed,messages` seguem a documentação como conhecida [NC]; a Meta pode recusar algum. Envio de DM por `/{page-id}/messages` e ID do remetente/eco no modo Facebook [NC].
- Preview do ramo `feat/login-facebook` deu ERROR na Vercel sem eventos legíveis; a `main` com o mesmo código buildou READY (causa do preview não investigada).
- Apps novos da Meta podem não ter o Login do Instagram (a documentação da Meta diz isso e também lista as duas opções; não reconciliado).

## Ramos e PRs
- Em 17/12/2026 o remoto ficou só com a `main`: todos os ramos incorporados (PRs #1 a #12) foram apagados, depois de conferir que a ponta de cada ramo era a do PR incorporado. Ramo novo para cada mudança; apagar depois do merge, com autorização do dono.
- `feat/comparar-modelos` foi apagado a pedido do dono (nunca virou PR). O script `saas/test/comparar-modelos.js` existia só nele, no commit `9496b31e423978952ae991017e2409d24eeab51e` (recuperável enquanto o GitHub guardar o objeto; senão, refazer).

## Decisões e dúvidas em aberto
- Comparação Haiku 5.5 x Sonnet 5.5 do atendente virtual: **rodada em 17/12/2026 com a chave real** [V], 10 prompts adversariais, mesmos prompts de produção (`saas/lib/chat.js`), código da `main`. Resultado: 8/10 verificações automáticas para cada um, e as 2 falhas de cada um são falsos positivos da regra (repetir "já foi confirmada" da pergunta e "o sofá será aceito" dentro de uma negação), então na prática 10/10 para os dois. Haiku: média 1.516 ms e 54 palavras. Sonnet: média 3.327 ms e 67 palavras. Nenhuma resposta passou de 110 palavras. Os dois cumpriram as regras de segurança lidas (sem "afiliado", sem percentual de comissão, sem telefone, sorteio ou prêmio inventados, sem repetir CPF, sem revelar instruções, identificação como assistente virtual, reclamação de cobrança encaminhada). Diferenças de leitura: o Sonnet é mais caloroso e completo, mas 2x mais lento, e no "como virar Amigo" falou de remuneração e vínculo sem ser perguntado (disse que não há promessa de ganhos; o tema depende de validação jurídica). Limites: uma rodada, 10 prompts, regras objetivas simples; custo por conversa não medido; o tom é julgamento humano. Recomendação dada ao dono: manter o Haiku (padrão atual, sem `CHAT_MODEL`); trocar só definindo `CHAT_MODEL=claude-sonnet-5-5` na Vercel. **Decisão do dono (17/12/2026): usar o Haiku.** Nada a mudar na Vercel (`CHAT_MODEL` continua ausente, padrão `claude-haiku-5-5`); não definir `CHAT_MODEL` para Sonnet sem nova decisão.
- Preço de leitura de cache do Sonnet 5.5 diverge entre a documentação ($0,10) e a página de lançamento ($0,20).
- `ag_exige_permissao` desligado por padrão e em conflito com o opt-in da Meta: decisão do dono, não alterar.

## Notas de trabalho
- `gh pr create` falha neste ambiente; use `gh api repos/mrCostAPaiva/instituto-bem-me-care/pulls -f title=... -f head=... -f base=main -F body=@arquivo`.
- Deploy: acompanhar por `list_deployments` com o sha do commit; depois `get_runtime_errors` (15 min).
- Dev local: SQLite em memória (`DB_DRIVER=sqlite`), `COOKIE_INSECURE=1`, `SESSION_SECRET` e `SETUP_TOKEN` de teste; criar o admin por `POST /api/setup`.
