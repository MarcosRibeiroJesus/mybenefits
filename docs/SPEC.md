# MyBenefits: especificação do MVP

Versão 0.1 · 25/12/2026 · decisões da sessão "grill me" (P1–P13) + recomendações aceitas em bloco.

## 1. Produto

**Tese:** "Tudo o que os seus cartões te dão aqui, inclusive o que está escondido no regulamento, sem nenhum banco no meio."

O usuário informa quais cartões tem (só banco, bandeira e categoria). O app pesquisa, em fontes oficiais, os benefícios de cada cartão, guarda numa base compartilhada e mostra o que vale perto de onde ele está: salas VIP, seguros, descontos em redes parceiras, estacionamento, cinema etc. Cada benefício traz fonte, data da consulta, validade e condições.

**Diferencial frente ao app do banco:** junta cartões de bancos e bandeiras diferentes, mostra benefícios de regulamento que o banco não destaca e é organizado por lugar ("o que vale aqui"), não por cartão.

**Público (P2):** quem paga anuidade e se desloca (aeroporto, viagem) + consumidor urbano no dia a dia.
**Modelo (P1):** beta público gratuito com tráfego controlado (até ~1.000 pessoas). Sem monetização no MVP; afiliados desaconselhados enquanto a imparcialidade for o diferencial.

### Escopo do MVP
- Login (e-mail/senha; Google opcional), perfil mínimo, exclusão de conta.
- Catálogo amplo de cartões (emissor × bandeira × categoria) + "não achei meu cartão" (formulário estruturado).
- Pesquisa automática de benefícios por IA ao adicionar um cartão (deduplicada, base compartilhada).
- Benefícios de **regulamento + parcerias permanentes** (P4).
- Busca "perto de mim" por GPS ou cidade digitada; lista primeiro; seção "vale em qualquer lugar".
- Selos de confiança, validade, "pode estar desatualizado", denúncia de problema.
- Painel de revisão: fila, auditoria semanal (20 aleatórios), cartões pendentes.

### Fora do escopo (fase 2+)
Promoções temporárias · "qual cartão rende mais" · chat com IA · apps nas lojas (Capacitor) · notificações/geofence · login Apple · conexão com conta bancária (Open Finance) · monetização · mapa interativo embutido (hoje: link para o mapa).

### Métricas de sucesso
1. **Precisão ≥ 95%** dos benefícios exibidos corretos e com fonte, na auditoria semanal por amostragem.
2. **Retorno:** % de usuários que fazem uma 2ª busca por localização em até 30 dias (meta inicial: 30%).
3. Apoio: % de cartões adicionados que terminam com ≥ 1 benefício verificado; custo de IA por cartão.

## 2. Histórias de usuário e critérios de aceite

| # | História | Critérios de aceite (testáveis) |
|---|---|---|
| H1 | Como visitante, quero criar conta e entrar. | Login pelo Cognito (managed login, PKCE). Sem SMS. Token expira em 1 h. Rotas `/me*` sem token → 401. |
| H2 | Como usuário, quero escolher meus cartões numa lista. | Seleção emissor → bandeira → categoria. Nenhum campo de número/CVV/validade/senha existe na UI ou na API (schemas rejeitam campos extras). Cartão repetido não duplica. Teste: `cards.test.ts`. |
| H2b | Ao adicionar um cartão, quero confirmar no programa da bandeira (Vai de Visa, Surpreenda, Elo) que ele está cadastrado. | Card de passo guiado com link oficial (nova aba). O app não recebe login, senha nem dados do cartão: só guarda `confirmed`/`not_found`. `not_found` sugere trocar a categoria ou cadastrar o cartão. Lembrete na Início enquanto houver cartão pendente. Corpo com campo extra → 400. |
| H3 | Ao adicionar um cartão, quero que o app pesquise os benefícios. | 1º usuário dispara pesquisa (estado `queued`→`running`→`done`/`failed`). 2º usuário do mesmo cartão não dispara nova pesquisa. Limite de 3 cartões novos/usuário/dia → 429. Teto diário de IA → estado `waiting_budget` e retomada no dia seguinte. Teste: `cards.test.ts`, `worker.test.ts`. |
| H4 | Se meu cartão não está na lista, quero pedi-lo. | Formulário com campos restritos (regex, tamanho). Cartão entra como `pending_verification`; a IA confirma existência com trecho literal em domínio oficial; emissor desconhecido → revisão manual (`waiting_review`). |
| H5 | Quero ver o que vale perto de mim. | Com GPS: coordenada enviada só na requisição, não registrada em log nem salva. Sem GPS: cidade digitada. Resposta: "vale aqui" ordenado por distância, aeroporto detectado, "qualquer lugar" e, se vazio, o mais próximo fora do raio. Teste: `nearby.test.ts`, `nearby-reports-account.test.ts`. |
| H6 | Quero confiar no que vejo. | Todo benefício tem link da fonte (domínio oficial), data da consulta, validade, condições e trecho literal. Selos: verificado por pessoa / automaticamente / não confirmado; "pode estar desatualizado" após o prazo (30 d parcerias, 90 d regulamento); vencidos somem. Teste: `validate.test.ts`, `freshness.test.ts`. |
| H7 | Quero reportar um benefício errado. | 1 denúncia por usuário por benefício. 3 usuários distintos → benefício oculto (exceto "verificado por pessoa") e camada reenfileirada para nova pesquisa. |
| H8 | Quero excluir minha conta. | Apaga perfil, cartões, denúncias e o usuário no Cognito; resposta 204; login seguinte cria conta nova vazia. |
| H9 | Como revisor, quero auditar a base. | Grupo `admin` no Cognito. Fila, amostra de 20, aprovar/ocultar, aprovar cartão pendente com domínios oficiais. Não-admin → 403. |

