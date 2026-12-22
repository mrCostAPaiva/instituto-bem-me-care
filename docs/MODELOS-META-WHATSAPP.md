# Modelos de WhatsApp para a Meta (primeiro contato com empresas)

Status em 22/12/2026: **nenhum modelo foi aprovado ou criado na Meta.** O envio de `convite_empresa_amiga_v3_personalizada` foi recusado em 21/12/2026 por falta de permissão da conta para gerenciar modelos. Este documento é a especificação para submeter; não é texto jurídico.

## Regras para qualquer modelo
- O corpo na Meta precisa ser **idêntico** ao texto de `TEXTO_WA` em `saas/lib/agente.js`. O sistema monta a mensagem por esse texto e o Juiz confere o resultado.
- Nome do modelo = `WHATSAPP_TEMPLATE_PREFIXO` (padrão `convite_empresa_amiga_v3`) + `_` + variante (`sem`, `personalizada`, `recente`, `anterior`).
- Categoria Marketing, idioma Português (BR), tipo padrão (texto).
- Ao digitar o corpo no editor, escrever só `{{` e deixar a Meta numerar as variáveis.
- Sem emoji, sem valor em reais, sem pedido de doação, sem link no corpo.

## Modelo `convite_empresa_amiga_v3_sem` (genérico, camada 2 do funil)

Corpo:

```
Olá, pessoal do {{1}}! Tudo bem?
Aqui é da equipe do Instituto Bem Me Care. Estamos nos aproximando de empresas e empreendedores para compartilhar algumas iniciativas sociais que desenvolvemos através do Instituto.
Gostaríamos de conhecer melhor vocês e também apresentar um pouco do nosso trabalho. Nosso Instagram é {{2}}. Podemos conversar? Se preferir não receber novas mensagens, responda SAIR.
```

Amostras: `{{1}}` = Padaria Boa Massa; `{{2}}` = @institutobemmecare.

Botão (decisão do dono em 22/12/2026): ação "Visitar site", texto **Conheça o Instituto**, URL fixa `https://institutobemmecare.com.br`. URL fixa, sem variável, então o sistema não envia parâmetro para o botão. Confirmar o domínio oficial (`.com.br` está no portfólio da Meta; o repositório cita também `.org.br`). Conferir no editor se a categoria aceita o botão.

Exceção à regra "sem link no primeiro contato": vale só para esse botão com o site oficial. O corpo continua sem link, e o Juiz continua barrando link no texto.

Riscos não medidos: link em contato frio pode aumentar bloqueios e denúncias e baixar a qualidade da conta.

## Demais modelos (pendentes)
`_personalizada`, `_recente` e `_anterior` usam os textos de `TEXTO_WA` com as variáveis de cada um. O `_personalizada` tem a frase de abertura individual na variável 2 e o @ do Instituto na 3. Submeter depois do `_sem`. A Meta pode limitar variável longa ou com quebra de linha (não verificado).

## Antes de submeter
- Permissão "Gerenciar modelos" na conta do WhatsApp (exige confirmação de identidade do dono).
- Prefixo na Vercel conferido (`WHATSAPP_TEMPLATE_PREFIXO`).
- Modo do agente em "API" só depois de pelo menos um modelo aprovado e de teste com poucas mensagens.
