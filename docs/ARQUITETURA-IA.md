# Arquitetura do componente de IA: decisões e a documentação da Anthropic que as embasa

Cada decisão do pipeline de pesquisa de benefícios aponta para a página oficial da Anthropic que a justifica. Todos os links são de https://platform.claude.com/docs (consultados em 25/12/2026). O código fica em `apps/api/src/research/claude.ts`, salvo indicação.

## 1. Busca e leitura na web

| # | Decisão | Onde no código | Documentação |
|---|---|---|---|
| 1.1 | Usar a ferramenta de servidor `web_search_20260318` para descobrir páginas oficiais, sem API de busca de terceiros. | `discover()` | [Web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) |
| 1.2 | Restringir a busca aos domínios oficiais do emissor e da bandeira com `allowed_domains`. | `discover()`, `searchCitations()` | [Web search › Domain filtering](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#domain-filtering) · [Server tools › Domain filtering](https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools#domain-filtering) |
| 1.3 | Aceitar só domínios em ASCII e sem curinga, porque Unicode permite ataque de homógrafo. | `safeDomains()` | [Server tools › Domain filtering](https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools#domain-filtering) (aviso sobre homógrafos) |
| 1.4 | Limitar buscas por chamada com `max_uses: 4` para controlar custo. | `discover()`, `searchCitations()` | [Web search › Max uses](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#max-uses) |
| 1.5 | Localizar resultados no Brasil com `user_location` (`country: "BR"`, `timezone: "America/Sao_Paulo"`). | `discover()`, `searchCitations()` | [Web search › Localization](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#localization) |
| 1.6 | Na descoberta de URLs, deixar a filtragem dinâmica ligada (padrão da versão 20260318): menos tokens de resultado irrelevante. | `discover()` | [Web search › Dynamic filtering](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#dynamic-filtering) |
| 1.7 | Nas citações da busca, usar `allowed_callers: ["direct"]`: o modelo lê os resultados diretamente e devolve `web_search_result_location` com `cited_text` literal. | `searchCitations()` | [Web search › Dynamic filtering](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#dynamic-filtering) · [Web search › Citations](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#citations) |
| 1.8 | Quando o nosso leitor não consegue ler a página, usar o `web_fetch_20260318` da Anthropic, com `allowed_domains`, `max_uses: 1` e `max_content_tokens: 60000`. | `fetchFallback()` | [Web fetch tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool) · [Web fetch › Content limits](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#content-limits) |
| 1.9 | A URL a ler vai na mensagem do usuário, porque o web_fetch só lê URLs que já apareceram na conversa. | `fetchFallback()` | [Web fetch › URL validation](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#url-validation) |
| 1.10 | Não contornar bloqueios: o web_fetch respeita `robots.txt` (erro `url_not_allowed`). Quando um site bloqueia, o app usa citações da busca, o regulamento enviado à mão e a revisão humana. | `fetchFallback()`, `toolErrors()` | [Web fetch › Errors](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#errors) |
| 1.11 | Ler os erros das ferramentas dentro da resposta 200 (`web_search_tool_result_error`, `web_fetch_tool_result_error`) e registrá-los no diagnóstico. | `toolErrors()` | [Web search › Errors](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#errors) · [Web fetch › Errors](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#errors) |
| 1.12 | Tratar `pause_turn` reenviando o conteúdo pausado sem alteração, com as mesmas ferramentas, até 3 continuações. | `discover()`, `searchCitations()` | [Server tools › The server-side loop and pause_turn](https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools#the-server-side-loop-and-pause-turn) |

## 2. Proteção contra prompt injection (conteúdo de páginas é não confiável)

| # | Decisão | Onde no código | Documentação |
|---|---|---|---|
| 2.1 | Entregar o texto da página só dentro de um `tool_result`, nunca no system prompt nem em texto do usuário. | `untrustedDocMessages()` usado em `extract()`, `verify()` e `verifyCardExists()` | [Mitigate jailbreaks › Indirect prompt injection](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks#indirect-prompt-injection) ("Put untrusted content only in tool results") |
| 2.2 | Codificar o documento em JSON (`{source, url, title, fetched_by, text}`), para que o texto não consiga "fechar" a estrutura. | `untrustedDocMessages()` | Mesma página ("JSON-encode untrusted content") |
| 2.3 | Dizer o que o conteúdo é e de onde veio, na descrição da ferramenta `ler_documento_oficial`. | `DOC_TOOL` | Mesma página ("Tell Claude what the content is and where it came from") |
| 2.4 | Declarar a política de conteúdo não confiável no system prompt. | `UNTRUSTED_POLICY` em `EXTRACT_SYSTEM` e no verificador | Mesma página ("State the policy in your system prompt") |
| 2.5 | Instruções nossas vão num bloco de texto depois do `tool_result`, nunca dentro dele. | `untrustedDocMessages()` | Mesma página ("Don't put your own instructions in tool results") |
| 2.6 | Privilégio mínimo: a IA não tem nenhuma ferramenta que altere dados. A ferramenta de documento usa `tool_choice: none` e só o código grava na base. | `DOC_TOOL`, `worker-core.ts` | Mesma página ("Limit Claude's access to sensitive data and actions") |
| 2.7 | Testes automáticos com texto de injeção no documento. | `apps/api/test/claude-helpers.test.ts` | Mesma página ("Red-team your own agent") |

## 3. Não inventar benefícios (precisão e fonte)

| # | Decisão | Onde no código | Documentação |
|---|---|---|---|
| 3.1 | A IA copia um trecho literal da fonte (`evidenceQuote`) e o código confere que ele existe no texto baixado; sem trecho, o benefício é descartado. | `EXTRACT_SYSTEM` regra 3; `containsQuote()` em `packages/core/src/validate.ts` | [Reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations) ("Use direct quotes for factual grounding", "Verify with citations") |
| 3.2 | Permitir "não há benefícios": lista vazia é uma resposta válida. | `EXTRACT_SYSTEM` regra 6; prompt de `searchCitations()` | Mesma página ("Allow Claude to say I don't know") |
| 3.3 | Só usar o que está no documento, sem conhecimento próprio. | `EXTRACT_SYSTEM` regras 2 e 8 | Mesma página ("External knowledge restriction") |
| 3.4 | Segundo modelo confere se o trecho sustenta o que foi escrito. | `verify()` | Mesma página ("Iterative refinement") |
| 3.5 | Mostrar ao usuário a fonte, a data da consulta e o trecho citado em todo benefício. | `apps/web/src/components/BenefitSheet.tsx` | [Web search › Citations](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#citations) (exibir citações ao usuário final) · [Web fetch › Citations](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#citations) |
| 3.6a | Blogs especializados (lista fechada em `THIRD_PARTY_BLOGS`) só complementam quando a camada tem menos de 3 benefícios oficiais. O benefício entra sempre como "não confirmado", com o selo "Fonte não oficial", e só se o trecho literal estiver no texto citado e o verificador confirmar. | `researchCard()` em `packages/core/src/research.ts`; `searchBlogs()` | [Reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations) (citações e trechos diretos) · [Web search › Domain filtering](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#domain-filtering) |
| 3.6b | O verificador declara a confiança (alta, média, baixa) e o motivo de cada decisão. Isso vai para o relatório de auditoria e não substitui as checagens por código. | `verify()`, `VERIFY_SYSTEM`; `apps/api/src/local/trace-view.ts` | [Reduce hallucinations](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations) ("Allow Claude to say I don't know") |
| 3.6 | Não usar o recurso de citações em documentos junto com saída estruturada: os dois são incompatíveis (erro 400). A conferência literal do trecho cumpre esse papel. | `extract()` | [Citations › Feature compatibility](https://platform.claude.com/docs/en/build-with-claude/citations#feature-compatibility) |

## 4. Saída estruturada e tratamento de respostas

| # | Decisão | Onde no código | Documentação |
|---|---|---|---|
| 4.1 | Toda resposta que o código lê usa `output_config.format` com schema Zod (`messages.parse`). | `extract()`, `verify()`, `consolidate()`, `verifyCardExists()` | [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) |
| 4.2 | Todos os campos do schema são obrigatórios; valores ausentes são `null` (ex.: `validUntil`), porque nos modelos 5.5 um campo opcional listado antes de um obrigatório pode ser pulado. | `ExtractedBenefitSchema` em `packages/core/src/types.ts` | [Structured outputs on Claude 5.5 and earlier › Property ordering](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/earlier-models#property-ordering) |
| 4.3 | Normalizar a caixa dos valores de enum (`category`, `locationType`). | `extract()` | [Structured outputs on Claude 5.5 and earlier › Enum value capitalization](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/earlier-models#enum-value-capitalization) |
| 4.4 | Ler o JSON só com `stop_reason: end_turn`; `refusal` e `max_tokens` viram erro tratado. | `extract()`, `verify()`, `consolidate()` | [Troubleshooting structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs/troubleshooting) · [Stop reasons and fallback](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons) · [Refusals and fallback](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback) |

## 5. Modelos, custo e plataforma

| # | Decisão | Onde no código | Documentação |
|---|---|---|---|
| 5.1 | Haiku 5.5 para verificação, consolidação e leitura de apoio (tarefas de classificação e extração em volume). Modelo de pesquisa configurável (fase 0 com Haiku 5.5, por escolha do usuário). | `apps/api/src/config.ts`, `infra/cdk.json` | [Claude Haiku 5.5](https://platform.claude.com/docs/en/models/haiku-5-5/overview) |
| 5.2 | Custo calculado a partir do `usage` de cada resposta: busca a US$ 10/1.000 (falhas não são cobradas), web_fetch sem custo extra, preços por modelo, faixa acima de 100 mil tokens no Haiku 5.5, escrita em cache a 1,25x e leitura a 0,1x. | `charge()`, `MODEL_PRICES` | [Pricing](https://platform.claude.com/docs/en/about-claude/pricing) · [Web search › Usage and pricing](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#usage-and-pricing) · [Web fetch › Usage and pricing](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#usage-and-pricing) · [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) |
| 5.3 | Registro de consumo por chamada (modelo, etapa, tokens, buscas, US$), que alimenta `docs/relatorio-fases.html`. | `onUsage` → `.data/usage-ledger.jsonl`, `src/local/report.ts` | [Web search › Usage and pricing](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#usage-and-pricing) (campos `usage.server_tool_use`) |
| 5.4 | Em produção, Claude Platform on AWS: cobrança na fatura AWS e credenciais IAM, sem chave guardada. | `createClaudeClient()` | [Claude Platform on AWS](https://platform.claude.com/docs/en/build-with-claude/claude-platform-on-aws) |
| 5.4a | Cache de prompt: system prompts de extração e verificação com `cache_control` (prefixo ferramentas → system), e cache automático (`cache_control` no topo do pedido) nas buscas, para as continuações após `pause_turn`. O system do verificador ganhou uma rubrica com exemplos, o que também o leva acima do mínimo de 512 tokens do Haiku 5.5. | `cachedSystem()`, `VERIFY_SYSTEM`, `discover()`, `citationSearch()` | [Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) (automatic caching; minimum cacheable length; "consider expanding it to reach the minimum") |
| 5.5 | Esforço baixo (`effort: low`) para busca e verificação e médio para extração. | todas as chamadas | [Effort](https://platform.claude.com/docs/en/build-with-claude/effort) |

## 6. Recomendações ainda não adotadas

| Recomendação | Por que ainda não | Documentação |
|---|---|---|
| Triagem de injeção com um classificador Haiku antes de cada documento. | A IA não tem ferramentas que alterem dados e todo benefício passa pela conferência literal e pelo verificador. Fica como reforço se a auditoria encontrar algum caso. | [Mitigate jailbreaks › Screen tool outputs](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks#indirect-prompt-injection) |
| Message Batches API para a atualização agendada (50% mais barato; ferramentas de servidor funcionam em lote). | A atualização agendada ainda não rodou em produção. Entra quando o catálogo crescer. | [Batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing) · [Server tools › Batch requests](https://platform.claude.com/docs/en/agents-and-tools/tool-use/server-tools#batch-requests) |
| Ferramenta de navegador para páginas que só carregam com JavaScript. | O web_fetch não executa JavaScript. Um navegador próprio aumenta custo e risco, e o regulamento enviado à mão cobre esse caso. | [Web fetch › How web fetch works](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-fetch-tool#how-web-fetch-works) |