## 3. Arquitetura

```mermaid
flowchart LR
  U[Navegador<br/>Next.js estático] -->|HTTPS| CF[CloudFront + S3]
  U -->|login PKCE| COG[Cognito Essentials<br/>managed login]
  U -->|JWT| API[API Gateway HTTP<br/>autorizador JWT]
  API --> L1[Lambda api]
  L1 --> DDB[(DynamoDB<br/>on-demand, tabela única)]
  L1 -->|posição, sem identificação| LOC[Amazon Location<br/>Places SearchText/Geocode]
  L1 -->|research_card| Q[SQS + DLQ]
  EB[EventBridge diário] --> L3[Lambda scheduler] --> Q
  Q --> L2[Lambda worker<br/>concorrência 2]
  L2 --> DDB
  L2 -->|fetch com robots.txt| WEB[Sites oficiais<br/>emissores e bandeiras]
  L2 -->|IAM SigV4| CLAUDE[Claude Platform on AWS<br/>web_search restrito + extração]
  BUD[AWS Budgets] -.e-mail.-> OWNER[Você]
```

**Decisões e alternativas**

| Tema | Escolha | Alternativas descartadas |
|---|---|---|
| Front-end | Next.js `output: export` em S3 + CloudFront: custo ~zero parado; o mesmo build serve qualquer ambiente (`/config.json` gerado pelo CDK). | SSR em Amplify/Lambda: custo e complexidade sem ganho (não há SEO de conteúdo privado). |
| Backend | API Gateway HTTP + Lambda Node 22 ARM. | Containers (Fargate/App Runner): cobram parados. |
| Banco | DynamoDB on-demand, tabela única + GSI1 + TTL. | Aurora Serverless: custo mínimo mensal. |
| IA | Claude Platform on AWS: fatura AWS, IAM sem chave, `web_search` com `allowed_domains`, saída estruturada. | Bedrock (Web Search do Bedrock não suporta Claude nem português); assinatura Pro/Antigravity (proibido pelos termos); 2º provedor (dobra prompts e testes). |
| Quando a IA roda | Em lote/fila, nunca na busca do usuário: custo cresce com o catálogo, não com usuários. | IA a cada busca: ~US$ 0,15–0,25 por busca e sem validação prévia. |
| Lugares | Aeroportos: lista própria. Redes: Amazon Location na hora (nada salvo). Sem lugar: "qualquer lugar". | Base própria de endereços: manutenção e restrição de armazenamento dos provedores. |
| Login | Cognito Essentials, managed login, e-mail + Google opcional. | Lite: sem managed login novo. SMS: custo e fraude. |
| IaC | AWS CDK (TypeScript), mesmo idioma do app. | Terraform/SAM. |

## 4. Modelo de dados (DynamoDB, tabela única)

| Entidade | PK | SK | GSI1PK / GSI1SK | Observação |
|---|---|---|---|---|
| Usuário | `USER#<sub>` | `PROFILE` | – | e-mail, criadoEm |
| Cartão do usuário | `USER#<sub>` | `CARD#<cardId>` | `CARDUSERS#<cardId>` / `<sub>` | só ids |
| Cartão (catálogo) | `CARD#<cardId>` | `META` | `CARDSTATUS#<status>` / `<createdAt>` | emissor, bandeira, categoria, status |
| Estado da pesquisa | `CARD#<cardId>` | `RESEARCH` | – | state, mensagem, atualizadoEm |
| Camada | `LAYER#<kind>#<key>` | `META` | `LAYERDUE` / `<reviewDueAt>` | fontes, última pesquisa |
| Benefício | `LAYER#<kind>#<key>` | `BENEFIT#<benefitKey>` | `BSTATUS#<status>` / `<retrievedAt>` | ver `Benefit` em `packages/core/src/types.ts` |
| Denúncia | `BENEFIT#<id>` | `REPORT#<sub>` | `USERREPORTS#<sub>` / `<id>` | 1 por usuário |
| Contadores | `COUNTER#<chave>` | `C` | – | gasto diário de IA, cartões/dia (hash do usuário); `ttl` 3 dias |

`cardId = <emissor>:<bandeira>:<categoria>`. Camadas (P9): `network_tier` (ex.: `visa:infinite`), `issuer` (ex.: `itau`), `product` (`cardId`). Na leitura, `product` substitui `issuer`, que substitui `network_tier`, por `benefitKey`.

**Nunca armazenado:** número do cartão, CVV, validade, senha, coordenadas do usuário, histórico de buscas.

## 5. Contratos da API

Base: saída `ApiUrl` do CDK. JSON. Autenticação: `Authorization: Bearer <id_token Cognito>`. Schemas Zod em `packages/core/src/api-types.ts`.

| Método e rota | Auth | Corpo / resposta |
|---|---|---|
| `GET /health` | – | `{ok:true}` |
| `GET /catalog` | – | `CatalogDTO {issuers[], networks[{id,name,tiers[]}], demoMode}` |
| `GET /me` | ✔ | `MeDTO {email, isAdmin, cards: UserCardDTO[]}` |
| `DELETE /me` | ✔ | 204: apaga dados e usuário no Cognito |
| `POST /me/cards` | ✔ | `{issuerId, network, tier}` → 201 `{cardId, displayName, researchQueued}` · 400/404/429 |
| `DELETE /me/cards/:cardId` | ✔ | 204 |
| `GET /me/cards/:cardId/benefits` | ✔ | `{card, research, items: BenefitDTO[]}` |
| `POST /card-requests` | ✔ | `{issuerName, network, tierName, productName?}` → 202 |
| `POST /nearby` | ✔ | `{position:{lat,lng}} \| {query}` + `radiusM` (300–20000) → `NearbyResponseDTO {origin, radiusM, airport?, here[], anywhere[], nearestOutside?}` |
| `GET /benefits/:id` | ✔ | `BenefitDTO` |
| `POST /benefits/:id/reports` | ✔ | `{reason: expired\|wrong\|not_accepted\|other}` → 204 |
| `GET /admin/review-queue` | admin | benefícios não confirmados/ocultos/denunciados |
| `POST /admin/benefits/:id/review` | admin | `{decision: approve\|hide}` |
| `GET /admin/audit-sample` | admin | 20 aleatórios visíveis |
| `GET /admin/pending-cards` | admin | cartões em verificação |
| `POST /admin/cards/:id/verify` | admin | `{decision, issuerDomains[]}` |

Erros: `{error: "<codigo>", message: "<texto pt-BR>"}`. Logs nunca incluem corpo da requisição.

## 6. Componente de IA

**Fluxo por camada** (`packages/core/src/research.ts`, `apps/api/src/research/claude.ts`):

1. **Descobrir:** `web_search_20260318` com `allowed_domains` = domínios oficiais da camada (emissor ou bandeira + LoungeKey/Priority Pass), `max_uses: 4`, `user_location: BR`. URLs fora da lista são descartadas no código também.
2. **Ler** (nesta ordem, todos sem disfarçar identidade):
   - regulamentos enviados por pessoa para a camada (`manual_upload`);
   - fetcher próprio (`fetched`): detalhes abaixo;
   - se bloqueado (403), leitor declarado da Anthropic, `web_fetch` (`web_fetch`);
   - se ainda bloqueado, trechos citados pelo buscador (`search_citation`): a IA pesquisa com citações e o "documento" é o texto citado, que a IA não escreve.
   Nunca contornamos bloqueio com User-Agent falso, proxy ou navegador disfarçado.
   Fetcher próprio: com `robots.txt`, só HTTPS, 20 s, 8 MB, HTML→texto, PDF via `unpdf`. User-Agent identificado. Páginas só-JavaScript (texto < 200 caracteres) são descartadas.
3. **Extrair:** `messages.parse` com schema Zod (`ExtractionResultSchema`). O texto entra em `<documento_nao_confiavel>` e o prompt de sistema manda ignorar instruções dentro dele. Documentos longos vão em blocos de 100 mil caracteres.
4. **Validar por código** (`validate.ts`): schema · URL em domínio oficial · URL igual à fonte baixada · **trecho literal presente no texto baixado** (normalizado, ≥ 20 caracteres) · validade não vencida · lugar-alvo presente (aeroporto ou rede).
4b. **Priorizar e consolidar:** regulamentos e PDFs antes de blogs; benefícios equivalentes de páginas diferentes são agrupados (Haiku) e fica a melhor fonte (verificado > regulamento enviado > página lida > citação; não-blog; PDF).
5. **Verificar:** Haiku confere se o trecho sustenta o benefício → `verified_auto`; senão `unconfirmed`.
6. **Salvar:** substitui os benefícios da camada (preservando os revisados por pessoa) e agenda revisão (30 d/90 d).

**Formato de saída** (por benefício): `benefitKey, title, description, category, locationType (airport|chain|anywhere|online), airports[], chains[], conditions, validUntil|null, sourceUrl, evidenceQuote`.

**Cache e custo:** base compartilhada por camada; camada fresca não é pesquisada de novo; cartões que compartilham bandeira/categoria reaproveitam a camada `network_tier`. Teto diário (`DAILY_AI_BUDGET_USD`, padrão US$ 5) medido por tokens e buscas; ao estourar, `waiting_budget`.

**Erros:** falha por camada não derruba as outras; todas falharam → `failed` e mensagem genérica ao usuário; SQS reentrega até 3× e depois DLQ; recusa do modelo ou `max_tokens` → erro tratado (sem benefício salvo). O usuário continua vendo o último dado bom.

**Modelos:** `RESEARCH_MODEL` padrão `claude-opus-5-5`, `VERIFIER_MODEL` `claude-haiku-5-5`, configuráveis no `cdk.json`. Trocar para `claude-sonnet-5-5` reduz o custo de IA pela metade. Medir na fase 0 antes de decidir.

## 7. Segurança e privacidade

| Risco | Mitigação |
|---|---|
| Dado de cartão sensível | Não existe campo; schemas Zod estritos; catálogo por ids. |
| Localização (LGPD) | Permissão do navegador só no clique; coordenada só no corpo da requisição; sem log, sem armazenamento; Amazon Location recebe só a coordenada; cidade digitada como alternativa. |
| Prompt injection em páginas | Texto marcado como não confiável; IA sem ferramentas de escrita; saída estruturada; trecho literal conferido por código; domínio oficial obrigatório; verificador independente. |
| Benefício inventado ou errado | Validação por código + verificador + selos + denúncias + auditoria semanal + validade/prazo de revisão. |
| Abuso de custo | 3 cartões novos/dia por usuário; pesquisa deduplicada; teto diário de IA; concorrência 2 no worker; throttling na API (20 req/s); AWS Budgets 50/80/100%. |
| Chaves/segredos | Sem chave de API: IAM (SigV4) para o Claude; segredo do Google no Secrets Manager; nada no front. |
| Conta e exclusão | Cognito com política de senha; `DELETE /me` apaga tudo, inclusive o usuário no Cognito. |
| Sites que bloqueiam robôs (Itaú, Mastercard) | Sem contornar: leitor declarado (web_fetch), citações do buscador e regulamento enviado por pessoa. Verificação de existência inconclusiva → revisão humana, não rejeição. |
| Termos dos sites | `robots.txt`, User-Agent identificado, baixa frequência (revisão 30/90 d), só páginas públicas. |
| Marcas | Nomes em texto, sem logos; aviso "não oficial" em todas as telas logadas e nos termos. |
| Servidor local | Login simulado só no servidor local; ele se recusa a rodar com `APP_ENV=prod`. |
| Cabeçalhos web | HSTS, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy` (geolocalização só no próprio site). |

## 8. Custo mensal estimado (sa-east-1)

Preços consultados em 25/12/2026 na AWS Price List API (sa-east-1) e na página oficial de preços da Anthropic:

- Cognito Essentials: US$ 0,015 por MAU. A camada gratuita pode zerar isso no início; confira no console.
- Amazon Location: Search Text e Geocode (Core) a US$ 0,50 por 1.000.
- API Gateway HTTP: US$ 1,59 por milhão. Lambda ARM: US$ 0,20 por milhão + US$ 0,0000133 por GB-s.
- DynamoDB on-demand: US$ 0,1875 por milhão de leituras e US$ 0,9375 por milhão de escritas.
- SQS: US$ 0,40 por milhão. CloudFront (América do Sul): US$ 0,110 por GB.
- Claude: Opus 5.5 US$ 4/20, Sonnet 5.5 US$ 2/10 e Haiku 5.5 US$ 0,10/0,50 por milhão de tokens (entrada/saída). Web search: US$ 10 por 1.000. Assumi que o Claude Platform on AWS cobra o mesmo da API da Anthropic; confira no AWS Marketplace.

**Premissas:** 8 buscas por usuário por mês, cerca de 3,3 consultas de lugares por busca e 40 chamadas de API por usuário por mês. Uma pesquisa de camada custa cerca de US$ 1,30 com Opus (cerca de US$ 0,65 com Sonnet) e roda em média 0,6 vez por mês. O catálogo pesquisado tem cerca de 80, 170 e 330 camadas para 100, 1.000 e 10.000 usuários.

| Item (US$/mês) | 100 usuários | 1.000 | 10.000 |
|---|---:|---:|---:|
| Cognito Essentials | 1,50 | 15 | 150 |
| Amazon Location | 1,30 | 13 | 132 |
| API Gateway + Lambda + SQS + DynamoDB + CloudFront | < 1 | ~3 | ~15 |
| IA, revisão periódica (Opus 5.5) | ~62 | ~133 | ~257 |
| **Total com Opus 5.5** | **~65** | **~165** | **~555** |
| **Total com Sonnet 5.5** | **~35** | **~98** | **~425** |

Custo único da pesquisa inicial do catálogo: cerca de US$ 1,30 por camada nova (cerca de US$ 100 para 80 camadas com Opus).

Observações:
- O teto diário padrão de IA (US$ 5) limita a IA a cerca de US$ 150 por mês. Com 10.000 usuários é preciso subir o teto ou usar Sonnet.
- O cache de 5 minutos de lugares e a dedupe de redes reduzem o custo de Location.
- Cognito e Location são os únicos custos que crescem com o número de usuários.

## 9. Plano em fases

| Fase | Objetivo | Pronto quando |
|---|---|---|
| **0. Prova da IA (agora)** | Com 3 cartões reais seus, rodar `npm run research` e auditar à mão. | ≥ 95% dos benefícios `verified_auto` corretos; fontes oficiais; custo por cartão medido; páginas só-JavaScript identificadas. |
| 1. Beta fechado | `cdk deploy`, você + 5–10 pessoas, catálogo dos cartões delas. | Fluxo H1–H9 em produção; alerta de orçamento recebido em teste. |
| 2. Qualidade | Ajustar prompts e fontes a partir da auditoria; renderizar páginas só-JavaScript se necessário; e-mail do Cognito via SES. | Precisão estável ≥ 95% por 4 semanas. |
| 3. Beta público controlado | Lista de espera até ~1.000 pessoas, revisão jurídica dos termos. | Métrica de retorno medida. |
| 4. Depois | Promoções temporárias, Capacitor/lojas, Apple login, mapa embutido. | Decidido pelos dados. |

## 10. Resultado da fase 0 (25/12/2026, Haiku 5.5)

1ª rodada (3 cartões de teste, de bandeiras e emissores diferentes): Itaú e Mastercard bloqueiam leitura automática (403 Akamai); fórum de usuários entrava como fonte; duplicatas; ~80% "não confirmado"; itens que não são benefício do cartão. Correções aplicadas: fóruns recusados, fontes alternativas, consolidação, prompts mais restritos, priorização de regulamentos, verificação inconclusiva → revisão, medidor de custo sem arredondamento por chamada.

## 11. Pendências conhecidas

- Endereços dos programas das bandeiras (Vai de Visa, Surpreenda, Elo, Amex) precisam de conferência manual antes do beta (os sites bloqueiam verificação automática).
- Sites de bancos que só renderizam com JavaScript podem voltar sem texto. A fase 0 vai mostrar quantos.
- A qualidade da busca em português só se confirma na fase 0.
- O fallback de recusa do modelo (middleware do SDK) não está ligado: recusa vira erro tratado.
- Termos e privacidade são rascunhos e precisam de revisão jurídica e do contato do encarregado (LGPD).
- O e-mail padrão do Cognito tem limite diário baixo; trocar por SES antes do beta público.
